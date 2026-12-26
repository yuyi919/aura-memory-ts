// Include the shared synthetic constructors. The three rerankers here are unmodified.
#[allow(dead_code)]
mod diagnostics {
    include!("layer-feedback.rs");
    use aura::{
        concept::{ConceptCandidate, ConceptEngine, ConceptState},
        recall::{apply_causal_rerank, apply_concept_rerank, apply_policy_rerank},
        Level, Record,
    };
    use std::collections::BTreeMap;
    type Page = Vec<(f32, Record)>;

    fn page(n: usize, step: f32) -> Page {
        (0..n)
            .map(|i| {
                let mut row = Record::new(format!("entry {i}"), Level::Working);
                row.namespace = "ops".into();
                row.id = format!("r{i}");
                (1. - i as f32 * step, row)
            })
            .collect()
    }
    fn dump(rows: &Page) -> Value {
        Value::Array(
            rows.iter()
                .map(|(score, r)| json!({"id":r.id,"content":r.content,"score":hex(*score)}))
                .collect(),
        )
    }
    fn cause(strength: f32, state: CausalState, causes: &[&str], effects: &[&str]) -> CausalEngine {
        let mut engine = CausalEngine::new();
        let mut p = pattern("c", state, strength, effects.len(), 0, None, None);
        p.cause_record_ids = causes.iter().copied().map(String::from).collect();
        p.effect_record_ids = effects.iter().copied().map(String::from).collect();
        engine.patterns.insert(p.id.clone(), p);
        engine
    }
    fn add_policy(
        engine: &mut PolicyEngine,
        key: &str,
        kind: PolicyActionKind,
        cause: &str,
        targets: &[&str],
    ) {
        let mut h = hint(key, kind, Stable, 0.82, &[]);
        h.last_updated = 500.;
        h.supporting_record_ids = targets.iter().copied().map(String::from).collect();
        h.cause_record_ids = vec![cause.into()];
        engine.hints.insert(h.id.clone(), h);
    }
    fn candidate(strength: f32) -> Value {
        let mut rows = page(5, 0.1);
        let input = dump(&rows);
        let engine = cause(
            strength,
            CausalState::Candidate,
            &["r1", "r2"],
            &["r0", "r3"],
        );
        let r = apply_causal_rerank(&mut rows, &engine, 5);
        assert!(!r.was_applied && r.skip_reason == "no causal coverage");
        json!({"issue":"UP-136","name":format!("candidate-{}",hex(strength)),
   "input":{"hits":input,"strength":hex(strength)},"expected":{"hits":dump(&rows),"reason":r.skip_reason,"coverage":hex(r.causal_coverage)}})
    }
    fn refuted(index: usize) -> Value {
        let mut rows = page(5, 0.1);
        let tags = vec![
            "consequence-support".to_string(),
            "consequence-refute".to_string(),
        ];
        rows[index].1.tags = tags.clone();
        let state = format!("{:?}", rows[index].1.route_state_class());
        assert_eq!(state, "Refuted");
        let input = dump(&rows);
        let id = rows[index].1.id.clone();
        let e = cause(0.8, CausalState::Stable, &["r1", "r2"], &["r0", "r3"]);
        let report = apply_causal_rerank(&mut rows, &e, 5);
        assert!(report.was_applied && rows[index].0 > 1. - index as f32 * 0.1);
        json!({"issue":"UP-138","name":format!("refuted-{id}"),"input":{"hits":input,"id":id,"tags":tags},"expected":{"hits":dump(&rows),"state":state,"coverage":hex(report.causal_coverage)}})
    }
    fn conflict() -> Value {
        let mut counts = BTreeMap::new();
        let mut observed = BTreeMap::new();
        let base = page(5, 0.1);
        for _ in 0..64 {
            let mut e = PolicyEngine::new();
            add_policy(&mut e, "p", Prefer, "r2", &["r0", "r2"]);
            add_policy(&mut e, "a", Avoid, "r3", &["r0", "r3"]);
            let mut rows = base.clone();
            let r = apply_policy_rerank(&mut rows, &e, 5);
            assert!(r.was_applied);
            let score = hex(rows.iter().find(|(_, row)| row.id == "r0").unwrap().0);
            *counts.entry(score.clone()).or_insert(0) += 1;
            observed.insert(score,json!({"hits":dump(&rows),"coverage":hex(r.policy_coverage),"average":hex(r.avg_policy_multiplier)}));
        }
        eprintln!("UP-137 direction {counts:?}");
        assert_eq!(observed.len(), 2);
        json!({"issue":"UP-137","name":"distinct causes with shared support",
   "input":{"hits":dump(&base),"strength":hex(0.82)},"expected":observed.into_values().collect::<Vec<_>>()})
    }
    fn moves(layer: &str) -> Value {
        let mut rows = page(if layer == "two-avoids" { 5 } else { 8 }, 0.001);
        let input = dump(&rows);
        let front = ["r0", "r1", "r2", "r3"];
        let back = ["r4", "r5", "r6", "r7"];
        let (up, down) = match layer {
            "concept" => {
                let mut e = ConceptEngine::new();
                let item = ConceptCandidate {
                    id: "x".into(),
                    key: "ops:fact:x".into(),
                    namespace: "ops".into(),
                    semantic_type: "fact".into(),
                    belief_ids: vec!["a".into(), "b".into()],
                    record_ids: back.iter().copied().map(String::from).collect(),
                    core_terms: vec!["core".into()],
                    shell_terms: vec![],
                    tags: vec![],
                    support_mass: 1.,
                    confidence: 0.8,
                    stability: 3.,
                    cohesion: 1.,
                    abstraction_score: 0.80,
                    state: ConceptState::Stable,
                    last_updated: 0.,
                };
                e.concepts.insert(item.id.clone(), item);
                let r = apply_concept_rerank(&mut rows, &e, 4);
                (r.max_up_shift, r.max_down_shift)
            }
            "causal" => {
                let e = cause(0.80, CausalState::Stable, &front, &back);
                let r = apply_causal_rerank(&mut rows, &e, 4);
                (r.max_up_shift, r.max_down_shift)
            }
            "policy" => {
                let mut e = PolicyEngine::new();
                add_policy(&mut e, "p", Prefer, "r4", &back);
                add_policy(&mut e, "a", Avoid, "r0", &front);
                let r = apply_policy_rerank(&mut rows, &e, 4);
                (r.max_up_shift, r.max_down_shift)
            }
            "two-avoids" => {
                let mut e = PolicyEngine::new();
                add_policy(&mut e, "a", Avoid, "r0", &["r0", "r1"]);
                add_policy(&mut e, "b", Avoid, "r2", &["r1", "r2"]);
                let r = apply_policy_rerank(&mut rows, &e, 4);
                (r.max_up_shift, r.max_down_shift)
            }
            _ => unreachable!(),
        };
        assert!(up > 2 || down > 2);
        json!({"issue":"UP-135","name":layer,"input":{"hits":input},"expected":{"hits":dump(&rows),"up":up,"down":down}})
    }
    pub fn emit() {
        let cases = vec![
            candidate(0.65),
            candidate(0.70),
            candidate(f32::from_bits(0.75f32.to_bits() - 1)),
        ];
        println!("{}",serde_json::to_string_pretty(&json!({"schemaVersion":1,"upstreamCommit":COMMIT,"sourceAnchor":"src/recall.rs:L2392-L3055","cases":cases,"refuted":[refuted(0),refuted(1)],"overlap":[conflict()],"shifts":[moves("concept"),moves("causal"),moves("policy"),moves("two-avoids")]})).unwrap());
    }
}
fn main() {
    diagnostics::emit()
}
