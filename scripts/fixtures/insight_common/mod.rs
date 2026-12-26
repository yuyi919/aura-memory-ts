use aura::{
    insights::{detect_phase1, Insight},
    Level, Record,
};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap};

pub const AT: f64 = 1_800_000_000.0;

pub fn init() {
    aura::clocks::set(1_800_000_000_000);
}

pub fn row(id: &str) -> Record {
    Record {
        id: id.into(),
        namespace: "one".into(),
        strength: 0.5,
        created_at: 0.0,
        last_activated: AT,
        semantic_type: "event".into(),
        ..Record::new(id.into(), Level::Working)
    }
}

fn bits(value: f32) -> String {
    format!("{:08x}", value.to_bits())
}

fn record(r: &Record) -> Value {
    let weights: BTreeMap<_, _> = r.connections.iter().collect();
    let kinds: BTreeMap<_, _> = r.connection_types.iter().collect();
    let connections: Vec<_> = weights
        .into_iter()
        .map(|(id, weight)| json!({"id": id, "weightHex": bits(*weight)}))
        .collect();
    let types: Vec<_> = kinds
        .into_iter()
        .map(|(id, kind)| json!({"id": id, "kind": kind}))
        .collect();
    json!({
        "id": r.id, "content": r.content, "namespace": r.namespace, "level": r.level.value(),
        "tags": r.tags, "semanticType": r.semantic_type, "strengthHex": bits(r.strength),
        "activationCount": r.activation_count, "lastActivated": r.last_activated,
        "activationVelocityHex": bits(r.activation_velocity), "salienceHex": bits(r.salience),
        "connections": connections, "connectionTypes": types, "causedById": r.caused_by_id,
    })
}

pub fn input(rows: &[Record]) -> Value {
    let records: Vec<_> = rows.iter().map(record).collect();
    json!({"at": AT, "records": records})
}

pub fn project(i: Insight) -> Value {
    let evidence: BTreeMap<_, _> = i.evidence.into_iter().collect();
    let pairs: Vec<_> = evidence
        .into_iter()
        .map(|(key, value)| json!({"key": key, "value": value}))
        .collect();
    json!({
        "insightType": i.insight_type, "severity": format!("{:?}", i.severity),
        "phase": format!("{:?}", i.phase), "recordIds": i.record_ids,
        "description": i.description, "evidence": pairs,
    })
}

// src/insights.rs:L68-L78, with both signals from detect_conflicts in emission order.
fn order(i: &Insight) -> (u8, Option<&String>, &[String]) {
    let detector = match i.insight_type.as_str() {
        "cluster" => 0,
        "conflict" => 1,
        "explicit_contradiction" => 2,
        "stale_topics" => 3,
        "hot_topics" => 4,
        "coactivation_momentum" => 5,
        "graph_hubs" => 6,
        "causal_chain" => 7,
        other => panic!("unknown relationship detector {other}"),
    };
    (detector, i.evidence.get("tag"), &i.record_ids)
}

pub fn relationships(rows: &[Record]) -> Vec<Value> {
    let records: HashMap<_, _> = rows.iter().map(|r| (r.id.clone(), r.clone())).collect();
    assert_eq!(records.len(), rows.len());
    let mut result = detect_phase1(&records);
    // HashMap iteration is random, but the path from root to leaf is meaningful.
    for i in &mut result {
        if i.insight_type != "causal_chain" {
            i.record_ids.sort();
        }
    }
    result.sort_by(|a, b| order(a).cmp(&order(b)));
    result.into_iter().map(project).collect()
}

pub fn sample(name: &str, rows: &[Record]) -> Value {
    json!({"name": name, "input": input(rows), "expected": relationships(rows)})
}
