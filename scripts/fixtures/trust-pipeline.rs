// Trace exposes guarded signal ranks. Only the ordinary public pipeline discounts copies.
mod signals;
use aura::{
    embedding::EmbeddingStore,
    recall::{recall_pipeline, recall_pipeline_with_trace, RecallTraceResult, SignalTrace},
    trust::TrustConfig,
};
use serde_json::{json, Value};
use std::collections::HashMap;

fn ranks(
    trace: &RecallTraceResult,
    signal: impl Fn(&aura::recall::RecallScoreTrace) -> Option<&SignalTrace>,
) -> Value {
    let mut rows: Vec<_> = trace
        .traces
        .values()
        .filter_map(|row| signal(row).map(|s| (s.rank, &row.record_id, s.raw_score)))
        .collect();
    rows.sort_by_key(|r| r.0);
    json!(rows
        .into_iter()
        .enumerate()
        .map(|(index, (rank, id, score))| {
            assert_eq!(index, rank);
            (id, score)
        })
        .collect::<Vec<_>>())
}

fn main() {
    let mut documents = vec![];
    let mut nodes = vec![];
    let copy = json!({"source":"agent-worker","sourceType":"retrieved","channel":"feed","trustScore":0.77});
    let reported = json!({"source":"user-telegram","sourceType":"recorded","channel":"user","relayedByModel":true,"trustScore":0.61});
    let witness = json!({"source":"user-confirmed","sourceType":"recorded","channel":"user","trustScore":0.83});
    for (word, count, group, first_hand) in [
        ("beacon", 6, copy.clone(), true),
        ("relay", 5, reported, true),
        ("isolated", 5, copy.clone(), false),
        ("overflow", 10, copy.clone(), true),
        (
            "hearsay",
            5,
            json!({"source":"system","sourceType":"recorded","claimCertainty":"hearsay"}),
            true,
        ),
    ] {
        for n in 0..count {
            let id = format!("{word}-{n}");
            let first = first_hand && n + 1 == count;
            let tags = if first {
                json!(["topic", word])
            } else {
                json!([word, "topic"])
            };
            documents.push(json!({"id":id,"content":word,"tags":tags}));
            let mut node = json!({"id":id,"provenance":if first {&witness} else {&group}});
            if id == "beacon-0" {
                node["strength"] = json!(0.749);
                node["connections"] = json!([{"id":"log","weight":0.8}]);
                node["causedById"] = json!("root");
            }
            nodes.push(node);
        }
    }
    documents.extend([
        json!({"id":"root","content":"spectrum","tags":["archive"]}),
        json!({"id":"log","content":"altitude","tags":["archive"]}),
        json!({"id":"other","content":"isolated","tags":["other"]}),
        json!({"id":"local","content":"archive","tags":["archive"]}),
    ]);
    nodes.extend([
        json!({"id":"root","strength":0.81,"provenance":{"source":"agent-inference","trustScore":0.66,"timestamp":"9999-10-01T00:00:00Z","sourceType":"inferred"}}),
        json!({"id":"log","provenance":{"source":"system","sourceType":"generated","trustScore":0.901,"createdAt":"1971-01-01T00:00:00Z"}}),
        json!({"id":"other","provenance":witness})
    ]);
    let data = json!({"documents":documents});
    let mut index = signals::index(&data);
    for node in &nodes {
        let record = index.records.get_mut(node["id"].as_str().unwrap()).unwrap();
        let origin = &node["provenance"];
        record.source_type = origin["sourceType"].as_str().unwrap().to_owned();
        for (name, key) in [
            ("source", "source"),
            ("channel", "channel"),
            ("trustScore", "trust_score"),
            ("timestamp", "timestamp"),
            ("createdAt", "created_at"),
            ("relayedByModel", "relayed_by_model"),
            ("claimCertainty", "claim_certainty"),
        ] {
            if let Some(value) = origin.get(name) {
                record.metadata.insert(
                    key.into(),
                    value
                        .as_str()
                        .map(String::from)
                        .unwrap_or_else(|| value.to_string()),
                );
            }
        }
        if let Some(value) = node["strength"].as_f64() {
            record.strength = value as f32;
        }
        if let Some(edges) = node["connections"].as_array() {
            for edge in edges {
                record.add_connection(
                    edge["id"].as_str().unwrap(),
                    edge["weight"].as_f64().unwrap() as f32,
                );
            }
        }
        record.caused_by_id = node["causedById"].as_str().map(String::from);
    }
    let embedding = EmbeddingStore::new();
    for r in index.records.values().filter(|r| r.content == "beacon") {
        embedding.insert(&r.id, vec![1.]).unwrap();
    }
    let (sdr, postings, store, lsh, lexical, tags) = (
        &index.encoder,
        &index.postings,
        &index.storage,
        &index.lsh,
        &index.lexical,
        &index.tags,
    );
    let ids = HashMap::new();
    let ns = Some(["lab"].as_slice());
    let mut cases = vec![];
    for (query, k, mode, vector, expand) in [
        ("beacon", 1, "equal", false, false),
        ("beacon", 2, "equal", false, false),
        ("beacon", 3, "equal", false, false),
        ("beacon", 4, "equal", false, false),
        ("beacon", 6, "equal", false, false),
        ("beacon", 9, "equal", false, true),
        ("relay", 3, "equal", false, false),
        ("hearsay", 3, "equal", false, false),
        ("isolated", 3, "equal", false, false),
        ("isolated", 6, "equal", false, false),
        ("overflow", 3, "equal", false, false),
        ("overflow", 4, "equal", false, false),
        ("topic", 15, "equal", false, true),
        ("archive", 5, "equal", false, false),
        ("beacon relay", 6, "equal", false, true),
        ("beacon", 3, "equal", true, true),
        ("beacon", 3, "family", true, true),
        ("beacon", 3, "bm25_embedding", true, true),
        ("beacon", 3, "embedding_only", true, false),
        ("🪐", 7, "embedding_only", true, true),
        ("🪐", 3, "equal", false, false),
    ] {
        let em = vector.then(|| embedding.query(&[1.], k));
        let config = TrustConfig {
            fusion_mode: mode.into(),
            ..TrustConfig::default()
        };
        let trace = recall_pipeline_with_trace(
            query,
            k,
            0.,
            expand,
            sdr,
            postings,
            store,
            lsh,
            lexical,
            tags,
            &ids,
            &index.records,
            em.clone(),
            Some(&config),
            ns,
        );
        let ranked = recall_pipeline(
            query,
            k,
            0.,
            expand,
            sdr,
            postings,
            store,
            lsh,
            lexical,
            tags,
            &ids,
            &index.records,
            em,
            Some(&config),
            ns,
        );
        let expected = json!({
            "sdr":ranks(&trace,|r|r.sdr.as_ref()),
            "bm25":ranks(&trace,|r|r.bm25.as_ref()),
            "ngram":ranks(&trace,|r|r.ngram.as_ref()),
            "tags":ranks(&trace,|r|r.tags.as_ref()),
            "embedding":ranks(&trace,|r|r.embedding.as_ref()),
            "ranked":ranked.into_iter().map(|(score,r)|(r.id,score)).collect::<Vec<_>>()
        });
        if query == "beacon" && k == 3 && !vector {
            let baseline = signals::collect(
                &json!({"documents":documents,"queries":[{"id":"raw","query":query}]}),
                k,
            );
            for key in ["sdr", "bm25", "ngram", "tags"] {
                assert_eq!(baseline[0]["expected"][key][2]["id"], "beacon-2");
                assert_eq!(expected[key][2][0], "beacon-5");
            }
        }
        cases.push(json!({"input":{"query":query,"limit":k,"mode":mode,"vector":vector,"expandConnections":expand},"expected":expected}));
    }
    println!("{}",serde_json::to_string_pretty(&json!({
        "schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f","sourceAnchor":"src/recall.rs:L1600-L1717",
        "namespace":"lab","documents":documents,"nodes":nodes,"cases":cases
    })).unwrap());
}
