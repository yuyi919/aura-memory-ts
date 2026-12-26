use aura::{insights::detect_knowledge_gaps, Level, Record};
use serde_json::{json, Value};
use std::collections::HashMap;

// src/insights.rs:L573-L656. Use the real two-cluster scan, including the narrowing conversion.
fn observe(size: usize) -> Value {
    let mut records = HashMap::with_capacity(size * 2);
    for tag in ["a", "b"] {
        for i in 0..size {
            let id = format!("{tag}{i}");
            let record = Record {
                id: id.clone(),
                namespace: "one".into(),
                tags: vec![tag.into()],
                strength: 1.0,
                ..Record::new(id.clone(), Level::Working)
            };
            assert!(record.connections.is_empty() && record.is_alive());
            records.insert(id, record);
        }
    }
    assert_eq!(records.len(), 2 * size);
    let reports = detect_knowledge_gaps(&records);
    for report in &reports {
        assert_eq!(report.insight_type, "knowledge_gap");
        assert_eq!(report.evidence["bridge_count"], "0");
        assert_eq!(report.evidence["cluster_a_size"], size.to_string());
        assert_eq!(report.evidence["cluster_b_size"], size.to_string());
    }
    json!({
        "name": format!("equal-disjoint-{size}"), "issue":"UP-076",
        "input": {"membersPerCluster":size, "tags":["a","b"], "bridges":0},
        "expected": {"reportedGaps":reports.len()}
    })
}
fn main() {
    assert_eq!(usize::BITS, 64);
    let cases = [65_535, 65_536, 65_537].map(observe);
    println!(
        "{}",
        json!({"schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f","sourceAnchor":"src/insights.rs:L573-L656","cases":cases})
    );
}
