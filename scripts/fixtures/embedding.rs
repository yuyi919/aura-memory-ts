use aura::embedding::EmbeddingStore;
use serde_json::{json, Value};

// Keep the original JS numbers on input, including finite values that overflow f32.
fn vector(values: &[f64]) -> Vec<f32> {
    values.iter().map(|&value| value as f32).collect()
}

fn case(name: &str, rows: &[(&str, &str, &[f64])], query: &[f64], limit: usize) -> Value {
    let store = EmbeddingStore::new();
    let mut writes = Vec::new();
    let mut accepted = Vec::new();
    for &(id, content, values) in rows {
        writes.push(json!({"id": id, "content": content, "vector": values}));
        accepted.push(store.insert(id, vector(values)).is_ok());
    }
    let hits: Vec<_> = store
        .query(&vector(query), limit)
        .into_iter()
        .map(|(id, score)| json!({"id": id, "score": f64::from(score)}))
        .collect();
    json!({
        "name": name,
        "input": {"writes": writes, "query": query, "limit": limit},
        "expected": {"accepted": accepted, "hits": hits}
    })
}

fn main() {
    let axis: &[f64] = &[1., 0.];
    let one = [("a", "east", axis)];
    let cases = [
        case("empty-store", &[], axis, 3),
        case(
            "positive-only",
            &[
                ("a", "west", &[-1., 0.]),
                ("b", "north", &[0., 1.]),
                ("c", "zero", &[0., 0.]),
                ("d", "incline", &[0.9, 0.1]),
                ("e", "diagonal", &[1., 1.]),
                ("f", "east", axis),
            ],
            axis,
            6,
        ),
        // Both UTF-16 id order and the content tie key would choose U+10000.
        case(
            "utf8-id-cutoff",
            &[("\u{10000}", "y", axis), ("\u{e000}", "x", axis)],
            axis,
            1,
        ),
        case(
            "rounded-tie",
            &[("b", "exact", axis), ("a", "near", &[1., 0.0001])],
            axis,
            2,
        ),
        case(
            "rounded-norms",
            &[("a", "diagonal", &[1., 1.])],
            &[1., 1.],
            1,
        ),
        case(
            "cancellation",
            &[
                ("a", "lost", &[16777216., 1., -16777216.]),
                ("b", "kept", &[16777216., -16777216., 1.]),
            ],
            &[1., 1., 1.],
            2,
        ),
        case(
            "mixed-signs",
            &[
                ("a", "first", &[0.51, -0.21, 0.42, 1.63]),
                ("b", "second", &[0.12, 0.34, 0.56, -0.78]),
                ("c", "third", &[0.8, -0.5, 0.4, 0.1]),
            ],
            &[0.93, 0.12, 0.06, -0.15],
            2,
        ),
        case(
            "rejected-writes",
            &[
                ("a", "empty", &[]),
                ("a", "overflow", &[1e40]),
                ("a", "east", axis),
                ("a", "wrong", &[0., 0., 1.]),
                ("a", "invalid", &[1., 1e40]),
                ("b", "wrong", &[1.]),
            ],
            axis,
            2,
        ),
        case(
            "replacement",
            &[("a", "west", &[-1., 0.]), ("a", "east", axis)],
            axis,
            1,
        ),
        case(
            "extreme-norms",
            &[("a", "huge", &[1e30, 0.]), ("b", "tiny", &[1e-30, 0.])],
            axis,
            2,
        ),
        case(
            "overflow-dot",
            &[("a", "huge", &[1e30, 0.])],
            &[1e30, 0.],
            1,
        ),
        case("zero-norm", &one, &[0., 0.], 1),
        case("empty-query", &one, &[], 1),
        case("wrong-dimension", &one, &[1.], 1),
        case("overflow-query", &one, &[1e40, 0.], 1),
        case("zero-limit", &one, axis, 0),
    ];
    println!(
        "{}",
        serde_json::to_string_pretty(&json!({
            "schemaVersion": 1, "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor": "src/embedding.rs:L328-L350", "cases": cases
        }))
        .unwrap()
    );
}
