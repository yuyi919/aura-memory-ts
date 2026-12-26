// See README for the private extractor copied from the pinned src/causal.rs.
#![allow(dead_code)]
include!("causal-extractor.rs");

use aura::Level;
use serde_json::{json, Value};
use std::collections::BTreeSet;

fn hex(weight: f32) -> String {
    format!("{:08x}", weight.to_bits())
}

type Row<'a> = (&'a str, f64);
type Pair<'a> = (&'a str, &'a str, f32);

struct Link {
    holder: &'static str,
    target: &'static str,
    parent: bool,
    kind: Option<&'static str>,
    weight: Option<f32>,
}

fn parent(weight: Option<f32>) -> Link {
    Link {
        holder: "b",
        target: "a",
        parent: true,
        kind: None,
        weight,
    }
}

fn typed(holder: &'static str, target: &'static str, weight: Option<f32>) -> Link {
    Link {
        holder,
        target,
        parent: false,
        kind: Some("causal"),
        weight,
    }
}

fn extract(rows: &[Row], links: &[Link], pairs: &[Pair]) -> (Value, EdgeExtractionStats) {
    let mut records = HashMap::new();
    let mut record_inputs = Vec::new();
    let mut link_inputs = Vec::new();
    let mut topology_inputs = Vec::new();
    for &(id, created_at) in rows {
        let mut rec = Record::new("event".into(), Level::Domain);
        rec.id = id.into();
        rec.namespace = "one".into();
        rec.created_at = created_at;
        record_inputs.push(json!({
            "id": rec.id, "createdAt": rec.created_at
        }));
        assert!(records.insert(rec.id.clone(), rec).is_none());
    }
    for link in links {
        let rec = records.get_mut(link.holder).unwrap();
        let mut entry = json!({"recordId": rec.id, "connections": [], "connectionTypes": []});
        if link.parent {
            rec.caused_by_id = Some(link.target.into());
            entry["causedById"] = json!(rec.caused_by_id);
        }
        if let Some(weight) = link.weight {
            rec.connections.insert(link.target.into(), weight);
            entry["connections"] = json!([{"id": link.target, "weightHex": hex(weight)}]);
        }
        if let Some(kind) = link.kind {
            rec.connection_types.insert(link.target.into(), kind.into());
            entry["connectionTypes"] = json!([{"id": link.target, "kind": kind}]);
        }
        link_inputs.push(entry);
    }
    let mut graph = topology::Topology::new();
    for &(a, b, weight) in pairs {
        graph
            .connect_bidirectional(topology::node_id_for(a), topology::node_id_for(b), weight)
            .unwrap();
        topology_inputs.push(json!({
            "a": a, "b": b, "weightHex": hex(weight)
        }));
    }
    let stats = Extractor {
        learned_topology: (!pairs.is_empty()).then_some(graph),
        temporal_budget_mode: TemporalEdgeBudgetMode::NearbySuccessors,
    }
    .extract_edges(&records);
    let input =
        json!({"records": record_inputs, "links": link_inputs, "topology": topology_inputs});
    (input, stats)
}

fn case(name: &str, rows: &[Row], links: &[Link], pairs: &[Pair]) -> Value {
    let (input, mut stats) = extract(rows, links, pairs);
    // Normalize only the presentation order after extraction.
    stats
        .edges
        .sort_by(|a, b| (&a.cause_id, &a.effect_id).cmp(&(&b.cause_id, &b.effect_id)));
    let edges: Vec<_> = stats.edges.iter().map(|edge| json!({
        "causeId": edge.cause_id, "effectId": edge.effect_id, "explicit": edge.explicit,
        "weightHex": hex(edge.weight), "timeGap": edge.time_gap, "eventTime": edge.event_time
    })).collect();
    json!({"name": name, "input": input, "expected": {
        "edges": edges,
        "explicitCount": stats.explicit_edges_found,
        "temporalCount": stats.temporal_edges_found,
        "pairsConsidered": stats.temporal_pairs_considered,
        "pairsSkippedByBudget": stats.temporal_pairs_skipped_by_budget,
        "omittedTemporalEdges": stats.temporal_edges_capped
    }})
}

const AB: [Row; 2] = [("a", 1.0), ("b", 2.0)];

fn budget_case() -> Value {
    // All sixteen tied successors fit. The only skipped pair is outside the window.
    let mut rows = vec![("a", 1.0)];
    rows.extend(
        "b c d e f g h i j k l m n o p q"
            .split_ascii_whitespace()
            .map(|id| (id, 2.0)),
    );
    rows.push(("r", 604803.0));
    case("parent-uses-successor-budget", &rows, &[parent(None)], &[])
}

fn weight_observation() -> Value {
    let links = [typed("a", "b", Some(0.25)), typed("b", "a", Some(0.75))];
    let trial = || {
        let (input, stats) = extract(&AB, &links, &[]);
        assert_eq!(stats.edges.len(), 1);
        (input, hex(stats.edges[0].weight))
    };
    let (input, first) = trial();
    let mut weights = BTreeSet::from([first]);
    for _ in 1..256 {
        weights.insert(trial().1);
    }
    assert_eq!(weights.len(), 2);
    json!({"issue": "UP-048", "name": "reciprocal-static-weights-by-iteration-order",
        "input": input, "expected": {"weightsHex": weights}})
}

fn main() {
    let mut cases = vec![
        case("empty", &[], &[], &[]),
        case("single", &AB[..1], &[], &[]),
        case("same-time", &[("a", 1.0), ("b", 1.0)], &[], &[]),
        case(
            "fractional-reversed-input",
            &[("a", 2.25), ("b", 1.75)],
            &[],
            &[],
        ),
    ];
    for (name, gap) in [
        ("window-before", 604799.0),
        ("window-at", 604800.0),
        ("window-after", 604801.0),
    ] {
        cases.push(case(name, &[("a", 1.0), ("b", 1.0 + gap)], &[], &[]));
    }
    let distant = [("a", 1.0), ("b", 604802.0)];
    let early = || typed("a", "b", Some(0.1));
    let late = || typed("b", "a", Some(0.1));
    cases.extend([
        case(
            "parent-default-outside-window",
            &distant,
            &[parent(None)],
            &[],
        ),
        case("parent-static", &AB, &[parent(Some(0.3))], &[]),
        case("parent-static-zero", &AB, &[parent(Some(0.0))], &[]),
        case(
            "parent-topology-zero",
            &AB,
            &[parent(Some(0.9))],
            &[("b", "a", 0.0)],
        ),
        case("typed-earlier-holder", &AB, &[early()], &[]),
        case("typed-later-holder", &AB, &[late()], &[]),
        case(
            "typed-default-outside-window",
            &distant,
            &[typed("a", "b", None)],
            &[],
        ),
        case("typed-reciprocal", &AB, &[early(), late()], &[]),
        case("typed-topology-zero", &AB, &[early()], &[("a", "b", 0.0)]),
        case(
            "typed-and-parent",
            &AB,
            &[Link {
                parent: true,
                ..late()
            }],
            &[],
        ),
        case(
            "noncausal-type",
            &AB,
            &[Link {
                kind: Some("related"),
                ..early()
            }],
            &[],
        ),
        case(
            "unicode-topology",
            &[("果", 3.0), ("😀", 2.0), ("\u{e000}", 1.0)],
            &[typed("😀", "果", Some(0.2))],
            &[("果", "😀", 0.7), ("果", "\u{e000}", 0.9)],
        ),
        case(
            "topology-miss",
            &[("a", 1.0), ("b", 2.0), ("c", 3.0)],
            &[parent(Some(0.3)), typed("c", "b", Some(0.6))],
            &[("a", "c", 1.0)],
        ),
        budget_case(),
    ]);
    let fixture = json!({
        "schemaVersion": 1,
        "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
        "sourceAnchor": "src/causal.rs:L794-L962",
        "cases": cases, "observations": [weight_observation()]
    });
    println!("{}", serde_json::to_string_pretty(&fixture).unwrap());
}
