use aura::{
    learner::{LearnedCanonicalMap, LearnerConfig, PairSource, SemanticLearner},
    storage::{AuraStorage, StoredHeader},
};
use parking_lot::RwLock;
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::sync::{
    atomic::{AtomicU32, AtomicU64},
    Arc,
};

fn bits(value: f32) -> String {
    format!("{:08x}", value.to_bits())
}

fn header(
    id: &str,
    dna: &str,
    time: u32,
    text: &str,
    next: Option<&str>,
    sdr_indices: Vec<u16>,
) -> Arc<StoredHeader> {
    assert!(time <= 1_000_000);
    assert!(!sdr_indices.is_empty() && sdr_indices.windows(2).all(|w| w[0] < w[1]));
    let unit = || AtomicU32::new(1.0_f32.to_bits());
    Arc::new(StoredHeader {
        id: id.into(),
        dna: dna.into(),
        timestamp: AtomicU64::new(f64::from(time).to_bits()),
        intensity: unit(),
        stability: unit(),
        decay_velocity: unit(),
        entropy: unit(),
        sdr_indices,
        text: text.into(),
        next_id: RwLock::new(next.map(String::from)),
    })
}

fn linked(left: &str, right: &str) -> Vec<Arc<StoredHeader>> {
    vec![
        header("a", "x", 0, left, Some("b"), vec![0]),
        header("b", "y", 500, right, None, vec![u16::MAX]),
    ]
}

fn case(name: &str, config: &LearnerConfig, records: Vec<Arc<StoredHeader>>) -> Value {
    let directory = tempfile::tempdir().unwrap();
    let storage = AuraStorage::new(directory.path()).unwrap();
    let learner = SemanticLearner::new(directory.path(), config.clone()).unwrap();
    let mut headers = Vec::new();
    for record in records {
        headers.push(json!({
            "id": record.id,
            "dna": record.dna,
            "timestamp": record.timestamp(),
            "text": record.text,
            "nextId": *record.next_id.read(),
            "sdrIndices": record.sdr_indices
        }));
        storage.update_header(record);
    }

    let report = learner.run_cycle(&storage).unwrap();
    assert!(!report.timed_out, "{name}");
    let map = LearnedCanonicalMap::load(&directory.path().join(".aura.learned")).unwrap();
    assert_eq!(map.total_cycles, 1, "{name}");
    assert_eq!(map.entries.len(), report.candidates_extracted, "{name}");
    assert_eq!(map.entries.len(), report.new_pairs, "{name}");
    assert_eq!(map.entries.len(), learner.total_pair_count(), "{name}");
    assert_eq!(report.confirmed_pairs, 0, "{name}");
    assert_eq!(report.decayed_pairs, 0, "{name}");
    assert_eq!(
        map.active_count(config.min_confidence),
        report.total_active,
        "{name}"
    );
    assert_eq!(report.total_active, 0, "{name}");

    // On the first cycle, each surviving candidate is stored without a boost or decay.
    let entries: BTreeMap<_, _> = map.entries.into_iter().collect();
    let mut candidates = Vec::new();
    for (token, entry) in entries {
        assert_eq!(entry.observations, 1, "{name}");
        assert_eq!(entry.source, PairSource::Temporal, "{name}");
        assert_eq!(entry.confidence.to_bits(), 0.1_f32.to_bits(), "{name}");
        candidates.push(json!({
            "token": token,
            "canonical": entry.canonical,
            "source": "temporal",
            "confidence": bits(entry.confidence)
        }));
    }

    json!({
        "name": name,
        "input": {
            "headers": headers,
            "minCooccurrence": config.min_cooccurrence,
            "maxSdrTanimotoForGap": bits(config.max_sdr_tanimoto_for_gap),
            "temporalWindowSecs": config.temporal_window_secs,
            "maxTokensPerRecord": config.max_tokens_per_record,
            "minTokenLength": config.min_token_length
        },
        "expected": {
            "cooccurrencePairs": report.cooccurrence_pairs,
            "gapsFound": report.gaps_found,
            "candidates": candidates,
            "active": report.total_active
        }
    })
}

fn main() {
    let default = LearnerConfig::default();
    let single = LearnerConfig {
        min_cooccurrence: 1,
        ..default.clone()
    };
    // Shared vocabulary isolates support and window counts from candidate extraction.
    let proximity = |name, dna, time, config: &LearnerConfig| {
        case(
            name,
            config,
            vec![
                header("b", dna, time, "shared", None, vec![2]),
                header("a", "x", 0, "shared", None, vec![1]),
            ],
        )
    };
    let mut cases = vec![
        case("empty", &default, vec![]),
        case(
            "singleton",
            &default,
            vec![header("a", "x", 0, "solo", None, vec![0])],
        ),
        proximity("different-dna-outside-window", "y", 301, &single),
        proximity("same-dna-only", "x", 301, &single),
        proximity("same-dna-one-support", "x", 301, &default),
        proximity("same-dna-two-supports", "x", 300, &default),
        proximity(
            "two-supports-below-three",
            "x",
            300,
            &LearnerConfig {
                min_cooccurrence: 3,
                ..default.clone()
            },
        ),
        proximity("equal-timestamps", "y", 0, &single),
        proximity("just-inside-window", "y", 299, &single),
        proximity("inclusive-window", "y", 300, &single),
        proximity("time-only-below-two", "y", 300, &default),
        proximity(
            "custom-window",
            "y",
            301,
            &LearnerConfig {
                temporal_window_secs: 301.0,
                ..single.clone()
            },
        ),
        case("next-only-below-two", &default, linked("alpha", "beta")),
        case(
            "next-and-dna",
            &default,
            vec![
                header("a", "x", 0, "shared", Some("b"), vec![1]),
                header("b", "x", 500, "shared", None, vec![2]),
            ],
        ),
        case(
            "next-and-window",
            &default,
            vec![
                header("b", "y", 0, "shared", Some("a"), vec![1]),
                header("a", "x", 300, "shared", None, vec![2]),
            ],
        ),
        case(
            "all-three-signals",
            &LearnerConfig {
                min_cooccurrence: 3,
                ..default.clone()
            },
            vec![
                header("a", "x", 0, "shared", Some("b"), vec![1]),
                header("b", "x", 100, "shared", None, vec![2]),
            ],
        ),
    ];
    for (name, count) in [("dna-group-at-limit", 100), ("dna-group-over-limit", 101)] {
        let records = (0..count)
            .map(|i| header(&format!("r{i}"), "x", i * 301, "shared", None, vec![0]))
            .collect();
        cases.push(case(name, &default, records));
    }
    let simultaneous = (0..51)
        .map(|i| {
            header(
                &format!("r{i}"),
                &format!("d{i}"),
                10,
                "shared",
                None,
                vec![0],
            )
        })
        .collect();
    cases.push(case("fifty-later-neighbors", &default, simultaneous));

    let sdr = |name, left, right, threshold| {
        case(
            name,
            &LearnerConfig {
                max_sdr_tanimoto_for_gap: threshold,
                ..single.clone()
            },
            vec![
                header("a", "x", 0, "alpha", Some("b"), left),
                header("b", "y", 500, "beta", None, right),
            ],
        )
    };
    let cutoff = default.max_sdr_tanimoto_for_gap;
    // The inclusive ranges intersect at 9, 10, 11 and span 20 distinct indices.
    for (name, threshold) in [
        (
            "threshold-ulp-below-three-twentieths",
            f32::from_bits(cutoff.to_bits() - 1),
        ),
        ("threshold-exact-three-twentieths", cutoff),
        (
            "threshold-ulp-above-three-twentieths",
            f32::from_bits(cutoff.to_bits() + 1),
        ),
    ] {
        cases.push(sdr(name, (1..=11).collect(), (9..=20).collect(), threshold));
    }
    cases.extend([
        sdr("disjoint-at-zero", vec![1], vec![2], 0.0),
        sdr("identical-at-one", vec![0, 3], vec![0, 3], 1.0),
        sdr(
            "interleaved-sparse-indices",
            vec![1, 3, 7, 10],
            vec![0, 5, 7, 9, 11],
            cutoff,
        ),
        sdr(
            "overlap-above-threshold",
            vec![1, 3, 7],
            vec![0, 3, 9],
            cutoff,
        ),
    ]);

    // Equal document frequencies select the smaller UTF-8 record ID as canonical.
    // Keep only one distinct unmatched word on that side to avoid competing targets.
    let words = |name, left, right| case(name, &single, linked(left, right));
    let ten = "amber birch cedar dune elm fern grove hill iris jade";
    let eleven = "amber birch cedar dune elm fern grove hill iris jade kiln";
    cases.extend([
        words("single-next", "alpha", "beta"),
        words("identical-after-folding", "ALPHA beta", "beta Alpha"),
        words("subset-left", "shared", "shared beta"),
        words("subset-right", "shared alpha", "shared"),
        words("shared-and-distinct", "shared alpha", "beta SHARED"),
        words("repeated-tokens", "alpha ALPHA", "beta BETA beta"),
        words("english-stopwords", "alpha", "THE and for are but not you all can had her was one our out has have been were they this that with from will what when make like just into than them then also some these beta"),
        words("ukrainian-stopwords", "alpha", "його яка які або для при між але також інші цей вона ВОНИ кіт"),
        words("ascii-punctuation-and-spaces", "ALPHA", "fox,dog_cat!owl\u{85}ant\u{3000}bat"),
        words("non-ascii-punctuation", "alpha", "cat—dog 猫，犬"),
        words("minimum-utf8-bytes", "alpha", "ab é 犬 xyz İ"),
        words("utf8-token-order", "alpha", "😀 \u{e000} 𐀀 ZED"),
        words("ten-unmatched", "alpha", ten),
        words("eleven-unmatched-right", "alpha", eleven),
        words("eleven-unmatched-left", eleven, "alpha"),
        words("ten-plus-shared", "shared alpha", &format!("shared {ten}")),
        case("utf8-record-order", &single, vec![
            header("😀", "x", 0, "alpha", Some("\u{e000}"), vec![1]),
            header("\u{e000}", "y", 500, "beta", None, vec![2]),
        ]),
        case("custom-minimum-bytes", &LearnerConfig { min_token_length: 4, ..single.clone() }, linked("alpha", "dog 犬 café 😀")),
        case("limit-before-deduplication", &LearnerConfig { max_tokens_per_record: 2, ..single.clone() }, linked("alpha", "beta BETA gamma")),
        case("limit-after-filtering", &LearnerConfig { max_tokens_per_record: 1, ..single.clone() }, linked("alpha", "the ab beta gamma")),
        case("truncate-eleven-to-ten", &LearnerConfig { max_tokens_per_record: 10, ..single.clone() }, linked("alpha", eleven)),
    ]);

    // Isolated records change document frequency without adding co-occurrences.
    for (name, extra) in [
        ("equal-frequencies-in-two-records", "alpha beta"),
        ("unequal-frequencies-below-confidence", "alpha"),
    ] {
        let mut records = linked("alpha", "beta");
        records.push(header("c", "z", 1000, extra, None, vec![3]));
        cases.push(case(name, &single, records));
    }
    let mut rare = linked("alpha", "beta");
    rare.push(header("c", "z", 1000, "beta", None, vec![3]));
    rare.push(header("d", "w", 1500, "beta", None, vec![4]));
    cases.push(case("unequal-frequencies-below-idf-ratio", &single, rare));
    cases.push(case(
        "independent-next-pairs",
        &single,
        vec![
            header("b", "y", 500, "beta", None, vec![2]),
            header("c", "z", 1000, "delta", Some("d"), vec![3]),
            header("a", "x", 0, "alpha", Some("b"), vec![1]),
            header("d", "w", 1500, "epsilon", None, vec![4]),
        ],
    ));

    println!(
        "{}",
        json!({
            "schemaVersion": 1,
            "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor": "src/learner.rs:L498-L540",
            "cases": cases
        })
    );
}
