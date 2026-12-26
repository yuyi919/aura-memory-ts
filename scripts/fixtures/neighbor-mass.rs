// Run as examples/neighbor-mass.rs in the pinned, unmodified Rust tree.
use aura::neighbor_mass::{
    neighbor_mass_role_similarity, NeighborMassFootprint, NEIGHBOR_MASS_FOOTPRINT_WORDS,
    NEIGHBOR_MASS_HASHES_PER_NEIGHBOR,
};
use aura::topology::node_id_for;
use serde_json::{json, Value};
use std::collections::BTreeSet;

fn hex(values: &[u64]) -> Vec<String> {
    values.iter().map(|v| format!("0x{v:016x}")).collect()
}

fn words(fp: &NeighborMassFootprint) -> Vec<String> {
    // Read the private words via the original Serialize implementation.
    let serialized = serde_json::to_value(fp).unwrap();
    let words: [u64; NEIGHBOR_MASS_FOOTPRINT_WORDS] =
        serde_json::from_value(serialized["words"].clone()).unwrap();
    hex(&words)
}

fn expected(left: &[u64], right: &[u64]) -> Value {
    let a = NeighborMassFootprint::from_neighbors(left);
    let b = NeighborMassFootprint::from_neighbors(right);
    let bits = neighbor_mass_role_similarity(left, right).to_bits();
    assert_eq!(a.overlap(&b).to_bits(), bits);
    assert_eq!(b.overlap(&a).to_bits(), bits);
    json!({
        "left": words(&a),
        "right": words(&b),
        "leftCount": a.popcount(),
        "rightCount": b.popcount(),
        "intersection": a.intersection_count(&b),
        "union": a.union_count(&b),
        "overlapHex": format!("{bits:08x}"),
    })
}

fn case(name: &str, left: &[u64], right: &[u64]) -> Value {
    json!({
        "name": name,
        "input": {"left": hex(left), "right": hex(right)},
        "expected": expected(left, right),
    })
}

fn disjoint(kind: &str, count: usize, left: &[u64], right: &[u64]) -> Value {
    let ids: BTreeSet<_> = left.iter().chain(right).copied().collect();
    assert_eq!(left.len(), count);
    assert_eq!(right.len(), count);
    assert_eq!(ids.len(), 2 * count);

    let result = expected(left, right);
    // Disjoint IDs can produce overlapping or even saturated footprints.
    if kind == "sequence" && count == 120 {
        assert_eq!(result["intersection"], 243);
        assert_eq!(result["union"], 414);
        assert_eq!(result["overlapHex"], "3f1642c8");
    }
    if kind == "sequence" && count == 500 {
        assert_eq!(result["intersection"], 512);
        assert_eq!(result["union"], 512);
        assert_eq!(result["overlapHex"], "3f800000");
    }
    json!({
        "name": format!("disjoint-{kind}-{count}"),
        "input": {"kind": kind, "count": count},
        "expected": result,
    })
}

fn main() {
    let cases = [
        case("both-empty", &[], &[]),
        case("empty-left", &[], &[1, 2, 3]),
        case("empty-right", &[0], &[]),
        case("zero-and-one", &[0], &[1]),
        case("same-singleton", &[1], &[1]),
        case("identical", &[10, 20, 30, 40], &[10, 20, 30, 40]),
        case("duplicates-permuted", &[1, 2, 3], &[3, 3, 2, 1, 1]),
        case("disjoint-triples", &[1, 2, 3], &[100, 200, 300]),
        case("subset", &[1], &[1, 2, 3]),
        case("one-shared", &[1, 2, 3, 4, 5, 6], &[1, 99, 98, 97, 96, 95]),
        case("four-shared", &[1, 2, 3, 4, 5, 6], &[1, 2, 3, 4, 96, 95]),
        case("unequal-sizes", &[5, 6, 7, 8], &[6, 7, 8, 9, 10]),
        case(
            "half-open-ranges",
            &(0..16).collect::<Vec<_>>(),
            &(8..24).collect::<Vec<_>>(),
        ),
        case("upper-half", &[1], &[(1 << 32) + 1]),
        case("past-safe-integer", &[1 << 53], &[(1 << 53) + 1]),
        case("top-bit", &[0], &[1 << 63]),
        case("adjacent-maxima", &[u64::MAX - 1], &[u64::MAX]),
        case(
            "reversed-bytes",
            &[0x0123_4567_89ab_cdef],
            &[0xefcd_ab89_6745_2301],
        ),
    ];
    let mut series = Vec::new();
    for n in [0, 1, 3, 10, 30, 50, 80, 120, 200, 500, 1000] {
        let left: Vec<_> = (0..n as u64).collect();
        let right: Vec<_> = (2000..2000 + n as u64).collect();
        series.push(disjoint("sequence", n, &left, &right));
        let records = |s: &str| {
            (0..n)
                .map(|i| node_id_for(&format!("lab-{s}-{i}")))
                .collect::<Vec<_>>()
        };
        series.push(disjoint("record", n, &records("a"), &records("b")));
    }
    let fixture = json!({
        "schemaVersion": 1,
        "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
        "sourceAnchor": "src/neighbor_mass.rs:L47-L152",
        "widthWords": NEIGHBOR_MASS_FOOTPRINT_WORDS,
        "hashesPerNeighbor": NEIGHBOR_MASS_HASHES_PER_NEIGHBOR,
        "cases": cases,
        "series": series,
    });
    println!("{}", serde_json::to_string_pretty(&fixture).unwrap());
}
