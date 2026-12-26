// Frozen public same-key deletion trajectories at 739081e6.
use aura::{
    belief::{Belief, BeliefEngine, Hypothesis},
    causal::{CausalEngine, TemporalEdgeBudgetMode},
    Level, Record,
};
use serde_json::{json, Value};
use std::collections::HashMap;
fn load(engine: &mut CausalEngine, members: [&str; 2], at: f64) -> Value {
    let mut records = HashMap::new();
    let mut beliefs = BeliefEngine::default();
    for (side, bid) in [("c", "C"), ("e", "E")] {
        let mut group = Belief::new(bid.into());
        group.id = bid.into();
        let ids = members.map(|member| format!("{side}{member}"));
        for (id, member) in ids.iter().zip(members) {
            let mut row = Record::new("ok".into(), Level::Domain);
            row.id = id.clone();
            row.namespace = "work".into();
            row.created_at = at;
            row.strength = 0.5;
            row.tags = vec!["same".into()];
            row.semantic_type = "event".into();
            row.metadata.insert("outcome".into(), "positive".into());
            if side == "e" {
                row.caused_by_id = Some(format!("c{member}"));
                row.created_at += 800000.;
            }
            records.insert(id.clone(), row);
        }
        let h = Hypothesis::from_records(bid, &ids.each_ref().map(|id| &records[id]));
        group.hypothesis_ids = vec![h.id.clone()];
        group.resolve(&[&h]);
        for id in ids {
            beliefs.record_index.insert(id, h.id.clone());
        }
        beliefs.hypotheses.insert(h.id.clone(), h);
        beliefs.beliefs.insert(bid.into(), group);
    }
    for i in 0..6 {
        let mut row = Record::new("blank".into(), Level::Domain);
        row.namespace = "work".into();
        row.created_at = at + 1600000.;
        row.id = format!("blank{i}");
        records.insert(row.id.clone(), row);
    }
    let report = engine.discover(&beliefs, &records, &HashMap::new());
    assert!(!report.skipped);
    assert_eq!(engine.patterns.len(), 1);
    let p = engine.patterns.values().next().unwrap();
    json!({"id":p.id,"key":p.key,"stable":report.stable_count,"state":p.state,"reason":p.invalidation_reason})
}
fn trial(record: &str, belief: Option<&str>, resume: bool) -> Value {
    let mut engine = CausalEngine::new();
    engine.temporal_budget_mode = TemporalEdgeBudgetMode::NearbySuccessors;
    let initial = load(&mut engine, ["a", "b"], 0.);
    let id = engine.patterns.keys().next().unwrap().clone();
    assert!(engine.retract_pattern(&id));
    let replacement = load(&mut engine, ["x", "y"], 1.);
    let ids: Vec<String> = belief.into_iter().map(Into::into).collect();
    let removed = engine.remove_record_provenance(record, &ids);
    let continued = resume.then(|| load(&mut engine, ["x", "y"], 2.));
    json!({"name":format!("remove-{}-{}",record,belief.unwrap_or("only")),"input":{"recordId":record,"beliefIds":ids,"resume":resume},"expected":{"initial":initial,"replacement":replacement,"removed":removed,"retained":engine.patterns.contains_key(&id),"continued":continued}})
}
fn main() {
    let cases = vec![
        trial("ca", None, true),
        trial("eb", None, true),
        trial("cx", None, false),
        trial("ey", None, false),
        trial("ca", Some("C"), false),
        trial("eb", Some("E"), false),
    ];
    println!(
        "{}",
        json!({"schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f","sourceAnchor":"src/causal.rs:L469-L503","cases":cases})
    );
}
