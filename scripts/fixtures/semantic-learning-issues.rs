use aura::{
    semantic_learner::{LearnerConfig, SemanticLearnerEngine},
    synonym::SynonymRing,
};
use serde_json::{json, Value};

fn row(
    name: &str,
    issue: &str,
    words: (&str, &str),
    config: (usize, usize, f32),
    prior: Option<(&str, &str)>,
    times: usize,
) -> Value {
    let (min_cooccurrence, max_pairs, min_overlap) = config;
    let mut learner = SemanticLearnerEngine::new(LearnerConfig {
        min_cooccurrence,
        max_pairs,
        min_overlap,
    });
    let mut ring = SynonymRing::new();
    if let Some((a, b)) = prior {
        ring.add_pair(a, b);
    }
    let split = |s: &str| s.split_whitespace().map(str::to_owned).collect::<Vec<_>>();
    let (left, right) = (split(words.0), split(words.1));
    for _ in 0..times {
        learner.observe(&left, &right)
    }
    let injected = learner.extract_and_inject(&mut ring);
    json!({"name":name,"issue":issue,"input":{"left":left,"right":right,"minCooccurrence":min_cooccurrence,"maxPairs":max_pairs,"minOverlap":min_overlap,"known":prior,"times":times},
 "expected":{"tracked":learner.tracked_pairs(),"injected":injected,"size":ring.len()}})
}

fn main() {
    let cases = [
        row(
            "one repeated word",
            "UP-118",
            ("credit credit credit", "debit"),
            (3, 10000, 0.3),
            None,
            1,
        ),
        row(
            "both orientations",
            "UP-118",
            ("fast quick", "quick fast"),
            (2, 10000, 0.3),
            None,
            1,
        ),
        row(
            "overflow with strong edges",
            "UP-119",
            ("alpha", "bravo charlie delta echo"),
            (1, 1, 0.3),
            None,
            1,
        ),
        row(
            "overflow weak purge",
            "UP-119",
            ("alpha", "bravo charlie"),
            (3, 1, 0.3),
            None,
            2,
        ),
        row(
            "zero capacity",
            "UP-119",
            ("rapid", "swift"),
            (1, 0, 0.3),
            None,
            1,
        ),
        row(
            "no overlap minimum",
            "UP-120",
            ("north", "south"),
            (3, 10000, 0.0),
            None,
            3,
        ),
        row(
            "full overlap minimum",
            "UP-120",
            ("north", "south"),
            (3, 10000, 1.0),
            None,
            3,
        ),
        row(
            "known left",
            "UP-121",
            ("alpha", "zoo"),
            (3, 10000, 0.3),
            Some(("alpha", "omega")),
            3,
        ),
        row(
            "known right",
            "UP-121",
            ("alpha", "zoo"),
            (3, 10000, 0.3),
            Some(("zoo", "omega")),
            3,
        ),
    ];
    let mut stronger = 0;
    for _ in 0..64 {
        let mut learner = SemanticLearnerEngine::new(LearnerConfig::default());
        let mut ring = SynonymRing::new();
        for i in 0..12 {
            learner.observe(
                &["anchor".into()],
                &[if i < 3 {
                    "approach".into()
                } else {
                    "apply".into()
                }],
            );
        }
        assert_eq!(learner.extract_and_inject(&mut ring), 1);
        stronger += usize::from(ring.contains("apply"));
    }
    eprintln!("UP-121 stronger edge selected {stronger}/64");
    println!(
        "{}",
        json!({"schemaVersion":1,"sourceAnchor":"src/semantic_learner.rs:L11-L87","upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f","cases":cases})
    );
}
