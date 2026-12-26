// Withdraw an actual hint, persist it, reopen the store, then run discovery on unchanged evidence.
use aura::{
    belief::{Belief, BeliefEngine, Hypothesis},
    causal::{CausalEngine, TemporalEdgeBudgetMode},
    concept::ConceptEngine,
    policy::{surface_policy_hints_filtered, PolicyEngine},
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

fn run(kind: &str, empty_round: bool) -> Value {
    let mut rows = HashMap::new();
    for id in ["c00", "e00-0", "e00-1"] {
        let effect = id.starts_with('e');
        let mut r = Record::new(id.into(), Level::Domain);
        r.namespace = "one".into();
        r.id = id.into();
        r.semantic_type = "event".into();
        r.created_at = if effect { 800000. } else { 0. };
        r.strength = 0.5;
        r.confidence = 1.;
        r.tags = vec![if effect { "outcome" } else { "deploy" }.into()];
        r.source_type = if !effect && kind == "untrusted" {
            "generated"
        } else {
            "recorded"
        }
        .into();
        if effect {
            r.caused_by_id = Some("c00".into());
            if kind != "neutral" {
                let result = if kind == "positive" {
                    "positive"
                } else {
                    "negative"
                };
                r.metadata.insert("outcome".into(), result.into());
            }
        }
        rows.insert(id.to_owned(), r);
    }
    let mut beliefs = BeliefEngine::default();
    bind(&mut beliefs, "C00", &[&rows["c00"]]);
    bind(&mut beliefs, "E00", &[&rows["e00-0"], &rows["e00-1"]]);
    let mut causal = CausalEngine::new();
    causal.temporal_budget_mode = TemporalEdgeBudgetMode::NearbySuccessors;
    causal.discover(&beliefs, &rows, &HashMap::new());
    let concepts = ConceptEngine::new();
    let mut policy = PolicyEngine::new();
    policy.discover(&causal, &concepts, &beliefs, &rows);
    let dir = tempfile::tempdir().unwrap();
    let store = aura::policy::PolicyStore::new(dir.path());
    store.save(&policy).unwrap();
    let mut original = store.load().unwrap();
    let view = |p: &PolicyEngine| {
        surface_policy_hints_filtered(p, None, Some("one"))
            .into_iter()
            .map(|h| h.id)
            .collect::<Vec<_>>()
    };
    let before = view(&original);
    assert_eq!(before.len(), 1);
    let target = original.hints[&before[0]].clone();
    let removed = original.retract_hint(&target.id);
    let immediate = view(&original);
    store.save(&original).unwrap();
    let mut next = store.load().unwrap();
    let reopened = view(&next);
    assert!(next.hints.is_empty() && next.key_index.is_empty());
    if empty_round {
        next.discover(
            &CausalEngine::new(),
            &concepts,
            &BeliefEngine::default(),
            &HashMap::new(),
        );
        assert!(view(&next).is_empty());
    }
    next.discover(&causal, &concepts, &beliefs, &rows);
    let rebuilt = view(&next);
    let result = &next.hints[&rebuilt[0]];
    json!({"name":format!("{}-{}",kind,if empty_round{"gap"}else{"direct"}),"issue":"UP-065",
 "input":{"kind":kind,"gap":empty_round},"expected":{"before":before,"key":target.key,"actionKind":target.action_kind,
 "policyHex":hex(target.policy_strength),"removed":removed,"immediate":immediate,
 "reopened":reopened,"rebuilt":rebuilt,"sameKey":target.key==result.key,"sameScore":hex(target.policy_strength)==hex(result.policy_strength)}})
}
fn main() {
    let cases = [
        run("positive", false),
        run("positive", true),
        run("negative", false),
        run("neutral", true),
        run("untrusted", true),
    ];
    println!(
        "{}",
        json!({"schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f","sourceAnchor":"src/policy.rs:L254-L280","cases":cases})
    );
}
