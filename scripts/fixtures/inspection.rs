// Include src/epistemic_runtime.rs:L240-L469 verbatim inside impl Ordered.
// Only the belief map's iteration order differs from the public runtime.
use aura::belief::{Belief, BeliefEngine, BeliefState, Hypothesis};
use aura::causal::CausalEngine;
use aura::concept::ConceptEngine;
use aura::epistemic_runtime::{BeliefInstabilitySummary, ContradictionCluster, EpistemicRuntime};
use aura::policy::PolicyEngine;
use aura::{record, Level, Record};
use parking_lot::RwLock;
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::sync::atomic::AtomicU64;

const NS: &str = "lab";

#[derive(Default)]
struct OrderedEngine {
    beliefs: BTreeMap<String, Belief>,
    hypotheses: HashMap<String, Hypothesis>,
}

#[derive(Default)]
struct Ordered {
    belief_engine: OrderedEngine,
    records: HashMap<String, Record>,
}

include!("fixed/inspection.rs");

fn summary(s: &BeliefInstabilitySummary) -> Value {
    let bands = &s.volatility_bands;
    json!({
        "totalBeliefs": s.total_beliefs, "resolved": s.resolved, "unresolved": s.unresolved,
        "singleton": s.singleton, "empty": s.empty,
        "contradictionClusterCount": s.contradiction_cluster_count,
        "highVolatilityCount": s.high_volatility_count, "lowStabilityCount": s.low_stability_count,
        "avgVolatility": f64::from(s.avg_volatility), "avgStability": f64::from(s.avg_stability),
        "volatilityBands": {"low": bands.low, "medium": bands.medium, "high": bands.high}
    })
}

fn cluster(c: &ContradictionCluster) -> Value {
    json!({
        "id": c.id, "namespace": c.namespace, "beliefIds": c.belief_ids,
        "beliefKeys": c.belief_keys, "recordIds": c.record_ids, "sharedTags": c.shared_tags,
        "unresolvedBeliefCount": c.unresolved_belief_count,
        "highVolatilityBeliefCount": c.high_volatility_belief_count,
        "avgVolatility": f64::from(c.avg_volatility), "avgStability": f64::from(c.avg_stability),
        "totalConflictMass": f64::from(c.total_conflict_mass),
        "maxConflictMass": f64::from(c.max_conflict_mass)
    })
}

// For at most two beliefs, addition is order-independent. These cases have
// no ranking ties. Only the public DFS key order may depend on HashMap order.
fn check_public(
    view: &Ordered,
    s: &BeliefInstabilitySummary,
    clusters: &[ContradictionCluster],
    limit: Option<usize>,
) {
    let mut engine = BeliefEngine::new();
    engine.beliefs.extend(view.belief_engine.beliefs.clone());
    engine.hypotheses = view.belief_engine.hypotheses.clone();
    let beliefs = RwLock::new(engine);
    let records = RwLock::new(view.records.clone());
    let concepts = RwLock::new(ConceptEngine::new());
    let causes = RwLock::new(CausalEngine::new());
    let policies = RwLock::new(PolicyEngine::new());
    let count = AtomicU64::new(0);
    let runtime = EpistemicRuntime::new(
        records.read(),
        beliefs.read(),
        concepts.read(),
        causes.read(),
        policies.read(),
        Default::default(),
        &count,
        &count,
        &count,
        &count,
        &count,
    );
    assert_eq!(
        summary(&runtime.get_belief_instability_summary()),
        summary(s)
    );
    let live = runtime.get_contradiction_clusters(Some(NS), limit);
    assert_eq!(live.len(), clusters.len());
    for (actual, c) in live.iter().zip(clusters) {
        let public = cluster(actual);
        for (field, value) in cluster(c).as_object().unwrap() {
            if field == "beliefKeys" && c.belief_ids.len() > 1 {
                assert_eq!(actual.belief_keys.len(), c.belief_keys.len());
                assert!(c.belief_keys.iter().all(|k| actual.belief_keys.contains(k)));
            } else {
                assert_eq!(&public[field], value);
            }
        }
    }
}

struct Observation<'a> {
    id: &'a str,
    state: BeliefState,
    stability: u32,
    volatility: f32,
    conflict_mass: f32,
    record_ids: &'a [&'a str],
}

fn row<'a>(
    id: &'a str,
    state: BeliefState,
    stability: u32,
    volatility: f32,
    conflict_mass: f32,
    record_ids: &'a [&'a str],
) -> Observation<'a> {
    assert!(!id.is_empty() && stability <= 1 << 24);
    assert!((0.0..=1.0).contains(&volatility) && conflict_mass >= 0.0 && conflict_mass.is_finite());
    assert_eq!(record_ids.is_empty(), state == BeliefState::Empty);
    if record_ids.is_empty() {
        assert_eq!((stability, conflict_mass), (0, 0.0));
    }
    Observation {
        id,
        state,
        stability,
        volatility,
        conflict_mass,
        record_ids,
    }
}

fn prepare(
    rows: &[Observation],
    records: &[(&str, &[&str])],
    limit: Option<usize>,
) -> (Ordered, Value) {
    let mut view = Ordered::default();
    let mut evidence = vec![];
    for &(id, tags) in records {
        let record = Record {
            id: id.into(),
            namespace: NS.into(),
            tags: tags.iter().map(|s| (*s).into()).collect(),
            created_at: 0.0,
            last_activated: 0.0,
            ..Record::new(id.into(), Level::Working)
        };
        assert!(!id.is_empty() && view.records.insert(id.into(), record).is_none());
        evidence.push(json!({"namespace": NS, "id": id, "tags": tags}));
    }

    let mut beliefs = vec![];
    let engine = &mut view.belief_engine;
    for (index, row) in rows.iter().enumerate() {
        // Key order follows input, deliberately independent from ID order.
        let mut b = Belief::new(format!("{NS}:claim{index}:fact"));
        b.id = row.id.into();
        b.state = row.state.clone();
        b.stability = row.stability as f32;
        b.volatility = row.volatility;
        b.conflict_mass = row.conflict_mass;
        if !row.record_ids.is_empty() {
            let records: Vec<_> = row.record_ids.iter().map(|id| &view.records[*id]).collect();
            let h = Hypothesis::from_records(&b.id, &records);
            b.hypothesis_ids.push(h.id.clone());
            assert!(engine.hypotheses.insert(h.id.clone(), h).is_none());
        }
        let state = match b.state {
            BeliefState::Empty => "empty",
            BeliefState::Resolved => "resolved",
            BeliefState::Unresolved => "unresolved",
            BeliefState::Singleton => "singleton",
        };
        beliefs.push(json!({
            "namespace": NS, "beliefId": b.id, "key": b.key, "state": state,
            "stability": f64::from(b.stability), "volatility": f64::from(b.volatility),
            "conflictMass": f64::from(b.conflict_mass), "recordIds": row.record_ids
        }));
        assert!(engine.beliefs.insert(b.id.clone(), b).is_none());
    }
    let mut input = json!({"namespace": NS, "beliefs": beliefs, "records": evidence});
    if let Some(max) = limit {
        input["limit"] = json!(max);
    }
    (view, input)
}

fn case(
    name: &str,
    rows: &[Observation],
    records: &[(&str, &[&str])],
    limit: Option<usize>,
) -> Value {
    let (view, input) = prepare(rows, records, limit);
    let s = view.get_belief_instability_summary();
    let clusters = view.get_contradiction_clusters(Some(NS), limit);
    assert!(view.get_contradiction_clusters(Some(NS), Some(100)).len() <= 20);
    for c in &clusters {
        assert_eq!(c.belief_keys.len(), c.belief_ids.len());
        for (id, key) in c.belief_ids.iter().zip(&c.belief_keys) {
            assert_eq!(&view.belief_engine.beliefs[id].key, key);
        }
    }
    if rows.len() <= 2 {
        check_public(&view, &s, &clusters, limit);
    }
    let result: Vec<_> = clusters.iter().map(cluster).collect();
    json!({"name": name, "input": input, "expected": {"summary": summary(&s), "clusters": result}})
}

// For each five-vertex graph, realize links by tag, by record, or both.
// The last pass also masks healthy beliefs before the walk.
fn scan() {
    let ids = ["a", "b", "c", "d", "e"];
    let edges = ["ab", "ac", "ad", "ae", "bc", "bd", "be", "cd", "ce", "de"];
    for mode in 0..4 {
        for mask in 0..1024 {
            let mut ids_by_belief = ids.map(|id| vec![id]);
            let mut tags = vec![vec![]; 5];
            for (bit, key) in edges.iter().enumerate() {
                if mask & (1 << bit) == 0 {
                    continue;
                }
                for (i, id) in ids.iter().enumerate() {
                    if !key.contains(*id) {
                        continue;
                    }
                    if mode == 0 || (mode >= 2 && bit % 2 == 0) {
                        tags[i].push(*key);
                    } else {
                        ids_by_belief[i].push(*key);
                    }
                }
            }
            let mut records: Vec<_> = ids
                .iter()
                .zip(&tags)
                .map(|(id, tags)| (*id, tags.as_slice()))
                .collect();
            for key in edges {
                records.push((key, &[]));
            }
            let rows: Vec<_> = ids
                .iter()
                .enumerate()
                .map(|(i, id)| {
                    if mode == 3 && (mask >> i) & 1 == 1 {
                        row(id, BeliefState::Resolved, 3, 0., 0., &ids_by_belief[i])
                    } else {
                        row(
                            id,
                            BeliefState::Singleton,
                            1,
                            [0.9, 0.9, 0.4, 0.1, 0.3][i],
                            [16_777_216., 1., 1., 2., 3.][i],
                            &ids_by_belief[i],
                        )
                    }
                })
                .collect();
            let (view, input) = prepare(&rows, &records, None);
            let s = view.get_belief_instability_summary();
            let clusters: Vec<_> = view
                .get_contradiction_clusters(Some(NS), None)
                .iter()
                .map(cluster)
                .collect();
            println!(
                "{}",
                json!({"name":format!("{mode}-{mask}"),"input":input,
                "expected":{"summary":summary(&s),"clusters":clusters}})
            );
        }
    }
}

fn main() {
    if std::env::args().nth(1).as_deref() == Some("--scan") {
        return scan();
    }
    use BeliefState::*;
    let medium = 0.05_f32;
    let high = 0.20_f32;
    let mut cases = vec![
        case(
            "negative-zero",
            &[row("a", Unresolved, 0, -0.0, -0.0, &["r"])],
            &[("r", &[])],
            None,
        ),
        case(
            "positive-then-negative-zero",
            &[
                row("a", Unresolved, 0, 0.0, 0.0, &["r"]),
                row("b", Unresolved, 0, -0.0, -0.0, &["s"]),
            ],
            &[("r", &["tag"]), ("s", &["tag"])],
            None,
        ),
        case(
            "negative-then-positive-zero",
            &[
                row("a", Unresolved, 0, -0.0, -0.0, &["r"]),
                row("b", Unresolved, 0, 0.0, 0.0, &["s"]),
            ],
            &[("r", &["tag"]), ("s", &["tag"])],
            None,
        ),
        case("empty-snapshot", &[], &[], None),
        case(
            "empty-belief",
            // This cluster ID has 15 hexadecimal digits.
            &[row("claim6", Empty, 0, 0.0, 0.0, &[])],
            &[],
            None,
        ),
        case(
            "healthy-resolved-and-singleton",
            &[
                row("a", Resolved, 2, 0.0, 0.0, &["r"]),
                row("b", Singleton, 3, high.next_down(), 0.0, &["s"]),
            ],
            &[("r", &["x"]), ("s", &["x"])],
            None,
        ),
        case(
            "low-stability-inclusive",
            &[
                row("a", Singleton, 1, 0.0, 0.0, &["r"]),
                row("b", Resolved, 2, 0.0, 0.0, &["s"]),
            ],
            &[("r", &[]), ("s", &[])],
            None,
        ),
        case(
            "unresolved-only",
            &[row("a", Unresolved, 3, 0.0, 0.0, &["r"])],
            &[("r", &[])],
            None,
        ),
        case(
            "minimum-positive-conflict",
            &[row("a", Resolved, 2, 0.0, f32::from_bits(1), &["r"])],
            &[("r", &[])],
            None,
        ),
        case(
            "all-states",
            &[
                row("a", Singleton, 1, 0.0, 0.0, &["r"]),
                row("b", Unresolved, 0, 0.1, 1.25, &["s"]),
                row("c", Empty, 0, 0.0, 0.0, &[]),
                row("d", Resolved, 3, 1.0, 2.5, &["t"]),
            ],
            &[("r", &["x"]), ("s", &["x"]), ("t", &[])],
            None,
        ),
        case(
            "shared-record-without-tags",
            &[
                row("b", Resolved, 7, 0.25, 0.0, &["z", "a"]),
                row("a", Unresolved, 1, 0.125, 0.5, &["c", "z"]),
            ],
            &[("z", &[]), ("a", &[]), ("c", &[])],
            None,
        ),
        case(
            "shared-tag-counts-beliefs",
            &[
                row("a", Unresolved, 1, 0.1, 0.8, &["r", "s"]),
                row("b", Singleton, 2, 0.3, 1.2, &["t"]),
            ],
            &[
                ("r", &["x", "x", "same"]),
                ("s", &["x", "same"]),
                ("t", &["y", "same"]),
            ],
            None,
        ),
        case(
            "shared-tags-not-truncated",
            &[
                row("a", Singleton, 0, 0.5, 0.0, &["r"]),
                row("b", Resolved, 3, 0.5, 0.0, &["s"]),
            ],
            &[
                ("r", &["x", "b", "c", "a", "d"]),
                ("s", &["d", "b", "a", "c", "y"]),
            ],
            None,
        ),
        case(
            "fallback-first-three-tags",
            &[row("a", Resolved, 1, 0.0, 0.0, &["r", "s"])],
            &[("r", &["x", "b", "a", "d"]), ("s", &["d", "c", "x"])],
            None,
        ),
        case(
            "unicode-byte-order",
            &[
                row("🌌", Singleton, 1, 0.0, 0.0, &["🌌"]),
                row("\u{e000}", Unresolved, 0, 0.5, 2.5, &["\u{e000}"]),
            ],
            &[
                ("🌌", &["🌌", "\u{e000}", "海"]),
                ("\u{e000}", &["\u{e000}", "海", "🌌"]),
            ],
            None,
        ),
        case(
            "tag-case-sensitive",
            &[
                row("a", Unresolved, 0, 0.1, 0.0, &["r"]),
                row("b", Singleton, 0, 0.3, 0.0, &["s"]),
            ],
            &[("r", &["Tag"]), ("s", &["tag"])],
            None,
        ),
        case(
            "healthy-bridge-filtered",
            &[
                row("a", Resolved, 1, 0.0, 0.0, &["r"]),
                row("b", Resolved, 2, 0.0, 0.0, &["s"]),
                row("c", Resolved, 1, 0.0, 0.0, &["t"]),
            ],
            &[("r", &["x"]), ("s", &["x", "y"]), ("t", &["y"])],
            None,
        ),
        // Two half-ULP additions disappear after the largest term in f32.
        // Reading in input order instead would keep them both.
        case(
            "record-to-tag-chain-f32-order",
            &[
                row("c", Resolved, 1, f32::EPSILON / 2.0, 1.0, &["t"]),
                row("b", Singleton, 1, f32::EPSILON / 2.0, 1.0, &["s", "r"]),
                row("a", Unresolved, 1 << 24, 1.0, 16777216.0, &["r"]),
            ],
            &[("r", &[]), ("s", &["link"]), ("t", &["link"])],
            None,
        ),
        case(
            "volatility-before-conflict",
            &[
                row("a", Resolved, 2, high, 100.0, &["r"]),
                row("b", Singleton, 2, high.next_up(), 0.0, &["s"]),
            ],
            &[("r", &[]), ("s", &[])],
            None,
        ),
        case(
            "total-conflict-before-size",
            &[
                row("a", Singleton, 1, 0.25, 1.0, &["r"]),
                row("b", Singleton, 1, 0.25, 2.0, &["r"]),
                row("c", Unresolved, 0, 0.25, 4.0, &["s"]),
            ],
            &[("r", &[]), ("s", &[])],
            None,
        ),
        case(
            "larger-cluster-breaks-tie",
            &[
                row("a", Unresolved, 0, 0.25, 3.0, &["r"]),
                row("b", Singleton, 1, 0.125, 1.0, &["s"]),
                row("c", Singleton, 1, 0.375, 2.0, &["s"]),
            ],
            &[("r", &[]), ("s", &[])],
            None,
        ),
        case(
            "stable-complete-tie",
            &[
                row("z", Unresolved, 0, 0.25, 1.0, &["r"]),
                row("b", Singleton, 1, 0.25, 1.0, &["s"]),
                row("a", Resolved, 3, 0.25, 1.0, &["t"]),
            ],
            &[("r", &[]), ("s", &[]), ("t", &[])],
            None,
        ),
    ];
    for (name, volatility) in [
        ("below-medium", medium.next_down()),
        ("at-medium", medium),
        ("above-medium", medium.next_up()),
        ("below-high", high.next_down()),
        ("at-high", high),
        ("above-high", high.next_up()),
    ] {
        cases.push(case(
            name,
            &[row("a", Resolved, 2, volatility, 0.0, &["r"])],
            &[("r", &[])],
            None,
        ));
    }
    for (name, limit) in [("limit-zero", 0), ("limit-one", 1), ("limit-large", 1000)] {
        cases.push(case(
            name,
            &[
                row("a", Unresolved, 0, 0.5, 1.5, &["r"]),
                row("b", Singleton, 2, 0.5, 3.0, &["s"]),
            ],
            &[("r", &[]), ("s", &[])],
            Some(limit),
        ));
    }
    println!(
        "{}",
        serde_json::to_string_pretty(&json!({
            "schemaVersion": 1,
            "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor": "src/epistemic_runtime.rs:L240-L469",
            "cases": cases
        }))
        .unwrap()
    );
}
