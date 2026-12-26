use aura::{
    semantic_learner::{LearnerConfig, SemanticLearnerEngine},
    synonym::SynonymRing,
};
use serde_json::{json, Value};
use std::collections::BTreeSet;

type Step<'a> = (&'a [&'a str], &'a [&'a str]);

// SynonymRing has no key iterator. Probe all words seen so far and canonicalize
// only the unordered membership returned by get(), including the initial pairs.
fn pairs(ring: &SynonymRing, words: &BTreeSet<String>) -> Vec<Value> {
    let mut edges = BTreeSet::new();
    let mut keys = 0;
    for left in words {
        if let Some(neighbors) = ring.get(left) {
            keys += 1;
            for right in neighbors {
                if left < right {
                    edges.insert((left, right));
                }
            }
        }
    }
    assert_eq!(keys, ring.len());
    edges
        .into_iter()
        .map(|(left, right)| json!({ "left": left, "right": right }))
        .collect()
}

fn case(
    name: &str,
    min_cooccurrence: usize,
    max_pairs: usize,
    known: &[(&str, &str)],
    steps: &[Step<'_>],
) -> Value {
    let mut learner = SemanticLearnerEngine::new(LearnerConfig {
        min_cooccurrence,
        max_pairs,
        ..Default::default()
    });
    let mut ring = SynonymRing::new();
    let mut words = BTreeSet::new();
    let mut initial = Vec::new();
    for &(left, right) in known {
        ring.add_pair(left, right);
        words.extend([left.to_lowercase(), right.to_lowercase()]);
        initial.push(json!({ "left": left, "right": right }));
    }

    let mut observations = Vec::new();
    let mut expected = Vec::new();
    for &(left, right) in steps {
        let strings = |tokens: &[&str]| tokens.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        let left = strings(left);
        let right = strings(right);
        observations.push(json!({ "left": left, "right": right }));
        words.extend(left.iter().chain(&right).map(|s| s.to_lowercase()));
        learner.observe(&left, &right);
        let injected = learner.extract_and_inject(&mut ring);
        expected.push(json!({
            "cycle": learner.cycle_count.to_string(),
            "tracked": learner.tracked_pairs(),
            "injected": injected,
            "size": ring.len(),
            "pairs": pairs(&ring, &words)
        }));
    }
    json!({
        "name": name,
        "input": {
            "minCooccurrence": min_cooccurrence, "maxPairs": max_pairs,
            "known": initial, "steps": observations
        },
        "expected": expected
    })
}

fn main() {
    let fast: Step = (&["fast"], &["quick"]);
    let small: Step = (&["small"], &["tiny"]);
    let cases = [
        case("empty-cycles", 3, 10_000, &[], &[(&[], &[]), (&[], &[])]),
        case(
            "empty-left-then-right",
            1,
            1,
            &[],
            &[(&[], &["fast"]), (&["quick"], &[])],
        ),
        case(
            "empty-words",
            1,
            1,
            &[],
            &[(&[""], &["fast"]), (&["quick"], &[""])],
        ),
        case(
            "short-ascii-both-sides",
            1,
            1,
            &[],
            &[(&["a", "ab"], &["alpha"]), (&["beta"], &["c", "cd"])],
        ),
        case(
            "two-byte-scalars",
            1,
            1,
            &[],
            &[(&["É", "Я", "λ"], &["letter"]), (&["letter"], &["é"])],
        ),
        case("three-ascii-bytes", 1, 1, &[], &[(&["big"], &["fat"])]),
        case("three-byte-scalars", 1, 1, &[], &[(&["猫"], &["貓"])]),
        case(
            "mixed-byte-lengths",
            1,
            1,
            &[],
            &[(&["", "go", "é", "été"], &["夏", "a", "ab"])],
        ),
        case(
            "exactly-three-after-combining",
            1,
            1,
            &[],
            &[(&["É", "E\u{301}"], &["accent"])],
        ),
        case(
            "lowercase-expands-to-three-bytes",
            2,
            1,
            &[],
            &[(&["İ"], &["Dotted"]), (&["DOTTED"], &["i\u{307}"])],
        ),
        case(
            "lowercase-shrinks-below-three-bytes",
            1,
            1,
            &[],
            &[(&["K", "ẞ"], &["symbol"])],
        ),
        case(
            "equal-after-lowercase",
            1,
            1,
            &[],
            &[(&["FaSt"], &["FAST"]), (&["İ"], &["i\u{307}"])],
        ),
        case(
            "final-sigma",
            2,
            1,
            &[],
            &[(&["ΟΣ"], &["end"]), (&["End"], &["ος"])],
        ),
        case(
            "distinct-final-and-medial-sigma",
            1,
            1,
            &[],
            &[(&["ΟΣ"], &["οσ"])],
        ),
        case(
            "no-unicode-normalization",
            1,
            1,
            &[],
            &[(&["CAFÉ"], &["cafe\u{301}"])],
        ),
        case(
            "utf8-order-vs-utf16",
            1,
            2,
            &[],
            &[(&["😀"], &["\u{e000}"]), (&["𐀀"], &["𐀁"])],
        ),
        case(
            "cross-language",
            2,
            1,
            &[],
            &[(&["КІТ"], &["猫"]), (&["猫"], &["кіт"])],
        ),
        case(
            "preserve-phrases-and-punctuation",
            1,
            1,
            &[],
            &[(&["New York"], &["N.Y.C."])],
        ),
        case(
            "literal-property-names",
            1,
            1,
            &[],
            &[(&["__proto__"], &["constructor"])],
        ),
        case(
            "reverse-and-mix-case",
            2,
            1,
            &[],
            &[(&["Quick"], &["fast"]), (&["FAST"], &["QUICK"])],
        ),
        case("default-threshold-and-capacity", 3, 10_000, &[], &[fast; 3]),
        case("one-below-higher-threshold", 5, 1, &[], &[small; 4]),
        case("reach-and-pass-higher-threshold", 5, 1, &[], &[small; 6]),
        case(
            "gap-between-observations",
            2,
            1,
            &[],
            &[(&["large"], &["big"]), (&[], &[]), (&["big"], &["large"])],
        ),
        case(
            "repeat-extraction-preserves-ring",
            1,
            1,
            &[],
            &[
                (&["car"], &["auto"]),
                (&[], &[]),
                (&[], &[]),
                (&["AUTO"], &["CAR"]),
            ],
        ),
        case(
            "known-only",
            2,
            1,
            &[("tiny", "Small"), ("猫", "Cat")],
            &[(&[], &[]), (&[], &[])],
        ),
        case(
            "known-canonical-left",
            1,
            1,
            &[("Swift", "FAST")],
            &[(&["quick"], &["Fast"]), (&["FAST"], &["quick"])],
        ),
        case(
            "known-pair-reobserved",
            1,
            1,
            &[("Car", "Auto")],
            &[(&["AUTO"], &["CAR"])],
        ),
        case(
            "known-and-new-pairs",
            1,
            2,
            &[("Large", "Big")],
            &[(&["猫"], &["CAT"]), (&["quick"], &["Fast"]), (&[], &[])],
        ),
        case(
            "interleaved-disjoint-pairs",
            2,
            2,
            &[],
            &[
                (&["cold"], &["icy"]),
                (&["hot"], &["warm"]),
                (&["icy"], &["COLD"]),
                (&["warm"], &["Hot"]),
            ],
        ),
        // Only the two disjoint pairs seen earlier reach the threshold together.
        case(
            "parallel-disjoint-confirmations",
            2,
            4,
            &[],
            &[
                (&["fast"], &["quick"]),
                (&["small"], &["tiny"]),
                (&["small", "fast"], &["quick", "tiny"]),
                (&[], &[]),
            ],
        ),
    ];
    println!(
        "{}",
        json!({
            "schemaVersion": 1,
            "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor": "src/semantic_learner.rs:L11-L87",
            "cases": cases
        })
    );
}
