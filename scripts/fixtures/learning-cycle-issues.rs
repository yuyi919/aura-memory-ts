use aura::{
    learner::{LearnedCanonicalMap, LearnerConfig, SemanticLearner},
    storage::{AuraStorage, StoredHeader},
};
use parking_lot::RwLock;
use std::sync::{
    atomic::{AtomicU32, AtomicU64},
    Arc,
};
fn fixture(
    i: usize,
    dna: &str,
    t: f64,
    text: &str,
    sdr_indices: Vec<u16>,
    next: Option<String>,
) -> Arc<StoredHeader> {
    let unit = || AtomicU32::new(1.0_f32.to_bits());
    Arc::new(StoredHeader {
        id: format!("{i:04}"),
        dna: dna.into(),
        timestamp: AtomicU64::new(t.to_bits()),
        intensity: unit(),
        stability: unit(),
        decay_velocity: unit(),
        entropy: unit(),
        sdr_indices,
        text: text.into(),
        next_id: RwLock::new(next),
    })
}
use serde_json::{json, Value};

fn scenario(issue: &str, name: &str, seed: bool, words: &[&str]) -> Value {
    let dir = tempfile::tempdir().unwrap();
    let storage = AuraStorage::new(dir.path()).unwrap();
    let learner = SemanticLearner::new(
        dir.path(),
        LearnerConfig {
            min_cooccurrence: 1,
            ..Default::default()
        },
    )
    .unwrap();
    if seed {
        learner.seed(&[("gamma", "alpha")]);
    }
    let mut results = Vec::new();
    for &target in words {
        storage.header_cache.write().clear();
        if !target.is_empty() {
            storage.update_header(fixture(
                0,
                "layer0",
                0.,
                target,
                vec![0],
                Some("0001".into()),
            ));
            storage.update_header(fixture(1, "layer1", 500., "gamma", vec![1], None));
        }
        let report = learner.run_cycle(&storage).unwrap();
        let map = LearnedCanonicalMap::load(&dir.path().join(".aura.learned")).unwrap();
        assert!(!report.timed_out);
        assert!(map.entries.len() <= 1);
        let item = map.entries.get("gamma").map(|entry| {
            json!({
            "canonical":entry.canonical, "confidence":format!("{:08x}",entry.confidence.to_bits()),
            "observations":entry.observations,"source":format!("{:?}",entry.source)
            })
        });
        results.push(json!({"item":item,"active":report.total_active,"new":report.new_pairs,"confirmed":report.confirmed_pairs,"decayed":report.decayed_pairs}));
    }
    json!({"issue":issue,"name":name,"input":{"seed":seed,"targets":words},"expected":results})
}
fn main() {
    let mut blanks = vec!["alpha"];
    blanks.extend([""; 36]);
    let cases = [
        scenario(
            "UP-131",
            "opposing confirmations",
            false,
            &["alpha", "beta", "beta"],
        ),
        scenario("UP-131", "opposing a seed", true, &["beta", "beta"]),
        scenario("UP-132", "seed changed then expired", true, &blanks),
        scenario("UP-133", "below persistence threshold", false, &["alpha"]),
    ];
    let mut kept = 0;
    for _ in 0..64 {
        let dir = tempfile::tempdir().unwrap();
        let storage = AuraStorage::new(dir.path()).unwrap();
        let learner = SemanticLearner::new(
            dir.path(),
            LearnerConfig {
                min_cooccurrence: 1,
                max_learned_pairs: 1,
                ..Default::default()
            },
        )
        .unwrap();
        for (j, word) in ["alpha", "bravo", "charlie", "delta"]
            .into_iter()
            .enumerate()
        {
            storage.update_header(fixture(
                j,
                &format!("layer{j}"),
                j as f64 * 500.,
                word,
                vec![j as u16],
                if j % 2 == 0 {
                    Some(format!("{:04}", j + 1))
                } else {
                    None
                },
            ));
        }
        let report = learner.run_cycle(&storage).unwrap();
        assert_eq!(report.new_pairs, 2);
        let map = LearnedCanonicalMap::load(&dir.path().join(".aura.learned")).unwrap();
        assert_eq!(map.entries.len(), 1);
        assert!(map.entries.contains_key("bravo") || map.entries.contains_key("delta"));
        kept += usize::from(map.entries.contains_key("bravo"));
    }
    eprintln!("UP-134 kept bravo {kept}/64");
    println!(
        "{}",
        json!({"schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f","sourceAnchor":"src/learner.rs:L787-L875","cases":cases})
    );
}
