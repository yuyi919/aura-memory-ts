// Capture every order reached by the public engine without forcing its HashMap seed.
use aura::{
    belief::{Belief, BeliefEngine, BeliefState, Hypothesis},
    causal::*,
    Level, Record,
};
use serde_json::json;
use std::collections::BTreeMap;
use std::collections::HashMap;
fn bind(beliefs: &mut BeliefEngine, id: &str, rows: &[&Record]) {
    let mut b = Belief::new(format!("one:{id}"));
    b.id = id.into();
    b.state = BeliefState::Singleton;
    let h = Hypothesis::from_records(&b.id, rows);
    b.hypothesis_ids = vec![h.id.clone()];
    for r in rows {
        beliefs.record_index.insert(r.id.clone(), h.id.clone());
    }
    beliefs.hypotheses.insert(h.id.clone(), h);
    beliefs.beliefs.insert(b.id.clone(), b);
}

fn main() {
    let mut results = BTreeMap::new();
    let strengths = [0.5, 0.1, 0.05, f32::from_bits(0x3e3a_4a4d)];
    for _ in 0..256 {
        let mut records = HashMap::new();
        for (i, value) in strengths.into_iter().enumerate() {
            let mut rec = Record::new(format!("event {i}"), Level::Domain);
            rec.id = format!("r{i}");
            rec.namespace = "one".to_owned();
            rec.created_at = if i == 0 { 1.0 } else { 2.0 };
            rec.strength = value;
            if i > 0 {
                rec.caused_by_id = Some("r0".into());
                rec.tags = vec!["flag".into()];
            }
            records.insert(rec.id.clone(), rec);
        }
        let mut b = BeliefEngine::default();
        bind(
            &mut b,
            "e",
            &[&records["r1"], &records["r2"], &records["r3"]],
        );
        let mut engine = CausalEngine::new();
        let report = engine.discover(&b, &records, &HashMap::new());
        assert_eq!(report.edges_found, 3);
        assert_eq!(engine.patterns.len(), 1);
        let p = engine.patterns.into_values().next().unwrap();

        let hex = |n: f32| format!("{:08x}", n.to_bits());
        let observed = json!({"effectIds":p.effect_record_ids,"stabilityHex":hex(p.outcome_stability),"strengthHex":hex(p.causal_strength),"state":p.state});
        if let Some(earlier) = results.insert(p.effect_record_ids, observed.clone()) {
            assert_eq!(earlier, observed)
        }
    }
    assert_eq!(results.len(), 6);
    let input = json!({"namespace":"one","cause":"r0","causeTime":1,"effectTime":2,"effectIds":["r1","r2","r3"],"tag":"flag","strengthsHex":strengths.map(|n|format!("{:08x}",n.to_bits()))});
    let observed: Vec<_> = results.into_values().collect();
    let fixture = json!({"schemaVersion":1,"sourceAnchor":"src/causal.rs:L1224-L1255",
  "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f","cases":[{"issue":"UP-044","name":"promotion-by-iteration-order","input":input,"expected":observed}]});
    println!("{}", serde_json::to_string_pretty(&fixture).unwrap());
}
