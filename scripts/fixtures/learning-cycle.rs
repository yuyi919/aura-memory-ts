use aura::{
    learner::{LearnedCanonicalMap, LearnerConfig, PairSource, SemanticLearner},
    storage::{AuraStorage, StoredHeader},
};
use parking_lot::RwLock;
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashSet};
use std::sync::{
    atomic::{AtomicU32, AtomicU64},
    Arc,
};
use std::time::{SystemTime, UNIX_EPOCH};

type Pair = (&'static str, &'static str);

fn bits(value: f32) -> String {
    format!("{:08x}", value.to_bits())
}

fn now() -> f64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_secs_f64()
}

fn pairs(batch: &[Pair]) -> Vec<Value> {
    let mut words = HashSet::new();
    batch
        .iter()
        .map(|&(token, canonical)| {
            for word in [token, canonical] {
                assert!(word.len() >= 3 && word.chars().all(char::is_alphabetic));
                assert_eq!(word, word.to_lowercase());
                assert!(words.insert(word));
            }
            json!({ "token": token, "canonical": canonical })
        })
        .collect()
}

// Only next_id contributes co-occurrence. Equal document frequencies select
// the word with the smaller record ID as the canonical form.
fn header(j: u16, text: &str, next_id: Option<String>) -> Arc<StoredHeader> {
    let unit = || AtomicU32::new(1.0_f32.to_bits());
    Arc::new(StoredHeader {
        id: format!("{j:04}"),
        dna: format!("layer{j}"),
        timestamp: AtomicU64::new((f64::from(j) * 500.0).to_bits()),
        intensity: unit(),
        stability: unit(),
        decay_velocity: unit(),
        entropy: unit(),
        sdr_indices: vec![j],
        text: text.into(),
        next_id: RwLock::new(next_id),
    })
}

fn case(name: &str, config: &LearnerConfig, seeds: &[Pair], steps: &[&[Pair]]) -> Value {
    let directory = tempfile::tempdir().unwrap();
    let storage = AuraStorage::new(directory.path()).unwrap();
    let mut learner = SemanticLearner::new(directory.path(), config.clone()).unwrap();
    let start = now();
    assert_eq!(learner.seed(seeds), seeds.len(), "{name}");
    let mut expected = Vec::new();
    for (index, &step) in steps.iter().enumerate() {
        storage.header_cache.write().clear();
        for (i, &(token, canonical)) in step.iter().enumerate() {
            let j = u16::try_from(2 * i).unwrap();
            storage.update_header(header(j, canonical, Some(format!("{:04}", j + 1))));
            storage.update_header(header(j + 1, token, None));
        }
        let before = now();
        let report = learner.run_cycle(&storage).unwrap();
        let after = now();
        assert!(!report.timed_out, "{name}");
        assert_eq!(report.cooccurrence_pairs, step.len(), "{name}");
        assert_eq!(report.gaps_found, step.len(), "{name}");
        assert_eq!(report.candidates_extracted, step.len(), "{name}");
        assert_eq!(
            report.new_pairs + report.confirmed_pairs,
            step.len(),
            "{name}"
        );

        let map = LearnedCanonicalMap::load(&directory.path().join(".aura.learned")).unwrap();
        assert!((before..=after).contains(&map.last_cycle), "{name}");
        assert_eq!(map.total_cycles, (index + 1) as u64, "{name}");
        assert_eq!(
            map.active_count(config.min_confidence),
            report.total_active,
            "{name}"
        );
        // Continue the next cycle from disk, including inactive entries.
        learner = SemanticLearner::new(directory.path(), config.clone()).unwrap();
        assert_eq!(map.total_cycles, learner.total_cycles(), "{name}");
        assert_eq!(map.entries.len(), learner.total_pair_count(), "{name}");
        assert_eq!(
            map.to_projection_map(config.min_confidence),
            learner.get_projection_map(),
            "{name}"
        );

        let sorted: BTreeMap<_, _> = map.entries.into_iter().collect();
        let mut entries = Vec::new();
        for (token, entry) in sorted {
            let source = match entry.source {
                PairSource::Seed => "seed",
                PairSource::Temporal => "temporal",
                other => panic!("{name}: unexpected source {other:?}"),
            };
            assert!(
                (start..=entry.last_confirmed).contains(&entry.discovered_at),
                "{name}"
            );
            assert!(entry.last_confirmed <= map.last_cycle, "{name}");
            if step.iter().any(|&(word, _)| word == token) {
                assert_eq!(entry.last_confirmed, map.last_cycle, "{name}");
            }
            entries.push(json!({
                "token": token,
                "canonical": entry.canonical,
                "source": source,
                "confidence": bits(entry.confidence),
                "observations": entry.observations
            }));
        }
        expected.push(json!({
            "newPairs": report.new_pairs,
            "confirmedPairs": report.confirmed_pairs,
            "decayedPairs": report.decayed_pairs,
            "totalActive": report.total_active,
            "totalCycles": map.total_cycles.to_string(),
            "entries": entries
        }));
    }
    json!({
        "name": name,
        "input": {
            "minConfidence": bits(config.min_confidence),
            "confidenceBoost": bits(config.confidence_boost),
            "confidenceDecay": bits(config.confidence_decay),
            "maxLearnedPairs": config.max_learned_pairs,
            "seeds": pairs(seeds),
            "steps": steps.iter().map(|step| pairs(step)).collect::<Vec<_>>()
        },
        "expected": expected
    })
}

fn main() {
    let base = LearnerConfig {
        min_cooccurrence: 1,
        ..Default::default()
    };
    let seed = ("quick", "rapid");
    let a = ("swift", "fast");
    let b = ("tiny", "small");
    let c = ("cold", "icy");
    let empty: &[Pair] = &[];
    let first: &[Pair] = &[a];
    let mut cases = vec![
        case("empty", &base, &[], &[empty]),
        case(
            "empty-before-first-pair",
            &base,
            &[],
            &[empty, empty, first],
        ),
        case("seeds-only", &base, &[seed, b], &[empty; 3]),
        case(
            "seed-with-unrelated-observations",
            &base,
            &[seed],
            &[first, first, empty, &[b]],
        ),
        case("default-boost-through-saturation", &base, &[], &[first; 9]),
        case(
            "default-decay-through-removal",
            &base,
            &[],
            &[
                first, empty, empty, empty, empty, empty, empty, empty, empty, empty, empty,
            ],
        ),
        case(
            "reconfirm-inactive-entry",
            &base,
            &[],
            &[first, empty, first, first],
        ),
        case(
            "new-confirmed-and-decayed-together",
            &base,
            &[],
            &[&[b, a], &[c, a], &[b, c], empty],
        ),
        case(
            "reordered-independent-pairs",
            &base,
            &[],
            &[&[c, a, b], &[b, c, a], &[a, b, c]],
        ),
        case(
            "utf8-order",
            &base,
            &[],
            &[
                &[("𐐨", "letter"), ("﨑", "peak"), ("кіт", "cat"), a],
                &[a, ("кіт", "cat")],
            ],
        ),
    ];

    let threshold = |name, min_confidence, seeds: &[Pair], steps: &[&[Pair]]| {
        case(
            name,
            &LearnerConfig {
                min_confidence,
                ..base.clone()
            },
            seeds,
            steps,
        )
    };
    cases.extend([
        threshold("zero-threshold", 0.0, &[], &[first, empty]),
        threshold("inactive-seed", 0.9, &[seed], &[empty, first, empty]),
        threshold(
            "threshold-ulp-below-new",
            f32::from_bits(0.1_f32.to_bits() - 1),
            &[],
            &[first],
        ),
        threshold("threshold-at-new", 0.1, &[], &[first, empty, first]),
        threshold(
            "threshold-ulp-above-new",
            f32::from_bits(0.1_f32.to_bits() + 1),
            &[],
            &[first, first],
        ),
        threshold(
            "threshold-at-first-boost",
            0.25,
            &[],
            &[first, first, empty, first],
        ),
        threshold(
            "threshold-at-saturation",
            1.0,
            &[],
            &[
                first, first, first, first, first, first, first, first, empty, first,
            ],
        ),
    ]);

    let boost = |name, confidence_boost| {
        case(
            name,
            &LearnerConfig {
                confidence_boost,
                ..base.clone()
            },
            &[],
            &[first, first, first, empty],
        )
    };
    cases.extend([
        boost("zero-boost-still-counts-observations", 0.0),
        boost("boost-below-half-ulp", f32::from_bits(0x31000000)),
        boost("unit-boost-clamps", 1.0),
    ]);

    let decay = |name, confidence_decay, steps: &[&[Pair]]| {
        case(
            name,
            &LearnerConfig {
                confidence_decay,
                min_confidence: 0.05,
                ..base.clone()
            },
            &[],
            steps,
        )
    };
    cases.extend([
        decay("zero-decay-rediscovery", 0.0, &[first, first, empty, first]),
        decay(
            "unit-decay-still-counted",
            1.0,
            &[first, empty, empty, first],
        ),
        decay(
            "decay-factor-ulp-below-half",
            f32::from_bits(0.5_f32.to_bits() - 1),
            &[first, empty],
        ),
        decay("decay-to-exact-floor", 0.5, &[first, empty, empty]),
        decay(
            "decay-factor-ulp-above-half",
            f32::from_bits(0.5_f32.to_bits() + 1),
            &[first, empty],
        ),
        decay("reconfirm-at-floor", 0.5, &[first, empty, first]),
        decay(
            "remove-and-retain-in-same-cycle",
            0.5,
            &[&[a, b], first, empty, empty],
        ),
    ]);

    // Each eviction has a unique lowest-confidence non-seed.
    let capacity = |name, max_learned_pairs, seeds: &[Pair], steps: &[&[Pair]]| {
        case(
            name,
            &LearnerConfig {
                max_learned_pairs,
                ..base.clone()
            },
            seeds,
            steps,
        )
    };
    cases.extend([
        capacity("no-capacity", 0, &[], &[first, first, empty]),
        capacity("seed-takes-only-slot", 1, &[seed], &[first, first]),
        capacity(
            "replace-weaker-decayed-entry",
            1,
            &[],
            &[first, &[b], first],
        ),
        capacity("keep-stronger-decayed-entry", 1, &[], &[first, first, &[b]]),
        capacity(
            "evict-new-after-confirmation",
            1,
            &[],
            &[first, &[b, a], &[b]],
        ),
        capacity(
            "evict-weakest-of-three",
            2,
            &[],
            &[&[a, b], first, &[c], &[b, c]],
        ),
        capacity("eviction-with-seed", 2, &[seed], &[first, &[b], &[b, a]]),
    ]);
    println!(
        "{}",
        json!({
            "schemaVersion": 1,
            "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor": "src/learner.rs:L787-L875",
            "cases": cases,
            "diagnostics":[{"issue":"UP-125","sample":capacity("seeds-exceed-capacity",0,&[seed,b],&[empty,first,empty])}]
        })
    );
}
