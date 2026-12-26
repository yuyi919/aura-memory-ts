// Public API observations from the pinned upstream crate. Each case starts empty.
use aura::{
    belief::{Belief, BeliefEngine, BeliefState, Hypothesis},
    causal::{CausalEngine, CausalState, TemporalEdgeBudgetMode},
    Level, Record,
};
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::HashMap;

type Id = &'static str;
type Ids = &'static [Id];

#[derive(Serialize)]
#[serde(tag = "op", rename_all = "lowercase", rename_all_fields = "camelCase")]
enum Step {
    Discover {
        pairs: Ids,
        grouped: bool,
        offset: u32,
    },
    Invalidate {
        key: Id,
        reason: Id,
    },
    Retract {
        key: Id,
    },
    Remove {
        record_id: Id,
        belief_ids: Ids,
    },
}

fn separate(pairs: Ids, offset: u32) -> Step {
    Step::Discover {
        pairs,
        grouped: false,
        offset,
    }
}

fn grouped(pairs: Ids, offset: u32) -> Step {
    Step::Discover {
        pairs,
        grouped: true,
        offset,
    }
}

fn invalidate(key: Id, reason: Id) -> Step {
    Step::Invalidate { key, reason }
}

fn retract(key: Id) -> Step {
    Step::Retract { key }
}

fn remove(record_id: Id, belief_ids: Ids) -> Step {
    Step::Remove {
        record_id,
        belief_ids,
    }
}

fn record(id: String, time: f64) -> Record {
    let mut r = Record::new(id.clone(), Level::Domain);
    r.id = id;
    r.namespace = "one".into();
    r.created_at = time;
    r.semantic_type = "event".into();
    r.tags = vec!["same".into()];
    r.strength = 0.5;
    r.metadata.insert("outcome".into(), "positive".into());
    r
}

fn singleton(beliefs: &mut BeliefEngine, id: &str, rows: &[Record]) {
    let mut belief = Belief::new(format!("one:{id}"));
    belief.id = id.into();
    let mut h = Hypothesis::from_records(id, &rows.iter().collect::<Vec<_>>());
    h.score = 1.0;
    belief.hypothesis_ids.push(h.id.clone());
    belief.resolve(&[&h]);
    assert_eq!(belief.state, BeliefState::Singleton);
    for r in rows {
        assert!(beliefs
            .record_index
            .insert(r.id.clone(), h.id.clone())
            .is_none());
    }
    beliefs
        .key_index
        .insert(belief.key.clone(), belief.id.clone());
    beliefs.beliefs.insert(belief.id.clone(), belief);
    assert!(beliefs.hypotheses.insert(h.id.clone(), h).is_none());
}

fn discover(engine: &mut CausalEngine, pairs: Ids, grouped: bool, offset: u32) {
    assert!(!pairs.is_empty());
    let mut causes = vec![];
    let mut effects = vec![];
    // Equal times within each side and a gap over seven days exclude incidental edges.
    for pair in pairs {
        let cause = record(format!("c{pair}"), f64::from(offset));
        let mut effect = record(format!("e{pair}"), f64::from(offset) + 800_000.);
        effect.caused_by_id = Some(cause.id.clone());
        causes.push(cause);
        effects.push(effect);
    }
    let mut beliefs = BeliefEngine::new();
    if grouped {
        singleton(&mut beliefs, "C", &causes);
        singleton(&mut beliefs, "E", &effects);
    }
    let records = causes
        .into_iter()
        .chain(effects)
        .map(|r| (r.id.clone(), r))
        .collect();
    let report = engine.discover(&beliefs, &records, &HashMap::new());
    assert!(!report.skipped);
    assert_eq!(report.explicit_edges_found, pairs.len());
    assert_eq!(report.temporal_edges_found, 0);
    assert_eq!(
        report.candidates_found,
        if grouped { 1 } else { pairs.len() }
    );
}

fn pattern_id(engine: &CausalEngine, key: &str) -> String {
    engine
        .key_index
        .get(key)
        .cloned()
        .unwrap_or_else(|| "unknown".into())
}

fn observe(engine: &mut CausalEngine, step: &Step) -> Value {
    let mut changed = None;
    let mut removed = vec![];
    match *step {
        Step::Discover {
            pairs,
            grouped,
            offset,
        } => discover(engine, pairs, grouped, offset),
        Step::Invalidate { key, reason } => {
            changed = Some(engine.invalidate_pattern(&pattern_id(engine, key), reason));
        }
        Step::Retract { key } => {
            changed = Some(engine.retract_pattern(&pattern_id(engine, key)));
        }
        Step::Remove {
            record_id,
            belief_ids,
        } => {
            let ids: Vec<String> = belief_ids.iter().map(|&id| id.into()).collect();
            removed = engine.remove_record_provenance(record_id, &ids);
            removed.sort();
        }
    }
    let mut active = vec![];
    let mut tombstones = vec![];
    assert_eq!(engine.key_index.len(), engine.patterns.len());
    for p in engine.patterns.values() {
        assert_eq!(engine.key_index[&p.key], p.id);
        if p.state == CausalState::Invalidated {
            tombstones.push(p);
        } else {
            active.push(&p.id);
        }
    }
    active.sort();
    tombstones.sort_by_key(|p| &p.key);
    let tombstones: Vec<_> = tombstones.into_iter().map(|p| json!({
        "id":p.id, "key":p.key, "reason":p.invalidation_reason, "hasTime":p.invalidated_at.is_some()
    })).collect();
    json!({"changed":changed, "removed":removed, "active":active, "tombstones":tombstones})
}

fn case(name: &str, steps: &[Step]) -> Value {
    let mut engine = CausalEngine::new();
    engine.temporal_budget_mode = TemporalEdgeBudgetMode::NearbySuccessors;
    let expected: Vec<_> = steps.iter().map(|s| observe(&mut engine, s)).collect();
    json!({"name":name, "input":{"steps":steps}, "expected":expected})
}

fn main() {
    const A: Id = "one:orphan:ca→orphan:ea";
    const B: Id = "one:orphan:cb→orphan:eb";
    const GROUP: Id = "one:C→E";
    let cases = [
        case(
            "empty-engine",
            &[invalidate(A, "spurious"), retract(B), remove("ca", &["C"])],
        ),
        case(
            "unknown-keeps-active",
            &[
                separate(&["a"], 0),
                invalidate(B, "spurious"),
                retract(GROUP),
            ],
        ),
        case(
            "rebuild-drops-unmarked",
            &[separate(&["a", "b"], 0), separate(&["b"], 1), retract(A)],
        ),
        case(
            "invalidate-rejected-and-rebuild",
            &[
                separate(&["a"], 0),
                invalidate(A, "spurious"),
                separate(&["a"], 1),
            ],
        ),
        case(
            "retract-keeps-sibling",
            &[
                separate(&["a", "b"], 0),
                retract(B),
                separate(&["b", "a"], 1),
            ],
        ),
        case(
            "unicode-reasons-and-key-order",
            &[
                separate(&["😀", "\u{e000}"], 0),
                invalidate("one:orphan:c😀→orphan:e😀", "误判 🧭"),
                invalidate("one:orphan:c\u{e000}→orphan:e\u{e000}", "复核"),
                separate(&["\u{e000}", "😀"], 1),
                remove("e😀", &[]),
            ],
        ),
        case(
            "absent-then-returning-pair",
            &[
                separate(&["a"], 0),
                invalidate(A, "unverified"),
                separate(&["b"], 1),
                separate(&["a", "b"], 2),
            ],
        ),
        case(
            "absent-and-present-markers",
            &[
                separate(&["a", "b"], 0),
                retract(B),
                invalidate(A, "wrong order"),
                separate(&["b", "d"], 1),
                remove("cb", &[]),
            ],
        ),
        case(
            "remove-active-cause-once",
            &[
                separate(&["a", "b"], 0),
                remove("ca", &[]),
                remove("ca", &[]),
                retract(A),
            ],
        ),
        case(
            "remove-active-effect-and-rebuild",
            &[
                separate(&["a", "b"], 0),
                remove("eb", &[]),
                separate(&["a"], 1),
            ],
        ),
        case(
            "remove-invalidated-cause",
            &[
                separate(&["a", "b"], 0),
                invalidate(A, "spurious"),
                remove("ca", &[]),
                invalidate(A, "missing"),
            ],
        ),
        case(
            "remove-retracted-effect",
            &[
                separate(&["a", "b"], 0),
                retract(B),
                remove("eb", &[]),
                remove("cb", &[]),
            ],
        ),
        case(
            "remove-absent-marked-pair",
            &[
                separate(&["a"], 0),
                retract(A),
                separate(&["b"], 1),
                remove("ea", &[]),
            ],
        ),
        case(
            "record-and-belief-ids-are-distinct",
            &[
                separate(&["a", "b"], 0),
                retract(A),
                remove("unrelated", &["ca", "eb", "C", "E"]),
            ],
        ),
        case(
            "grouped-marker-survives-rebuild",
            &[
                grouped(&["a", "b"], 0),
                invalidate(GROUP, "manual_invalidation"),
                grouped(&["b", "a"], 1),
                remove("C", &["ca"]),
            ],
        ),
        case(
            "remove-grouped-cause-belief",
            &[grouped(&["a", "b"], 0), remove("other", &["other", "C"])],
        ),
        case(
            "remove-grouped-effect-belief",
            &[
                grouped(&["a", "b"], 0),
                retract(GROUP),
                remove("other", &["E"]),
            ],
        ),
        case(
            "remove-grouped-member",
            &[grouped(&["a", "b"], 0), remove("cb", &[])],
        ),
        case(
            "multiple-matches-remove-once",
            &[
                grouped(&["a", "b"], 0),
                invalidate(GROUP, "spurious"),
                remove("ea", &["C", "E"]),
            ],
        ),
        case(
            "same-key-new-provenance",
            &[
                grouped(&["a"], 0),
                retract(GROUP),
                grouped(&["a", "b"], 1),
                remove("eb", &[]),
            ],
        ),
        case(
            "one-record-removes-active-and-marker",
            &[
                grouped(&["a", "b"], 0),
                retract(GROUP),
                separate(&["a", "b"], 1),
                remove("ca", &[]),
            ],
        ),
        case(
            "one-belief-leaves-orphan-marker",
            &[
                separate(&["a", "b"], 0),
                invalidate(A, "wrong order"),
                grouped(&["a", "b"], 1),
                remove("other", &["E"]),
            ],
        ),
    ];
    println!(
        "{}",
        serde_json::to_string_pretty(&json!({
            "schemaVersion":1,
            "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/causal.rs:L469-L552",
            "cases":cases
        }))
        .unwrap()
    );
}
