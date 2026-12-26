// Only the four local clock reads in the archived temporal.rs use crate::today().
#[allow(dead_code, unused_imports)]
#[path = "fixed/semantic/mod.rs"]
mod semantic;

use aura::sdr::SDRInterpreter;
use semantic::{SemanticConfig, SemanticEnhancer};
use serde_json::{json, Value};

fn today() -> chrono::NaiveDate {
    chrono::NaiveDate::from_ymd_opt(2024, 2, 29).unwrap()
}

fn sample(name: &str, text: &str, config: SemanticConfig) -> Value {
    let enhancer = SemanticEnhancer::with_config(config.clone());
    let expanded = enhancer.expand_query(text);
    // Capture the input to both expansion stages, before expand_query trims its output.
    let resolved = if config.resolve_temporal {
        enhancer.temporal().resolve(text)
    } else {
        let original =
            aura::semantic::SemanticEnhancer::with_config(aura::semantic::SemanticConfig {
                expand_synonyms: config.expand_synonyms,
                use_concepts: config.use_concepts,
                resolve_temporal: false,
                max_concept_depth: config.max_concept_depth,
                max_synonyms_per_word: config.max_synonyms_per_word,
            });
        assert_eq!(expanded, original.expand_query(text), "{name}");
        text.to_string()
    };
    let sdr = SDRInterpreter::default();
    let base_bits = sdr.text_to_sdr(&resolved, false);
    let expanded_bits = sdr.text_to_sdr(&expanded, false);
    let similarity = sdr.tanimoto_sparse(&base_bits, &expanded_bits);
    json!({
        "name": name,
        "input": {
            "text": text,
            "config": {
                "expandSynonyms": config.expand_synonyms,
                "useConcepts": config.use_concepts,
                "resolveTemporal": config.resolve_temporal,
                "maxConceptDepth": config.max_concept_depth,
                "maxSynonymsPerWord": config.max_synonyms_per_word,
            }
        },
        "expected": {
            "resolved": resolved,
            "expanded": expanded,
            "baseBits": base_bits.len(),
            "expandedBits": expanded_bits.len(),
            "similarityHex": format!("{:08x}", similarity.to_bits())
        }
    })
}

fn main() {
    let defaults = SemanticConfig::default();
    let dates = SemanticConfig {
        expand_synonyms: false,
        use_concepts: false,
        ..defaults
    };
    let disabled = SemanticConfig {
        resolve_temporal: false,
        ..dates
    };
    let cases = [
        sample("empty", "", defaults.clone()),
        sample("whitespace", " \t\u{85}\u{3000}\r\n", defaults.clone()),
        sample("literal", "today car", disabled.clone()),
        sample(
            "internal-spacing",
            "\u{85}Car\t  dog\n密钥\u{85}",
            disabled.clone(),
        ),
        sample("bom-is-content", " \u{feff}car\u{85}dog\u{feff} ", disabled),
        sample("leap-day", "today car", dates.clone()),
        sample(
            "offsets",
            "  Yesterday,\tTODAY,  tomorrow!  ",
            dates.clone(),
        ),
        sample("range", "计划 📆 NEXT WEEK", dates.clone()),
    ];

    // Both lexical helpers include the original words even when their quotas are zero.
    let observations = [
        sample("one-scalar", "仓", defaults.clone()),
        sample("two-scalars", "密钥", defaults.clone()),
        sample("unmatched", "newword", defaults.clone()),
        sample("shared-neighbors", "car", defaults.clone()),
        sample("phrase-neighbor", "never", defaults.clone()),
        sample("resolved-first", "today car", defaults.clone()),
        sample("ancestor-chain", "dog", defaults.clone()),
        sample(
            "zero-quotas",
            "car",
            SemanticConfig {
                max_concept_depth: 0,
                max_synonyms_per_word: 0,
                ..defaults
            },
        ),
        sample(
            "bounded-per-word",
            "Car fast dog",
            SemanticConfig {
                resolve_temporal: false,
                max_concept_depth: 2,
                max_synonyms_per_word: 1,
                ..defaults
            },
        ),
        sample(
            "synonyms-and-concepts",
            "today car",
            SemanticConfig {
                resolve_temporal: false,
                ..defaults
            },
        ),
        sample(
            "synonyms-only",
            "today car",
            SemanticConfig {
                use_concepts: false,
                resolve_temporal: false,
                ..defaults
            },
        ),
        sample(
            "concepts-only",
            "today car",
            SemanticConfig {
                expand_synonyms: false,
                resolve_temporal: false,
                ..defaults
            },
        ),
        sample(
            "dates-and-synonyms",
            "today car",
            SemanticConfig {
                use_concepts: false,
                ..defaults
            },
        ),
        sample(
            "dates-and-concepts",
            "today car",
            SemanticConfig {
                expand_synonyms: false,
                ..defaults
            },
        ),
    ]
    .map(|mut row| {
        row["issue"] = json!("UP-036");
        row
    });

    println!(
        "{}",
        json!({
            "schemaVersion": 1,
            "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor": "src/semantic/mod.rs:L24-L149",
            "today": today().to_string(),
            "cases": cases,
            "observations": observations
        })
    );
}
