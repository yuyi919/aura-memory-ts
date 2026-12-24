// Replay the frozen corpus with Aura. Only document text and query text enter the index.
use aura::{lexical::LexicalIndex, Level, Record};
use serde_json::{json, Value};
use std::{collections::HashMap, io};

fn main() {
    let data: Value = serde_json::from_reader(io::stdin()).unwrap();
    let mut records = HashMap::new();
    for row in data["documents"].as_array().unwrap() {
        let record = Record {
            id: row["id"].as_str().unwrap().into(),
            namespace: "lab".into(),
            created_at: 0.0,
            last_activated: 0.0,
            ..Record::new(row["content"].as_str().unwrap().into(), Level::Working)
        };
        assert!(records.insert(record.id.clone(), record).is_none());
    }
    let index = LexicalIndex::from_records(&records);
    let mut cases = Vec::new();
    for row in data["queries"].as_array().unwrap() {
        let query = row["query"].as_str().unwrap();
        let hits: Vec<_> = index
            .search(query, 3, &records, &["lab"])
            .into_iter()
            .map(|(id, score)| json!({"id": id, "score": score}))
            .collect();
        cases.push(json!({"input": {"id":row["id"], "query":query}, "expected":hits}));
    }
    let result = json!({
        "schemaVersion":1,
        "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
        "sourceAnchor":"src/lexical.rs:L31-L244",
        "corpus":"fixtures/evaluation/lexical-quality.json",
        "namespace":"lab", "limit":3, "cases":cases,
    });
    println!("{}", serde_json::to_string_pretty(&result).unwrap());
}
