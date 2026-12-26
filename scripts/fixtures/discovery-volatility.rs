// The second step has no causal or policy signals.
use aura::{
    belief::BeliefEngine,
    causal::{CausalEngine, TemporalEdgeBudgetMode},
    clocks,
    concept::ConceptEngine,
    policy::PolicyEngine,
    sdr::SDRInterpreter,
    Level, Record,
};
use serde_json::{json, Value};
use std::collections::HashMap;
fn trace(name: &str) -> Value {
    clocks::set(1_000_000_000);
    let mut beliefs = BeliefEngine::new();
    let mut causal = CausalEngine::new();
    causal.temporal_budget_mode = TemporalEdgeBudgetMode::NearbySuccessors;
    let mut policies = PolicyEngine::new();
    let sdr = SDRInterpreter::default();
    let mut prior = None;
    let mut inputs = vec![];
    let mut steps = vec![];
    for step in 0..2 {
        let mut records = HashMap::new();
        let mut input = vec![];
        for (id, cause) in [("a", true), ("b", true), ("c", false), ("d", false)] {
            let changed = cause && step == 1;
            let content = if !cause {
                "Migration completed"
            } else if changed && name == "sign" {
                "The rating is negative 300 points."
            } else {
                "The rating is positive 300 points."
            };
            let mut r = Record::new(content.into(), Level::Working);
            r.id = id.into();
            r.namespace = "ops".into();
            r.tags = vec![if cause { "deploy" } else { "result" }.into()];
            r.strength = 0.75;
            r.confidence = if cause {
                if (id == "a") ^ (changed && name == "winner") {
                    0.99
                } else {
                    0.01
                }
            } else {
                0.85
            };
            r.source_type = if changed && name == "source" {
                "inferred"
            } else {
                "recorded"
            }
            .into();
            r.semantic_type = "event".into();
            r.created_at = if cause { 0.0 } else { 800000.0 };
            r.last_activated = r.created_at;
            r.support_mass = 2;
            r.conflict_mass = 0;
            if id == "a" {
                r.connection_types.insert("b".into(), "contradicts".into());
            }
            if id == "c" && step == 0 {
                r.caused_by_id = Some("a".into());
            }
            input.push(json!({"id":id,"content":r.content,"tags":r.tags,"createdAt":r.created_at,"sourceType":r.source_type,"confidence":format!("{:08x}",r.confidence.to_bits()),"causedById":r.caused_by_id}));
            records.insert(id.to_string(), r);
        }
        let vectors = records
            .iter()
            .map(|(id, r)| (id.clone(), sdr.text_to_sdr(&r.content, false)))
            .collect();
        beliefs.update_with_sdr(&records, &vectors);
        causal.discover(&beliefs, &records, &vectors);
        policies.discover(&causal, &ConceptEngine::new(), &beliefs, &records);
        let feedback = beliefs.apply_layer_feedback(&causal, &policies);
        let b = beliefs
            .beliefs
            .values()
            .find(|b| b.key.contains("deploy"))
            .unwrap();
        let members = &beliefs.hypotheses[b.winner_id.as_ref().unwrap()].prototype_record_ids;
        inputs.push(json!({"records":input,"contradictions":[{"left":"a","right":"b"}]}));
        steps.push(json!({"retained":prior.as_ref()==Some(&b.id),"winner":members,"touched":feedback.beliefs_touched,"volatility":format!("{:08x}",b.volatility.to_bits())}));
        prior = Some(b.id.clone());
    }
    json!({"issue":"UP-111","name":name,"input":{"steps":inputs},"expected":{"steps":steps}})
}
fn main() {
    let mut cases = vec![];
    for name in ["same", "sign", "source", "winner"] {
        let value = trace(name);
        for _ in 1..16 {
            assert_eq!(value, trace(name));
        }
        cases.push(value);
    }
    println!(
        "{}",
        json!({"schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f","sourceAnchor":"src/belief.rs:L1978-L1996","cases":cases})
    );
}
