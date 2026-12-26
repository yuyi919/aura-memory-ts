// Include the pinned partition, fixed-clock hypothesis and post-resolution
// override verbatim. Belief::resolve itself runs in the public crate.
use aura::belief::{Belief, BeliefState, Hypothesis as LiveHypothesis};
use aura::{Level, Record};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{HashMap, VecDeque};

include!("fixed/hypothesis.rs");
include!("fixed/partition.rs");

const NS: &str = "lab";
const CLAIM: &str = "claim";
const AT: f64 = 28.0 * 86400.0;

fn now_secs() -> f64 {
    AT
}

fn mass(id: &str, confidence: f32, support_mass: u32, conflict_mass: u32) -> Record {
    Record {
        id: id.into(),
        namespace: NS.into(),
        created_at: AT,
        last_activated: AT,
        confidence,
        support_mass,
        conflict_mass,
        ..Record::new(id.into(), Level::Working)
    }
}

fn row(id: &str, confidence: f32) -> Record {
    mass(id, confidence, 0, 0)
}

fn evidence(r: &Record) -> Value {
    assert!(r.is_valid_at(AT) && (0.0..=AT).contains(&r.created_at));
    assert!((r.created_at..=AT).contains(&r.last_activated));
    let mut value = json!({
        "id": r.id, "namespace": r.namespace,
        "createdAt": r.created_at, "lastActivated": r.last_activated,
        "confidence": f64::from(r.confidence),
        "supportMass": r.support_mass, "conflictMass": r.conflict_mass
    });
    if let Some(start) = r.valid_from {
        value["validFrom"] = json!(start);
    }
    if let Some(end) = r.valid_until {
        value["validUntil"] = json!(end);
    }
    value
}

fn score(records: &[&Record]) -> LiveHypothesis {
    let fixed = Hypothesis::from_records(CLAIM, records);
    let mut live = LiveHypothesis::from_records(CLAIM, records);
    live.recency = fixed.recency;
    live.refresh_score();
    assert_eq!(live.id, fixed.id);
    assert_eq!(live.score.to_bits(), fixed.score.to_bits());
    live
}

fn hypothesis(h: &LiveHypothesis) -> Value {
    json!({
        "id": h.id, "beliefId": h.belief_id, "prototypeRecordIds": h.prototype_record_ids,
        "score": f64::from(h.score), "confidence": f64::from(h.confidence),
        "supportMass": f64::from(h.support_mass), "conflictMass": f64::from(h.conflict_mass),
        "recency": f64::from(h.recency), "consistency": f64::from(h.consistency)
    })
}

fn case(
    name: &str,
    mut rows: Vec<Record>,
    edges: &[(&str, &str)],
    opposing: &[&str],
    history: Option<(&[&str], u32)>,
) -> Value {
    let input_rows: Vec<_> = rows.iter().map(evidence).collect();
    rows.sort_by(|a, b| a.id.cmp(&b.id));
    assert!(rows.windows(2).all(|w| w[0].id != w[1].id));
    for id in opposing {
        let record = rows.iter_mut().find(|r| r.id == *id).unwrap();
        assert_ne!(record.semantic_type, "contradiction");
        record.semantic_type = "contradiction".into();
    }
    let mut contradictions = Vec::new();
    for &(left, right) in edges {
        assert!(left != right && rows.iter().any(|r| r.id == right));
        let record = rows.iter_mut().find(|r| r.id == left).unwrap();
        assert!(!record.connection_types.contains_key(right));
        record.add_typed_connection(right, 1.0, "contradicts");
        contradictions.push(json!({"left": left, "right": right}));
    }
    let records: Vec<_> = rows.iter().collect();
    let mut belief = Belief::new(CLAIM.into());
    belief.id = CLAIM.into();
    // Resolve a prior snapshot containing just the winning set. Seed the
    // count of consecutive cycles directly, including the f32 precision limit.
    let previous = history.map(|(ids, cycles)| {
        let prior: Vec<_> = records
            .iter()
            .copied()
            .filter(|r| ids.contains(&r.id.as_str()))
            .collect();
        assert!(!prior.is_empty() && prior.len() == ids.len());
        assert!((1..=1 << 24).contains(&cycles));
        belief.resolve(&[&score(&prior)]);
        belief.stability = cycles as f32;
        json!({"namespace": NS, "beliefId": CLAIM, "winnerId": belief.winner_id.as_ref().unwrap(),
            "stability": f64::from(belief.stability)})
    });
    let partition = Partition::partition_contradictions(&records);
    let hyps: Vec<_> = partition.groups.iter().map(|g| score(g)).collect();
    let previous_id = belief.winner_id.clone();
    assert_eq!(
        resolve(&mut belief, hyps.iter().collect(), &partition),
        previous_id
    );
    let hypotheses: Vec<_> = hyps.iter().map(hypothesis).collect();
    let state = match belief.state {
        BeliefState::Empty => "empty",
        BeliefState::Singleton => "singleton",
        BeliefState::Resolved => "resolved",
        BeliefState::Unresolved => "unresolved",
    };
    json!({
        "name": name,
        "input": {
            "group": {"namespace": NS, "beliefId": CLAIM, "at": AT, "evidence": input_rows},
            "contradictions": contradictions, "opposingIds": opposing, "previous": previous
        },
        "expected": {
            "namespace": NS, "beliefId": belief.id, "at": AT, "hypotheses": hypotheses,
            "state": state, "winnerId": belief.winner_id,
            "score": f64::from(belief.score), "confidence": f64::from(belief.confidence),
            "supportMass": f64::from(belief.support_mass), "conflictMass": f64::from(belief.conflict_mass),
            "stability": f64::from(belief.stability)
        }
    })
}

const EDGE: &[(&str, &str)] = &[("a", "b")];
const CHAIN: &[(&str, &str)] = &[("a", "b"), ("b", "c")];
const TRIANGLE: &[(&str, &str)] = &[("a", "b"), ("b", "c"), ("c", "a")];

fn pair(a: f32, b: f32) -> Vec<Record> {
    vec![row("a", a), row("b", b)]
}

fn duel(name: &str, a: f32, b: f32) -> Value {
    case(name, pair(a, b), EDGE, &[], None)
}

// All labeled simple graphs and semantic assignments through five vertices.
fn scan() {
    for n in 0..=5 {
        let ids = &["a", "b", "c", "d", "e"][..n];
        let mut pairs = Vec::new();
        for (i, &left) in ids.iter().enumerate() {
            for &right in &ids[..i] {
                pairs.push((left, right));
            }
        }
        for mask in 0..1u32 << (n + pairs.len()) {
            let mut records = Vec::new();
            let mut opposing = Vec::new();
            for (i, &id) in ids.iter().enumerate() {
                records.push(mass(id, 0.9 - i as f32 * 0.1, i as u32, 0));
                if mask & (1 << i) != 0 {
                    opposing.push(id);
                }
            }
            let edges: Vec<_> = pairs
                .iter()
                .enumerate()
                .filter(|(i, _)| mask & (1 << (n + i)) != 0)
                .map(|(_, edge)| *edge)
                .collect();
            println!(
                "{}",
                case(&format!("{n}-{mask}"), records, &edges, &opposing, None)
            );
        }
    }
}

fn main() {
    if std::env::args().nth(1).as_deref() == Some("--scan") {
        return scan();
    }
    // With fresh singleton scores and zero masses the score is exactly the
    // confidence. Keep the ratio and absolute-gap probes independent.
    let lower = 0.45_f32;
    let ratio_boundary = 1.15_f32 * (lower + 1e-6);
    assert_eq!(ratio_boundary / (lower + 1e-6), 1.15);
    assert!(ratio_boundary.next_down() / (lower + 1e-6) < 1.15);
    assert!(ratio_boundary.next_up() / (lower + 1e-6) > 1.15);
    assert!(0.8_f32.next_down() - 0.7 < 0.1 && 0.8_f32 - 0.7 > 0.1);

    let stale = Record {
        valid_from: Some(0.0),
        ..row("a", 1.0)
    };
    let fresh = Record {
        created_at: 0.0,
        valid_from: Some(AT),
        valid_until: Some(AT.next_up()),
        ..row("b", 0.4)
    };
    let chain = vec![row("c", 0.6), row("b", 0.1), row("a", 0.9)];
    let triangle = vec![row("b", 0.05), mass("a", 0.9, 11, 0), row("c", 0.3)];
    let cases = vec![
        case("empty", vec![], &[], &[], None),
        case(
            "single-zero-score",
            vec![mass("a", 0.4, 0, 9)],
            &[],
            &[],
            None,
        ),
        case(
            "singleton-stays",
            vec![row("b", 0.9), row("a", 0.4)],
            &[],
            &[],
            Some((&["a", "b"], 7)),
        ),
        case(
            "singleton-changed-set",
            pair(0.4, 0.9),
            &[],
            &[],
            Some((&["a"], 7)),
        ),
        case(
            "equal-masses-merge",
            vec![mass("b", 0.8, 2, 2), mass("a", 0.4, 3, 3)],
            &[],
            &[],
            None,
        ),
        case(
            "mass-without-direction",
            vec![mass("c", 0.9, 20, 0), row("b", 0.1), mass("a", 0.2, 1, 2)],
            &[],
            &[],
            Some((&["c"], 3)),
        ),
        case(
            "u32-mass-before-rounding",
            vec![mass("a", 0.0, 16_777_216, 16_777_217), row("b", 1.0)],
            &[],
            &[],
            None,
        ),
        case(
            "semantic-before-mass",
            vec![mass("a", 0.3, 1, 7), row("c", 0.1), row("b", 0.8)],
            &[],
            &["b"],
            None,
        ),
        case(
            "all-semantic-opponents",
            pair(0.8, 0.2),
            &[],
            &["b", "a"],
            None,
        ),
        duel("one-way", 0.2, 0.9),
        case("reverse-edge", pair(0.2, 0.9), &[("b", "a")], &[], None),
        case(
            "both-directions",
            pair(0.2, 0.9),
            &[("b", "a"), ("a", "b")],
            &[],
            None,
        ),
        case("effective-time-wins", vec![stale, fresh], EDGE, &[], None),
        case("winner-stays", pair(0.2, 0.9), EDGE, &[], Some((&["b"], 8))),
        case(
            "stability-f32-limit",
            pair(0.2, 0.9),
            EDGE,
            &[],
            Some((&["b"], 1 << 24)),
        ),
        case(
            "winner-changes",
            pair(0.2, 0.9),
            EDGE,
            &[],
            Some((&["a"], 8)),
        ),
        case(
            "near-tie-clears-winner",
            pair(0.81, 0.8),
            EDGE,
            &[],
            Some((&["a"], 9)),
        ),
        case(
            "zero-tie-first-confidence",
            vec![mass("a", 0.9, 0, 99), mass("b", 0.3, 0, 7)],
            EDGE,
            &["a"],
            None,
        ),
        duel("ratio-below", ratio_boundary.next_down(), lower),
        duel("ratio-equal", ratio_boundary, lower),
        duel("ratio-above", ratio_boundary.next_up(), lower),
        duel("gap-below", 0.8_f32.next_down(), 0.7),
        duel("gap-above", 0.8, 0.7),
        duel("gap-equal-high-ratio", 0.1, 0.0),
        case("chain", chain.clone(), CHAIN, &[], None),
        case(
            "chain-seed-flips-sides",
            chain,
            CHAIN,
            &["a", "b"],
            Some((&["a", "c"], 3)),
        ),
        case(
            "even-cycle",
            vec![
                row("d", 0.3),
                mass("b", 0.9, 1, 2),
                row("a", 0.4),
                row("c", 0.5),
            ],
            &[("a", "d"), ("c", "b"), ("a", "b"), ("d", "c")],
            &["c"],
            None,
        ),
        case(
            "utf8-seed",
            vec![row("𐀀", 0.1), row("Ａ", 0.2), row("🌱", 0.8)],
            &[("𐀀", "Ａ"), ("🌱", "𐀀")],
            &[],
            None,
        ),
        case(
            "odd-cycle-clears-winner",
            triangle,
            TRIANGLE,
            &[],
            Some((&["a"], 6)),
        ),
        case(
            "odd-cycle-with-tail",
            vec![row("d", 0.9), row("c", 0.3), row("a", 0.2), row("b", 0.2)],
            &[("a", "b"), ("b", "c"), ("c", "a"), ("c", "d")],
            &["b"],
            None,
        ),
        case(
            "separate-components",
            vec![
                row("e", 0.1),
                row("c", 0.1),
                row("a", 0.1),
                row("b", 0.9),
                row("d", 0.2),
            ],
            &[("e", "b"), ("a", "c"), ("c", "d")],
            &["b"],
            None,
        ),
        case(
            "isolates-after-component",
            vec![
                mass("d", 0.8, 1, 1),
                mass("b", 0.1, 16_777_216, 16_777_216),
                mass("a", 0.3, 1, 1),
                mass("c", 0.4, 1, 1),
            ],
            &[("c", "b")],
            &["d"],
            None,
        ),
    ];
    println!(
        "{}",
        serde_json::to_string_pretty(&json!({
            "schemaVersion": 1,
            "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor": "src/belief.rs:L1641-L1817",
            "cases": cases
        }))
        .unwrap()
    );
}
