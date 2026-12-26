// Replay in an archived upstream crate with the fixed record clock (see README.md).
pub mod insight_common;

use aura::{
    insights::{
        detect_all, detect_decision_conflicts, detect_knowledge_gaps, detect_phase0, detect_phase1,
        detect_phase2, detect_preference_patterns, detect_serendipity, detect_trending, Insight,
    },
    Level, Record,
};
use insight_common::{init, input, project, row, AT};
use serde_json::{json, Value};
use std::collections::HashMap;

const DAY: f64 = 86_400.0;
const FLOOR: f32 = 0.05;
const BMP: &str = "\u{e000}";
const ASTRAL: &str = "🌌";
type Records = HashMap<String, Record>;

// The endpoint order is embedded in prose and in evidence. Only accept an
// actual emission in canonical order. A one-way edge keeps its real source.
fn ordered(records: &Records, mut reports: Vec<Insight>) -> Option<Vec<Value>> {
    for report in &mut reports {
        let ids = &mut report.record_ids;
        match report.insight_type.as_str() {
            "serendipity" => {
                if ids[0] > ids[1] && records[&ids[1]].connections.contains_key(&ids[0]) {
                    return None;
                }
            }
            "decision_conflict" => {
                if ids[0] > ids[1] {
                    return None;
                }
            }
            "knowledge_gap" => {
                if report.evidence["cluster_a_tag"] > report.evidence["cluster_b_tag"] {
                    return None;
                }
            }
            "trending" => {
                // Preserve the upstream rank. Stabilize only ties.
                for tied in ids.chunk_by_mut(|a, b| {
                    records[a].activation_velocity == records[b].activation_velocity
                }) {
                    tied.sort();
                }
            }
            "causal_chain" => {}
            _ => ids.sort(),
        }
    }
    // Never reorder the detectors themselves, even for detect_all.
    for group in reports.chunk_by_mut(|a, b| a.insight_type == b.insight_type) {
        group.sort_by(|a, b| {
            a.evidence
                .get("tag")
                .cmp(&b.evidence.get("tag"))
                .then_with(|| a.evidence.get("domain").cmp(&b.evidence.get("domain")))
                .then_with(|| a.record_ids.cmp(&b.record_ids))
        });
    }
    Some(reports.into_iter().map(project).collect())
}

// src/insights.rs:L50-L89. Each sample has at most one reversible pair.
// Rebuild the map instead of rewriting text, weights, tags, or endpoint IDs.
fn capture(name: &str, rows: &[Record], aggregate: bool) -> Value {
    for _ in 0..256 {
        let records: Records = rows.iter().map(|r| (r.id.clone(), r.clone())).collect();
        assert_eq!(records.len(), rows.len());
        let reports = if aggregate {
            detect_all(&records)
        } else {
            detect_phase2(&records)
        };
        let Some(expected) = ordered(&records, reports) else {
            continue;
        };
        let parts = if aggregate {
            vec![
                detect_phase0(&records),
                detect_phase1(&records),
                detect_phase2(&records),
            ]
        } else {
            vec![
                detect_serendipity(&records),
                detect_trending(&records),
                detect_knowledge_gaps(&records),
                detect_preference_patterns(&records),
                detect_decision_conflicts(&records),
            ]
        };
        let Some(check) = ordered(&records, parts.concat()) else {
            continue;
        };
        assert_eq!(expected, check, "{name}");
        return json!({"name":name,"input":input(rows),"expected":expected});
    }
    panic!("no canonical output for {name}");
}

fn sample(name: &str, rows: &[Record]) -> Value {
    capture(name, rows, false)
}

fn tagged(id: &str, kind: &str, tags: &[&str]) -> Record {
    Record {
        tags: tags.iter().map(|tag| tag.to_string()).collect(),
        semantic_type: kind.into(),
        ..row(id)
    }
}

fn important(id: &str, tags: &[&str]) -> Record {
    Record {
        strength: 0.875,
        ..tagged(id, "event", tags)
    }
}

fn pair(a: &[&str], b: &[&str], weight: f32, kind: &str) -> [Record; 2] {
    let mut source = important("a", a);
    source.add_typed_connection("b", weight, kind);
    [source, important("b", b)]
}

fn link(a: &mut Record, b: &mut Record, weight: f32) {
    a.add_typed_connection(&b.id, weight, "coactivation");
    b.add_typed_connection(&a.id, weight, "coactivation");
}

fn serendipity(cases: &mut Vec<Value>) {
    for (name, weight, kind) in [
        ("weight-below", 0.6_f32.next_down(), "associative"),
        ("weight-at", 0.6, "associative"),
        ("weight-above", 0.6_f32.next_up(), "associative"),
        ("causal-excluded", 1.0, "causal"),
    ] {
        cases.push(sample(name, &pair(&["art"], &["science"], weight, kind)));
    }

    let mut from = important(ASTRAL, &["source", "other"]);
    from.add_typed_connection(BMP, 0.625, "reflective");
    let mut to = important(BMP, &["target"]);
    to.salience = 0.75;
    cases.push(sample(
        "reflective-one-way-larger-source",
        &[from.clone(), to.clone()],
    ));
    link(&mut from, &mut to, 0.875);
    cases.push(sample("coactivation-symmetric-utf8", &[from, to]));

    for (name, a, b) in [
        ("untagged-both", &[][..], &[][..]),
        ("untagged-one", &[], &["art"]),
        (
            "cross-overlap-below",
            &["z", "a", "b"],
            &["z", "c", "d", "e"],
        ),
        ("cross-overlap-at", &["z", "a", "b"], &["z", "c", "d"]),
        ("cross-overlap-above", &["z", "a", "b"], &["z", "c"]),
    ] {
        cases.push(sample(name, &pair(a, b, 0.75, "associative")));
    }
    let mut rows = pair(&["art"], &["Art"], 0.75, "associative");
    rows[0].content = ASTRAL.repeat(40);
    rows[1].content = format!("{}🌱尾", "字".repeat(39));
    cases.push(sample("cross-scalar-limit-40-and-41", &rows));
}

// Confirm the *computed* f32 at each endpoint using src/record.rs:L266-L280.
// Only the source has an outgoing edge. The target at 0.5 with five visits
// rounds just below the threshold despite the apparent decimal equality.
fn eligibility(cases: &mut Vec<Value>) {
    for (side, label) in [(0, "source"), (1, "target")] {
        for (name, source, target, visits, score) in [
            ("below", 0.49_f32.next_down(), 0.5, 5, 0.3_f32.next_down()),
            ("at", 0.49, 0.59375, 0, 0.3),
            (
                "above",
                0.49_f32.next_up(),
                0.5_f32.next_up(),
                5,
                0.3_f32.next_up(),
            ),
        ] {
            let mut rows = pair(&["x"], &["y"], 0.6, "associative");
            let r = &mut rows[side];
            if side == 0 {
                r.strength = source;
                r.activation_count = 5;
            } else {
                r.strength = target;
                r.activation_count = visits;
            }
            assert_eq!(r.importance(), score);
            cases.push(sample(&format!("{label}-importance-{name}"), &rows));
        }
        for (name, strength) in [("below", FLOOR.next_down()), ("at", FLOOR)] {
            let mut rows = pair(&["x"], &["y"], 0.6, "associative");
            let r = &mut rows[side];
            r.strength = strength;
            r.level = Level::Identity;
            r.salience = 0.5;
            assert!(r.importance() > 0.3);
            cases.push(sample(&format!("{label}-alive-{name}"), &rows));
        }
    }

    let mut hub = Record {
        level: Level::Identity,
        strength: 1.0,
        salience: 1.0,
        activation_count: 21,
        ..important("hub", &["art"])
    };
    let mut rows = vec![important("peer", &["science"])];
    hub.add_typed_connection("peer", 1.0, "reflective");
    for i in 0..50 {
        let leaf = row(&format!("leaf-{i}"));
        hub.add_typed_connection(&leaf.id, 0.125, "associative");
        rows.push(leaf);
    }
    assert!(hub.importance() > 1.0);
    rows.push(hub);
    cases.push(sample("importance-above-one", &rows));
}

fn trend(id: &str, velocity: f32) -> Record {
    Record {
        activation_velocity: velocity,
        ..row(id)
    }
}

fn trending(cases: &mut Vec<Value>) {
    let cutoff = AT - 3.0 * DAY;
    for (name, velocity, at) in [
        ("velocity-below", 2.0_f32.next_down(), AT),
        ("velocity-at", 2.0, AT),
        ("velocity-above", 2.0_f32.next_up(), AT),
        ("recent-before-three-days", 2.0, cutoff.next_up()),
        ("recent-three-days", 2.0, cutoff),
        ("recent-after-three-days", 2.0, cutoff.next_down()),
        ("velocity-round-half-even-down", 2.25, AT),
        ("velocity-round-half-even-up", 2.75, AT),
        ("velocity-max", f32::MAX, AT),
    ] {
        cases.push(sample(
            name,
            &[Record {
                last_activated: at,
                ..trend("a", velocity)
            }],
        ));
    }
    cases.push(sample(
        "trend-live-ties-utf8",
        &[
            trend("a", 2.0),
            trend(ASTRAL, 3.0),
            trend(BMP, 3.0),
            Record {
                strength: FLOOR,
                ..trend("z", 3.0_f32.next_up())
            },
            Record {
                strength: FLOOR.next_down(),
                ..trend("dead", 4.0)
            },
        ],
    ));
}

fn clusters() -> Vec<Record> {
    ["a", "b", "c", "d", "e", "f"]
        .into_iter()
        .map(|id| tagged(id, "event", &[if id < "d" { ASTRAL } else { BMP }]))
        .collect()
}

fn gaps(cases: &mut Vec<Value>) {
    let mut rows = clusters();
    cases.push(sample("gap-two-members", &rows[..5]));
    cases.push(sample("gap-no-bridge", &rows));
    rows.push(tagged("g", "event", &[ASTRAL]));
    cases.push(sample("gap-unequal-sizes", &rows));
    rows[6].tags.push(BMP.into());
    cases.push(sample("gap-one-shared-member", &rows));

    let mut rows = clusters();
    rows[0].strength = FLOOR.next_down();
    cases.push(sample("gap-dead-member", &rows));
    rows[0].strength = FLOOR;
    let (a, b) = rows.split_at_mut(3);
    link(&mut a[0], &mut b[0], 0.125);
    cases.push(sample("gap-one-symmetric-bridge", &rows));
    let (a, b) = rows.split_at_mut(3);
    link(&mut a[0], &mut b[1], 0.25);
    cases.push(sample("gap-two-symmetric-bridges", &rows));
}

fn preference(id: &str, tags: &[&str]) -> Record {
    tagged(id, "preference", tags)
}

fn preferences(cases: &mut Vec<Value>) {
    cases.extend([
        sample(
            "preference-exact-semantic-type",
            &[preference("a", &["x"]), tagged("b", "Preference", &["x"])],
        ),
        sample(
            "preference-default-general",
            &[preference("a", &[]), preference("b", &["general"])],
        ),
        sample(
            "preference-first-tag",
            &[preference("a", &["x", "a"]), preference("b", &["x", "b"])],
        ),
        sample(
            "preference-secondary-shared",
            &[preference("a", &["x", "z"]), preference("b", &["y", "z"])],
        ),
        sample(
            "preference-live-domains-utf8",
            &[
                preference(ASTRAL, &[BMP]),
                preference(BMP, &[BMP]),
                preference("a", &[ASTRAL]),
                preference("b", &[ASTRAL]),
                Record {
                    strength: FLOOR,
                    ..preference("c", &[BMP])
                },
                Record {
                    strength: FLOOR.next_down(),
                    ..preference("dead", &[ASTRAL])
                },
            ],
        ),
    ]);
}

fn decision(id: &str, tags: &[&str]) -> Record {
    tagged(id, "decision", tags)
}

fn decisions(cases: &mut Vec<Value>) {
    let a = decision("a", &["z", "a", "m", "1", "2", "3"]);
    for (name, b) in [
        (
            "decision-overlap-below",
            &["m", "a", "z", "4", "5", "6", "7", "8"][..],
        ),
        ("decision-overlap-at", &["m", "a", "z", "4", "5", "6", "7"]),
        ("decision-overlap-above", &["m", "a", "z", "4", "5", "6"]),
    ] {
        cases.push(sample(name, &[decision("b", b), a.clone()]));
    }
    let b = decision("b", &["x"]);
    cases.extend([
        sample(
            "decision-exact-semantic-type",
            &[tagged("a", "Decision", &["x"]), b.clone()],
        ),
        sample(
            "decision-dead",
            &[
                Record {
                    strength: FLOOR.next_down(),
                    ..decision("a", &["x"])
                },
                b.clone(),
            ],
        ),
        sample("decision-untagged-one", &[decision("a", &[]), b]),
        sample(
            "decision-untagged-both",
            &[decision("a", &[]), decision("b", &[])],
        ),
        sample(
            "decision-scalar-limit-50-and-51",
            &[
                Record {
                    strength: FLOOR,
                    content: format!("{}🌱尾", "字".repeat(49)),
                    ..decision(ASTRAL, &["a", "z"])
                },
                Record {
                    strength: 0.625,
                    content: ASTRAL.repeat(50),
                    ..decision(BMP, &["z", "a"])
                },
            ],
        ),
    ]);
}

// src/insights.rs:L51-L57. Run the aggregate API on unprojected Records.
fn aggregate() -> Vec<Value> {
    let mut all = vec![capture("empty", &[], true)];
    let risk = Record {
        strength: FLOOR,
        last_activated: AT - 14.0 * DAY,
        caused_by_id: Some("z".into()),
        ..tagged("a", "contradiction", &["project"])
    };
    let promote = Record {
        strength: 0.7,
        activation_velocity: 2.25,
        activation_count: 5,
        ..tagged("z", "event", &["project"])
    };
    let identity = Record {
        level: Level::Identity,
        caused_by_id: Some("a".into()),
        ..tagged("m", "event", &["project"])
    };
    all.push(capture(
        "health-relationships-trending",
        &[risk, identity, promote],
        true,
    ));

    let mut left = important("a", &["art"]);
    let mut right = important("b", &["science"]);
    left.activation_count = 5;
    right.activation_velocity = 2.75;
    link(&mut left, &mut right, 0.625);
    all.push(capture(
        "promotion-momentum-cross-trending",
        &[right, left],
        true,
    ));

    let mut rows = clusters();
    rows[0].semantic_type = "preference".into();
    rows[1].semantic_type = "preference".into();
    rows[4].activation_velocity = 2.0;
    rows[5].strength = 0.1;
    all.push(capture("risk-clusters-gap-preference", &rows, true));

    all.push(capture(
        "hot-preference-decision",
        &[
            decision("z", &["runtime", "tool"]),
            preference("p", &[]),
            Record {
                activation_count: 3,
                ..decision("a", &["tool", "runtime"])
            },
            preference("q", &["general"]),
        ],
        true,
    ));
    all
}

fn main() {
    init();
    let mut cases = vec![sample("empty", &[]), sample("isolated", &[row("a")])];
    serendipity(&mut cases);
    eligibility(&mut cases);
    trending(&mut cases);
    gaps(&mut cases);
    preferences(&mut cases);
    decisions(&mut cases);
    let mut rows = clusters();
    rows[0].semantic_type = "preference".into();
    rows[1].semantic_type = "preference".into();
    rows[2].activation_velocity = 2.0;
    let mut source = important("source", &["art"]);
    source.add_typed_connection("target", 0.625, "associative");
    rows.extend([source, important("target", &["science"])]);
    cases.push(sample("cross-detector-order", &rows));

    println!(
        "{}",
        json!({
            "schemaVersion":1,
            "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/insights.rs:L81-L89",
            "cases":cases,"all":aggregate(),
        })
    );
}
