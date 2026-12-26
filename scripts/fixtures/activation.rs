// Run the sessionless recall path on ranked copies, keeping the live map between rounds.
use aura::{graph::SessionTracker, recall::activate_and_strengthen, Level, Record};
use serde_json::{json, Value};
use std::{
    collections::{BTreeMap, HashMap},
    time::{SystemTime, UNIX_EPOCH},
};

fn node(id: &str, strength: f32, edges: &[(&str, f32)]) -> Record {
    Record {
        id: id.into(),
        strength,
        // Future dates force the rate cap independently of wall time.
        last_activated: 1e25,
        connections: edges.iter().map(|&(id, w)| (id.to_owned(), w)).collect(),
        ..Record::new(id.into(), Level::Working)
    }
}

fn snapshot(record: &Record) -> Value {
    let edges: BTreeMap<_, _> = record.connections.iter().collect();
    json!({
        "id":record.id, "strength":record.strength, "activationCount":record.activation_count,
        "activationVelocity":record.activation_velocity, "connections":edges
    })
}

fn input(record: &Record) -> Value {
    let mut state = snapshot(record);
    state["lastActivated"] = json!(record.last_activated);
    for (key, field) in [
        ("feedback_negative", "feedbackNegative"),
        ("feedback_positive", "feedbackPositive"),
    ] {
        state[field] = json!(record.metadata.get(key).map(|s| s.parse::<u32>().unwrap()));
    }
    state
}

fn now() -> f64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_secs_f64()
}

fn case(name: &str, rows: Vec<Record>, ranked_ids: &[&str], rounds: usize) -> Value {
    let initial: Vec<_> = rows.iter().map(input).collect();
    let mut records: HashMap<_, _> = rows.into_iter().map(|r| (r.id.clone(), r)).collect();
    let mut tracker = SessionTracker::new();
    let mut expected = vec![];
    for _ in 0..rounds {
        let scored: Vec<_> = ranked_ids
            .iter()
            .map(|&id| (1.0, records[id].clone()))
            .collect();
        let before = now();
        activate_and_strengthen(&scored, &mut records, &mut tracker, None);
        let after = now();
        let mut patch = vec![];
        for (_, old) in &scored {
            let current = &records[&old.id];
            if old.activation_count == current.activation_count {
                assert_eq!(input(old), input(current));
            } else {
                // Check real wall times here, but keep only deterministic fields in JSON.
                assert!((before..=after).contains(&current.last_activated));
                patch.push(snapshot(current));
            }
        }
        expected.push(patch);
    }
    json!({
        "name": name,
        "input": {"records": initial, "rankedIds": ranked_ids, "rounds": rounds},
        "expected": expected
    })
}

fn main() {
    let asymmetric = vec![
        node("a", 0.15, &[("b", 0.2)]),
        node("b", 0.91, &[("a", 0.8)]),
    ];
    let mut negative = node("negative", 0.25, &[("tied", 0.02)]);
    negative.activation_count = 7;
    negative.activation_velocity = 1.57;
    negative
        .metadata
        .insert("feedback_negative".into(), "2".into());
    negative
        .metadata
        .insert("feedback_positive".into(), "1".into());
    let mut tied = node("tied", 0.28, &[]);
    tied.metadata.insert("feedback_negative".into(), "1".into());
    tied.metadata.insert("feedback_positive".into(), "1".into());
    let ranked = ["k", "a", "b", "c", "d", "e", "f", "g", "h", "i", "j"];
    let mut many: Vec<_> = ranked.iter().rev().map(|id| node(id, 0.5, &[])).collect();
    many[0].connections.insert("k".into(), 0.17);
    many[10].connections.insert("j".into(), 0.67);

    let mut almost = node("almost", 0.2, &[]);
    almost.activation_count = u32::MAX - 1;
    let mut blocked = node("blocked", 0.3, &[("signed", 0.75)]);
    blocked.activation_count = u32::MAX;
    blocked
        .metadata
        .insert("feedback_negative".into(), "1".into());
    let mut signed = node("signed", 0.1, &[]);
    signed.activation_count = i32::MAX as u32;

    let cases = [
        case("higher-ranked-b", asymmetric.clone(), &["b", "a"], 1),
        case("higher-ranked-a", asymmetric, &["a", "b"], 1),
        case(
            "feedback-and-saturation",
            vec![negative, tied],
            &["negative", "tied"],
            4,
        ),
        case(
            "missing-forward-and-full-edge",
            vec![
                node("first", 1.0, &[("third", 1.0)]),
                node("second", 0.8, &[("first", 0.9)]),
                node("third", 0.22, &[]),
            ],
            &["first", "second", "third"],
            2,
        ),
        case("top-ten", many, &ranked, 1),
        // A distant past timestamp keeps the uncapped f32 gap constant across runs.
        case(
            "isolated-uncapped",
            vec![Record {
                last_activated: -1e25,
                ..node("one", 0.09, &[])
            }],
            &["one"],
            1,
        ),
        case("empty", vec![node("unused", 0.1, &[])], &[], 1),
        // Use the pinned release profile. Debug overflow checks panic on MAX + 1.
        case("release-count-wrap", vec![almost], &["almost"], 3),
        case(
            "release-count-feedback",
            vec![blocked, signed],
            &["blocked", "signed"],
            2,
        ),
    ];
    let fixture = json!({
        "schemaVersion": 1,
        "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
        "sourceAnchor": "src/recall.rs:L857-L899",
        "recordAnchor": "src/record.rs:L327-L356",
        "cases": cases
    });
    println!("{}", serde_json::to_string_pretty(&fixture).unwrap());
}
