// Pinned engine, only belief.rs imports the fixture clock.
use aura::{
    belief::{BeliefEngine, WorldVerdict},
    causal::{CausalEngine, TemporalEdgeBudgetMode},
    clocks,
    concept::ConceptEngine,
    policy::PolicyEngine,
    sdr::SDRInterpreter,
    Level, Record,
};
use serde_json::{json, Value};
use std::collections::HashMap;

fn bits(value: f32) -> String {
    format!("{:08x}", value.to_bits())
}
fn observe(
    name: &str,
    cause_verdict: bool,
    effect_verdict: bool,
    cause_scar: bool,
    effect_scar: bool,
    negative: bool,
) -> Value {
    clocks::set(1_000_000_000);
    let mut records = HashMap::new();
    let mut inputs = vec![];
    for (id, cause) in [("a", true), ("b", true), ("c", false), ("d", false)] {
        let text = if cause {
            "Run a migration"
        } else {
            "Migration completed"
        };
        let mut r = Record::new(text.into(), Level::Working);
        r.id = id.into();
        r.namespace = "ops".into();
        r.tags = vec![if cause { "deploy" } else { "result" }.into()];
        r.strength = 0.75;
        r.confidence = 0.85;
        r.source_type = "recorded".into();
        r.semantic_type = "event".into();
        r.created_at = if cause { 0.0 } else { 800000.0 };
        r.last_activated = r.created_at;
        r.support_mass = 2;
        r.conflict_mass = 0;
        if cause_scar && cause || effect_scar && !cause {
            r.tags.push("consequence-refute".into());
        }
        if !cause {
            r.caused_by_id = Some(if id == "c" { "a" } else { "b" }.into());
            r.metadata.insert(
                "outcome".into(),
                if negative { "negative" } else { "positive" }.into(),
            );
            if effect_scar && !negative {
                r.tags.push("consequence-support".into());
            }
        }
        inputs.push(json!({"id":id,"content":r.content,"tags":r.tags,"createdAt":r.created_at,"strength":bits(r.strength),"confidence":bits(r.confidence),"metadataOutcome":r.metadata.get("outcome"),"causedById":r.caused_by_id}));
        records.insert(id.to_string(), r);
    }
    let mut beliefs = BeliefEngine::new();
    let sdr = SDRInterpreter::default();
    let vectors = records
        .iter()
        .map(|(id, r)| (id.clone(), sdr.text_to_sdr(&r.content, false)))
        .collect();
    beliefs.update_with_sdr(&records, &vectors);
    assert_eq!(beliefs.beliefs.len(), 2);
    for b in beliefs.beliefs.values_mut() {
        if (cause_verdict && b.key.contains("deploy"))
            || (effect_verdict && b.key.contains("result"))
        {
            assert!(b.refute_by_world());
        }
    }
    let mut causal = CausalEngine::new();
    causal.temporal_budget_mode = TemporalEdgeBudgetMode::NearbySuccessors;
    causal.discover(&beliefs, &records, &vectors);
    let mut policies = PolicyEngine::new();
    policies.discover(&causal, &ConceptEngine::new(), &beliefs, &records);
    let feedback = beliefs.apply_layer_feedback(&causal, &policies);
    assert_eq!(causal.patterns.len(), 1);
    assert_eq!(policies.hints.len(), 1);
    let pattern = causal.patterns.values().next().unwrap();
    let hint = policies.hints.values().next().unwrap();
    let cause = beliefs
        .beliefs
        .values()
        .find(|b| b.key.contains("deploy"))
        .unwrap();
    let effect = beliefs
        .beliefs
        .values()
        .find(|b| b.key.contains("result"))
        .unwrap();
    assert_eq!(cause.world_verdict == WorldVerdict::Refuted, cause_verdict);
    assert_eq!(
        effect.world_verdict == WorldVerdict::Refuted,
        effect_verdict
    );
    json!({"name":name,"issue":if cause_scar||effect_scar{"UP-110"}else{"UP-109"},
 "input":{"records":inputs,"causeVerdict":format!("{:?}",cause.world_verdict),"effectVerdict":format!("{:?}",effect.world_verdict)},
 "expected":{"actionKind":format!("{:?}",hint.action_kind),"state":format!("{:?}",hint.state),"policyStrength":bits(hint.policy_strength),
 "causeConfidence":bits(cause.confidence),"effectConfidence":bits(effect.confidence),"boosted":feedback.beliefs_boosted,
 "dampened":feedback.beliefs_dampened,"strength":bits(pattern.causal_strength),"positive":pattern.positive_effect_signals,"negative":pattern.negative_effect_signals}})
}

fn main() {
    let mut observations = vec![];
    for (name, cause, effect, tag_c, tag_e, negative) in [
        ("baseline", false, false, false, false, false),
        ("cause-refuted", true, false, false, false, false),
        ("effect-refuted", false, true, false, false, false),
        ("both-refuted", true, true, false, false, false),
        ("cause-refuted-risk", true, false, false, false, true),
        ("cause-scar", false, false, true, false, false),
        ("effect-conflicting-scar", false, false, false, true, false),
        ("effect-scar-risk", false, false, false, true, true),
    ] {
        let row = observe(name, cause, effect, tag_c, tag_e, negative);
        for _ in 1..16 {
            assert_eq!(row, observe(name, cause, effect, tag_c, tag_e, negative));
        }
        observations.push(row)
    }
    println!(
        "{}",
        json!({"schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f","sourceAnchor":"src/policy.rs:L442-L497","cases":observations})
    );
}
