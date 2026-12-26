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

fn run(
    n: usize,
    kind: &str,
    next: &str,
    step: f64,
    words: (&str, &str),
    empty: bool,
    min_cooccurrence: u32,
) -> Value {
    let dir = tempfile::tempdir().unwrap();
    let storage = AuraStorage::new(dir.path()).unwrap();
    let learner = SemanticLearner::new(
        dir.path(),
        LearnerConfig {
            min_cooccurrence,
            ..Default::default()
        },
    )
    .unwrap();
    for i in 0..n {
        let label = if i < 2 && kind == "together" {
            "same".to_string()
        } else {
            format!("group{i}")
        };
        let target = if i == 0 && next != "none" {
            Some("0001".to_owned())
        } else if i == 1 && next == "both" {
            Some("0000".to_owned())
        } else {
            None
        };
        let word = if i == 0 {
            words.0
        } else if i == 1 {
            words.1
        } else {
            words.0
        };
        storage.update_header(fixture(
            i,
            &label,
            if i <= 1 {
                (i as f64) * step
            } else if n == 3 {
                9999.
            } else {
                (i as f64) * step
            },
            word,
            if empty { vec![] } else { vec![i as u16] },
            target,
        ));
    }
    let r = learner.run_cycle(&storage).unwrap();
    assert!(!r.timed_out);
    let m = LearnedCanonicalMap::load(&dir.path().join(".aura.learned")).unwrap();
    assert_eq!(m.entries.len(), r.candidates_extracted);
    let mut maps = m.entries.into_iter().collect::<Vec<_>>();
    maps.sort_by(|a, b| a.0.cmp(&b.0));
    let candidates=maps.into_iter().map(|(token,entry)|json!({"token":token,"canonical":entry.canonical,"source":format!("{:?}",entry.source),"confidence":format!("{:08x}",entry.confidence.to_bits())})).collect::<Vec<_>>();
    json!({"cooccurrencePairs":r.cooccurrence_pairs,"gapsFound":r.gaps_found,"candidates":candidates,"active":r.total_active})
}

fn row(
    issue: &str,
    name: &str,
    n: usize,
    dna: &str,
    next: &str,
    step: f64,
    empty: bool,
    min: u32,
) -> Value {
    let expected = run(n, dna, next, step, ("credit", "debit"), empty, min);
    json!({"issue":issue,"name":name,"input":{"n":n,"dna":dna,"links":next,"step":step,"empty":empty,"minimum":min},"expected":expected})
}

fn main() {
    let cases = [
        row(
            "UP-126",
            "51 followers",
            52,
            "distinct",
            "none",
            1.,
            false,
            2,
        ),
        row(
            "UP-126",
            "100 followers",
            101,
            "distinct",
            "none",
            1.,
            false,
            2,
        ),
        row("UP-127", "DNA alone", 2, "together", "none", 400., false, 1),
        row(
            "UP-127",
            "window alone",
            2,
            "distinct",
            "none",
            300.,
            false,
            1,
        ),
        row(
            "UP-127",
            "DNA plus window",
            2,
            "together",
            "none",
            1.,
            false,
            2,
        ),
        row(
            "UP-127",
            "three sources",
            2,
            "together",
            "forward",
            1.,
            false,
            2,
        ),
        row(
            "UP-127",
            "uneven frequency",
            3,
            "together",
            "forward",
            1.,
            false,
            2,
        ),
        row(
            "UP-128",
            "missing vectors",
            2,
            "together",
            "none",
            1.,
            true,
            2,
        ),
        row(
            "UP-129",
            "reciprocal chain",
            2,
            "distinct",
            "both",
            500.,
            false,
            2,
        ),
        row(
            "UP-129",
            "reciprocal plus two",
            2,
            "together",
            "both",
            1.,
            false,
            2,
        ),
    ];
    let mut alpha = 0;
    for _ in 0..64 {
        let observed = run(
            2,
            "distinct",
            "forward",
            500.,
            ("alpha beta", "gamma"),
            false,
            1,
        );
        let result = observed["candidates"][0]["canonical"].as_str().unwrap();
        assert!(result == "alpha" || result == "beta");
        alpha += usize::from(result == "alpha");
    }
    eprintln!("UP-130 gamma mapped to alpha {alpha}/64");
    println!(
        "{}",
        json!({"schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f","sourceAnchor":"src/learner.rs:L560-L780","cases":cases})
    );
}
