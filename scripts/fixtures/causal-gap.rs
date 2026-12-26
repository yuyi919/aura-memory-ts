// Observations from the unmodified public engine at 739081e6.
use aura::{
    belief::{Belief, BeliefEngine, Hypothesis},
    causal::{CausalEngine, CausalState, TemporalEdgeBudgetMode},
    Level, Record,
};
use serde_json::{json, Value};
use std::collections::HashMap;

type Corpus = HashMap<String, Record>;

fn paired(n: usize) -> (Corpus, BeliefEngine) {
    let mut rows = HashMap::new();
    let mut beliefs = BeliefEngine::default();
    for i in 0..10 {
        let mut r = Record::new("ok".into(), Level::Domain);
        r.namespace = "one".into();
        r.strength = 0.5;
        r.metadata.insert("outcome".into(), "positive".into());
        let pair = i / 2;
        let cause = format!("c{pair}");
        if pair >= n {
            r.id = format!("r{i}");
            r.created_at = 1600000.;
        } else if i % 2 == 0 {
            r.id = cause;
            r.created_at = 0.;
        } else {
            r.id = format!("e{pair}");
            r.created_at = 800000.;
            r.caused_by_id = Some(cause);
        }
        rows.insert(r.id.clone(), r);
    }
    for (id, ids) in [
        ("C", ["c0", "c1"]),
        ("E", ["e0", "e1"]),
        ("D", ["c2", "c3"]),
        ("F", ["e2", "e3"]),
    ]
    .into_iter()
    .take(n)
    {
        let mut belief = Belief::new(id.into());
        belief.id = id.into();
        let h = Hypothesis::from_records(id, &ids.map(|rid| &rows[rid]));
        belief.hypothesis_ids = vec![h.id.clone()];
        belief.resolve(&[&h]);
        for rid in ids {
            beliefs.record_index.insert(rid.into(), h.id.clone());
        }
        beliefs.hypotheses.insert(h.id.clone(), h);
        beliefs.beliefs.insert(id.into(), belief);
    }
    (rows, beliefs)
}

fn observe(engine: &mut CausalEngine, rows: &Corpus, b: &BeliefEngine) -> Value {
    engine.temporal_budget_mode = TemporalEdgeBudgetMode::NearbySuccessors;
    let report = engine.discover(b, rows, &HashMap::new());
    let invalidated = engine
        .patterns
        .values()
        .filter(|p| p.state == CausalState::Invalidated)
        .count();
    json!({"edges":report.edges_found,"stable":report.stable_count,
        "candidates":report.candidates_found,"invalidated":invalidated,"skipped":report.skipped,
        "averageHex":format!("{:08x}",report.avg_causal_strength.to_bits())})
}

fn begin(n: usize) -> (CausalEngine, Corpus, BeliefEngine, Value) {
    let (rows, b) = paired(n);
    let mut e = CausalEngine::new();
    let before = observe(&mut e, &rows, &b);
    let id = e
        .patterns
        .values()
        .find(|p| p.key == "one:C→E")
        .unwrap()
        .id
        .clone();
    assert!(e.retract_pattern(&id));
    assert_eq!(e.patterns[&id].state, CausalState::Invalidated);
    (e, rows, b, before)
}

fn gap(remaining: usize) -> Value {
    let (mut e, rows, b, before) = begin(2);
    let (mut empty, mut interim) = paired(2);
    if remaining < 10 {
        interim = BeliefEngine::default();
        empty.retain(|id, _| match remaining {
            0 => false,
            1 => id == "c0",
            _ => id.starts_with('c'),
        });
    }
    for r in empty.values_mut() {
        r.caused_by_id = None;
    }
    let first = observe(&mut e, &empty, &interim);
    let repeat = observe(&mut e, &empty, &interim);
    let after = observe(&mut e, &rows, &b);
    json!({"issue":"UP-053","name":format!("gap-{remaining}"),"input":{"remaining":remaining},
   "expected":{"before":before,"first":first,"repeat":repeat,"after":after}})
}

fn dilution() -> Value {
    let (mut e, mut rows, b, before) = begin(4);
    let first = observe(&mut e, &rows, &b);
    for row in rows.values_mut() {
        row.created_at += 1.;
    }
    let shifted = observe(&mut e, &rows, &b);
    let repeat = observe(&mut e, &rows, &b);
    json!({"issue":"UP-054","name":"invalidated-mean","input":{"shift":1},
   "expected":{"before":before,"first":first,"shifted":shifted,"repeat":repeat}})
}

fn main() {
    let mut cases = vec![gap(0), gap(1), gap(2), gap(10)];
    cases.push(dilution());
    println!(
        "{}",
        json!({"schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f","sourceAnchor":"src/causal.rs:L607-L787","cases":cases})
    );
}
