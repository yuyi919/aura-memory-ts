// Append lifecycle/replay.rs to src/lib.rs in an archive of COMMIT, then run this
// example with --frozen --locked --no-default-features. Each case owns its journal.
use aura::{
    background_brain::{fix_memory_levels, MaintenanceConfig},
    cognitive_store::CognitiveStore,
    consequence::{
        CONSEQUENCE_INCONCLUSIVE_TAG as DEBT, CONSEQUENCE_REFUTE_TAG as REFUTE,
        CONSEQUENCE_SUPPORT_TAG as SUPPORT,
    },
    guards, run_fixture_lifecycle,
    trust::TagTaxonomy,
    Level::{self, Decisions, Domain, Identity, Working},
    Record,
};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::panic::{catch_unwind, AssertUnwindSafe};

const COMMIT: &str = "739081e6d9c5ed3b1411f97ac27ea663be36e29f";
const NS: &str = "ops";
type Records = HashMap<String, Record>;

fn bits(n: f32) -> String {
    format!("{:08x}", n.to_bits())
}

fn ordered<T>(map: &HashMap<String, T>, project: impl Fn(&str, &T) -> Value) -> Vec<Value> {
    let mut keys: Vec<_> = map.keys().collect();
    keys.sort_unstable();
    keys.into_iter().map(|id| project(id, &map[id])).collect()
}

fn snapshot(records: &Records, taxonomy: &TagTaxonomy) -> Vec<Value> {
    ordered(records, |_, r| {
        let mut record = json!({
            "namespace": r.namespace, "id": r.id, "content": r.content, "tags": r.tags
        });
        if let Some(start) = r.valid_from {
            record["validFrom"] = json!(start);
        }
        if let Some(end) = r.valid_until {
            record["validUntil"] = json!(end);
        }
        let mut graph = json!({
            "record": record, "sourceType": r.source_type, "level": r.level.value(),
            "activationCount": r.activation_count, "strength": bits(r.strength),
            "connections": ordered(&r.connections, |id, w| json!({"id": id, "weight": bits(*w)})),
            "connectionTypes": ordered(&r.connection_types, |id, kind| json!({"id": id, "kind": kind}))
        });
        if let Some(id) = &r.caused_by_id {
            graph["causedById"] = json!(id);
        }
        json!({
            "row": {
                "graph": graph, "pinned": r.pinned, "supersededAt": r.superseded_at,
                "archiveProtected": guards::is_archive_protected(&r.tags, taxonomy)
            },
            "semanticType": r.semantic_type, "confidence": bits(r.confidence),
            "supportMass": r.support_mass, "conflictMass": r.conflict_mass,
            "volatility": bits(r.volatility)
        })
    })
}

#[derive(Clone, Copy)]
struct Step {
    cycle: u64,
    interval: u64,
    decay: bool,
    reflect: bool,
}

const BOTH: Step = Step {
    cycle: 1,
    interval: 10,
    decay: true,
    reflect: true,
};
const FIX: Step = Step { cycle: 10, ..BOTH };
const REFLECT: Step = Step {
    decay: false,
    ..BOTH
};
const DECAY: Step = Step {
    reflect: false,
    ..BOTH
};
const NEITHER: Step = Step {
    decay: false,
    ..DECAY
};

impl Step {
    fn input(&self) -> Value {
        json!({
            "cycle": self.cycle.to_string(), "levelFixInterval": self.interval.to_string(),
            "decayEnabled": self.decay, "reflectEnabled": self.reflect
        })
    }

    fn run(self, records: &mut Records, taxonomy: &TagTaxonomy, store: &CognitiveStore) -> Value {
        let config = MaintenanceConfig {
            level_fix_interval: self.interval,
            decay_enabled: self.decay,
            reflect_enabled: self.reflect,
            insights_enabled: false,
            ..Default::default()
        };
        if self.interval == 0 {
            // UP-090: allow only the deliberately invalid step to unwind.
            let error = catch_unwind(AssertUnwindSafe(|| {
                run_fixture_lifecycle(records, &config, taxonomy, store, self.cycle)
            }))
            .expect_err("expected the upstream zero-interval panic");
            let message = error
                .downcast_ref::<&str>()
                .copied()
                .or_else(|| error.downcast_ref::<String>().map(String::as_str))
                .unwrap();
            assert!(message.contains("remainder with a divisor of zero"));
            return json!({"panic": message});
        }

        let mut before = records.clone();
        let mut result = run_fixture_lifecycle(records, &config, taxonomy, store, self.cycle);
        assert_eq!(result["totalRecords"], before.len());
        let mut removed: Vec<_> = before
            .keys()
            .filter(|id| !records.contains_key(*id))
            .collect();
        removed.sort_unstable();
        assert_eq!(result["removedIds"], json!(removed));

        // src/maintenance_service.rs:L91-L95 discards these stats. Call the
        // original helper separately, on the pre-cycle copy only.
        result["levelFix"] = if self.cycle.is_multiple_of(self.interval) {
            let counts = fix_memory_levels(&mut before, taxonomy);
            json!({
                "totalIdentity": counts["total_identity"],
                "downgraded": counts["downgraded"], "kept": counts["kept"]
            })
        } else {
            Value::Null
        };
        result["records"] = json!(snapshot(records, taxonomy));
        result
    }
}

fn strings(tags: &[&str]) -> Vec<String> {
    tags.iter().map(|s| s.to_string()).collect()
}

fn replay(
    name: &str,
    rows: Vec<Record>,
    steps: &[Step],
    identity: Option<&[&str]>,
    non_identity: Option<&[&str]>,
) -> Value {
    let mut taxonomy = TagTaxonomy::default();
    let mut input =
        json!({"namespace": NS, "steps": steps.iter().map(Step::input).collect::<Vec<_>>()});
    if let Some(tags) = identity {
        taxonomy.identity_tags = strings(tags).into_iter().collect();
        input["identityTags"] = json!(tags);
    }
    if let Some(tags) = non_identity {
        taxonomy.non_identity_tags = strings(tags).into_iter().collect();
        input["nonIdentityTags"] = json!(tags);
    }

    let dir = tempfile::tempdir().unwrap();
    let store = CognitiveStore::new(dir.path()).unwrap();
    store.append_atomic_upserts(&rows).unwrap();
    let mut records = Records::new();
    for row in rows {
        assert!(records.insert(row.id.clone(), row).is_none());
    }
    assert_eq!(store.load_all().unwrap(), records, "{name} input");
    input["records"] = json!(snapshot(&records, &taxonomy));
    let mut expected = vec![];
    for step in steps {
        expected.push(step.run(&mut records, &taxonomy, &store));
        let persisted = store.load_all().unwrap();
        assert_eq!(persisted, records, "{name} cycle {}", step.cycle);
        assert_eq!(
            snapshot(&persisted, &taxonomy),
            snapshot(&records, &taxonomy)
        );
    }
    json!({"name":name, "input":input, "expected":expected})
}

fn case(name: &str, rows: Vec<Record>, steps: &[Step]) -> Value {
    replay(name, rows, steps, None, None)
}

fn node(id: &str, level: Level, activations: u32, strength: f32, tags: &[&str]) -> Record {
    Record {
        id: id.into(),
        namespace: NS.into(),
        tags: strings(tags),
        activation_count: activations,
        strength,
        created_at: 10.0,
        last_activated: 10.0,
        ..Record::new(id.into(), level)
    }
}

fn classification(cases: &mut Vec<Value>) {
    let weak = node("weak", Identity, 0, 0.06, &[]);
    cases.push(case("fix-before-decay", vec![weak.clone()], &[BOTH, FIX]));
    cases.push(case(
        "fix-before-reflect-archive",
        vec![node("low", Identity, 1, 0.01, &[])],
        &[Step {
            cycle: 10,
            ..REFLECT
        }],
    ));
    for (name, cycle, interval) in [
        ("max-cycle-divisible", u64::MAX, 3),
        ("max-interval-match", u64::MAX, u64::MAX),
        ("max-interval-miss", u64::MAX - 1, u64::MAX),
        ("unsafe-odd-divisible", 9_007_199_254_740_993, 3),
        (
            "unsafe-interval-miss",
            9_007_199_254_740_992,
            9_007_199_254_740_993,
        ),
    ] {
        cases.push(case(
            name,
            vec![weak.clone()],
            &[Step {
                cycle,
                interval,
                ..NEITHER
            }],
        ));
    }

    cases.push(case(
        "tag-priority",
        vec![
            Record {
                pinned: true,
                ..node("pin", Identity, 0, 0.01, &["cache"])
            },
            node("both", Identity, 0, 0.01, &["reflection", "user-profile"]),
            node("identity", Identity, 0, 0.01, &["identity"]),
            node("transient", Identity, 20, 1.0, &["session-summary"]),
            node("exact-case", Identity, 0, 0.01, &["User-Profile"]),
        ],
        &[FIX],
    ));
    cases.push(case(
        "earned-boundaries",
        vec![
            node("infrequent", Identity, 19, 1.0, &[]),
            node("below", Identity, 20, 0.9_f32.next_down(), &[]),
            node("at", Identity, 20, 0.9, &[]),
            node("above", Identity, 21, 0.9_f32.next_up(), &[]),
        ],
        &[FIX],
    ));
    cases.push(replay(
        "custom-tag-priority",
        vec![
            node("both", Identity, 1, 0.01, &["transient", "anchor"]),
            node("custom", Identity, 20, 1.0, &["transient"]),
            node("old-identity", Identity, 0, 0.4, &["user-profile"]),
            node("old-cache", Identity, 20, 1.0, &["cache"]),
        ],
        &[Step {
            cycle: 10,
            ..NEITHER
        }],
        Some(&["anchor"]),
        Some(&["transient"]),
    ));
    cases.push(replay(
        "empty-tag-overrides",
        vec![
            node("weak", Identity, 0, 0.8, &["user-profile"]),
            node("earned", Identity, 20, 0.9, &["cache"]),
        ],
        &[Step {
            cycle: 10,
            ..NEITHER
        }],
        Some(&[]),
        Some(&[]),
    ));
}

fn promotion(cases: &mut Vec<Value>) {
    cases.push(case(
        "base-threshold",
        vec![
            node("infrequent", Working, 4, 1.0, &[]),
            node("below", Decisions, 5, 0.7_f32.next_down(), &[]),
            node("at", Working, 5, 0.7, &[]),
            node("above", Decisions, 5, 0.7_f32.next_up(), &[]),
        ],
        &[REFLECT],
    ));
    cases.push(case(
        "identity-threshold",
        vec![
            node("infrequent", Domain, 19, 1.0, &[]),
            node("below", Domain, 20, 0.9_f32.next_down(), &[]),
            node("at", Domain, 20, 0.9, &[]),
            node("above", Domain, u32::MAX, 0.9_f32.next_up(), &[]),
            node("top", Identity, 20, 1.0, &[]),
        ],
        &[REFLECT],
    ));
    cases.push(case(
        "one-level-per-cycle",
        vec![node("frequent", Working, 20, 1.0, &[SUPPORT])],
        &[
            BOTH,
            Step { cycle: 2, ..BOTH },
            Step { cycle: 3, ..BOTH },
            FIX,
        ],
    ));
    cases.push(case(
        "decay-before-promotion",
        vec![
            node("candidate", Decisions, 5, 0.8, &[]),
            node("debt", Decisions, 5, 0.8, &[DEBT]),
            node("durable", Domain, 20, 1.0, &[]),
            node("confirmed", Domain, 20, 1.0, &[SUPPORT]),
            Record {
                pinned: true,
                ..node("pinned", Decisions, 5, 0.7, &[])
            },
        ],
        &[BOTH],
    ));
    for (name, level, activations, strength) in [
        ("contradiction-working", Working, 5, 0.7),
        ("contradiction-decisions", Decisions, 5, 0.7),
        ("contradiction-domain", Domain, 5, 0.7),
        ("contradiction-identity", Identity, 20, 1.0),
        ("routine-activation", Decisions, 4, 1.0),
        ("routine-strength", Domain, 20, 0.7_f32.next_down()),
    ] {
        let mut r = node("explicit", level, activations, strength, &[]);
        r.semantic_type = "contradiction".into();
        r.volatility = 1.0;
        cases.push(case(name, vec![r], &[REFLECT]));
    }
    // A falling support count lands on three consecutive f32 outputs around
    // the durable promotion limit (probed with Record::update_epistemic_signals).
    for (name, volatility) in [
        ("volatility-below", 0.2_f32.next_down()),
        ("volatility-at", 0.2),
        ("volatility-above", 0.2_f32.next_up()),
    ] {
        let mut r = node("edge", Decisions, 5, 0.7, &[]);
        r.support_mass = 1;
        r.volatility = volatility;
        cases.push(case(name, vec![r], &[REFLECT]));
    }
    cases.push(case(
        "volatility-before-identity-threshold",
        vec![Record {
            volatility: 1.0,
            ..node("volatile", Domain, 5, 0.7, &[])
        }],
        &[REFLECT],
    ));
    cases.push(case(
        "conflict-clears-then-volatility-falls",
        vec![Record {
            conflict_mass: 1,
            ..node("resolved", Decisions, 20, 1.0, &[])
        }],
        &[
            REFLECT,
            Step {
                cycle: 2,
                ..REFLECT
            },
            Step {
                cycle: 3,
                ..REFLECT
            },
        ],
    ));
}

fn conflicts(weight: f32) -> Vec<Record> {
    let mut a = node("a", Decisions, 5, 1.0, &[]);
    let mut b = node("b", Domain, 20, 1.0, &[SUPPORT]);
    a.add_typed_connection("b", weight, "conflict");
    b.add_typed_connection("a", weight, "contradicts");
    vec![a, b]
}

fn evidence(cases: &mut Vec<Value>) {
    for (name, step) in [
        ("signals-only", NEITHER),
        ("signals-after-decay", DECAY),
        ("signals-before-reflect", REFLECT),
        ("signals-between-phases", BOTH),
    ] {
        cases.push(case(name, conflicts(0.8), &[step]));
    }
    cases.push(case(
        "weak-conflict-pruned",
        conflicts(0.05_f32.next_down()),
        &[BOTH],
    ));
    cases.push(case(
        "weak-conflict-no-decay",
        conflicts(0.05_f32.next_down()),
        &[REFLECT],
    ));
    cases.push(case(
        "edge-floor-before-scaling",
        conflicts(0.05),
        &[BOTH, Step { cycle: 2, ..BOTH }],
    ));
    cases.push(case(
        "working-conflict-graduation",
        vec![
            node("junior", Working, 5, 1.0, &["topic"]),
            node("senior", Identity, 20, 1.0, &["topic"]),
        ],
        &[
            REFLECT,
            Step {
                cycle: 2,
                ..REFLECT
            },
        ],
    ));
    cases.push(case(
        "fix-changes-level-evidence",
        vec![
            node("junior", Working, 5, 1.0, &["topic"]),
            node("senior", Identity, 1, 1.0, &["topic"]),
        ],
        &[FIX],
    ));
    cases.push(case(
        "shared-contradiction",
        vec![
            node("claim", Decisions, 5, 1.0, &["ops", "safe"]),
            Record {
                semantic_type: "contradiction".into(),
                ..node("denial", Working, 4, 1.0, &["safe", "ops"])
            },
        ],
        &[BOTH],
    ));
    let mut pair = conflicts(0.8);
    pair[1].strength = 0.05;
    cases.push(case("archived-conflict-before-refresh", pair, &[BOTH]));
}

fn archival(cases: &mut Vec<Value>) {
    let mut closed = node("closed", Working, 0, 0.01, &[]);
    closed.set_validity(None, Some(0.0)).unwrap();
    let mut future = node("future", Working, 0, 0.01, &[DEBT]);
    future
        .set_validity(Some(10.0), Some(4_000_000_000.0))
        .unwrap();
    let mut start = node("start", Working, 0, 0.01, &[]);
    start.set_validity(Some(0.0), None).unwrap();
    let guards = vec![
        node("dead", Working, 0, 0.01, &[]),
        closed,
        future,
        start,
        Record {
            superseded_at: Some(0.0),
            ..node("history", Working, 0, 0.01, &[SUPPORT])
        },
        Record {
            pinned: true,
            ..node("pinned", Working, 0, 0.01, &[])
        },
        node("identity", Identity, 0, 0.01, &[]),
        node("scar", Decisions, 0, 0.01, &[DEBT, SUPPORT, REFUTE]),
        node("protected", Domain, 0, 0.01, &["contact"]),
        node("case", Domain, 0, 0.01, &["Contact"]),
    ];
    cases.push(case("protected-decay", guards.clone(), &[BOTH]));
    cases.push(case(
        "protected-reflect",
        guards,
        &[
            NEITHER,
            Step {
                cycle: 2,
                ..REFLECT
            },
        ],
    ));
    cases.push(case(
        "alive-floor",
        vec![
            node("below", Working, 0, 0.05_f32.next_down(), &[]),
            node("at", Working, 0, 0.05, &[]),
            node("above", Working, 0, 0.05_f32.next_up(), &[]),
        ],
        &[REFLECT],
    ));

    // UTF-16 code units put U+10000 before U+E000. Exercise all four ID lists.
    let mut hub = node("图", Decisions, 5, 1.0, &[]);
    hub.add_typed_connection("\u{10000}", 0.7, "causal");
    hub.add_typed_connection("\u{e000}", 0.8, "associative");
    cases.push(case(
        "utf8-order",
        vec![
            hub,
            node("\u{10000}", Working, 0, 0.0625, &[]),
            node("\u{e000}", Working, 0, 0.0625, &[]),
        ],
        &[BOTH, Step { cycle: 2, ..BOTH }],
    ));
}

fn observe(issue: &str, mut sample: Value) -> Value {
    sample["issue"] = json!(issue);
    sample
}

fn observations() -> Vec<Value> {
    let mut rows = vec![];
    for (name, tag, level, strength, step) in [
        ("profile-decay-archive", "user-profile", Working, 0.06, BOTH),
        ("identity-tag-decay", "identity", Domain, 0.06, BOTH),
        (
            "profile-reflect-archive",
            "user-profile",
            Working,
            0.01,
            REFLECT,
        ),
    ] {
        rows.push(observe(
            "UP-088",
            case(
                name,
                vec![node("anchor", level, 0, strength, &[tag])],
                &[step],
            ),
        ));
    }
    rows.push(observe(
        "UP-088",
        replay(
            "custom-anchor-decay",
            vec![node("custom", Decisions, 0, 0.06, &["anchor"])],
            &[FIX],
            Some(&["anchor"]),
            None,
        ),
    ));

    for (name, level, step) in [
        ("cache-immediate-repromotion", Identity, FIX),
        ("cache-domain-promotion", Domain, BOTH),
    ] {
        rows.push(observe(
            "UP-089",
            case(
                name,
                vec![node("cache", level, 20, 1.0, &["cache", SUPPORT])],
                &[step],
            ),
        ));
    }
    rows.push(observe(
        "UP-089",
        replay(
            "custom-transient-promotion",
            vec![node("custom", Domain, 20, 1.0, &["temporary", SUPPORT])],
            &[BOTH],
            None,
            Some(&["temporary"]),
        ),
    ));

    rows.push(observe(
        "UP-090",
        case(
            "zero-interval",
            vec![node("a", Identity, 1, 0.01, &[])],
            &[Step {
                interval: 0,
                ..BOTH
            }],
        ),
    ));

    let mut live = node("live", Working, 0, 0.8, &[]);
    live.caused_by_id = Some("dead".into());
    live.add_typed_connection("dead", 0.8, "causal");
    let dead = node("dead", Working, 0, 0.01, &[]);
    rows.push(observe(
        "UP-091",
        case(
            "reflect-dangling-edge",
            vec![live.clone(), dead.clone()],
            &[REFLECT],
        ),
    ));
    live.connections.clear();
    rows.push(observe(
        "UP-091",
        case("decay-dangling-type", vec![live, dead], &[BOTH]),
    ));
    rows
}

fn main() {
    let mut cases = vec![case("empty", vec![], &[BOTH, FIX])];
    classification(&mut cases);
    promotion(&mut cases);
    evidence(&mut cases);
    archival(&mut cases);
    println!(
        "{}",
        json!({
            "schemaVersion": 1, "upstreamCommit": COMMIT,
            "sourceAnchor": "src/maintenance_service.rs:L78-L202",
            "cases": cases, "observations": observations()
        })
    );
}
