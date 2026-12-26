// Run in the pinned archive with only belief.rs using the fixture clock.
// The engine and its randomly generated identities persist within a sequence.
use aura::{
    belief::{BeliefEngine, BeliefState},
    clocks,
    sdr::SDRInterpreter,
    Level, Record,
};
use serde_json::{json, Value};
use std::collections::HashMap;

const COMMIT: &str = "739081e6d9c5ed3b1411f97ac27ea663be36e29f";
const LOGS: &str = "The observatory stores photometry logs in a green cabinet.";
const REFUND: &str = "季度财务报销票据的审批已被取消，请退还全部款项。";
const DAY: u64 = 86_400;
const EDGE: &[(&str, &str)] = &[("a", "b")];
const PATH: &[(&str, &str)] = &[("a", "b"), ("c", "b")];

fn row(id: &str, content: &str, tag: &str) -> Record {
    Record {
        id: id.into(),
        namespace: "ops".into(),
        tags: vec![tag.into()],
        semantic_type: "fact".into(),
        strength: 0.75,
        confidence: 0.75,
        support_mass: 0,
        conflict_mass: 0,
        created_at: 0.0,
        last_activated: 0.0,
        valid_from: None,
        valid_until: None,
        connection_types: HashMap::new(),
        ..Record::new(content.into(), Level::Working)
    }
}

fn evidence(id: &str, confidence: f32) -> Record {
    Record {
        confidence,
        ..row(id, LOGS, "logs")
    }
}

fn pair(a: f32, b: f32) -> Vec<Record> {
    vec![evidence("a", a), evidence("b", b)]
}

fn bits(value: f32) -> String {
    format!("{:08x}", value.to_bits())
}

fn seconds(value: f64) -> u64 {
    let n = value as u64;
    assert_eq!(value, n as f64);
    n
}

fn snapshot(r: &Record) -> Value {
    let mut value = json!({
        "id": r.id, "content": r.content, "tags": r.tags, "semanticType": r.semantic_type,
        "createdAt": seconds(r.created_at), "strength": bits(r.strength),
        "confidence": bits(r.confidence), "supportMass": r.support_mass,
        "conflictMass": r.conflict_mass
    });
    if let Some(start) = r.valid_from {
        value["validFrom"] = json!(seconds(start));
    }
    if let Some(end) = r.valid_until {
        value["validUntil"] = json!(seconds(end));
    }
    value
}

struct Step {
    at: u64,
    records: Vec<Record>,
    contradictions: Vec<Value>,
}

fn step(at: u64, mut records: Vec<Record>, edges: &[(&str, &str)]) -> Step {
    records.sort_unstable_by(|a, b| a.id.cmp(&b.id));
    assert!(records.windows(2).all(|p| p[0].id != p[1].id));
    assert!(records
        .iter()
        .all(|r| seconds(r.created_at) <= at && r.connection_types.is_empty()));
    let mut contradictions = vec![];
    for &(left, right) in edges {
        assert!(left != right && records.iter().any(|r| r.id == right));
        let r = records.iter_mut().find(|r| r.id == left).unwrap();
        let old = r
            .connection_types
            .insert(right.into(), "contradicts".into());
        assert!(old.is_none());
        contradictions.push(json!({"left": left, "right": right}));
    }
    Step {
        at,
        records,
        contradictions,
    }
}

// Project only the current hypotheses referenced by each belief. Sort after
// resolution so that the projection never changes Rust's accumulation order.
fn projection(engine: &BeliefEngine) -> Vec<Value> {
    let mut beliefs = vec![];
    let mut count = 0;
    for b in engine.beliefs.values() {
        let state = match b.state {
            BeliefState::Singleton => "singleton",
            BeliefState::Resolved => "resolved",
            BeliefState::Unresolved => "unresolved",
            BeliefState::Empty => panic!("empty belief after update"),
        };
        let mut members = vec![];
        let mut winner = vec![];
        let mut hypotheses = vec![];
        for id in &b.hypothesis_ids {
            let h = &engine.hypotheses[id];
            assert_eq!(h.belief_id, b.id);
            let mut ids: Vec<_> = h.prototype_record_ids.iter().collect();
            ids.sort_unstable();
            members.extend_from_slice(&ids);
            if b.winner_id.as_ref() == Some(id) {
                winner = ids.clone();
            }
            hypotheses.push((
                ids[0],
                json!({
                    "recordIds": ids, "score": bits(h.score), "confidence": bits(h.confidence),
                    "supportMass": bits(h.support_mass), "conflictMass": bits(h.conflict_mass),
                    "recency": bits(h.recency), "consistency": bits(h.consistency)
                }),
            ));
        }
        count += hypotheses.len();
        assert_eq!(winner.is_empty(), b.state == BeliefState::Unresolved);
        members.sort_unstable();
        assert!(members.len() >= 2 && members.windows(2).all(|p| p[0] != p[1]));
        beliefs.push((
            members[0],
            json!({
                "recordIds": members, "winnerIds": winner, "state": state,
                "score": bits(b.score), "confidence": bits(b.confidence),
                "supportMass": bits(b.support_mass), "conflictMass": bits(b.conflict_mass),
                "stability": bits(b.stability), "hypotheses": ordered(hypotheses)
            }),
        ));
    }
    assert_eq!(count, engine.hypotheses.len());
    ordered(beliefs)
}

fn ordered(mut groups: Vec<(&String, Value)>) -> Vec<Value> {
    groups.sort_unstable_by_key(|(first, _)| *first);
    groups.into_iter().map(|(_, value)| value).collect()
}

fn replay(steps: &[Step]) -> Vec<Value> {
    let mut engine = BeliefEngine::new();
    let interpreter = SDRInterpreter::default();
    let mut output = vec![];
    for s in steps {
        clocks::set(s.at * 1000);
        let records: HashMap<_, _> = s
            .records
            .iter()
            .filter(|r| r.is_valid_at(s.at as f64))
            .map(|r| (r.id.clone(), r.clone()))
            .collect();
        let sdr = records
            .iter()
            .map(|(id, r)| (id.clone(), interpreter.text_to_sdr(&r.content, false)))
            .collect();
        let report = engine.update_with_sdr(&records, &sdr);
        output.push(json!({
            "report": {
                "beliefsCreated": report.beliefs_created, "beliefsPruned": report.beliefs_pruned,
                "revisions": report.revisions, "resolved": report.resolved,
                "unresolved": report.unresolved, "totalBeliefs": report.total_beliefs,
                "totalHypotheses": report.total_hypotheses, "churnRate": bits(report.churn_rate)
            },
            "beliefs": projection(&engine)
        }));
    }
    output
}

fn case(name: &str, steps: Vec<Step>) -> Value {
    assert!(steps.windows(2).all(|p| p[0].at <= p[1].at));
    let input: Vec<_> = steps
        .iter()
        .map(|s| {
            json!({
                "at": s.at, "records": s.records.iter().map(snapshot).collect::<Vec<_>>(),
                "contradictions": s.contradictions
            })
        })
        .collect();
    let expected = replay(&steps);
    for _ in 1..8 {
        assert_eq!(replay(&steps), expected, "{name}: unstable projection");
    }
    json!({"name": name, "input": {"steps": input}, "expected": {"steps": expected}})
}

fn timeline(name: &str, rows: Vec<Record>, edges: &[(&str, &str)], times: &[u64]) -> Value {
    case(
        name,
        times
            .iter()
            .map(|&at| step(at, rows.clone(), edges))
            .collect(),
    )
}

fn selection(cases: &mut Vec<Value>) {
    cases.extend([
        timeline("empty", vec![], &[], &[0, 1]),
        timeline("single-record", vec![evidence("a", 1.0)], &[], &[0, 1]),
        timeline("same-time", pair(0.75, 0.5), &[], &[0, 0, 0]),
        timeline(
            "different-tags",
            vec![row("a", LOGS, "x"), row("b", LOGS, "y")],
            EDGE,
            &[0, 1],
        ),
        timeline(
            "chinese",
            vec![row("a", REFUND, "审批"), row("b", REFUND, "审批")],
            &[],
            &[0, DAY],
        ),
        timeline(
            "utf8-order",
            vec![
                evidence("\u{10000}", 0.75),
                evidence("\u{e000}", 0.75),
                evidence("a", 0.5),
                evidence("a😀", 0.5),
            ],
            &[("a", "a😀"), ("a😀", "\u{e000}"), ("a😀", "\u{10000}")],
            &[0, 1],
        ),
        timeline(
            "single-link",
            vec![
                row("a", LOGS, "x"),
                row("b", &format!("{LOGS} {REFUND}"), "x"),
                row("c", REFUND, "x"),
            ],
            PATH,
            &[0, DAY],
        ),
    ]);
    for (name, content) in [
        ("nine-bytes", "123456789"),
        ("ten-bytes", "1234567890"),
        ("emoji-nine", "🦋🦋A"),
        ("emoji-ten", "🦋🦋AB"),
    ] {
        cases.push(timeline(
            name,
            vec![row("a", content, "x"), row("b", content, "x")],
            &[],
            &[0, 1],
        ));
    }
    for (name, strength) in [("below-alive", 0.05_f32.next_down()), ("at-alive", 0.05)] {
        let mut rows = pair(0.5, 0.25);
        rows[0].strength = strength;
        cases.push(timeline(name, rows, EDGE, &[0, 1]));
    }
    let mut types = pair(1.0, 0.25);
    types[1].semantic_type = "contradiction".into();
    cases.push(timeline("separate-semantics", types, EDGE, &[0, 1]));
    let mut tags = pair(1.0, 0.25);
    tags[0].tags = vec!["z".into(), "a".into(), "b".into(), "c".into()];
    tags[1].tags = vec!["c".into(), "b".into(), "a".into()];
    cases.push(timeline("sorted-three-tags", tags, &[], &[0, 1]));
}

fn timing(cases: &mut Vec<Value>) {
    let mut bounded = pair(0.25, 0.75);
    bounded[1].valid_from = Some(DAY as f64);
    bounded[1].valid_until = Some((2 * DAY) as f64);
    cases.push(timeline(
        "valid-window",
        bounded,
        EDGE,
        &[DAY - 1, DAY, 2 * DAY - 1, 2 * DAY],
    ));
    let mut fresh = pair(1.0, 0.75);
    fresh[1].created_at = (14 * DAY) as f64;
    fresh[1].last_activated = fresh[1].created_at;
    cases.push(timeline(
        "newer-evidence",
        fresh,
        EDGE,
        &[14 * DAY, 28 * DAY],
    ));
    let mut starts = pair(1.0, 0.75);
    starts[1].valid_from = Some((14 * DAY) as f64);
    cases.push(timeline(
        "valid-from-recency",
        starts,
        EDGE,
        &[14 * DAY, 28 * DAY],
    ));
    cases.push(timeline(
        "recency-decay",
        pair(0.875, 0.375),
        &[],
        &[0, DAY, 14 * DAY, 1400 * DAY, 1500 * DAY],
    ));
    let mut fading = pair(1.0, 0.5);
    fading[0].support_mass = 1;
    fading[0].conflict_mass = 1;
    cases.push(timeline(
        "age-reverses-winner",
        fading,
        EDGE,
        &[0, 14 * DAY, 56 * DAY],
    ));
}

fn conflicts(cases: &mut Vec<Value>) {
    cases.extend([
        timeline("one-way", pair(0.25, 0.75), &[("b", "a")], &[0, 1, 2]),
        timeline("tie", pair(0.5, 0.5), EDGE, &[0, 1]),
        timeline("within-band", pair(0.75, 0.70), EDGE, &[0, 1]),
        timeline("zero-scores", pair(0.0, 0.0), EDGE, &[0, 1]),
    ]);
    let mut opposing = pair(0.25, 0.75);
    for r in &mut opposing {
        r.semantic_type = "contradiction".into();
    }
    opposing[0].conflict_mass = 1;
    cases.push(case(
        "contradiction-semantics",
        vec![
            step(0, opposing.clone(), &[]),
            step(1, opposing.clone(), EDGE),
            step(2, opposing, &[]),
        ],
    ));
    let three = vec![evidence("a", 1.0), evidence("b", 0.25), evidence("c", 0.75)];
    let mut four = three.clone();
    four.push(evidence("d", 0.5));
    for (name, rows, edges) in [
        ("transitive", three.clone(), PATH),
        ("isolated", three.clone(), EDGE),
        (
            "odd-cycle",
            three.clone(),
            &[("a", "b"), ("b", "c"), ("c", "a")],
        ),
        (
            "odd-cycle-with-tail",
            four.clone(),
            &[("a", "b"), ("b", "c"), ("c", "a"), ("d", "a")],
        ),
        ("two-components", four.clone(), &[("a", "b"), ("d", "c")]),
        (
            "even-cycle",
            four,
            &[("a", "b"), ("b", "c"), ("c", "d"), ("d", "a")],
        ),
    ] {
        cases.push(timeline(name, rows, edges, &[0, 1]));
    }
    cases.push(case(
        "isolation-withdraws-winner",
        vec![
            step(0, three.clone(), PATH),
            step(1, three.clone(), EDGE),
            step(2, three, PATH),
        ],
    ));
}

fn history(cases: &mut Vec<Value>) {
    let ab = pair(0.75, 0.25);
    let mut supported = ab.clone();
    supported[1].support_mass = 32;
    let mut conflicted = ab.clone();
    conflicted[0].conflict_mass = 2;
    let mut penalty = supported.clone();
    penalty[1].conflict_mass = 32;
    let mut weak = ab.clone();
    weak[1].strength = 0.05_f32.next_down();
    cases.extend([
        case(
            "confidence-revision",
            vec![
                step(0, ab.clone(), EDGE),
                step(1, pair(0.25, 0.75), EDGE),
                step(2, pair(0.5, 0.5), EDGE),
                step(3, ab.clone(), EDGE),
                step(4, ab.clone(), EDGE),
            ],
        ),
        case(
            "support-revision",
            vec![
                step(0, ab.clone(), EDGE),
                step(0, supported.clone(), EDGE),
                step(0, supported.clone(), EDGE),
            ],
        ),
        case(
            "conflict-revision",
            vec![
                step(0, supported.clone(), EDGE),
                step(0, penalty, EDGE),
                step(0, supported, EDGE),
            ],
        ),
        case(
            "mass-without-topology",
            vec![
                step(0, ab.clone(), &[]),
                step(1, conflicted.clone(), &[]),
                step(2, conflicted, EDGE),
            ],
        ),
        case(
            "partition-change",
            vec![
                step(0, ab.clone(), &[]),
                step(1, ab.clone(), EDGE),
                step(2, ab.clone(), &[]),
            ],
        ),
        case(
            "winner-persists",
            vec![
                step(0, ab.clone(), EDGE),
                step(1, pair(1.0, 0.0), &[("b", "a")]),
                step(2, ab.clone(), EDGE),
            ],
        ),
        case(
            "strength-gap",
            vec![
                step(0, ab.clone(), &[]),
                step(1, weak, &[]),
                step(2, ab.clone(), &[]),
            ],
        ),
        case(
            "empty-gap",
            vec![
                step(0, ab.clone(), EDGE),
                step(1, ab.clone(), EDGE),
                step(2, vec![], &[]),
                step(3, vec![], &[]),
                step(4, ab.clone(), EDGE),
            ],
        ),
    ]);
    let topics = |mut rows: Vec<Record>, tag: &str, left: &str, right: &str| {
        rows.extend([
            row("c", REFUND, "refund"),
            row("d", REFUND, "refund"),
            row(left, LOGS, tag),
            row(right, LOGS, tag),
        ]);
        rows
    };
    let before = topics(ab.clone(), "old", "e", "f");
    let after = topics(pair(0.25, 0.75), "new", "g", "h");
    cases.push(case(
        "parallel-topics",
        vec![
            step(0, before.clone(), &[("a", "b"), ("b", "c"), ("c", "d")]),
            step(1, after, &[("a", "b"), ("c", "d"), ("d", "g")]),
            step(2, before, EDGE),
            step(3, ab, &[]),
        ],
    ));
}

fn main() {
    let mut cases = vec![];
    selection(&mut cases);
    timing(&mut cases);
    conflicts(&mut cases);
    history(&mut cases);
    println!(
        "{}",
        json!({
            "schemaVersion": 1, "upstreamCommit": COMMIT, "sourceAnchor": "src/belief.rs:L1528-L1640",
            "cases": cases
        })
    );
}
