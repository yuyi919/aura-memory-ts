// The archived in-memory module changes only the union iteration at topology.rs:389.
#[allow(unused_imports, dead_code)]
#[path = "ordered-topology.rs"]
mod ordered;
use aura::topology::Topology;
use serde_json::{json, Value};
use std::collections::{BTreeMap, BTreeSet};

type Item = (u64, f32, f32);

fn graph(input: &[Item]) -> (Topology, ordered::Topology) {
    let mut original = Topology::new();
    let mut fixed = ordered::Topology::new();
    for &(id, a, b) in input {
        for (root, w) in [(1, a), (2, b)] {
            original.connect_bidirectional(root, id, w).unwrap();
            fixed.connect_bidirectional(root, id, w).unwrap();
        }
    }
    (original, fixed)
}

fn hex(v: f32) -> String {
    format!("{:08x}", v.to_bits())
}

fn case(name: &str, rows: &[Item]) -> Value {
    let (original, fixed) = graph(rows);
    let value = fixed.weighted_neighbor_overlap(1, 2);
    assert_eq!(
        value.to_bits(),
        fixed.weighted_neighbor_overlap(2, 1).to_bits()
    );
    assert_eq!(
        original.tanimoto_neighbors(1, 2),
        fixed.tanimoto_neighbors(1, 2)
    );
    let inputs: Vec<_> = rows
        .iter()
        .map(|&(id, a, b)| json!({"id":format!("0x{id:016x}"),"left":hex(a),"right":hex(b)}))
        .collect();
    json!({"name":name, "input":{"neighbors":inputs}, "expected":{"weightedHex":hex(value)}})
}

fn main() {
    let small = 2.0_f32.powi(-24);
    let original = [(3, 1., 1.), (4, 1., small), (5, 1., small)];
    let (raw, _) = graph(&original);
    let mut values = BTreeMap::new();
    for _ in 0..256 {
        let value = hex(raw.weighted_neighbor_overlap(1, 2));
        *values.entry(value).or_insert(0usize) += 1;
    }
    if std::env::args().nth(1).as_deref() == Some("--probe") {
        println!("{}", json!(values));
        return;
    }
    let outcomes: BTreeSet<_> = values.into_keys().collect();
    assert_eq!(
        outcomes.len(),
        2,
        "rerun to capture both original traversal orders"
    );
    let cases = [
        case("large-first", &original),
        case(
            "large-first-reverse-insertion",
            &[original[2], original[1], original[0]],
        ),
        case("large-last", &[(3, 1., small), (4, 1., small), (5, 1., 1.)]),
        case(
            "numeric-order",
            &[(10, 1., 1.), (4, 1., small), (3, 1., small)],
        ),
        case(
            "high-bit",
            &[(u64::MAX, 1., 1.), (0, 1., small), (1 << 63, 1., small)],
        ),
        case(
            "subnormals",
            &[
                (3, f32::from_bits(1), f32::from_bits(3)),
                (4, 0., f32::from_bits(2)),
                (5, f32::from_bits(4), f32::from_bits(1)),
            ],
        ),
        case(
            "both-sums-round",
            &[
                (9, 0.1, 0.23),
                (4, 0.6, 0.39),
                (11, 0.93, 0.004),
                (5, 0.00015, 0.5),
                (7, 0.255, 0.98),
            ],
        ),
    ];
    let observation = json!({"issue":"UP-038","name":"random-order","input":cases[0]["input"],"expected":{"originalHex":outcomes}});
    println!(
        "{}",
        json!({"schemaVersion":1,"sourceAnchor":"src/topology.rs:L383-L406",
      "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f","cases":cases,"observations":[observation]})
    );
}
