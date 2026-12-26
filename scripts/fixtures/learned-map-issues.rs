use aura::learner::{LearnerConfig, SemanticLearner};
use serde_json::{json, Value};
fn observe(name: &str, issue: &str, seeds: &[(&str, &str)], text: &str, max: usize) -> Value {
    let dir = tempfile::tempdir().unwrap();
    let learner = SemanticLearner::new(
        dir.path(),
        LearnerConfig {
            max_learned_pairs: max,
            ..Default::default()
        },
    )
    .unwrap();
    let added = learner.seed(seeds);
    let pairs = seeds
        .iter()
        .map(|(k, v)| json!({"token":k,"canonical":v}))
        .collect::<Vec<_>>();
    json!({"name":name,"issue":issue,"input":{"pairs":pairs,"text":text,"maxLearnedPairs":max},"expected":{"added":added,"active":learner.active_pair_count(),"text":learner.project(text)}})
}
fn main() {
    let cases = [
        observe(
            "embedded token",
            "UP-122",
            &[("car", "auto")],
            "My CAR carpet scar cargill car-1.",
            50000,
        ),
        observe(
            "unicode partial",
            "UP-122",
            &[("猫", "犬")],
            "熊猫 猫 猫咪",
            50000,
        ),
        observe(
            "negative word",
            "UP-122",
            &[("paid", "settled")],
            "paid unpaid",
            50000,
        ),
        observe("empty key", "UP-123", &[("", "ok")], "abc", 50000),
        observe("empty target", "UP-123", &[("USD", "")], "USD 10", 50000),
        observe("blank target", "UP-123", &[("usd", "  ")], "USD 10", 50000),
        observe(
            "zero seed capacity",
            "UP-125",
            &[("dog", "hound")],
            "dog",
            0,
        ),
        observe(
            "seed overflow",
            "UP-125",
            &[("dog", "hound"), ("cat", "feline")],
            "cat dog",
            1,
        ),
    ];
    let mut one_step = 0;
    for _ in 0..64 {
        let dir = tempfile::tempdir().unwrap();
        let learner = SemanticLearner::new(dir.path(), LearnerConfig::default()).unwrap();
        learner.seed(&[("foo", "bar"), ("bar", "baz")]);
        let projected = learner.project("foo");
        assert!(projected == "bar" || projected == "baz");
        one_step += usize::from(projected == "bar");
    }
    eprintln!("UP-124 single step {one_step}/64");
    println!(
        "{}",
        json!({"schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f","sourceAnchor":"src/learner.rs:L404-L490","cases":cases})
    );
}
