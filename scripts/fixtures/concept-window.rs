use aura::{
    belief::BeliefEngine,
    causal::CausalEngine,
    concept::{ConceptCandidate, ConceptEngine, ConceptState, ConceptSurfaceMode, SurfacedConcept},
    epistemic_runtime::EpistemicRuntime,
    policy::PolicyEngine,
};
use parking_lot::RwLock;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::atomic::AtomicU64;

fn ids(rows: Vec<SurfacedConcept>) -> Vec<String> {
    rows.into_iter().map(|c| c.id).collect()
}

fn case(name: &str, counts: [usize; 3]) -> Value {
    let mut concepts = ConceptEngine::new();
    let mut rows = Vec::new();
    let mut add = |ns: &str, id: String, record: String, score: f32| {
        let c = ConceptCandidate {
            id: id.clone(),
            key: format!("{ns}:{id}:fact:{id}:12345678"),
            namespace: ns.into(),
            semantic_type: "fact".into(),
            belief_ids: vec![format!("b-{id}-1"), format!("b-{id}-2")],
            record_ids: vec![record.clone()],
            core_terms: vec![id.clone()],
            shell_terms: vec![],
            tags: vec![id.clone()],
            support_mass: 4.0,
            confidence: 1.0,
            stability: 10.0,
            cohesion: 1.0,
            abstraction_score: score,
            state: ConceptState::Stable,
            last_updated: 0.0,
        };
        rows.push(
            json!({"namespace":ns,"id":id,"key":c.key,"recordId":record,"score":f64::from(score)}),
        );
        concepts.key_index.insert(c.key.clone(), c.id.clone());
        concepts.concepts.insert(c.id.clone(), c);
    };
    for (ns, n) in ["lab", "east", "west"].into_iter().zip(counts) {
        for i in 0..n {
            add(ns, format!("{ns}-topic-{i}"), format!("{ns}-r-{i}"), 0.90);
        }
    }
    add("lab", "wanted".into(), "target".into(), 0.80);
    let beliefs = RwLock::new(BeliefEngine::new());
    let records = RwLock::new(HashMap::new());
    let concepts = RwLock::new(concepts);
    let causes = RwLock::new(CausalEngine::new());
    let policies = RwLock::new(PolicyEngine::new());
    let calls = AtomicU64::new(0);
    let runtime = EpistemicRuntime::new(
        records.read(),
        beliefs.read(),
        concepts.read(),
        causes.read(),
        policies.read(),
        ConceptSurfaceMode::Inspect,
        &calls,
        &calls,
        &calls,
        &calls,
        &calls,
    );
    let global = ids(runtime.get_surfaced_concepts(None));
    let local = ids(runtime.get_surfaced_concepts_for_namespace("lab", None));
    let matching = ids(runtime.get_surfaced_concepts_for_record("target", None));
    json!({"name":name,"issue":"UP-028","input":{"rows":rows,"namespace":"lab","recordId":"target"},
        "expected":{"global":global,"local":local,"matching":matching}})
}

fn main() {
    let cases = [
        case("target-only", [0, 0, 0]),
        case("four-ahead-in-lab", [4, 0, 0]),
        case("five-ahead-in-lab", [5, 0, 0]),
        case("nine-ahead-elsewhere", [0, 5, 4]),
        case("ten-ahead-elsewhere", [0, 5, 5]),
    ];
    println!(
        "{}",
        serde_json::to_string_pretty(&json!({
            "schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/epistemic_runtime.rs:L508-L524","cases":cases
        }))
        .unwrap()
    );
}
