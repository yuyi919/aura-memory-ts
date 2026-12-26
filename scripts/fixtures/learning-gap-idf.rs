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
fn frequencies(n: usize, df: usize, support: usize, swap: bool) -> Value {
    assert!(1 <= df && df < n);
    let d = tempfile::tempdir().unwrap();
    let storage = AuraStorage::new(d.path()).unwrap();
    let learner = SemanticLearner::new(d.path(), LearnerConfig::default()).unwrap();
    for i in 0..n {
        let label = if i < 2 {
            "together".to_string()
        } else {
            format!("separate{i}")
        };
        let word = match i {
            0 if swap => "south",
            0 => "north",
            1 if swap => "north",
            1 => "south",
            _ if i <= df => "north",
            _ => "filler",
        };
        let next = if i == 0 && support == 3 {
            Some("0001".into())
        } else {
            None
        };
        let time = if i < 2 { i as f64 } else { i as f64 * 1000.0 };
        storage.update_header(fixture(i, &label, time, word, vec![i as u16], next));
    }
    let report = learner.run_cycle(&storage).unwrap();
    assert_eq!(report.cooccurrence_pairs, 1);
    assert_eq!(report.gaps_found, 1);
    assert!(!report.timed_out);
    let map = LearnedCanonicalMap::load(&d.path().join(".aura.learned")).unwrap();
    assert_eq!(map.entries.len(), report.candidates_extracted);
    assert!(map.entries.len() <= 1);
    let winner=map.entries.iter().next().map(|(token,entry)|json!({
 "token":token,"canonical":entry.canonical,"confidence":format!("{:08x}",entry.confidence.to_bits()),
 "source":format!("{:?}",entry.source)
 }));
    json!({"issue":"UP-127","name":format!("{n}-{df}-{support}-{swap}"),
 "input":{"documents":n,"frequency":df,"support":support,"swap":swap},
 "expected":{"candidate":winner,"active":report.total_active,"gaps":report.gaps_found,"cooccurrences":report.cooccurrence_pairs}})
}
fn main() {
    let mut cases = vec![];
    for (n, df) in [
        (2, 1),
        (3, 2),
        (4, 2),
        (4, 3),
        (5, 2),
        (7, 3),
        (8, 4),
        (9, 3),
        (9, 4),
        (10, 5),
        (16, 4),
        (16, 5),
        (17, 3),
        (19, 7),
        (23, 6),
        (27, 8),
        (27, 9),
        (27, 10),
        (31, 4),
        (32, 10),
        (49, 7),
        (63, 5),
        (64, 8),
        (64, 15),
        (64, 16),
        (64, 17),
        (81, 8),
        (100, 9),
        (100, 10),
        (100, 11),
        (127, 20),
        (257, 13),
    ] {
        for support in [2, 3] {
            cases.push(frequencies(n, df, support, (df + support) % 2 == 0));
        }
    }
    println!(
        "{}",
        json!({"schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f","sourceAnchor":"src/learner.rs:L719-L767","cases":cases})
    );
}
