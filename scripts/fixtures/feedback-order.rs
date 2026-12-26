use aura::{
    belief::{Belief, BeliefEngine},
    causal::CausalEngine,
    policy::{PolicyActionKind, PolicyEngine, PolicyHint, PolicyState},
};
use serde_json::json;
use std::collections::{BTreeMap, BTreeSet};
fn hex(n: f32) -> String {
    format!("{:08x}", n.to_bits())
}
fn extreme() -> serde_json::Value {
    let tiny = f32::from_bits(1);
    let mut engine = BeliefEngine::new();
    let mut b = Belief::new("ops:a:fact".into());
    b.id = "b".into();
    b.confidence = tiny;
    b.score = tiny;
    b.volatility = 0.3;
    engine.beliefs.insert(b.id.clone(), b);
    let mut policy = PolicyEngine::new();
    let hint = PolicyHint {
        id: "p".into(),
        key: "k".into(),
        namespace: "ops".into(),
        domain: "task".into(),
        action_kind: PolicyActionKind::Prefer,
        recommendation: "example".into(),
        trigger_causal_ids: vec!["c".into()],
        trigger_concept_ids: vec![],
        trigger_belief_ids: vec!["b".into()],
        supporting_record_ids: vec!["r".into()],
        cause_record_ids: vec!["r".into()],
        confidence: 0.8,
        utility_score: 0.6,
        risk_score: 0.4,
        policy_strength: 1.0,
        state: PolicyState::Stable,
        last_updated: 0.,
        evidence_source_floor: "recorded".into(),
    };
    policy.hints.insert(hint.id.clone(), hint);
    engine.apply_layer_feedback(&CausalEngine::new(), &policy);
    let after = &engine.beliefs["b"];
    assert_eq!(after.score, f32::INFINITY);
    json!({"issue":"UP-103","name":"subnormal","input":{"confidence":hex(tiny),"score":hex(tiny)},"expected":{"score":hex(after.score),"confidence":hex(after.confidence)}})
}
fn main() {
    let strengths = [0.7f32, 0.45, 0.32, 0.48, 0.6];
    let mut values = BTreeMap::new();
    for _ in 0..8192 {
        let mut engine = BeliefEngine::new();
        let mut b = Belief::new("ops:a:fact".into());
        b.id = "b".into();
        b.confidence = 0.125;
        b.score = 0.125;
        b.volatility = 0.5;
        engine.beliefs.insert(b.id.clone(), b);
        let mut policy = PolicyEngine::new();
        for (i, s) in strengths.into_iter().enumerate() {
            let action_kind = if i < 3 {
                PolicyActionKind::Prefer
            } else {
                PolicyActionKind::Avoid
            };
            let h = PolicyHint {
                id: format!("h{i}"),
                key: format!("k{i}"),
                namespace: "ops".into(),
                domain: "task".into(),
                action_kind,
                recommendation: "example".into(),
                trigger_causal_ids: vec![format!("c{i}")],
                trigger_concept_ids: vec![],
                trigger_belief_ids: vec!["b".into()],
                supporting_record_ids: vec![format!("r{i}")],
                cause_record_ids: vec![format!("r{i}")],
                confidence: 0.8,
                utility_score: 0.6,
                risk_score: 0.4,
                policy_strength: s,
                state: PolicyState::Stable,
                last_updated: 0.,
                evidence_source_floor: "recorded".into(),
            };
            policy.hints.insert(h.id.clone(), h);
        }
        let report = engine.apply_layer_feedback(&CausalEngine::new(), &policy);
        let order = report
            .entries
            .iter()
            .map(|r| r.source_id.clone())
            .collect::<Vec<_>>();
        let result = [
            hex(engine.beliefs["b"].confidence),
            hex(report.net_confidence_delta),
        ];
        if let Some(old) = values.insert(order, result.clone()) {
            assert_eq!(result, old)
        }
    }
    assert_eq!(values.len(), 120);
    let distinct = values.values().collect::<BTreeSet<_>>();
    assert!(distinct.len() > 1);
    let (sorted, first) = values.first_key_value().unwrap();
    println!(
        "{}",
        json!({"schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f","sourceAnchor":"src/belief.rs:L1884-L2038","cases":[{"name":"ordered-mixed","input":{"strengths":strengths.map(hex),"order":sorted,"confidence":hex(0.125)},"expected":first}],"observations":[{"issue":"UP-102","name":"permutations","input":{"steps":8192},"expected":{"orders":values.len(),"results":distinct}},extreme()]})
    );
}
