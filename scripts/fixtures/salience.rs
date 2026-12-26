// Copy into examples/ in the pinned Rust archive. Use the private module unchanged.
#[path = "../src/salience.rs"]
mod salience;

use salience::{SalienceResult, SalienceScorer};
use serde_json::{json, Value};
use std::collections::HashMap;

// With at most two terms, or all identical terms, HashMap order cannot
// affect the f32 sum. Fail if a new comparison needs explicit order evidence.
fn assert_order_independent(text: &str) {
    let mut counts = HashMap::new();
    for word in text.split_whitespace() {
        *counts.entry(word).or_insert(0usize) += 1;
    }
    assert!(
        counts.len() <= 2 || counts.values().min() == counts.values().max(),
        "{text}"
    );
}

fn sample(
    name: &str,
    text: &str,
    weights: Option<[f32; 3]>,
    similarities: &[f32],
    scorer: &SalienceScorer,
    result: SalienceResult,
) -> Value {
    let weights = weights.map(|[alpha, beta, gamma]| {
        json!({
            "alpha": f64::from(alpha), "beta": f64::from(beta), "gamma": f64::from(gamma)
        })
    });
    json!({
        "name": name,
        "input": {
            "text": text,
            "weights": weights,
            "similarities": similarities.iter().copied().map(f64::from).collect::<Vec<_>>()
        },
        "expected": {
            "scoreText": f64::from(scorer.score_text(text)),
            "safetyCritical": scorer.is_safety_critical(text),
            "total": f64::from(result.total),
            "intensity": f64::from(result.intensity),
            "entropy": f64::from(result.entropy),
            "resonance": f64::from(result.resonance),
            "standaloneResonance": f64::from(scorer.compute_resonance(similarities))
        }
    })
}

fn observations(scorer: &SalienceScorer) -> Vec<Value> {
    // Collect both outcomes from the original, randomly seeded HashMap.
    // Sorting the observations does not change the traversal of any one run.
    let text = "a b c d d";
    let mut runs: Vec<_> = (0..256).map(|_| scorer.compute_salience(text)).collect();
    runs.sort_by(|a, b| a.entropy.total_cmp(&b.entropy));
    runs.dedup_by_key(|result| result.entropy.to_bits());
    assert_eq!(runs.len(), 2, "expected both upstream entropy outcomes");
    let mut rows = Vec::new();
    for (name, result) in ["entropy-low", "entropy-high"].into_iter().zip(runs) {
        let mut row = sample(name, text, None, &[], scorer, result);
        row["issue"] = json!("UP-008");
        rows.push(row);
    }
    let text = "Hello world";
    for (name, similarities) in [
        ("all-zero", &[0.0, 0.0][..]),
        ("mixed-invalid", &[0.0, 0.125, -1.0]),
        ("mixed-zero", &[0.0, 0.125]),
    ] {
        let mut row = sample(
            name,
            text,
            None,
            similarities,
            scorer,
            scorer.compute_salience(text),
        );
        row["issue"] = json!("UP-009");
        rows.push(row);
    }
    rows
}

fn main() {
    let default = SalienceScorer::new();
    let mut cases = Vec::new();
    let mut add = |name: &str, text: &str, weights: Option<[f32; 3]>, similarities: &[f32]| {
        assert_order_independent(text);
        assert!(similarities.iter().all(|&s| s > 0.0 && s <= 1.0));
        let custom = weights.map(|[a, b, c]| SalienceScorer::with_weights(a, b, c));
        let scorer = custom.as_ref().unwrap_or(&default);
        // compute_salience always uses its own base resonance. Input
        // similarities go only to the separate compute_resonance call.
        cases.push(sample(
            name,
            text,
            weights,
            similarities,
            scorer,
            scorer.compute_salience(text),
        ));
    };

    for (name, text) in [
        ("empty", ""),
        ("whitespace", "\t \r\n\u{85}\u{a0}\u{2003}\u{3000}"),
        ("neutral", "Hello world"),
        ("birth", "I was born in 1990"),
        ("personal", "I love this so much, it's critical!"),
        ("danger", "DANGER! This is an emergency situation!"),
        ("secret", "This is my secret password"),
        ("identity-en", "I me my mine am"),
        ("identity-uk", "Я мене мені моє мій моя мої"),
        ("identity-once", "МІЙ i ME я"),
        ("possessive-en", "mine"),
        ("possessive-uk", "МОЇ"),
        ("year-en", "YEAR years"),
        ("year-uk", "рік РОКУ років"),
        ("years-uk", "років"),
        ("born-en", "BoRn"),
        ("born-uk", "НАРОДИВ"),
        ("factual-once", "born 1984 2000 years народив"),
        ("intensifier-group-en", "always never important"),
        ("intensifier-group-uk", "завжди ніколи обожнюю важливо"),
        ("very-uk", "дуже"),
        (
            "intensifier-groups-capped",
            "very дуже always ніколи always!",
        ),
        ("intensifier-count-capped", "very very very very very"),
        ("love-and-hate", "love HATE"),
        ("positive-en", "adore cherish treasure"),
        ("joy-en", "happy joy excited thrilled"),
        ("positive-uk", "кохаю люблю щасливий радий"),
        ("negative-en", "despise fear terrified"),
        ("anger-en", "angry furious devastated"),
        ("negative-uk", "ненавиджу боюся злий сумний"),
        ("safety-en", "danger emergency urgent critical"),
        ("safety-uk", "небезпека терміново критично"),
        ("strategic-en", "secret confidential password key"),
        ("strategic-uk", "таємниця пароль ключ"),
        ("intensity-unclamped", "love love love love love"),
        ("anger-and-joy", "joy angry angry"),
        ("adjacent-punctuation", "love,love!love"),
        ("inside-words", "donkey monkey secretive фокусмій"),
        ("emoji", "🧡I💡love🔑key🚨"),
        ("combining-mark", "key\u{301} \u{301}secret"),
        ("enclosing-mark", "key\u{20dd}"),
        ("connector", "secret_name key\u{203f}ring my\u{2054}"),
        ("join-control", "key\u{200d} \u{200c}secret"),
        ("letter-adjacent", "字key secret字 𐐀I"),
        ("decimal-arabic", "foo١bar"),
        ("decimal-astral", "𝟠key"),
        ("decimal-fullwidth", "４２"),
        ("other-number", "²key"),
        ("long-s", "ſecret"),
        ("kelvin", "Key"),
        ("turkish-i", "İ ı"),
        ("unicode-17-boundary", "\u{11db0}key"),
        ("unicode-17-digit", "\u{11de0}"),
        ("case-sensitive-entropy", "Word word"),
        ("punctuation-entropy", "word word."),
        ("nonbreaking-space", "a\u{a0}b"),
        ("next-line", "a\u{85}b"),
        ("bom-is-not-space", "a\u{feff}b"),
        ("zero-width-space", "a\u{200b}b"),
        ("one-word-repeated", "yes yes yes yes yes"),
        ("log2f", "a b b"),
        ("skewed", "a b b b b b b b b b b"),
        (
            "unique-normalization",
            "The quick brown fox jumps over the lazy dog",
        ),
        ("uniform-repeated", "a b c a b c"),
    ] {
        add(name, text, None, &[]);
    }

    for (name, text, weights) in [
        ("custom", "I love this!", [0.8, 0.1, 0.1]),
        ("custom-mixed", "angry love love", [0.19, 0.31, 0.17]),
        ("negative-clamp", "I", [-1.0, 0.0, 0.1]),
        ("positive-clamp", "joy", [3.0, 0.0, 0.0]),
        ("all-zero-weights", "I love this!", [0.0, 0.0, 0.0]),
        ("negative-zero", "", [-1.0, -1.0, -0.0]),
        ("entropy-only", "a b b", [0.0, 1.0, 0.0]),
        ("round-half-up", "", [0.0, 0.0, 0.002]),
        ("round-predecessor", "", [0.0, 0.0, 0.002f32.next_down()]),
        (
            "round-below-half",
            "",
            [0.0, 0.0, 0.002f32.next_down().next_down()],
        ),
    ] {
        add(name, text, Some(weights), &[]);
    }

    let mut fused = [1.0f32; 86];
    fused[0] = f32::from_bits(0x1fc17ed9);
    add("fma-reciprocal-86", "", None, &fused);

    for (name, similarities) in [
        ("single", &[0.2][..]),
        ("strong", &[0.8, 0.7, 0.9]),
        ("perfect", &[1.0, 1.0]),
        ("powf", &[0.0957, 1.0]),
        ("subnormal-product", &[f32::MIN_POSITIVE, 0.5]),
        ("smallest-product", &[f32::from_bits(1), 1.0]),
        ("underflow", &[f32::from_bits(1), 0.5]),
    ] {
        add(name, "Hello world", None, similarities);
    }

    println!(
        "{}",
        json!({
            "schemaVersion": 1,
            "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor": "src/salience.rs:L17-L293",
            "cases": cases,
            "observations": observations(&default)
        })
    );
}
