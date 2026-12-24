// Run graph_walk and causal_walk on the same ordered, prefiltered seed hits.
// Preserve both full output lists before any downstream reranking or truncation.
use aura::{
    recall::{causal_walk, graph_walk},
    Level, Record,
};
use serde_json::{json, Value};
use std::collections::HashMap;

const NAMESPACE: &str = "lab";
const MIN_STRENGTH: f32 = 0.5;

fn node(id: &str) -> Record {
    Record {
        id: id.into(),
        namespace: NAMESPACE.into(),
        ..Record::new(id.into(), Level::Working)
    }
}

fn links(id: &str, edges: &[(&str, f32)]) -> Record {
    let mut record = node(id);
    for &(target, weight) in edges {
        record.add_connection(target, weight);
    }
    record
}

fn cause(id: &str, parent: &str) -> Record {
    Record {
        caused_by_id: Some(parent.into()),
        ..node(id)
    }
}

fn pairs(hits: &[(f32, Record)]) -> Vec<Value> {
    hits.iter()
        .map(|(score, record)| json!([record.id, score]))
        .collect()
}

fn case(name: &str, rows: Vec<Record>, seeds: &[(&str, f32)]) -> Value {
    let input: Vec<_> = rows
        .iter()
        .map(|r| {
            let mut edges: Vec<_> = r.connections.iter().collect();
            edges.sort_by_key(|(id, _)| *id);
            let connections: Vec<_> = edges
                .into_iter()
                .map(|(id, weight)| json!({"id": id, "weight":weight}))
                .collect();
            json!({
                "id":r.id,"content":r.content,"namespace":r.namespace,
                "strength":r.strength,"connections":connections,"causedById":r.caused_by_id
            })
        })
        .collect();
    let records: HashMap<_, _> = rows.into_iter().map(|r| (r.id.clone(), r)).collect();
    assert_eq!(records.len(), input.len());
    let mut matched: Vec<_> = seeds
        .iter()
        .map(|&(id, score)| (score, records[id].clone()))
        .collect();
    let initial = pairs(&matched);
    graph_walk(&mut matched, &records, MIN_STRENGTH, &[NAMESPACE]);
    let graph = pairs(&matched);
    causal_walk(&mut matched, &records, MIN_STRENGTH, &[NAMESPACE]);
    json!({
        "name":name, "input":{"records":input,"seeds":initial},
        "expected":{"graph":graph,"causal":pairs(&matched)}
    })
}

fn budget() -> Value {
    // High-scoring invalid edges cannot take slots. Six valid neighbors
    // leave only 24 slots for the second hop, even for stronger candidates.
    let mut root = links(
        "root",
        &[
            ("missing", 1.0),
            ("weak", 1.0),
            ("foreign", 1.0),
            ("bridge", 0.9),
        ],
    );
    let mut bridge = links(
        "bridge",
        &[("missing", 1.0), ("weak", 1.0), ("foreign", 1.0)],
    );
    let mut rows = vec![
        Record {
            strength: 0.49,
            ..links("weak", &[("leak", 1.0)])
        },
        Record {
            namespace: "other".into(),
            ..links("foreign", &[("leak", 1.0)])
        },
        node("leak"),
        node("reason"),
    ];
    for i in 0..5 {
        let id = format!("direct-{i}");
        root.add_connection(&id, 0.12);
        rows.push(node(&id));
    }
    for i in 0..32 {
        let id = format!("child-{i:02}");
        bridge.add_connection(&id, 0.8);
        rows.push(Record {
            content: "tied".into(),
            ..cause(&id, "reason")
        });
    }
    rows.extend([root, bridge]);
    case("global-budget", rows, &[("root", 1.0)])
}

fn main() {
    // For seed score 1.0, these adjacent f32 weights straddle the inclusive 0.05 cutoff.
    let above = 1.0f32 / 12.0;
    let equal = f32::from_bits(above.to_bits() - 1);
    let below = f32::from_bits(above.to_bits() - 2);
    let cases = [
        case(
            "same-hop-best",
            vec![
                links(
                    "first",
                    &[("shared", 0.2), ("also-shared", 0.7), ("early", 0.1)],
                ),
                links("second", &[("shared", 0.9), ("also-shared", 0.2)]),
                links("shared", &[("first", 1.0), ("early", 1.0), ("child", 0.93)]),
                links("also-shared", &[("child", 0.2)]),
                node("early"),
                links("child", &[("third", 1.0)]),
                node("third"),
            ],
            &[("first", 1.0), ("second", 0.83)],
        ),
        case(
            "inclusive-cutoff",
            vec![
                links(
                    "root",
                    &[("below", below), ("equal", equal), ("above", above)],
                ),
                node("below"),
                Record {
                    strength: MIN_STRENGTH,
                    ..node("equal")
                },
                node("above"),
            ],
            &[("root", 1.0)],
        ),
        case(
            "two-hop-ties",
            vec![
                links("root", &[("a", 0.8), ("b", 0.8), ("c", 0.8)]),
                links("a", &[("\u{10000}", 0.9), ("z", 0.9)]),
                links("b", &[("\u{e000}", 0.9), ("x", 0.9)]),
                links("c", &[("y", 0.9)]),
                Record {
                    content: "same".into(),
                    ..node("\u{10000}")
                },
                Record {
                    content: "same".into(),
                    ..node("\u{e000}")
                },
                node("x"),
                node("y"),
                node("z"),
            ],
            &[("root", 0.91)],
        ),
        budget(),
        case(
            "causal-depth",
            vec![
                cause("root", "p1"),
                cause("p1", "p2"),
                cause("p2", "p3"),
                cause("p3", "p4"),
                node("p4"),
            ],
            &[("root", 0.047)],
        ),
        case(
            "causal-first-path",
            vec![
                cause("first", "a"),
                cause("a", "b"),
                cause("b", "shared"),
                cause("second", "shared"),
                cause("shared", "too-deep"),
                node("too-deep"),
            ],
            &[("first", 0.97), ("second", 0.92)],
        ),
        case(
            "causal-stops",
            vec![
                cause("a", "weak"),
                cause("b", "foreign"),
                cause("c", "missing"),
                Record {
                    strength: 0.49,
                    ..cause("weak", "hidden")
                },
                Record {
                    namespace: "other".into(),
                    ..cause("foreign", "hidden")
                },
                node("hidden"),
                cause("self", "self"),
                cause("cycle", "p"),
                cause("p", "q"),
                cause("q", "p"),
                cause("d", "e"),
                cause("e", "parent"),
                Record {
                    strength: MIN_STRENGTH,
                    ..node("parent")
                },
            ],
            &[
                ("a", 1.0),
                ("b", 0.9),
                ("c", 0.8),
                ("self", 0.7),
                ("cycle", 0.6),
                ("d", 0.5),
                ("e", 0.4),
            ],
        ),
        case(
            "graph-then-cause",
            vec![
                Record {
                    caused_by_id: Some("one".into()),
                    ..links("root", &[("one", 0.8)])
                },
                links("one", &[("two", 0.8)]),
                cause("two", "parent"),
                links("parent", &[("no-new-walk", 1.0)]),
                node("no-new-walk"),
            ],
            &[("root", 0.9)],
        ),
        case("empty", vec![node("unmatched")], &[]),
    ];
    println!(
        "{}",
        serde_json::to_string_pretty(&json!({
            "schemaVersion":1, "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/recall.rs:L404-L600", "namespace":NAMESPACE,
            "minStrength":MIN_STRENGTH, "cases":cases
        }))
        .unwrap()
    );
}
