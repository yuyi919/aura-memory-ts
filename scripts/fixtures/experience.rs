// Copy to examples/ in the pinned archive. These are independent numeric
// probes. No capture, belief lookup or mutation is performed.
use aura::{experience::*, sdr::SDRInterpreter};
use serde_json::{json, Value};

fn guard(
    name: &str,
    certainty: ClaimCertainty,
    confidence: f32,
    level: u8,
    contradicts: bool,
) -> Value {
    let (allow_store, delta) = apply_contradiction_asymmetry(&certainty, contradicts);
    json!({
        "name": name,
        "input": {
            "certainty": certainty,
            "confidence": f64::from(confidence),
            "level": level,
            "contradictsRecordedBelief": contradicts
        },
        "expected": {
            "baseConfidence": f64::from(certainty.base_confidence()),
            "confidence": f64::from(apply_confidence_ceiling(confidence)),
            "level": clamp_generated_level(level),
            "allowStore": allow_store,
            "volatilityDelta": f64::from(delta)
        }
    })
}

// Derived from the comparisons at src/aura.rs:L12447, L12464 and L12929.
// The band labels describe only the score, never an upstream event.
fn band(name: &str, score: f32) -> Value {
    let expected = if score >= CONFIRMATION_TANIMOTO_THRESHOLD {
        "high"
    } else if score >= CONTRADICTION_TANIMOTO_THRESHOLD {
        "moderate"
    } else {
        "low"
    };
    json!({"name": name, "input": f64::from(score), "expected": expected})
}

fn main() {
    use ClaimCertainty::*;
    use ExperienceSource::*;

    let sources: Vec<_> = [
        WorldFact,
        HumanStatement,
        ModelInference,
        InternalHypothesis,
    ]
    .into_iter()
    .map(|source| {
        json!({
            "name": source,
            "input": source,
            "expected": {
                "sourceType": source.to_source_type(),
                "baseConfidence": f64::from(source.base_confidence()),
                "metadataValue": source.metadata_value()
            }
        })
    })
    .collect();

    let ceiling = GENERATED_CONFIDENCE_CEILING;
    let cases = [
        guard("below-ceiling", Asserted, ceiling.next_down(), 4, false),
        guard("at-ceiling", Hedged, ceiling, 3, false),
        guard("above-ceiling", Speculative, ceiling.next_up(), 2, true),
        guard("maximum", Hearsay, 1.0, 1, true),
        guard("zero", Speculative, 0.0, 1, false),
        guard("negative-zero", Hearsay, -0.0, 2, false),
        guard("smallest-positive", Asserted, 0.0_f32.next_up(), 3, true),
        guard("midpoint", Hedged, 0.5, 4, true),
    ];

    let lower = CONTRADICTION_TANIMOTO_THRESHOLD;
    let upper = CONFIRMATION_TANIMOTO_THRESHOLD;
    let bands = [
        band("zero", 0.0),
        band("below-lower", lower.next_down()),
        band("at-lower", lower),
        band("above-lower", lower.next_up()),
        band("below-upper", upper.next_down()),
        band("at-upper", upper),
        band("above-upper", upper.next_up()),
        band("one", 1.0),
    ];

    // Use the general-zone encoder for raw strings (src/sdr.rs:L217-L251).
    let sdr = SDRInterpreter::default();
    let pairs: Vec<_> = [
        (
            "ascii-case",
            "THE LAB OPENS AT NOON",
            "the lab opens at noon",
        ),
        (
            "unicode-case",
            "ОФІС ПРАЦЮЄ СЬОГОДНІ",
            "офіс працює сьогодні",
        ),
        (
            "changed-amount",
            "The agreed monthly rent for the studio is 1200 dollars",
            "The agreed monthly rent for the studio is 1800 dollars",
        ),
        (
            "changed-time",
            "The scheduled train leaves the station at 09:30",
            "The scheduled train leaves the station at 09:45",
        ),
        (
            "negation",
            "The laboratory is open to visitors on Friday",
            "The laboratory is not open to visitors on Friday",
        ),
        (
            "changed-day",
            "The lab opens on Monday",
            "The lab opens on Friday",
        ),
        ("unrelated", "A yellow bicycle", "Snow falls tonight"),
    ]
    .into_iter()
    .map(|(name, left, right)| {
        let a = sdr.text_to_sdr(left, false);
        let b = sdr.text_to_sdr(right, false);
        json!({
            "name": name,
            "input": [left, right],
            "expected": f64::from(sdr.tanimoto_sparse(&a, &b))
        })
    })
    .collect();

    let fixture = json!({
        "schemaVersion": 1,
        "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
        "sourceAnchor": "src/experience.rs:L596-L629",
        "cases": cases,
        "sources": sources,
        "thresholds": {
            "GENERATED_CONFIDENCE_CEILING": f64::from(ceiling),
            "ASSERTED_BASE_CONFIDENCE": f64::from(ASSERTED_BASE_CONFIDENCE),
            "HEDGED_BASE_CONFIDENCE": f64::from(HEDGED_BASE_CONFIDENCE),
            "SPECULATIVE_BASE_CONFIDENCE": f64::from(SPECULATIVE_BASE_CONFIDENCE),
            "CONFIRMATION_TANIMOTO_THRESHOLD": f64::from(upper),
            "CONTRADICTION_TANIMOTO_THRESHOLD": f64::from(lower),
            "DEFAULT_MAX_NEW_RECORDS": DEFAULT_MAX_NEW_RECORDS,
            "HALLUCINATION_ALERT_THRESHOLD": HALLUCINATION_ALERT_THRESHOLD,
            "CONTRADICTION_VOLATILITY_DELTA": f64::from(CONTRADICTION_VOLATILITY_DELTA),
            "CONFIRMATION_STRENGTH_DELTA": f64::from(CONFIRMATION_STRENGTH_DELTA)
        },
        "bands": bands,
        "pairs": pairs
    });
    println!("{}", serde_json::to_string_pretty(&fixture).unwrap());
}
