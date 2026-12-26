// Isolate public lower-layer and policy discoveries. No injected pattern or score.
use aura::{
    belief::{Belief, BeliefEngine, Hypothesis},
    causal::{CausalEngine, CausalEvidenceMode, TemporalEdgeBudgetMode},
    concept::ConceptEngine,
    policy::PolicyEngine,
    Level, Record,
};
use serde_json::{json, Value};
use std::collections::HashMap;

fn bind(b: &mut BeliefEngine, id: &str, rows: &[&Record]) {
    let mut item = Belief::new(id.into());
    item.id = id.into();
    let h = Hypothesis::from_records(id, rows);
    item.hypothesis_ids.push(h.id.clone());
    item.resolve(&[&h]);
    for r in rows {
        b.record_index.insert(r.id.clone(), h.id.clone());
    }
    b.hypotheses.insert(h.id.clone(), h);
    b.beliefs.insert(item.id.clone(), item);
}
fn hex(x: f32) -> String {
    format!("{:08x}", x.to_bits())
}

fn exercise(name: &str) -> Value {
    let mut rows: HashMap<String, Record> = HashMap::new();
    let mut b = BeliefEngine::default();
    let trusted = name.starts_with("trusted");
    let weak = name == "trusted-weak";
    let zero = name == "zero-confidence";
    let ids = if zero {
        vec!["c0", "c1", "e0"]
    } else if weak {
        vec!["c0", "c1", "e0", "e1"]
    } else {
        vec!["c0", "e0"]
    };
    for &id in &ids {
        let effect = id.starts_with('e');
        let mut row = Record::new(id.into(), Level::Domain);
        row.id = id.into();
        row.namespace = "one".into();
        row.strength = 0.5;
        row.source_type = "recorded".into();
        row.semantic_type = "event".into();
        row.confidence = if zero && !effect { 0. } else { 1. };
        row.created_at = if weak || !effect { 0. } else { 800000. };
        row.tags = vec![if effect && !weak {
            "consequence-support"
        } else {
            "same"
        }
        .into()];
        if effect {
            row.metadata.insert("outcome".into(), "positive".into());
            row.caused_by_id = Some(if id == "e0" { "c0" } else { "c1" }.into());
        }
        if zero && id == "c1" {
            row.connections.insert("e0".into(), 0.5);
            row.connection_types.insert("e0".into(), "causal".into());
        }
        rows.insert(id.into(), row);
    }
    if weak || zero {
        bind(&mut b, "C", &[&rows["c0"], &rows["c1"]]);
    }
    if weak {
        bind(&mut b, "E", &[&rows["e0"], &rows["e1"]]);
    }
    let mut e = CausalEngine::new();
    e.temporal_budget_mode = TemporalEdgeBudgetMode::NearbySuccessors;
    if trusted {
        e.evidence_mode = CausalEvidenceMode::ExplicitTrusted;
    }
    let discovery = e.discover(&b, &rows, &HashMap::new());
    assert_eq!(e.patterns.len(), 1);
    let pat = e.patterns.values().next().unwrap();
    let mut p = PolicyEngine::new();
    let report = p.discover(&e, &ConceptEngine::new(), &b, &rows);
    assert_eq!(p.hints.len(), 1);
    let h = p.hints.values().next().unwrap();
    let average = ids.iter().map(|&id| rows[id].confidence).sum::<f32>() / ids.len() as f32;
    json!({"name":name,"issue":if trusted{"UP-055"}else{"UP-056"},
 "input":{"ids":ids,"sameTime":weak,"secondaryLink":zero,"mode":format!("{:?}",e.evidence_mode)},
 "expected":{"edges":discovery.edges_found,"explicitSupport":pat.explicit_support_count,
 "positive":pat.positive_effect_signals,"negative":pat.negative_effect_signals,"effectSignatures":pat.effect_record_signature_variants,
 "strengthHex":hex(pat.causal_strength),"temporalHex":hex(pat.temporal_consistency),"stabilityHex":hex(pat.outcome_stability),"liftHex":hex(pat.transition_lift),"causalState":pat.state,
 "causeHex":b.beliefs.get("C").map(|v|hex(v.confidence)),"effectHex":b.beliefs.get("E").map(|v|hex(v.confidence)),
 "recordHex":hex(average),"seeds":report.seeds_found,"hints":report.hints_found,
 "actionKind":h.action_kind,"policyHex":hex(h.policy_strength),"confidenceHex":hex(h.confidence),"state":h.state}})
}
fn main() {
    let cases = ["trusted-one", "trusted-weak", "zero-confidence"].map(exercise);
    println!(
        "{}",
        json!({"schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f","sourceAnchor":"src/policy.rs:L286-L435","cases":cases})
    );
}
