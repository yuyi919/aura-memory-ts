use aura::{
    background_brain::MaintenanceConfig, belief::BeliefEngine, cognitive_store::CognitiveStore,
    sdr::SDRInterpreter, Aura, Level, Record,
};
use serde_json::{json, Value};
use std::collections::HashMap;

const FIRST: &str = "The observatory stores photometry logs in a green cabinet.";
const OTHER: &str = "季度财务报销票据的审批已被取消，请退还全部款项。";

fn row(id: &str, content: &str) -> Record {
    let mut r = Record::new(content.into(), Level::Working);
    r.id = id.into();
    r.namespace = "ops".into();
    r.semantic_type = "fact".into();
    r.tags = vec!["topic".into()];
    r.strength = 0.8;
    r.pinned = true;
    r.salience = 0.2;
    r
}

fn observe(a: &Aura) -> Value {
    let cycle = a.run_maintenance();
    json!({"computed":cycle.hotspots.sdr_vectors_computed,"reused":cycle.hotspots.sdr_vectors_reused,
 "beliefs":cycle.belief.total_beliefs,"grouped":a.get_belief_for_record("b").is_some()})
}

fn edit(swap: bool) -> Value {
    let (before, after) = if swap { (FIRST, OTHER) } else { (OTHER, FIRST) };
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().to_str().unwrap();
    {
        let store = CognitiveStore::new(dir.path()).unwrap();
        store
            .append_atomic_upserts(&[row("a", FIRST), row("b", before)])
            .unwrap();
        store.close().unwrap();
    }
    let setup = || {
        let a = Aura::open(path).unwrap();
        a.configure_maintenance(MaintenanceConfig {
            consolidation_enabled: false,
            ..MaintenanceConfig::default()
        });
        a
    };
    let (initial, warm) = {
        let a = setup();
        let initial = observe(&a);
        let edited = a
            .update("b", Some(after), None, None, None, None, None)
            .unwrap()
            .unwrap();
        assert_eq!(edited.content, after);
        let warm = observe(&a);
        a.close().unwrap();
        (initial, warm)
    };
    let a = setup();
    assert_eq!(a.get("b").unwrap().content, after);
    let cold = observe(&a);
    a.close().unwrap();
    assert_eq!(initial["grouped"], swap);
    assert_eq!(warm["grouped"], swap);
    assert_eq!(cold["grouped"], !swap);
    json!({"name":if swap{"separate"}else{"join"},"issue":"UP-096","input":{"first":FIRST,"before":before,"after":after},"expected":{"initial":initial,"warm":warm,"cold":cold}})
}

fn pair(a: Vec<u16>, b: Vec<u16>) -> Value {
    let records = HashMap::from([("a".into(), row("a", FIRST)), ("b".into(), row("b", OTHER))]);
    let score = SDRInterpreter::default().tanimoto_sparse(&a, &b);
    let mut engine = BeliefEngine::new();
    let report =
        engine.update_with_sdr(&records, &HashMap::from([("a".into(), a), ("b".into(), b)]));
    json!({"score":format!("{:08x}",score.to_bits()),"groups":report.total_beliefs})
}

fn main() {
    let cases: Vec<_> = [
        (20u16, 0u16),
        (20, 2),
        (20, 3),
        (20, 4),
        (10000, 1499),
        (10000, 1500),
        (10000, 1501),
        (4096, 4096),
        (1000, 599),
        (1000, 600),
    ]
    .into_iter()
    .map(|(span, shared)| {
        let end = (span + shared) / 2;
        let actual = pair((0..end).collect(), (end - shared..span).collect());
        json!({"input":{"span":span,"shared":shared},"expected":actual})
    })
    .collect();
    let s = SDRInterpreter::default();
    let right = "The observatory stores seasonal readings in an isolated server.";
    let mid = pair(s.text_to_sdr(FIRST, false), s.text_to_sdr(right, false));
    assert_eq!(mid["groups"], 1);
    let exception = json!({"issue":"UP-099","name":"threshold-comment","input":{"first":FIRST,"other":right},"expected":mid});
    println!(
        "{}",
        json!({"schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f","sourceAnchor":"src/belief.rs:L839-L1056","cases":cases,"observations":[edit(true),edit(false),exception]})
    )
}
