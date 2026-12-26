// Drive actual belief resolution, bounded reranking, admission and activation.
#[allow(dead_code)]
mod experiment {
    include!("belief-rerank.rs");
    use aura::{
        graph::SessionTracker,
        recall::{activate_and_strengthen, suppress_resolved_losing_hypotheses},
    };
    use std::collections::HashMap;
    fn dump(page: &[(f32, Record)]) -> Value {
        json!(page
            .iter()
            .map(|(s, r)| json!({"id":r.id,"score":bits(*s)}))
            .collect::<Vec<_>>())
    }
    fn run(name: &str, role: Role, world: &str, scar: bool, n: usize) -> Value {
        let mut winner = record("a", "lunar launch", 0.9);
        winner.namespace = "lab".into();
        if scar {
            winner.tags = vec!["consequence-support".into(), "consequence-refute".into()];
        }
        let mut engine = BeliefEngine::new();
        bind(&mut engine, &winner, role);
        let b = engine.beliefs.get_mut("belief-a").unwrap();
        match world {
            "Refuted" => {
                assert!(b.refute_by_world());
                assert!(!b.confirm_by_world());
            }
            "Confirmed" => {
                assert!(b.confirm_by_world());
            }
            "EvidenceDebt" => {}
            _ => unreachable!(),
        }
        assert_eq!(format!("{:?}", b.world_verdict), world);
        let state = format!("{:?}", b.state);
        let mut rows = vec![(1f32, winner)];
        if role == Winner {
            rows.push((0.99, record("other-a", "Competing observation", 0.2)));
        }
        while rows.len() < n {
            let i = rows.len();
            rows.push((
                1. - i as f32 / 10.,
                record(&format!("r{i}"), &format!("lunar entry {i}"), 0.7),
            ));
        }
        for (_, r) in &mut rows {
            r.namespace = "lab".into();
        }
        let mut records: HashMap<_, _> = rows
            .iter()
            .map(|(_, r)| (r.id.clone(), r.clone()))
            .collect();
        let before = records["a"].activation_count;
        let hits = rows
            .iter()
            .map(|(s, r)| json!({"id":r.id,"content":r.content,"score":bits(*s),"tags":r.tags}))
            .collect::<Vec<_>>();
        let top = n / 2;
        let report = apply_belief_rerank(&mut rows, &engine, top);
        let reranked = dump(&rows);
        let removed = suppress_resolved_losing_hypotheses(&mut rows, &engine);
        rows.truncate(top);
        activate_and_strengthen(&rows, &mut records, &mut SessionTracker::new(), None);
        let after = records["a"].activation_count;
        let b = &engine.beliefs["belief-a"];
        assert_eq!(after, before + 1);
        assert_eq!(removed, usize::from(role == Winner));
        assert_eq!(rows[0].1.id, "a");
        json!({"issue":"UP-139","name":name,"input":{"hits":hits,"topK":top,"role":role,"world":world},"expected":{"states":[state,format!("{:?}",b.world_verdict),format!("{:?}",records["a"].route_state_class())],"applied":report.was_applied,"reranked":reranked,"removed":removed,"hits":dump(&rows),"winnerActivations":after-before}})
    }
    pub fn emit() {
        let cases = vec![
            run("world-winner", Winner, "Refuted", false, 4),
            run("marked-winner", Winner, "Confirmed", true, 4),
            run("short-world-winner", Winner, "Refuted", false, 2),
            run("marked-debt", Winner, "EvidenceDebt", true, 2),
            run("world-singleton", Singleton, "Refuted", false, 4),
            run("marked-singleton", Singleton, "Confirmed", true, 4),
        ];
        println!("{}",serde_json::to_string_pretty(&json!({"schemaVersion":1,"upstreamCommit":COMMIT,"sourceAnchor":"src/recall.rs:L1976-L2139","cases":cases})).unwrap());
    }
}
fn main() {
    experiment::emit()
}
