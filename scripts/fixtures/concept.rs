// Run as an example in the unmodified pinned crate. The projected beliefs
// supply the seed metrics. Discovery reads the hypotheses for provenance.
use aura::belief::{Belief, BeliefEngine, BeliefState, Hypothesis, WorldVerdict};
use aura::concept::{ConceptCandidate, ConceptEngine, ConceptState};
use aura::sdr::SDRInterpreter;
use aura::{Level, Record};
use serde_json::{json, Value};
use std::collections::HashMap;

const NS: &str = "lab";
const AT: f64 = 100.0;

fn record(id: &str, content: &str, tags: &[&str]) -> Record {
    Record {
        id: id.into(),
        namespace: NS.into(),
        created_at: AT,
        last_activated: AT,
        tags: tags.iter().map(|s| s.to_string()).collect(),
        ..Record::new(content.into(), Level::Working)
    }
}

struct Seed {
    id: String,
    semantic_type: Option<&'static str>,
    tags: Vec<&'static str>,
    state: BeliefState,
    verdict: WorldVerdict,
    stability: u32,
    confidence: f32,
    support: f32,
    ids: Vec<String>,
}

fn seed(id: &str, ids: &[&str]) -> Seed {
    Seed {
        id: id.into(),
        semantic_type: None,
        tags: vec!["policy"],
        state: BeliefState::Singleton,
        verdict: WorldVerdict::EvidenceDebt,
        stability: 3,
        confidence: 0.8,
        support: 1.0,
        ids: ids.iter().map(|s| s.to_string()).collect(),
    }
}

fn candidate(c: &mut ConceptCandidate) -> Value {
    c.belief_ids.sort();
    c.record_ids.sort();
    let state = match c.state {
        ConceptState::Stable => "stable",
        ConceptState::Candidate => "candidate",
        ConceptState::Rejected => "rejected",
    };
    json!({
        "id": c.id, "key": c.key, "namespace": c.namespace,
        "semanticType": c.semantic_type, "beliefIds": c.belief_ids, "recordIds": c.record_ids,
        "coreTerms": c.core_terms, "shellTerms": c.shell_terms, "tags": c.tags,
        "supportMass": f64::from(c.support_mass), "confidence": f64::from(c.confidence),
        "stability": f64::from(c.stability), "cohesion": f64::from(c.cohesion),
        "abstractionScore": f64::from(c.abstraction_score), "state": state
    })
}

fn case(name: &str, rows: Vec<Record>, seeds: Vec<Seed>) -> Value {
    let input_records: Vec<_> = rows
        .iter()
        .map(|r| {
            json!({
                "id":r.id, "namespace":r.namespace, "content":r.content, "tags":r.tags
            })
        })
        .collect();
    let records: HashMap<_, _> = rows.into_iter().map(|r| (r.id.clone(), r)).collect();
    assert_eq!(input_records.len(), records.len());
    let sdr = SDRInterpreter::default();
    let lookup = records
        .iter()
        .map(|(id, r)| (id.clone(), sdr.text_to_sdr(&r.content, false)))
        .collect();
    let mut engine = BeliefEngine::new();
    let mut input_beliefs = vec![];
    for (index, s) in seeds.into_iter().enumerate() {
        // Distinct subclusters can have the same namespace and dominant tags.
        let semantic_type = s
            .semantic_type
            .map(str::to_owned)
            .unwrap_or_else(|| format!("fact#{index}"));
        assert!(!s.tags.is_empty());
        assert!(s.tags.windows(2).all(|w| w[0] < w[1]));
        assert_eq!(s.state == BeliefState::Empty, s.ids.is_empty());
        let state = match s.state {
            BeliefState::Empty => "empty",
            BeliefState::Unresolved => "unresolved",
            BeliefState::Singleton => "singleton",
            BeliefState::Resolved => "resolved",
        };
        input_beliefs.push(json!({
            "namespace": NS, "beliefId": s.id, "semanticType": semantic_type, "tags": s.tags,
            "state": state, "worldVerdict": s.verdict, "stability": s.stability,
            "confidence": f64::from(s.confidence), "supportMass": f64::from(s.support), "recordIds": s.ids
        }));
        let key = format!("{NS}:{}:{semantic_type}", s.tags.join(","));
        let mut b = Belief {
            id: s.id,
            state: s.state,
            world_verdict: s.verdict,
            stability: s.stability as f32,
            confidence: s.confidence,
            support_mass: s.support,
            ..Belief::new(key)
        };
        if !s.ids.is_empty() {
            let evidence: Vec<_> = s.ids.iter().map(|id| &records[id]).collect();
            let h = Hypothesis::from_records(&b.id, &evidence);
            b.hypothesis_ids.push(h.id.clone());
            assert!(engine.hypotheses.insert(h.id.clone(), h).is_none());
        }
        assert!(engine.beliefs.insert(b.id.clone(), b).is_none());
    }

    let mut concepts = ConceptEngine::new();
    let report = concepts.discover(&engine, &records, &lookup);
    let mut entries: Vec<_> = concepts.concepts.into_values().collect();
    entries.sort_by(|a, b| a.key.cmp(&b.key));
    let candidates: Vec<_> = entries.iter_mut().map(candidate).collect();
    json!({
        "name":name,
        "input":{"namespace":NS,"at":AT,"records":input_records,"beliefs":input_beliefs},
        "expected":{
            "seedsFound":report.seeds_found,"seedsCapped":report.seeds_capped,
            "pairwiseComparisons":report.pairwise_comparisons,
            "pairwiseAboveThreshold":report.pairwise_above_threshold,
            "candidates":candidates
        }
    })
}

fn pair(name: &str, a: &str, b: &str, tags_a: &[&str], tags_b: &[&str]) -> Value {
    case(
        name,
        vec![record("a", a, tags_a), record("b", b, tags_b)],
        vec![seed("left", &["a"]), seed("right", &["b"])],
    )
}

fn partition(size: usize) -> Value {
    let seeds = (0..size)
        .rev()
        .map(|i| Seed {
            // In the capped partition, summing the largest stability first
            // and b00's support before b01..b78 makes the ranking observable.
            stability: if i == 80 { 16_777_216 } else { 3 },
            support: match (size, i) {
                (81, 0) => 16_777_216.0,
                (81, 80) => 0.0,
                _ => 1.0,
            },
            confidence: 0.75,
            ..seed(&format!("b{i:02}"), &["shared"])
        })
        .collect();
    case(
        &format!("partition-{size}"),
        vec![record("shared", "pipeline validation", &[])],
        seeds,
    )
}

fn main() {
    use BeliefState::{Empty, Resolved, Unresolved};
    use WorldVerdict::Confirmed;
    let mut cases = vec![
        case("empty", vec![], vec![]),
        case(
            "single-seed",
            vec![record("a", "orchard", &[])],
            vec![seed("a", &["a"])],
        ),
        case(
            "excluded-states",
            vec![record("a", "orchard", &[])],
            vec![
                Seed {
                    state: Empty,
                    ..seed("empty", &[])
                },
                Seed {
                    state: Unresolved,
                    verdict: Confirmed,
                    ..seed("pending", &["a"])
                },
                seed("singleton", &["a"]),
            ],
        ),
        case(
            "standard-seed-gates",
            vec![record("a", "orchard", &[])],
            vec![
                Seed {
                    stability: 0,
                    ..seed("zero", &["a"])
                },
                Seed {
                    stability: 1,
                    verdict: Confirmed,
                    ..seed("warmup", &["a"])
                },
                Seed {
                    confidence: 0.55f32.next_down(),
                    ..seed("below", &["a"])
                },
                Seed {
                    confidence: 0.55,
                    stability: 2,
                    ..seed("at", &["a"])
                },
                Seed {
                    confidence: 0.55f32.next_up(),
                    stability: 2,
                    state: Resolved,
                    verdict: Confirmed,
                    ..seed("above", &["a"])
                },
            ],
        ),
        case(
            "semantic-partitions-and-suffixes",
            vec![record("a", "orchard", &[])],
            vec![
                Seed {
                    semantic_type: Some("decision#19"),
                    ..seed("d19", &["a"])
                },
                Seed {
                    semantic_type: Some("fact"),
                    ..seed("f", &["a"])
                },
                Seed {
                    semantic_type: Some("decision#2"),
                    ..seed("d2", &["a"])
                },
                Seed {
                    semantic_type: Some("fact#3"),
                    ..seed("f3", &["a"])
                },
                Seed {
                    semantic_type: Some("event"),
                    ..seed("e", &["a"])
                },
            ],
        ),
        pair("disjoint-record-tags", "canary", "canary", &["a"], &["b"]),
        pair(
            "case-sensitive-tag-barrier",
            "canary",
            "canary",
            &["OPS"],
            &["ops"],
        ),
        pair("one-sided-record-tag", "canary", "canary", &["a"], &[]),
        pair("tags-only-overlap", "canary", "orchard", &["x"], &["x"]),
        pair(
            "lowercase-tag-as-token",
            "the",
            "orchard",
            &["ORCHARD"],
            &[],
        ),
        pair("no-shared-token", "canary", "orchard", &[], &[]),
        pair("empty-canonical-set", "should THE a", "orchard", &[], &[]),
        pair("two-empty-canonical-sets", "the", "and", &[], &[]),
        pair(
            "canonical-equivalents",
            "PostgreSQL deploys monitored",
            "MySQL deployment monitors",
            &[],
            &[],
        ),
        pair("stem-then-lookup", "configuredly", "config", &[], &[]),
        pair(
            "utf8-and-core-key-limit",
            "(a) A. the 正 文 﨑 𐐀 İΣΟΣ\u{85}ΛΑΒΑ (Café) deploy-test",
            "(a) a. and 正 文 﨑 𐐨 İΣΟΣ\u{3000}ΛΑΒΑ CAFÉ! deploy-test",
            &[],
            &[],
        ),
        case(
            "transitive-tag-chain",
            vec![
                record("a", "x", &["east"]),
                record("b", "y", &["east", "west"]),
                record("c", "z", &["west"]),
            ],
            vec![
                Seed {
                    tags: vec!["alpha", "beta"],
                    ..seed("a", &["a"])
                },
                Seed {
                    tags: vec!["beta", "gamma"],
                    ..seed("b", &["b"])
                },
                Seed {
                    tags: vec!["delta", "gamma"],
                    ..seed("c", &["c"])
                },
            ],
        ),
        case(
            "canonical-token-chain",
            vec![record("a", "oak", &[]), record("b", "elm", &[])],
            vec![
                seed("left", &["a"]),
                seed("both", &["a", "b"]),
                seed("right", &["b"]),
            ],
        ),
        case(
            "utf8-ids-and-labels",
            vec![
                record("𐐀", "shared", &["signal"]),
                record("﨑", "shared", &["signal"]),
            ],
            vec![
                Seed {
                    tags: vec!["𐐀"],
                    ..seed("𐐀", &["𐐀"])
                },
                Seed {
                    tags: vec!["﨑"],
                    ..seed("﨑", &["﨑"])
                },
            ],
        ),
        case(
            "repeated-evidence",
            vec![
                record("a", "forest cedar", &[]),
                record("b", "forest", &[]),
                record("c", "fern", &[]),
            ],
            vec![
                Seed {
                    support: 0.15,
                    confidence: 0.625,
                    stability: 2,
                    ..seed("r", &["c", "b", "b"])
                },
                Seed {
                    support: 0.33,
                    confidence: 0.875,
                    stability: 7,
                    ..seed("s", &["b", "a"])
                },
            ],
        ),
        case(
            "term-frequency-by-unique-record",
            vec![
                record("a", "core middle edge noise noise", &[]),
                record("b", "core middle edge", &[]),
                record("c", "core middle", &[]),
                record("d", "core middle", &[]),
                record("e", "core middle", &[]),
                record("f", "core middle", &[]),
                record("g", "core", &[]),
                record("h", "the", &[]),
                record("i", "and", &[]),
                record("j", "but", &[]),
            ],
            vec![
                seed("one", &["a", "b", "c", "d", "e", "f", "g"]),
                seed("two", &["c", "h", "i", "j"]),
            ],
        ),
        case(
            "two-components-one-partition",
            vec![
                record("a", "oak", &[]),
                record("b", "oak", &[]),
                record("c", "elm", &[]),
                record("d", "elm", &[]),
            ],
            vec![
                Seed {
                    tags: vec!["𐐀"],
                    ..seed("one", &["a"])
                },
                Seed {
                    tags: vec!["𐐀"],
                    ..seed("two", &["b"])
                },
                Seed {
                    tags: vec!["﨑"],
                    ..seed("three", &["c"])
                },
                Seed {
                    tags: vec!["﨑"],
                    ..seed("four", &["d"])
                },
            ],
        ),
        partition(80),
        partition(81),
    ];
    for n in [24, 25, 26] {
        let words: Vec<_> = (0..n).map(|i| format!("term{i:02}")).collect();
        let left = words[..14].join(" ");
        let right = words[11..].join(" ");
        cases.push(pair(&format!("jaccard-3-of-{n}"), &left, &right, &[], &[]));
    }
    for (name, confidence, support, stability, second) in [
        ("below-candidate", 0.79999983, 0.0, 3, "x"),
        ("at-candidate", 0.8, 0.0, 3, "x"),
        ("below-stable", 0.99999976, 1.0, 9, "y"),
        ("at-stable", 1.0, 1.0, 9, "y"),
    ] {
        cases.push(case(
            name,
            vec![record("a", "x", &["lab"]), record("b", second, &["lab"])],
            vec![
                Seed {
                    confidence,
                    support,
                    stability,
                    ..seed("left", &["a"])
                },
                Seed {
                    confidence,
                    support,
                    stability,
                    ..seed("right", &["b"])
                },
            ],
        ));
    }
    println!(
        "{}",
        json!({
            "schemaVersion":1,
            "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/concept.rs:L357-L731",
            "cases":cases
        })
    );
}
