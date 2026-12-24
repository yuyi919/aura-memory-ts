use aura::{certainty::effective_source_type, recall::discount_repeated_untrusted, Level, Record};
use serde_json::{json, Value};

fn case(name: &str, input: Value) -> Value {
    let mut hits = vec![];
    for row in input.as_array().unwrap() {
        let id = row["id"].as_str().unwrap();
        let score = row["score"].as_f64().unwrap_or(1.) as f32;
        let mut record = Record {
            id: id.into(),
            namespace: row["namespace"].as_str().unwrap_or("lab").into(),
            tags: row
                .get("tags")
                .map(|v| serde_json::from_value(v.clone()).unwrap())
                .unwrap_or_default(),
            source_type: row["sourceType"].as_str().unwrap_or("recorded").into(),
            ..Record::new(row["content"].as_str().unwrap_or(id).into(), Level::Working)
        };
        for (field, key) in [
            ("channel", "channel"),
            ("claimCertainty", "claim_certainty"),
        ] {
            if let Some(value) = row[field].as_str() {
                record.metadata.insert(key.into(), value.into());
            }
        }
        if let Some(value) = row["relayedByModel"].as_bool() {
            record
                .metadata
                .insert("relayed_by_model".into(), value.to_string());
        }
        for i in 0..row["repeat"].as_u64().unwrap_or(1) {
            if i > 0 {
                record.id = format!("{id}-{i}");
            }
            hits.push((score, record.clone()));
        }
    }
    discount_repeated_untrusted(&mut hits);
    let expected = hits
        .iter()
        .map(|(score, r)| (&r.id, effective_source_type(r), *score))
        .collect::<Vec<_>>();
    json!({"name":name, "input":input,"expected":expected})
}

fn main() {
    let cases = [
        case(
            "no-first-hand-on-topic",
            json!([
                {"id":"a","sourceType":"generated","tags":["x"],"repeat":4},
                {"id":"other","tags":["X"]},
                {"id":"foreign","tags":["x"],"namespace":"other"}
            ]),
        ),
        case(
            "competition-and-score-order",
            json!([
                {"id":"low","sourceType":"retrieved","score":0.125},
                {"id":"fact","score":0.01},
                {"id":"high","sourceType":"retrieved","score":0.75},
                {"id":"third","sourceType":"retrieved","score":0.25},
                {"id":"second","sourceType":"retrieved","score":0.5}
            ]),
        ),
        case(
            "effective-label-original-group",
            json!([
                {"id":"fact","claimCertainty":"hedged","relayedByModel":false},
                {"id":"a","relayedByModel":true,"score":0.875},
                {"id":"b","claimCertainty":"hearsay","score":0.75},
                {"id":"c","claimCertainty":"speculative","score":0.625},
                {"id":"d","relayedByModel":true,"claimCertainty":"hearsay","score":0.5},
                {"id":"e","sourceType":"retrieved","claimCertainty":"speculative"},
                {"id":"f","sourceType":"generated","relayedByModel":true,"claimCertainty":"hearsay"},
                {"id":"g","sourceType":"inferred","relayedByModel":true},
                {"id":"h","sourceType":"custom","relayedByModel":true},
                {"id":"i","sourceType":"custom","claimCertainty":"hearsay"},
                {"id":"j","sourceType":"recorded","claimCertainty":"Hearsay"},
                {"id":"k","sourceType":"","claimCertainty":"asserted"}
            ]),
        ),
        case(
            "independent-groups",
            json!([
                {"id":"fact"},
                {"id":"a","sourceType":"retrieved","channel":"desk","repeat":3},
                {"id":"b","sourceType":"retrieved","channel":"Desk","repeat":4},
                {"id":"c","sourceType":"inferred","channel":"desk","repeat":3},
                {"id":"d","sourceType":"retrieved","repeat":2},
                {"id":"e","sourceType":"retrieved","channel":"","score":0.5}
            ]),
        ),
        case(
            "raw-tags-utf8-order-and-duplicates",
            json!([
                {"id":"fact","tags":["\u{e000},\u{e000},\u{10000}"]},
                {"id":"a","sourceType":"generated","tags":["\u{10000}","\u{e000}","\u{e000}"]},
                {"id":"b","sourceType":"generated","tags":["\u{e000}","\u{10000}","\u{e000}"]},
                {"id":"c","sourceType":"generated","tags":["\u{e000},\u{e000},\u{10000}"],"score":0.75},
                {"id":"d","sourceType":"generated","tags":["\u{e000}","\u{10000}"],"score":0.25,"repeat":3}
            ]),
        ),
        case(
            "literal-group-delimiters",
            json!([
                {"id":"fact"},
                {"id":"a","sourceType":"external|desk","channel":"east","repeat":2},
                {"id":"b","sourceType":"external","channel":"desk|east","score":0.75}
            ]),
        ),
        case(
            "same-score-content-key",
            json!([
                {"id":"fact"},
                {"id":"a","sourceType":"retrieved","content":"alpha"},
                {"id":"b","sourceType":"retrieved","content":"风"},
                {"id":"c","sourceType":"retrieved","content":"🚂"},
                {"id":"d","sourceType":"retrieved","content":"north"}
            ]),
        ),
        case(
            "same-score-and-key-stable",
            json!([
                {"id":"fact"},
                {"id":"z","sourceType":"generated","content":"echo"},
                {"id":"y","sourceType":"generated","content":"echo"},
                {"id":"x","sourceType":"generated","content":"echo"},
                {"id":"a","sourceType":"generated","content":"echo"}
            ]),
        ),
        case(
            "subnormal-rounding",
            json!([
                {"id":"fact"},
                {"id":"a","sourceType":"inferred","repeat":2},
                {"id":"b","sourceType":"inferred","score":f32::from_bits(3)},
                {"id":"c","sourceType":"inferred","score":f32::from_bits(2)}
            ]),
        ),
        case(
            "long-run",
            json!([
                {"id":"fact"},
                {"id":"copy","sourceType":"generated","score":4,"repeat":155}
            ]),
        ),
    ];
    println!(
        "{}",
        serde_json::to_string_pretty(&json!({
            "schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/recall.rs:L771-L813","cases":cases
        }))
        .unwrap()
    );
}
