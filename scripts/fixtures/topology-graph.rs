use aura::topology::Topology;
use serde_json::{json, Value};

enum Step {
    Connect(u64, u64, f32),
    Reinforce(u64, u64, f32),
    Weaken(u64, u64, f32, f32),
    Decay(f32, f32),
    Remove(u64),
    Merge(u64, u64),
}
use Step::*;

fn id(value: u64) -> String {
    format!("0x{value:016x}")
}

fn bits(value: f32) -> String {
    format!("{:08x}", value.to_bits())
}

fn case(name: &str, steps: &[Step], left: u64, right: u64) -> Value {
    let mut graph = Topology::new();
    let mut inputs = Vec::new();
    let mut outcomes = Vec::new();
    for step in steps {
        let (op, a, b, x, y, result) = match *step {
            Connect(a, b, x) => (
                "connect",
                a,
                b,
                x,
                0.,
                graph
                    .connect_bidirectional(a, b, x)
                    .map(|_| "ok".to_owned()),
            ),
            Reinforce(a, b, x) => (
                "reinforce",
                a,
                b,
                x,
                0.,
                graph.reinforce_edge(a, b, x).map(|_| "ok".to_owned()),
            ),
            Weaken(a, b, x, y) => (
                "weaken",
                a,
                b,
                x,
                y,
                graph.weaken_edge(a, b, x, y).map(|n| n.to_string()),
            ),
            Decay(x, y) => (
                "decay",
                0,
                0,
                x,
                y,
                graph.decay_edges(x, y).map(|n| n.to_string()),
            ),
            Remove(a) => ("remove", a, 0, 0., 0., Ok(graph.remove_node(a).to_string())),
            Merge(a, b) => (
                "merge",
                a,
                b,
                0.,
                0.,
                graph.merge_nodes(a, b).map(|_| "ok".to_owned()),
            ),
        };
        inputs.push(json!({"op":op, "a":id(a), "b":id(b), "x":bits(x), "y":bits(y)}));
        outcomes.push(result.unwrap_or_else(|_| "err".to_owned()));
    }

    let mut sources: Vec<_> = graph.source_ids().collect();
    sources.sort_unstable();
    let rows: Vec<_> = sources
        .into_iter()
        .map(|source| {
            let neighbors: Vec<_> = graph.neighbor_set(source).into_iter().map(id).collect();
            let edges: Vec<_> = graph
                .neighbor_edges(source)
                .iter()
                .map(|edge| json!({"target":id(edge.target), "weightHex":bits(edge.weight)}))
                .collect();
            json!({"id":id(source), "neighbors":neighbors, "edges":edges})
        })
        .collect();

    json!({
        "name":name,
        "input":{"steps":inputs, "left":id(left), "right":id(right)},
        "expected":{
            "outcomes":outcomes, "nodeCount":graph.node_count(), "edgeCount":graph.edge_count(),
            "rows":rows,
            "tanimotoHex":bits(graph.tanimoto_neighbors(left, right)),
            "weightedHex":bits(graph.weighted_neighbor_overlap(left, right)),
        }
    })
}

fn main() {
    let max = u64::MAX;
    let tiny = f32::from_bits(1);
    let above_one = f32::from_bits(0x3f800001);
    let above_quarter = f32::from_bits(0x3e800001);
    let half_ulp = f32::from_bits(0x33000000); // 2^-25 at 0.5

    // The unmodified upstream visits a HashSet. Keep the sums for each
    // overlap probe independent of traversal order, even in rounding cases.
    let cases = [
        case(
            "empty-and-unknown",
            &[Remove(max), Weaken(max, 0, 1., 1.), Decay(1., 1.)],
            0,
            max,
        ),
        case(
            "self-and-absent-merge",
            &[
                Connect(1, 2, 0.5),
                Connect(1, 1, 1.),
                Reinforce(2, 2, 1.),
                Weaken(1, 1, 0., 0.),
                Merge(1, 1),
                Merge(1, 3),
                Merge(3, 2),
            ],
            1,
            3,
        ),
        case(
            "invalid-weights-and-deltas",
            &[
                Connect(1, 2, 0.5),
                Connect(2, 1, above_one),
                Connect(3, 1, -tiny),
                Connect(1, 3, f32::INFINITY),
                Connect(3, 4, f32::NAN),
                Connect(4, 5, f32::MAX),
                Reinforce(1, 2, -tiny),
                Reinforce(1, 2, f32::INFINITY),
                Reinforce(3, 4, f32::NAN),
                Weaken(2, 1, -tiny, 0.),
                Weaken(1, 2, f32::INFINITY, 0.25),
                Weaken(1, 2, f32::NAN, 0.),
            ],
            1,
            2,
        ),
        case(
            "invalid-rate-and-threshold",
            &[
                Connect(1, 2, 0.75),
                Weaken(1, 2, 0.25, -tiny),
                Weaken(1, 2, 0.25, above_one),
                Weaken(1, 2, 0.25, f32::NAN),
                Weaken(3, 4, 0., f32::INFINITY),
                Decay(-tiny, 0.),
                Decay(above_one, 0.),
                Decay(f32::NAN, 0.),
                Decay(f32::NEG_INFINITY, 0.),
                Decay(0.5, -tiny),
                Decay(0.5, above_one),
                Decay(0.5, f32::NAN),
                Decay(0.5, f32::INFINITY),
            ],
            1,
            1,
        ),
        case(
            "idempotent-wide-ids-in-storage-order",
            &[
                Connect(0, max, 0.25),
                Connect(0, max - 1, 0.5),
                Connect(0, 2, 1.),
                Connect(max, 0, 1.),
                Connect(0, max - 1, 0.),
                Reinforce(max, 0, 0.125),
            ],
            max,
            max - 1,
        ),
        case(
            "partial-overlap-with-unequal-weights",
            &[
                Connect(1, 9, 0.25),
                Connect(1, 7, 0.75),
                Connect(1, 5, 0.125),
                Connect(2, 7, 0.5),
                Connect(2, 9, 1.),
            ],
            1,
            2,
        ),
        case(
            "zero-only-common-neighbor",
            &[Connect(1, 3, 0.), Reinforce(2, 3, -0.)],
            1,
            2,
        ),
        case(
            "reinforce-create-and-saturate",
            &[
                Reinforce(1, 2, f32::MAX),
                Connect(1, 3, 0.75),
                Reinforce(3, 1, 0.5),
                Reinforce(1, 4, 0.125),
                Reinforce(4, 1, 0.25),
                Reinforce(2, 1, f32::MAX),
            ],
            1,
            1,
        ),
        case(
            "reinforce-round-each-half-ulp",
            &[
                Connect(1, 3, 0.5),
                Reinforce(1, 3, half_ulp),
                Reinforce(1, 3, half_ulp),
                Connect(2, 3, f32::from_bits(0x3f000001)),
                Reinforce(2, 3, half_ulp),
            ],
            1,
            2,
        ),
        case(
            "weaken-negative-zero-and-clamp",
            &[
                Connect(1, 3, -0.),
                Weaken(1, 3, 0., -0.),
                Connect(2, 3, 1.),
                Weaken(2, 3, f32::MAX, 0.),
            ],
            1,
            2,
        ),
        case(
            "weaken-equality-prune-and-reconnect",
            &[
                Connect(1, 4, 0.5),
                Connect(1, 3, 0.75),
                Connect(1, 2, 1.),
                Weaken(1, 4, 0.25, above_quarter),
                Weaken(3, 1, 0.5, 0.25),
                Weaken(1, 2, 0., 1.),
                Weaken(2, 3, 0.25, 1.),
                Connect(1, 4, 0.125),
            ],
            3,
            4,
        ),
        case(
            "weaken-last-pair",
            &[
                Connect(1, 2, 0.5),
                Weaken(1, 2, 1., tiny),
                Weaken(1, 2, 1., tiny),
            ],
            1,
            2,
        ),
        case(
            "decay-prunes-directed-entries",
            &[
                Connect(1, 5, 0.75),
                Connect(1, 2, 0.25),
                Connect(1, 3, 0.5),
                Connect(6, 7, 0.),
                Decay(0.5, 0.25),
            ],
            5,
            3,
        ),
        case(
            "decay-unit-threshold-and-rate",
            &[
                Connect(1, 2, 1.),
                Connect(3, 4, f32::from_bits(0x3f7fffff)),
                Decay(1., 1.),
            ],
            1,
            3,
        ),
        case(
            "decay-negative-zero",
            &[Connect(1, 2, 0.5), Connect(1, 3, -0.), Decay(-0., -0.)],
            2,
            3,
        ),
        case(
            "decay-rounding-and-underflow",
            &[
                Connect(1, 3, 0.3),
                Weaken(1, 3, 0.1, 0.),
                Connect(2, 3, 0.2),
                Connect(4, 5, tiny),
                Decay(0.5, 0.),
                Decay(0.7, 0.),
            ],
            1,
            2,
        ),
        case(
            "remove-inbound-and-empty-rows",
            &[
                Connect(1, 5, 0.25),
                Connect(1, 2, 1.),
                Connect(2, 3, 1.),
                Connect(1, 4, 0.75),
                Remove(2),
                Remove(2),
                Remove(3),
            ],
            1,
            2,
        ),
        case(
            "merge-max-both-ways-and-append-rewires",
            &[
                Connect(1, 7, 0.25),
                Connect(1, 2, 0.5),
                Connect(1, 5, 0.75),
                Connect(2, 9, 1.),
                Connect(9, 8, 0.25),
                Connect(2, 5, 0.5),
                Connect(2, 7, 0.625),
                Connect(2, 3, 0.125),
                Merge(1, 2),
                Merge(1, 2),
            ],
            1,
            8,
        ),
        case(
            "merge-ties-preserve-signed-zero",
            &[
                Connect(1, 3, -0.),
                Connect(2, 3, 0.),
                Connect(2, 4, -0.),
                Connect(1, 4, 0.),
                Merge(1, 2),
            ],
            3,
            4,
        ),
        case(
            "merge-only-pair-drops-both-rows",
            &[Connect(1, 2, 1.), Merge(1, 2), Remove(1)],
            1,
            2,
        ),
    ];

    println!(
        "{}",
        json!({
            "schemaVersion":1,
            "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/topology.rs:L78-L585",
            "cases":cases
        })
    );
}
