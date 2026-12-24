use aura::{context_capsule::build_context_capsule_at, lexical::LexicalIndex, Level, Record};
use serde_json::{json, Value};
use std::collections::HashMap;

fn case(name: &str, token_budget: usize) -> Value {
    let id = "000000000001";
    let namespace = "observatory";
    let content = "aurora 夜色中沿着海岸向北走，越过灯塔后停在观测台等待星光出现🌌记下时间。";
    let query = "aurora";
    let now = 1_700_000_000.0;
    let record = Record {
        id: id.into(),
        namespace: namespace.into(),
        created_at: now,
        last_activated: now,
        ..Record::new(content.into(), Level::Working)
    };
    let records = HashMap::from([(record.id.clone(), record)]);
    let hits = LexicalIndex::from_records(&records).search(query, 1, &records, &[namespace]);
    let (ids, scores): (Vec<_>, Vec<_>) = hits.into_iter().unzip();
    let capsule = build_context_capsule_at(
        ids.iter().map(|id| &records[id]),
        namespace,
        query,
        token_budget,
        now,
    );
    let entries: Vec<_> = capsule
        .entries
        .iter()
        .map(|entry| {
            json!({
                "id": entry.record_id,
                "content": entry.content,
                "estimatedTokens": entry.estimated_tokens,
            })
        })
        .collect();

    json!({
        "name": name,
        "input": {
            "id": id,
            "namespace": namespace,
            "content": content,
            "query": query,
            "tokenBudget": token_budget,
        },
        "expected": {
            "ids": ids,
            "scores": scores,
            "estimatedTokens": capsule.estimated_tokens,
            "omittedCount": capsule.omitted_count,
            "entries": entries,
        },
    })
}

fn ranking() -> Value {
    let namespace = "observatory";
    let query = "aurora";
    let now = 1_700_000_000.0;
    let input = [
        ("000000000001", "aurora"),
        ("000000000002", "aurora aurora bay"),
    ];
    let mut records = HashMap::new();
    for (id, content) in input {
        let record = Record {
            id: id.into(),
            namespace: namespace.into(),
            created_at: now,
            last_activated: now,
            ..Record::new(content.into(), Level::Working)
        };
        records.insert(record.id.clone(), record);
    }
    let hits = LexicalIndex::from_records(&records).search(query, 2, &records, &[namespace]);
    let (ids, scores): (Vec<_>, Vec<_>) = hits.into_iter().unzip();

    json!({
        "sourceAnchor": "src/lexical.rs:L122-L232",
        "input": {
            "namespace": namespace,
            "query": query,
            "records": input.map(|(id, content)| json!({ "id": id, "content": content })),
        },
        "expected": { "ids": ids, "scores": scores },
    })
}

fn main() {
    let fixture = json!({
        "schemaVersion": 1,
        "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
        "sourceAnchor": "src/context_capsule.rs:L292-L333",
        "ranking": ranking(),
        "cases": [
            case("below-entry-threshold", 24),
            case("truncate-after-non-bmp", 25),
            case("exact-fit", 26),
        ],
    });
    println!("{}", serde_json::to_string_pretty(&fixture).unwrap());
}
