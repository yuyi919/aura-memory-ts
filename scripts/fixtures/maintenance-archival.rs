// Include src/background_brain.rs:L1164-L1260 from COMMIT in the example,
// replacing only chrono::Utc::now with fixture_now (see fixtures README).
use aura::{
    background_brain::{ArchivalRule, CompletedArchivalRule, MaintenanceConfig},
    consequence::CONSEQUENCE_REFUTE_TAG,
    guards,
    trust::TagTaxonomy,
    Level, Record,
};
use chrono::{DateTime, Utc};
use serde_json::{json, Value};
use std::{
    cell::Cell,
    collections::HashMap,
    panic::{catch_unwind, AssertUnwindSafe},
};

include!("archival/methods.rs");

const COMMIT: &str = "739081e6d9c5ed3b1411f97ac27ea663be36e29f";
const NS: &str = "ops";
const NOW: &str = "2026-02-28T12:00:00Z";
const OLD: &str = "2025-06-01T00:00:00Z";
const CACHE: &str = "web-search-cache";
const TODO: &str = "todo-item";
const SCHEDULED: &str = "scheduled-task";

thread_local! {
    static CLOCK: Cell<Option<DateTime<Utc>>> = const { Cell::new(None) };
}

fn fixture_now() -> DateTime<Utc> {
    CLOCK.get().expect("set the clock before replay")
}

fn instant(at: &str) -> DateTime<Utc> {
    DateTime::parse_from_rfc3339(at)
        .unwrap()
        .with_timezone(&Utc)
}

fn node(id: &str, tags: &[&str]) -> Record {
    Record {
        id: id.into(),
        namespace: NS.into(),
        tags: tags.iter().map(|s| s.to_string()).collect(),
        created_at: 10.0,
        last_activated: 10.0,
        ..Record::new(id.into(), Level::Working)
    }
}

fn meta(mut r: Record, fields: &[(&str, &str)]) -> Record {
    for (key, value) in fields {
        r.metadata.insert(key.to_string(), value.to_string());
    }
    r
}

fn stamped(id: &str, time: &str) -> Record {
    meta(node(id, &[CACHE]), &[("timestamp", time)])
}

fn done(id: &str, tag: &str, time: &str) -> Record {
    meta(
        node(id, &[tag]),
        &[("status", "done"), ("completed_at", time)],
    )
}

fn bits(value: f32) -> String {
    format!("{:08x}", value.to_bits())
}

fn snapshot(r: &Record, taxonomy: &TagTaxonomy) -> Value {
    let mut record =
        json!({"id": r.id, "namespace": r.namespace, "content": r.content, "tags": r.tags});
    if let Some(start) = r.valid_from {
        record["validFrom"] = json!(start);
    }
    if let Some(end) = r.valid_until {
        record["validUntil"] = json!(end);
    }
    json!({
        "row": {
            "graph": {
                "record": record, "sourceType": r.source_type, "level": r.level.value(),
                "activationCount": r.activation_count, "strength": bits(r.strength),
                "salience": bits(r.salience), "connections": [], "connectionTypes": []
            },
            "pinned": r.pinned, "supersededAt": r.superseded_at,
            "archiveProtected": guards::is_archive_protected(&r.tags, taxonomy)
        },
        "createdAt": r.created_at, "status": r.metadata.get("status"),
        "timestamp": r.metadata.get("timestamp"), "createdAtMetadata": r.metadata.get("created_at"),
        "completedAt": r.metadata.get("completed_at")
    })
}

struct Replay<'a> {
    at: &'a str,
    rules: Option<&'a [(&'a str, u32, usize)]>,
    completed: Option<&'a [(&'a str, u32)]>,
    identity: Option<&'a str>,
    issue: Option<&'a str>,
}

const DEFAULT: Replay = Replay {
    at: NOW,
    rules: None,
    completed: None,
    identity: None,
    issue: None,
};

impl Replay<'_> {
    fn run(&self, name: &str, mut rows: Vec<Record>) -> Value {
        CLOCK.set(Some(instant(self.at)));
        rows.sort_unstable_by(|a, b| a.id.cmp(&b.id));
        let mut taxonomy = TagTaxonomy::default();
        let mut config = MaintenanceConfig::default();
        let mut input = json!({"namespace": NS, "at": self.at});
        if let Some(tag) = self.identity {
            taxonomy.identity_tags = [tag.to_string()].into();
            input["identityTags"] = json!([tag]);
        }
        if let Some(rules) = self.rules {
            config.archival_rules = rules
                .iter()
                .map(|&(tag, max_age_days, keep_recent)| ArchivalRule {
                    tag: tag.into(),
                    max_age_days,
                    keep_recent,
                })
                .collect();
            input["rules"] = json!(config
                .archival_rules
                .iter()
                .map(|r| json!({
                    "tag": r.tag, "maxAgeDays": r.max_age_days, "keepRecent": r.keep_recent
                }))
                .collect::<Vec<_>>());
        }
        if let Some(rules) = self.completed {
            config.completed_archival_rules = rules
                .iter()
                .map(|&(tag, max_age_days)| CompletedArchivalRule {
                    tag: tag.into(),
                    max_age_days,
                })
                .collect();
            input["completedRules"] = json!(config
                .completed_archival_rules
                .iter()
                .map(|r| json!({
                    "tag": r.tag, "maxAgeDays": r.max_age_days
                }))
                .collect::<Vec<_>>());
        }
        input["records"] = json!(rows
            .iter()
            .map(|r| snapshot(r, &taxonomy))
            .collect::<Vec<_>>());
        let mut records: HashMap<_, _> = rows.iter().map(|r| (r.id.clone(), r.clone())).collect();
        assert_eq!(records.len(), rows.len(), "{name}: duplicate id");
        let expected = if self.issue == Some("UP-093") {
            let error = catch_unwind(AssertUnwindSafe(|| {
                archive_old_records(&mut records, &config, &taxonomy)
            }))
            .expect_err("expected upstream date overflow");
            let message = error
                .downcast_ref::<&str>()
                .copied()
                .or_else(|| error.downcast_ref::<String>().map(String::as_str))
                .unwrap();
            assert_eq!(message, "`DateTime - TimeDelta` overflowed");
            json!({"panic":message})
        } else {
            let archived = archive_old_records(&mut records, &config, &taxonomy);
            let mut removed = vec![];
            let mut retained = vec![];
            for r in &rows {
                if let Some(after) = records.get(&r.id) {
                    assert_eq!(r, after, "{name}: retained record changed");
                    retained.push(&r.id);
                } else {
                    removed.push(&r.id);
                }
            }
            assert_eq!(archived, removed.len(), "{name}");
            assert_eq!(records.len(), retained.len(), "{name}");
            json!({"archived":archived,"removedIds":removed,"retainedIds":retained})
        };
        let mut sample = json!({"name":name,"input":input,"expected":expected});
        if let Some(issue) = self.issue {
            sample["issue"] = json!(issue);
        }
        sample
    }
}

fn rules(cases: &mut Vec<Value>) {
    cases.push(DEFAULT.run("empty", vec![]));
    cases.push(DEFAULT.run(
        "default-age-tags",
        vec![
            node("old", &[CACHE]),
            stamped("fresh", NOW),
            node("case", &["Web-Search-Cache"]),
            node("plain", &[]),
            node("other", &["cache"]),
            node("small-group", &["research-finding"]),
        ],
    ));
    cases.push(
        DEFAULT.run(
            "default-action-plan-quota",
            (0..=10)
                .map(|n| node(&format!("plan-{n:02}"), &["action-plan"]))
                .collect(),
        ),
    );
    for (name, rules, completed) in [
        ("empty-rules", Some(&[][..]), Some(&[][..])),
        ("only-disable-age", Some(&[][..]), None),
        ("only-disable-completed", None, Some(&[][..])),
    ] {
        cases.push(
            Replay {
                rules,
                completed,
                ..DEFAULT
            }
            .run(name, vec![node("cache", &[CACHE]), done("todo", TODO, OLD)]),
        );
    }
    cases.push(
        Replay {
            rules: Some(&[("custom", 2, 0)]),
            ..DEFAULT
        }
        .run(
            "replace-age",
            vec![
                node("default", &[CACHE]),
                node("match", &["custom"]),
                node("case", &["Custom"]),
            ],
        ),
    );
    cases.push(
        Replay {
            completed: Some(&[("ticket", 2)]),
            ..DEFAULT
        }
        .run(
            "replace-completed",
            vec![
                done("default", TODO, OLD),
                done("match", "ticket", OLD),
                done("case", "Ticket", OLD),
            ],
        ),
    );
    let overlap = vec![
        Record {
            created_at: 20.0,
            ..node("newer", &["alpha", "beta"])
        },
        node("older", &["beta"]),
    ];
    let a = ("alpha", 1, 0);
    let b = ("beta", 1, 1);
    for (name, rules) in [
        ("age-remove-before-quota", [a, b]),
        ("age-quota-before-remove", [b, a]),
        ("age-repeated", [b, b]),
        ("age-same-tag-different-quota", [b, ("beta", 1, 0)]),
    ] {
        cases.push(
            Replay {
                rules: Some(&rules),
                ..DEFAULT
            }
            .run(name, overlap.clone()),
        );
    }
    cases.push(
        Replay {
            completed: Some(&[(TODO, 30), (SCHEDULED, 30), (TODO, 30)]),
            ..DEFAULT
        }
        .run(
            "completed-overlap",
            vec![meta(
                node("both", &[TODO, SCHEDULED]),
                &[("status", "completed"), ("completed_at", OLD)],
            )],
        ),
    );
    let both = meta(
        node("both", &[CACHE, TODO]),
        &[("status", "completed"), ("completed_at", OLD)],
    );
    cases.push(DEFAULT.run("removed-once", vec![both.clone()]));
    cases.push(
        Replay {
            rules: Some(&[(CACHE, 1, 1)]),
            ..DEFAULT
        }
        .run(
            "age-quota-before-completed",
            vec![both, node("older", &[CACHE])],
        ),
    );
    let keep = Replay {
        rules: Some(&[(CACHE, 1, 1)]),
        ..DEFAULT
    };
    for (name, first) in [
        (
            "quota-pin",
            Record {
                pinned: true,
                ..stamped("a", OLD)
            },
        ),
        (
            "quota-salient",
            Record {
                salience: 0.70,
                ..stamped("a", OLD)
            },
        ),
        (
            "quota-dead",
            Record {
                strength: 0.05_f32.next_down(),
                ..stamped("a", OLD)
            },
        ),
        ("quota-recent", stamped("a", NOW)),
    ] {
        cases.push(keep.run(name, vec![first, node("b", &[CACHE]), node("c", &[CACHE])]));
    }
    cases.push(
        Replay {
            rules: Some(&[(CACHE, 0, 12)]),
            ..DEFAULT
        }
        .run("quota-exceeds-count", vec![node("old", &[CACHE])]),
    );
    // UTF-16 code units order U+10000 before U+E000, unlike Rust String.
    cases.push(keep.run(
        "quota-utf8-tie",
        vec![stamped("\u{10000}", OLD), stamped("\u{e000}", OLD)],
    ));
    cases.push(keep.run(
        "quota-equivalent-offsets",
        vec![stamped("a", "2025-05-31T22:00:00-02:00"), stamped("z", OLD)],
    ));
    cases.push(keep.run(
        "quota-offset-reversal",
        vec![stamped("a", "2025-06-01T04:00:00+05:00"), stamped("z", OLD)],
    ));
    cases.push(keep.run(
        "quota-nanoseconds",
        vec![
            stamped("a", OLD),
            stamped("z", "2025-06-01T00:00:00.000000001Z"),
        ],
    ));
}

const LEAP: &str = "2016-12-31T23:59:60.123456789Z";
// Probed with DateTime::checked_sub_signed in the pinned chrono 0.4.45.
const MAX_DAYS: u32 = 96_485_804;
const LEAP_MAX_DAYS: u32 = 96_482_459;

fn deadlines(cases: &mut Vec<Value>) {
    for (name, at, days, before, equal, after) in [
        (
            "nanosecond-cutoff",
            "2026-02-28T12:00:00.123456789Z",
            1,
            "2026-02-27T12:00:00.123456788Z",
            "2026-02-27T12:00:00.123456789Z",
            "2026-02-27T12:00:00.123456790Z",
        ),
        (
            "offset-and-extra-digits",
            "2026-02-28T00:00:00.0000000019+01:00",
            1,
            "2026-02-26T23:00:00Z",
            "2026-02-27t00:00:00.0000000011+01:00",
            "2026-02-26 22:00:00.000000002−01:00",
        ),
        (
            "new-year",
            "2026-01-01T00:00:00Z",
            1,
            "2025-12-30T23:59:59.999999999Z",
            "2025-12-31T00:00:00Z",
            "2025-12-31T00:00:00.000000001Z",
        ),
        (
            "leap-day",
            "2024-03-01T00:00:00Z",
            1,
            "2024-02-28T23:59:59.999999999Z",
            "2024-02-29T00:00:00Z",
            "2024-02-29T00:00:00.000000001Z",
        ),
        (
            "leap-record",
            "2017-01-02T00:00:00Z",
            1,
            "2016-12-31T23:59:60.999999999Z",
            "2017-01-01T00:00:00Z",
            "2017-01-01T00:00:00.000000001Z",
        ),
        (
            "leap-now-zero",
            LEAP,
            0,
            "2016-12-31T23:59:60.123456788Z",
            LEAP,
            "2017-01-01T00:00:00Z",
        ),
        (
            "leap-now-day",
            LEAP,
            1,
            "2016-12-31T00:00:00.123456788Z",
            "2016-12-31T00:00:00.123456789Z",
            "2016-12-31T00:00:00.123456790Z",
        ),
    ] {
        cases.push(
            Replay {
                at,
                rules: Some(&[(CACHE, days, 0)]),
                ..DEFAULT
            }
            .run(
                name,
                vec![
                    stamped("before", before),
                    stamped("equal", equal),
                    stamped("after", after),
                ],
            ),
        );
    }
    cases.push(DEFAULT.run(
        "completed-cutoff",
        vec![
            done("before", TODO, "2026-01-29T11:59:59.999999999Z"),
            done("equal", TODO, "2026-01-29T12:00:00Z"),
            done("after", SCHEDULED, "2026-01-29T12:00:00.000000001Z"),
        ],
    ));
    let min = DateTime::<Utc>::MIN_UTC.timestamp() as f64;
    for (name, at, days) in [
        ("last-valid-day", NOW, MAX_DAYS),
        ("leap-last-valid-day", LEAP, LEAP_MAX_DAYS),
    ] {
        cases.push(
            Replay {
                at,
                rules: Some(&[(CACHE, days, 0)]),
                completed: Some(&[(TODO, days)]),
                ..DEFAULT
            }
            .run(
                name,
                vec![
                    Record {
                        created_at: min,
                        ..node("min", &[CACHE])
                    },
                    Record {
                        created_at: min + 43200.0,
                        ..node("noon", &[CACHE])
                    },
                    done("completed", TODO, OLD),
                ],
            ),
        );
    }
}

fn timestamps(cases: &mut Vec<Value>) {
    cases.push(DEFAULT.run(
        "timestamp-first",
        vec![
            meta(stamped("old", OLD), &[("created_at", NOW)]),
            meta(stamped("new", NOW), &[("created_at", OLD)]),
            meta(
                stamped("future", "2027-01-01T00:00:00Z"),
                &[("created_at", OLD)],
            ),
        ],
    ));
    cases.push(DEFAULT.run(
        "metadata-created-at-fallback",
        vec![
            meta(node("missing", &[CACHE]), &[("created_at", NOW)]),
            meta(stamped("bad", "not a timestamp"), &[("created_at", NOW)]),
            meta(
                stamped("rollover", "2026-02-29T00:00:00Z"),
                &[("created_at", OLD)],
            ),
            meta(
                stamped("offset", "2026-02-28T00:00:00+24:00"),
                &[("created_at", NOW)],
            ),
        ],
    ));
    let fresh = instant(NOW).timestamp() as f64;
    cases.push(DEFAULT.run(
        "canonical-fallback",
        vec![
            Record {
                created_at: fresh,
                ..node("missing", &[CACHE])
            },
            Record {
                created_at: fresh,
                ..meta(stamped("invalid", "bad"), &[("created_at", "bad")])
            },
            meta(stamped("old", "bad"), &[("created_at", "bad")]),
            Record {
                created_at: fresh,
                ..meta(node("override", &[CACHE]), &[("created_at", OLD)])
            },
        ],
    ));
    for (name, at, values) in [
        (
            "canonical-fraction",
            "1970-01-01T00:00:00.500000000Z",
            [0.5_f64.next_down(), 0.5, 0.5_f64.next_up()],
        ),
        (
            "canonical-negative",
            "1969-12-31T23:59:59.500000000Z",
            [(-0.5_f64).next_down(), -0.5, (-0.5_f64).next_up()],
        ),
        (
            "canonical-truncation",
            "1970-01-01T00:00:00.000000002Z",
            [1.9e-9, 2e-9, 2.1e-9],
        ),
        (
            "canonical-pre-epoch",
            "1970-01-01T00:00:00Z",
            [-1e-12, 0.0, 1e-12],
        ),
    ] {
        let rows = ["a", "b", "c"]
            .into_iter()
            .zip(values)
            .map(|(id, created_at)| Record {
                created_at,
                ..node(id, &[CACHE])
            })
            .collect();
        cases.push(
            Replay {
                at,
                rules: Some(&[(CACHE, 0, 0)]),
                ..DEFAULT
            }
            .run(name, rows),
        );
    }
    cases.push(DEFAULT.run(
        "completion-first",
        vec![
            meta(
                done("new", TODO, NOW),
                &[("timestamp", OLD), ("created_at", OLD)],
            ),
            meta(
                done("old", TODO, OLD),
                &[("timestamp", NOW), ("created_at", NOW)],
            ),
        ],
    ));
}

fn eligibility(cases: &mut Vec<Value>) {
    for (name, tag) in [("age", CACHE), ("completed", TODO)] {
        let make = |id: &str| {
            if tag == TODO {
                done(id, tag, OLD)
            } else {
                node(id, &[tag])
            }
        };
        let tagged = |id: &str, extra: &str| {
            let mut r = make(id);
            r.tags.push(extra.into());
            r
        };
        cases.push(DEFAULT.run(
            &format!("{name}-guards"),
            vec![
                Record {
                    pinned: true,
                    ..make("pinned")
                },
                Record {
                    level: Level::Identity,
                    ..make("identity-level")
                },
                Record {
                    level: Level::Domain,
                    ..make("domain")
                },
                Record {
                    valid_from: Some(0.0),
                    ..make("start")
                },
                Record {
                    valid_until: Some(0.0),
                    ..make("closed")
                },
                Record {
                    valid_from: Some(10.0),
                    valid_until: Some(4_000_000_000.0),
                    ..make("future")
                },
                Record {
                    superseded_at: Some(0.0),
                    ..make("history")
                },
                tagged("scar", CONSEQUENCE_REFUTE_TAG),
                tagged("protected", "contact"),
                tagged("case", "Contact"),
            ],
        ));
        cases.push(DEFAULT.run(
            &format!("{name}-salience"),
            vec![
                Record {
                    salience: 0.70_f32.next_down(),
                    ..make("below")
                },
                Record {
                    salience: 0.70,
                    ..make("at")
                },
                Record {
                    salience: 0.70_f32.next_up(),
                    ..make("above")
                },
            ],
        ));
        cases.push(DEFAULT.run(
            &format!("{name}-strength"),
            vec![
                Record {
                    strength: 0.05_f32.next_down(),
                    ..make("below")
                },
                Record {
                    strength: 0.05,
                    ..make("at")
                },
                Record {
                    strength: 0.05_f32.next_up(),
                    ..make("above")
                },
            ],
        ));
    }
    cases.push(
        DEFAULT.run(
            "exact-status",
            ["completed", "done", "cancelled", "archived"]
                .into_iter()
                .map(|s| meta(done(s, TODO, OLD), &[("status", s)]))
                .collect(),
        ),
    );
    cases.push(DEFAULT.run(
        "other-status",
        vec![
            meta(node("missing", &[TODO]), &[("completed_at", OLD)]),
            meta(done("capital", TODO, OLD), &[("status", "Completed")]),
            meta(done("space", TODO, OLD), &[("status", "done ")]),
            meta(done("spelling", TODO, OLD), &[("status", "canceled")]),
            meta(done("open", SCHEDULED, OLD), &[("status", "pending")]),
        ],
    ));
}

fn observations() -> Vec<Value> {
    let mut rows = vec![];
    let missing = Replay {
        issue: Some("UP-092"),
        ..DEFAULT
    };
    for (name, tag, status, fields) in [
        (
            "missing-completed-at",
            TODO,
            "completed",
            &[("timestamp", OLD)][..],
        ),
        (
            "invalid-completed-at",
            TODO,
            "completed",
            &[("completed_at", "invalid"), ("timestamp", OLD)],
        ),
        ("fallback-created-at", TODO, "done", &[("created_at", OLD)]),
        ("fallback-canonical", TODO, "completed", &[]),
        ("scheduled-done", SCHEDULED, "done", &[("timestamp", OLD)]),
    ] {
        rows.push(missing.run(
            name,
            vec![meta(
                meta(node("task", &[tag]), &[("status", status)]),
                fields,
            )],
        ));
    }
    for (name, identity) in [("profile", None), ("custom", Some("anchor"))] {
        let replay = Replay {
            issue: Some("UP-088"),
            identity,
            ..DEFAULT
        };
        let tag = identity.unwrap_or("user-profile");
        rows.push(replay.run(&format!("{name}-age"), vec![node("anchor", &[CACHE, tag])]));
        rows.push(replay.run(
            &format!("{name}-completed"),
            vec![meta(
                node("anchor", &[TODO, tag]),
                &[("status", "completed"), ("completed_at", OLD)],
            )],
        ));
    }
    for (name, at, days) in [
        ("u32", NOW, u32::MAX),
        ("first-invalid", NOW, MAX_DAYS + 1),
        ("leap-first-invalid", LEAP, LEAP_MAX_DAYS + 1),
    ] {
        let overflow = Replay {
            issue: Some("UP-093"),
            at,
            ..DEFAULT
        };
        rows.push(
            Replay {
                rules: Some(&[(CACHE, days, 0)]),
                ..overflow
            }
            .run(&format!("{name}-age"), vec![node("old", &[CACHE])]),
        );
        rows.push(
            Replay {
                completed: Some(&[(TODO, days)]),
                ..overflow
            }
            .run(&format!("{name}-completed"), vec![done("old", TODO, OLD)]),
        );
    }
    rows
}

fn main() {
    let mut cases = vec![];
    rules(&mut cases);
    deadlines(&mut cases);
    timestamps(&mut cases);
    eligibility(&mut cases);
    println!(
        "{}",
        json!({
            "schemaVersion":1,"upstreamCommit":COMMIT,
            "sourceAnchor":"src/background_brain.rs:L1164-L1260",
            "cases":cases,"observations":observations()
        })
    );
}
