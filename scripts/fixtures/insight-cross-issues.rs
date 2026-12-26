// Preserve every distinct raw view for a small, explicitly enumerated ambiguity.
pub mod insight_common;
use aura::{
    insights::{detect_knowledge_gaps, detect_phase2, Insight},
    Record,
};
use insight_common::{init, input, project, row};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap};

fn record(id: &str, tag: &str) -> Record {
    let mut r = row(id);
    r.strength = 1.;
    r.tags = vec![tag.into()];
    r
}

fn observe(
    issue: &str,
    name: &str,
    rows: &[Record],
    variants: usize,
    detect: fn(&HashMap<String, Record>) -> Vec<Insight>,
) -> Value {
    let mut views = BTreeMap::new();
    for _ in 0..256 {
        let records = rows.iter().map(|r| (r.id.clone(), r.clone())).collect();
        let view = detect(&records)
            .into_iter()
            .map(project)
            .collect::<Vec<_>>();
        views.insert(serde_json::to_string(&view).unwrap(), view);
    }
    assert_eq!(views.len(), variants, "unexpected variants for {name}");
    json!({"name":name,"issue":issue,"input":input(rows),"expected":views.into_values().collect::<Vec<_>>()})
}
fn pair(name: &str, rows: &[Record], variants: usize) -> Value {
    observe("UP-072", name, rows, variants, detect_phase2)
}
fn main() {
    init();
    let mut cases = vec![];
    let mut a = record("a", "red");
    let mut b = record("b", "blue");
    a.add_typed_connection("b", 0.75, "reflective");
    b.add_typed_connection("a", 0.875, "causal");
    cases.push(pair("causal-reverse", &[a.clone(), b.clone()], 2));
    b.connections.insert("a".into(), 0.25);
    cases.push(pair("causal-weak", &[a.clone(), b], 1));
    let mut b = record("b", "blue");
    b.caused_by_id = Some("a".into());
    cases.push(pair("parent", &[a.clone(), b], 1));
    let mut b = record("b", "blue");
    b.add_typed_connection("a", 0.875, "coactivation");
    cases.push(pair("asymmetric", &[a.clone(), b], 2));
    for (name, kind) in [("untyped", None), ("unrecognized", Some("custom"))] {
        let mut a = record("a", "red");
        match kind {
            Some(kind) => a.add_typed_connection("b", 0.75, kind),
            None => a.add_connection("b", 0.75),
        }
        cases.push(observe(
            "UP-073",
            name,
            &[a, record("b", "blue")],
            1,
            detect_phase2,
        ));
    }
    let mut group = vec![
        record("a0", "a"),
        record("a1", "a"),
        record("a2", "a"),
        record("b0", "b"),
        record("b1", "b"),
        record("b2", "b"),
    ];
    group[3].add_connection("a0", 0.625);
    cases.push(observe(
        "UP-074",
        "bridge-direction",
        &group,
        2,
        detect_knowledge_gaps,
    ));
    group[0].add_connection("b0", 0.875);
    cases.push(observe(
        "UP-074",
        "unequal-weights",
        &group,
        2,
        detect_knowledge_gaps,
    ));
    group[0].connections.clear();
    group[4].add_connection("a1", 0.25);
    cases.push(observe(
        "UP-074",
        "two-one-way",
        &group,
        2,
        detect_knowledge_gaps,
    ));
    group[4].connections.clear();
    group[1].add_connection("b1", 0.875);
    cases.push(observe(
        "UP-074",
        "two-opposite",
        &group,
        2,
        detect_knowledge_gaps,
    ));
    let mut left = record("𐀀", "x");
    let mut right = record("\u{e000}", "y");
    left.activation_velocity = 2.25;
    right.activation_velocity = 2.25;
    cases.push(observe(
        "UP-075",
        "velocity-tie",
        &[left, right],
        2,
        detect_phase2,
    ));
    let mut d = record("a", "x");
    d.semantic_type = "decision".into();
    let mut e = record("b", "x");
    e.semantic_type = "decision".into();
    d.tags.push("x".into());
    cases.push(observe(
        "UP-067",
        "duplicate-decision-tags",
        &[e, d],
        2,
        detect_phase2,
    ));
    println!(
        "{}",
        json!({"schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f","sourceAnchor":"src/insights.rs:L81-L89","cases":cases})
    );
}
