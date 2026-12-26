// Run as an example in the unmodified pinned crate. Supply the public
// runtime with already discovered candidates, keeping all source arrays in order.
use aura::belief::BeliefEngine;
use aura::causal::CausalEngine;
use aura::concept::{
    ConceptCandidate, ConceptEngine, ConceptState, ConceptSurfaceMode, SurfacedConcept,
    MAX_SURFACED_CONCEPTS, MAX_SURFACED_PER_NAMESPACE,
};
use aura::epistemic_runtime::EpistemicRuntime;
use aura::policy::PolicyEngine;
use parking_lot::RwLock;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::atomic::AtomicU64;

const NS: &str = "lab";

fn row(id: &str) -> ConceptCandidate {
    ConceptCandidate {
        id: id.into(),
        key: format!("lab:fact:{id}"),
        namespace: NS.into(),
        semantic_type: "fact".into(),
        belief_ids: vec![format!("b-{id}")],
        record_ids: vec![format!("r-{id}")],
        core_terms: vec!["oak".into()],
        shell_terms: vec![],
        tags: vec![],
        support_mass: 1.0,
        confidence: 0.75,
        stability: 3.0,
        cohesion: 0.5,
        abstraction_score: 0.75,
        state: ConceptState::Stable,
        last_updated: 0.0,
    }
}

fn candidate(c: &ConceptCandidate) -> Value {
    let state = match c.state {
        ConceptState::Stable => "stable",
        ConceptState::Candidate => "candidate",
        ConceptState::Rejected => "rejected",
    };
    json!({
        "id": c.id, "key": c.key, "state": state,
        "namespace": c.namespace, "semanticType": c.semantic_type,
        "beliefIds": c.belief_ids, "recordIds": c.record_ids, "unverifiedBeliefIds": [],
        "coreTerms": c.core_terms, "shellTerms": c.shell_terms, "tags": c.tags,
        "supportMass": f64::from(c.support_mass), "confidence": f64::from(c.confidence),
        "stability": f64::from(c.stability), "cohesion": f64::from(c.cohesion),
        "abstractionScore": f64::from(c.abstraction_score)
    })
}

fn surfaced(c: &SurfacedConcept) -> Value {
    json!({
        "id": c.id, "key": c.key, "state": c.state,
        "namespace": c.namespace, "semanticType": c.semantic_type,
        "beliefIds": c.belief_ids, "recordIds": c.record_ids, "clusterSize": c.cluster_size,
        "coreTerms": c.core_terms, "shellTerms": c.shell_terms, "tags": c.tags,
        "supportMass": f64::from(c.support_mass), "confidence": f64::from(c.confidence),
        "abstractionScore": f64::from(c.abstraction_score)
    })
}

fn case(
    name: &str,
    rows: Vec<ConceptCandidate>,
    mode: Option<ConceptSurfaceMode>,
    namespace: Option<&str>,
    record: Option<&str>,
    limit: Option<usize>,
) -> Value {
    let mut options = json!({"namespace": namespace});
    if let Some(m) = mode {
        options["mode"] = json!(match m {
            ConceptSurfaceMode::Off => "off",
            ConceptSurfaceMode::Inspect => "inspect",
            ConceptSurfaceMode::Limited => "limited",
        });
    }
    if let Some(n) = limit {
        options["limit"] = json!(n);
    }
    if let Some(id) = record {
        options["recordId"] = json!(id);
        // The original record call does not accept a namespace and caps
        // before matching. Exclude ambiguous IDs and UP-028 from this oracle.
        let ns = namespace.unwrap();
        assert!(rows.len() <= MAX_SURFACED_CONCEPTS);
        assert!(rows.iter().filter(|c| c.namespace == ns).count() <= MAX_SURFACED_PER_NAMESPACE);
        assert!(rows
            .iter()
            .all(|c| c.namespace == ns || !c.record_ids.iter().any(|r| r == id)));
    }
    let candidates: Vec<_> = rows.iter().map(candidate).collect();
    let mut engine = ConceptEngine::new();
    for c in rows {
        assert!(!c.id.is_empty() && !c.key.is_empty());
        assert!(engine
            .key_index
            .insert(c.key.clone(), c.id.clone())
            .is_none());
        assert!(engine.concepts.insert(c.id.clone(), c).is_none());
    }
    let records = RwLock::new(HashMap::new());
    let beliefs = RwLock::new(BeliefEngine::new());
    let concepts = RwLock::new(engine);
    let causes = RwLock::new(CausalEngine::new());
    let policies = RwLock::new(PolicyEngine::new());
    let count = AtomicU64::new(0);
    let runtime = EpistemicRuntime::new(
        records.read(),
        beliefs.read(),
        concepts.read(),
        causes.read(),
        policies.read(),
        mode.unwrap_or_default(),
        &count,
        &count,
        &count,
        &count,
        &count,
    );
    let result = match (namespace, record) {
        (_, Some(id)) => runtime.get_surfaced_concepts_for_record(id, limit),
        (Some(ns), None) => runtime.get_surfaced_concepts_for_namespace(ns, limit),
        (None, None) => runtime.get_surfaced_concepts(limit),
    };
    let expected: Vec<_> = result.iter().map(surfaced).collect();
    json!({"name": name, "input": {"candidates": candidates, "options": options}, "expected": expected})
}

fn quotas() -> Vec<ConceptCandidate> {
    // Six top-ranked rows share one namespace. Its sixth must not consume
    // a global slot. Namespace c outranks b despite its later key.
    let mut rows = vec![];
    for (ns, size, score) in [("a", 6, 1.0), ("b", 5, 0.75), ("c", 1, 0.875)] {
        for i in 0..size {
            let id = format!("{ns}{i}");
            rows.push(ConceptCandidate {
                namespace: ns.into(),
                key: format!("{ns}:fact:{i}"),
                abstraction_score: score,
                ..row(&id)
            });
        }
    }
    rows.reverse();
    rows
}

fn main() {
    use ConceptState::{Candidate, Rejected};
    use ConceptSurfaceMode::{Inspect, Limited, Off};
    let threshold = 0.70_f32;
    let target = |id: &str| ConceptCandidate {
        record_ids: vec![format!("r-{id}"), "target".into()],
        ..row(id)
    };
    let foreign = ConceptCandidate {
        namespace: "Lab".into(),
        key: "Lab:fact:x".into(),
        abstraction_score: 1.0,
        ..row("foreign")
    };
    let cases = vec![
        case("default-off", vec![row("a")], None, None, None, None),
        case(
            "namespace-off",
            vec![row("a")],
            Some(Off),
            Some(NS),
            None,
            None,
        ),
        case(
            "record-off",
            vec![target("a")],
            Some(Off),
            Some(NS),
            Some("target"),
            None,
        ),
        case("empty", vec![], Some(Inspect), None, None, None),
        case(
            "state-and-f32-threshold",
            vec![
                ConceptCandidate {
                    state: Rejected,
                    abstraction_score: 1.0,
                    ..row("rejected")
                },
                ConceptCandidate {
                    state: Candidate,
                    abstraction_score: threshold.next_down(),
                    ..row("below")
                },
                ConceptCandidate {
                    state: Candidate,
                    abstraction_score: threshold,
                    ..row("at")
                },
                ConceptCandidate {
                    state: Candidate,
                    abstraction_score: threshold.next_up(),
                    ..row("above")
                },
                ConceptCandidate {
                    abstraction_score: 0.0,
                    ..row("stable")
                },
            ],
            Some(Inspect),
            Some(NS),
            None,
            None,
        ),
        case(
            "provenance-core-or-tags",
            vec![
                ConceptCandidate {
                    belief_ids: vec![],
                    ..row("a-no-beliefs")
                },
                ConceptCandidate {
                    record_ids: vec![],
                    ..row("b-no-records")
                },
                ConceptCandidate {
                    core_terms: vec![],
                    shell_terms: vec!["leaf".into()],
                    ..row("c-shell-only")
                },
                ConceptCandidate {
                    core_terms: vec![],
                    tags: vec!["wood".into()],
                    ..row("d-tags-only")
                },
                row("e-core-only"),
            ],
            Some(Limited),
            None,
            None,
            Some(2),
        ),
        case(
            "score-confidence-size-state-key",
            vec![
                ConceptCandidate {
                    state: Candidate,
                    ..row("a")
                },
                row("b"),
                ConceptCandidate {
                    state: Candidate,
                    belief_ids: vec!["z".into(), "a".into()],
                    ..row("c")
                },
                ConceptCandidate {
                    confidence: 0.75_f32.next_up(),
                    ..row("d")
                },
                ConceptCandidate {
                    confidence: 0.0,
                    abstraction_score: 0.75_f32.next_up(),
                    ..row("e")
                },
            ],
            Some(Inspect),
            None,
            None,
            None,
        ),
        case(
            "utf8-key-and-array-order",
            vec![
                ConceptCandidate {
                    key: "lab:event:𐐀".into(),
                    semantic_type: "event".into(),
                    ..row("a")
                },
                ConceptCandidate {
                    key: "lab:event:﨑".into(),
                    semantic_type: "event".into(),
                    record_ids: vec!["z".into(), "a".into(), "m".into()],
                    core_terms: vec!["pine".into(), "oak".into()],
                    shell_terms: vec!["seed".into(), "leaf".into()],
                    tags: vec!["wood".into(), "tree".into()],
                    support_mass: 0.1,
                    ..row("z")
                },
            ],
            Some(Limited),
            Some(NS),
            None,
            None,
        ),
        case(
            "global-ten-namespace-five",
            quotas(),
            Some(Inspect),
            None,
            None,
            Some(100),
        ),
        case(
            "zero-limit",
            vec![row("a")],
            Some(Inspect),
            None,
            None,
            Some(0),
        ),
        case(
            "namespace-before-limit",
            vec![foreign.clone(), row("z"), row("a")],
            Some(Inspect),
            Some(NS),
            None,
            Some(1),
        ),
        case(
            "record-default-three",
            vec![
                foreign,
                row("a"),
                target("e"),
                target("d"),
                target("c"),
                target("b"),
            ],
            Some(Limited),
            Some(NS),
            Some("target"),
            None,
        ),
        case(
            "record-large-limit",
            vec![target("d"), target("b"), target("a"), target("c")],
            Some(Inspect),
            Some(NS),
            Some("target"),
            Some(100),
        ),
        case(
            "record-exact-match",
            vec![target("a")],
            Some(Inspect),
            Some(NS),
            Some("Target"),
            None,
        ),
        case(
            "record-smaller-limit",
            vec![target("b"), target("a")],
            Some(Inspect),
            Some(NS),
            Some("target"),
            Some(1),
        ),
        case(
            "record-zero-limit",
            vec![target("a")],
            Some(Inspect),
            Some(NS),
            Some("target"),
            Some(0),
        ),
    ];
    println!(
        "{}",
        json!({
            "schemaVersion": 1,
            "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor": "src/concept.rs:L1837-L1997",
            "cases": cases
        })
    );
}
