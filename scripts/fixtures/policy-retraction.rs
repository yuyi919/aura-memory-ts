// Capture single-cycle retractions and the state recovered before the next discovery.
use aura::{
    belief::{Belief, BeliefEngine, Hypothesis},
    causal::{CausalEngine, CausalEvidenceMode, TemporalEdgeBudgetMode},
    concept::ConceptEngine,
    policy::{surface_policy_hints_filtered, PolicyEngine, PolicyHint, PolicyStore},
    Level, Record,
};
use serde_json::{json, Value};
use std::collections::HashMap;

fn bind(engine: &mut BeliefEngine, id: String, records: &[&Record]) {
    let mut belief = Belief::new(id.clone());
    belief.id = id.clone();
    let hypothesis = Hypothesis::from_records(&id, records);
    belief.hypothesis_ids.push(hypothesis.id.clone());
    belief.resolve(&[&hypothesis]);
    for record in records {
        engine
            .record_index
            .insert(record.id.clone(), hypothesis.id.clone());
    }
    engine.hypotheses.insert(hypothesis.id.clone(), hypothesis);
    engine.beliefs.insert(id, belief);
}

fn record(id: String, text: String, tag: &str, created_at: f64) -> Record {
    let mut row = Record::new(text, Level::Domain);
    row.id = id;
    row.namespace = "one".into();
    row.semantic_type = "event".into();
    row.created_at = created_at;
    row.confidence = 1.0;
    row.strength = 0.5;
    row.tags = vec![tag.into()];
    row.source_type = "recorded".into();
    row
}

fn discover(count: usize, kind: &str) -> PolicyEngine {
    let outcome = match kind {
        "positive" | "moderate" => Some("positive"),
        "negative" | "untrusted" => Some("negative"),
        "neutral" => None,
        _ => panic!("unexpected kind: {kind}"),
    };
    let mut rows = HashMap::new();
    let mut beliefs = BeliefEngine::default();
    for i in 0..count {
        let mut cause = record(format!("c{i:02}"), format!("inspect {i:02}"), "deploy", 0.0);
        if kind == "untrusted" {
            cause.source_type = "generated".into();
        }
        // Beyond the temporal window, so the only edges are explicit.
        let effects = [0, 1].map(|j| {
            let mut effect = record(
                format!("e{i:02}-{j}"),
                "observed".into(),
                "outcome",
                800_000.0,
            );
            effect.caused_by_id = Some(cause.id.clone());
            if let Some(value) = outcome {
                effect.metadata.insert("outcome".into(), value.into());
            }
            if kind == "moderate" && j == 1 {
                effect.strength = 0.0;
            }
            effect
        });
        bind(&mut beliefs, format!("C{i:02}"), &[&cause]);
        bind(
            &mut beliefs,
            format!("E{i:02}"),
            &[&effects[0], &effects[1]],
        );
        rows.insert(cause.id.clone(), cause);
        for effect in effects {
            rows.insert(effect.id.clone(), effect);
        }
    }
    let mut causal = CausalEngine::new();
    causal.temporal_budget_mode = TemporalEdgeBudgetMode::NearbySuccessors;
    causal.evidence_mode = CausalEvidenceMode::StrictRepeatedWindows;
    causal.discover(&beliefs, &rows, &HashMap::new());
    let mut policy = PolicyEngine::new();
    let report = policy.discover(&causal, &ConceptEngine::new(), &beliefs, &rows);
    assert_eq!(report.hints_found, count);
    assert_eq!(policy.hints.len(), count);
    policy
}

fn sorted_hints(engine: &PolicyEngine) -> Vec<&PolicyHint> {
    let mut hints: Vec<_> = engine.hints.values().collect();
    hints.sort_by(|a, b| a.key.cmp(&b.key));
    hints
}

fn view(engine: &PolicyEngine) -> Value {
    assert_eq!(engine.key_index.len(), engine.hints.len());
    let hints: Vec<_> = sorted_hints(engine)
        .into_iter()
        .map(|hint| {
            assert_eq!(engine.key_index.get(&hint.key), Some(&hint.id));
            assert_eq!(hint.trigger_causal_ids.len(), 1);
            json!({
                "id": hint.id, "key": hint.key, "actionKind": hint.action_kind,
                "state": hint.state, "causalId": hint.trigger_causal_ids[0]
            })
        })
        .collect();
    let surfaced: Vec<_> = surface_policy_hints_filtered(engine, None, Some("one"))
        .into_iter()
        .map(|hint| hint.id)
        .collect();
    json!({"hints": hints, "surfaced": surfaced})
}

fn run(name: &str, count: usize, kind: &str, ops: &[usize]) -> Value {
    let mut engine = discover(count, kind);
    // Even after removal, an index continues to identify the original hint.
    let ids: Vec<_> = sorted_hints(&engine)
        .into_iter()
        .map(|hint| hint.id.clone())
        .collect();
    let before = view(&engine);
    let mut steps = Vec::new();
    for &index in ops {
        let id = ids.get(index).map(String::as_str).unwrap_or("unknown-id");
        let removed = engine.retract_hint(id);
        steps.push(json!({"removed": removed, "view": view(&engine)}));
    }
    let dir = tempfile::tempdir().unwrap();
    PolicyStore::new(dir.path()).save(&engine).unwrap();
    assert!(dir.path().join("policies.cog").is_file());
    let reopened = view(&PolicyStore::new(dir.path()).load().unwrap());
    let last = steps.last().map_or(&before, |step| &step["view"]);
    assert_eq!(&reopened, last, "{name}");
    json!({
        "name": name,
        "input": {"count": count, "kind": kind, "ops": ops},
        "expected": {"before": before, "steps": steps, "reopened": reopened}
    })
}

fn main() {
    let cases = [
        run("empty-engine", 0, "positive", &[0]),
        run("untouched", 1, "positive", &[]),
        run("missing-id", 1, "positive", &[1]),
        run("repeat-only-hint", 1, "positive", &[0, 0]),
        run("forward", 2, "positive", &[0, 1]),
        run("reverse", 2, "positive", &[1, 0]),
        run("middle-twice", 3, "positive", &[1, 1]),
        run("refill-from-fourth", 4, "positive", &[0]),
        run("hidden-then-visible", 5, "positive", &[3, 1]),
        run("successive-refills", 5, "negative", &[1, 3, 0]),
        run("missing-between-removals", 2, "negative", &[0, 9, 1]),
        run("preserve-warning", 2, "neutral", &[1]),
        run("remove-warnings", 3, "neutral", &[2, 0, 1]),
        run("remove-generated", 1, "untrusted", &[0]),
        run("refill-generated", 4, "untrusted", &[2, 2]),
        run("unsurfaced-candidate", 2, "moderate", &[0]),
        run("repeat-candidate", 3, "moderate", &[2, 2, 0]),
    ];
    println!(
        "{}",
        json!({
            "schemaVersion": 1,
            "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor": "src/policy.rs:L254-L261",
            "cases": cases
        })
    );
}
