use aura::learner::{LearnedCanonicalMap, LearnerConfig, PairSource, SemanticLearner};
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::time::{SystemTime, UNIX_EPOCH};

type Batch<'a> = &'a [(&'a str, &'a str)];

fn bits(value: f32) -> String {
    format!("{:08x}", value.to_bits())
}

fn separator(c: char) -> bool {
    c.is_whitespace() || c.is_ascii_punctuation()
}

fn read(learner: &SemanticLearner, queries: &[&str], texts: &[&str]) -> Value {
    let projection: BTreeMap<_, _> = learner.get_projection_map().into_iter().collect();
    let pairs: Vec<_> = projection
        .iter()
        .map(|(token, canonical)| json!({ "token": token, "canonical": canonical }))
        .collect();
    let lookups: Vec<_> = queries.iter().map(|q| learner.lookup(q)).collect();
    let projected: Vec<_> = texts.iter().map(|text| learner.project(text)).collect();
    json!({
        "active": learner.active_pair_count(),
        "total": learner.total_pair_count(),
        "cycles": learner.total_cycles().to_string(),
        "projection": pairs,
        "lookups": lookups,
        "texts": projected
    })
}

fn case(
    name: &str,
    min_confidence: f32,
    batches: &[Batch<'_>],
    queries: &[&str],
    texts: &[&str],
) -> Value {
    let config = LearnerConfig {
        min_confidence,
        ..Default::default()
    };
    let directory = tempfile::tempdir().unwrap();
    let learner = SemanticLearner::new(directory.path(), config.clone()).unwrap();
    let now = || {
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_secs_f64()
    };
    let start = now();
    let mut inputs = Vec::new();
    let mut added = Vec::new();
    for batch in batches {
        let mut pairs = Vec::new();
        for &(token, canonical) in *batch {
            for word in [token, canonical] {
                assert!(!word.is_empty() && !word.contains('\0') && !word.contains(separator));
            }
            pairs.push(json!({ "token": token, "canonical": canonical }));
        }
        inputs.push(pairs);
        added.push(learner.seed(batch));
    }
    let end = now();
    let mut expected = read(&learner, queries, texts);
    learner.save().unwrap();
    drop(learner);

    let reopened = SemanticLearner::new(directory.path(), config).unwrap();
    assert_eq!(expected, read(&reopened, queries, texts), "{name}");
    let map = LearnedCanonicalMap::load(&directory.path().join(".aura.learned")).unwrap();
    assert_eq!(map.entries.len(), reopened.total_pair_count());
    assert_eq!(map.total_cycles, reopened.total_cycles());
    assert_eq!(
        map.active_count(min_confidence),
        reopened.active_pair_count()
    );
    assert_eq!(
        map.to_projection_map(min_confidence),
        reopened.get_projection_map()
    );
    for query in queries {
        assert_eq!(
            map.lookup(query, min_confidence),
            reopened.lookup(query).as_deref()
        );
    }

    // Keep substring and cascading replacements out of the ordinary replay.
    let entries: BTreeMap<_, _> = map.entries.iter().collect();
    for token in entries.keys() {
        for text in texts {
            for word in text.to_lowercase().split(separator) {
                assert!(
                    word == token.as_str() || !word.contains(token.as_str()),
                    "{name}"
                );
            }
        }
        assert!(
            entries
                .values()
                .all(|e| !e.canonical.contains(token.as_str())),
            "{name}"
        );
    }
    let mut metadata = Vec::new();
    for (token, entry) in entries {
        assert_eq!(entry.source, PairSource::Seed);
        assert_eq!(entry.discovered_at, entry.last_confirmed);
        assert!((start..=end).contains(&entry.discovered_at));
        metadata.push(json!({
            "token": token,
            "canonical": entry.canonical,
            "source": "seed",
            "confidence": bits(entry.confidence),
            "observations": entry.observations
        }));
    }
    expected["added"] = json!(added);
    expected["version"] = json!(map.version);
    expected["entries"] = json!(metadata);
    json!({
        "name": name,
        "input": {
            "minConfidence": bits(min_confidence),
            "batches": inputs,
            "queries": queries,
            "texts": texts
        },
        "expected": expected
    })
}

fn main() {
    let default = LearnerConfig::default().min_confidence;
    let fast: Batch = &[("FAST", "Quick")];
    let boundary = |name, min_confidence| {
        case(
            name,
            min_confidence,
            &[fast],
            &["fast", "FAST", "quick"],
            &["Fast", "A FAST Run"],
        )
    };
    let cases = [
        case(
            "empty-map",
            default,
            &[],
            &["fast", "FAST"],
            &["MiXeD Case", "ΟΣ İ", ""],
        ),
        case(
            "empty-batches",
            default,
            &[&[], &[]],
            &["cat"],
            &["CAT!", "  "],
        ),
        case(
            "identities-only",
            default,
            &[&[("cat", "cat"), ("Fast", "FAST")]],
            &["cat", "fast"],
            &["Cat FAST"],
        ),
        case(
            "unicode-identities",
            default,
            &[&[("İ", "i\u{307}"), ("ΟΣ", "ος"), ("K", "k")]],
            &["i\u{307}", "ος", "k"],
            &["İ ΟΣ K"],
        ),
        case(
            "identity-then-real",
            default,
            &[&[("Fast", "fast")], fast],
            &["Fast", "fast"],
            &["FAST"],
        ),
        case(
            "identity-after-real",
            default,
            &[fast, &[("FAST", "fast")]],
            &["fast"],
            &["FAST"],
        ),
        case(
            "duplicate-in-batch",
            default,
            &[&[("fast", "quick"), ("FAST", "QUICK"), ("fast", "quick")]],
            &["fast", "quick"],
            &["FAST fast"],
        ),
        case(
            "duplicate-across-batches",
            default,
            &[fast, &[], fast, fast],
            &["fast"],
            &["fast"],
        ),
        case(
            "first-target-in-batch",
            default,
            &[&[("FAST", "Swift"), ("fast", "quick")]],
            &["fast", "swift", "quick"],
            &["Fast swift"],
        ),
        case(
            "first-target-across-batches",
            default,
            &[fast, &[("FAST", "Swift")]],
            &["fast", "swift", "quick"],
            &["Fast swift"],
        ),
        case(
            "exact-key-lookup",
            default,
            &[fast],
            &["Fast", "fast", "FAST", "fast", "quick", "unknown"],
            &["Fast FAST fast", "UNKNOWN"],
        ),
        case(
            "empty-text-and-separators",
            default,
            &[fast],
            &[],
            &["", " \n\t", "!?,", "\r\n"],
        ),
        case("no-observers", default, &[fast], &[], &[]),
        case(
            "adjacent-punctuation",
            default,
            &[fast],
            &["fast"],
            &[
                "FAST.Fast,fast!",
                "'FAST'-(FAST)/fast",
                "FAST_FAST+FAST=FAST",
            ],
        ),
        case(
            "whitespace-and-newlines",
            default,
            &[fast],
            &["fast"],
            &[
                " FAST  FAST\tFAST\nFast\r\nFAST  ",
                "Fast\u{a0}Fast\u{85}Fast\u{3000}Fast",
            ],
        ),
        case(
            "short-words",
            default,
            &[&[("X", "A"), ("go", "do")]],
            &["X", "x", "go"],
            &["X Go!", "GO:X"],
        ),
        case(
            "stopwords",
            default,
            &[&[("the", "a"), ("and", "plus")]],
            &["the", "and"],
            &["THE Sun AND Moon"],
        ),
        case(
            "digits",
            default,
            &[&[("404", "Missing"), ("V2", "Current")]],
            &["404", "v2", "V2"],
            &["V2 #404"],
        ),
        case(
            "literal-property-names",
            default,
            &[&[("constructor", "builder"), ("prototype", "model")]],
            &["constructor", "prototype"],
            &["CONSTRUCTOR Prototype"],
        ),
        case(
            "expanded-token",
            default,
            &[&[("İ", "Dot")], &[("i\u{307}", "Circle")]],
            &["İ", "i", "i\u{307}"],
            &["İ I i\u{307}"],
        ),
        case(
            "expanded-canonical",
            default,
            &[&[("Dot", "İ")]],
            &["dot", "İ", "i\u{307}"],
            &["Dot DOT"],
        ),
        case(
            "shorter-utf8-after-lowercase",
            default,
            &[&[("K", "unit"), ("ẞ", "letter")]],
            &["K", "k", "ß", "ss"],
            &["K ẞ K ß SS"],
        ),
        case(
            "final-sigma",
            default,
            &[&[("ΟΣ", "End"), ("οσ", "Middle")]],
            &["ΟΣ", "οσ", "ος"],
            &["ΟΣ οσ Ος", "ΟΣ!"],
        ),
        case(
            "canonical-final-sigma",
            default,
            &[&[("End", "ΟΣ")]],
            &["end", "ος"],
            &["END ΟΣ"],
        ),
        case(
            "distinct-normalizations",
            default,
            &[&[("CAFÉ", "one"), ("CAFE\u{301}", "two")]],
            &["café", "cafe\u{301}", "CAFÉ"],
            &["Café CAFE\u{301}"],
        ),
        case(
            "cross-language",
            default,
            &[&[("КІТ", "Cat"), ("犬", "Dog"), ("夏", "Summer")]],
            &["кіт", "КІТ", "犬", "夏"],
            &["КІТ 犬 夏"],
        ),
        case(
            "utf8-order-vs-utf16",
            default,
            &[&[
                ("😀", "smile"),
                ("\u{e000}", "private"),
                ("𐀀", "linear"),
                ("Zed", "last"),
            ]],
            &["😀", "𐀀", "\u{e000}", "zed"],
            &["ZED 𐀀 😀 \u{e000}"],
        ),
        case(
            "shared-target",
            default,
            &[&[("Big", "Large"), ("Huge", "LARGE")]],
            &["big", "huge", "large"],
            &["BIG huge Large"],
        ),
        case(
            "mixed-batches",
            default,
            &[
                &[("Cold", "icy"), ("small", "tiny")],
                &[],
                &[("Cold", "cool"), ("Pale", "Pale"), ("Big", "Large")],
                fast,
            ],
            &["cold", "small", "big", "pale", "fast"],
            &["SMALL cold", "FAST, Big!", "PALE"],
        ),
        boundary("zero-threshold", 0.0),
        boundary("one-ulp-below-seed", f32::from_bits(0.8f32.to_bits() - 1)),
        boundary("exact-seed-threshold", 0.8),
        boundary("one-ulp-above-seed", f32::from_bits(0.8f32.to_bits() + 1)),
        boundary("unit-threshold", 1.0),
        case(
            "all-inactive-still-lowercase",
            0.9,
            &[fast, &[("SLOW", "Gradual"), ("fast", "rapid")]],
            &["fast", "slow"],
            &["FAST SLOW", "İ ΟΣ"],
        ),
    ];
    println!(
        "{}",
        json!({
            "schemaVersion": 1,
            "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor": "src/learner.rs:L404-L490",
            "cases": cases.as_slice()
        })
    );
}
