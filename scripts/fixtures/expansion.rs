// Keep trust at exactly one so apply_recency_scoring isolates strength, ties and truncation.
mod signals;
use aura::{
    recall::{apply_recency_scoring, causal_walk, fusion_lists, graph_walk, rrf_fuse},
    trust::TrustConfig,
    Level, Record,
};
use serde_json::{json, Value};
use std::collections::HashMap;

fn hits(list: &[(f32, Record)]) -> Value {
    json!(list
        .iter()
        .map(|(score, r)| (&r.id, score))
        .collect::<Vec<_>>())
}

fn main() {
    let documents = json!([
        {"id":"a","content":"aurora radar","tags":["pulse"]},
        {"id":"b","content":"velocity","tags":["orbit"]},
        {"id":"c","content":"赤道站","tags":["radar"]},
        {"id":"d","content":"夜间记录","tags":["partner"]},
        {"id":"e","content":"channel seven","tags":[]},
        {"id":"f","content":"telescope","tags":["radar"]},
        {"id":"g","content":"coral","tags":["pulse"]},
        {"id":"h","content":"星图","tags":["orbit"]},
        {"id":"i","content":"aurora","tags":["repeat"]},
        {"id":"j","content":"radar","tags":["repeat"]}
    ]);
    let nodes = json!([
        {"id":"a","strength":0.8,"connections":[{"id":"missing","weight":1.0},{"id":"b","weight":0.2},{"id":"b","weight":0.9},{"id":"e","weight":-1.0}],"causedById":"f"},
        {"id":"b","strength":0.6,"connections":[{"id":"c","weight":1.2},{"id":"a","weight":0.9}],"causedById":"d"},
        {"id":"c","strength":1.0,"connections":[{"id":"d","weight":0.95}],"causedById":"a"},
        {"id":"d","strength":1.0,"connections":[],"causedById":"e"},
        {"id":"e","strength":0.75,"connections":[],"causedById":"h"},
        {"id":"f","strength":0.55,"connections":[{"id":"j","weight":0.8}],"causedById":"e"},
        {"id":"g","strength":0.65,"connections":[{"id":"b","weight":1.0}],"causedById":"e"},
        {"id":"i","strength":0.3,"connections":[{"id":"b","weight":1.0}],"causedById":"c"},
        {"id":"j","strength":0.2,"connections":[],"causedById":"a"}
    ]);
    let mut records = HashMap::new();
    for doc in documents.as_array().unwrap() {
        let id = doc["id"].as_str().unwrap();
        let mut r = Record {
            id: id.into(),
            namespace: "lab".into(),
            source_type: "recorded".into(),
            tags: serde_json::from_value(doc["tags"].clone()).unwrap(),
            metadata: HashMap::from([
                ("source".into(), "agent-interactive".into()),
                ("trust_score".into(), "1".into()),
            ]),
            ..Record::new(doc["content"].as_str().unwrap().into(), Level::Working)
        };
        if let Some(node) = nodes.as_array().unwrap().iter().find(|n| n["id"] == id) {
            r.strength = node["strength"].as_f64().unwrap() as f32;
            r.caused_by_id = Some(node["causedById"].as_str().unwrap().into());
            for edge in node["connections"].as_array().unwrap() {
                r.add_connection(
                    edge["id"].as_str().unwrap(),
                    edge["weight"].as_f64().unwrap() as f32,
                );
            }
        }
        records.insert(r.id.clone(), r);
    }
    let config = TrustConfig {
        recency_boost_max: 0.,
        ..TrustConfig::default()
    };
    let mut cases = vec![];
    for (name, query, limit, min, expand) in [
        ("off", "aurora", 7, 0., false),
        ("primary", "aurora", 7, 0., true),
        ("cap", "aurora", 2, 0., true),
        ("boundary", "aurora", 10, 0.6, true),
        ("weak-intermediate", "aurora", 10, 0.61, true),
        ("only-strong", "aurora", 10, 0.8, true),
        ("no-seed", "aurora", 7, 0.81, true),
        ("tag-paths", "pulse", 9, 0.5, true),
        ("shared", "pulse", 3, 0.5, true),
        ("weak-direct", "radar", 2, 0.5, true),
        ("weak-backfill", "radar", 2, 0.5, false),
        ("many-signals", "radar", 10, 0., true),
        ("weak-tags", "repeat", 10, 0.5, true),
        ("terminal", "星图", 3, 0.2, true),
        ("cycle", "赤道站", 9, 0.3, true),
        ("absent", "🪐", 9, 0., true),
    ] {
        let input =
            json!({"query":query,"limit":limit,"minStrength":min,"expandConnections":expand});
        let corpus = json!({"documents":documents,"queries":[{"id":name,"query":query}]});
        let raw = signals::collect(&corpus, limit);
        let lexical = ["sdr", "bm25", "ngram", "tags"]
            .iter()
            .map(|kind| {
                raw[0]["expected"][kind]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|h| {
                        (
                            h["id"].as_str().unwrap().to_owned(),
                            h["score"].as_f64().unwrap() as f32,
                        )
                    })
                    .collect::<Vec<_>>()
            })
            .collect::<Vec<_>>();
        let bm25 = (!lexical[1].is_empty()).then_some(usize::from(!lexical[0].is_empty()));
        let lists = fusion_lists(&records, lexical, bm25, None, "equal");
        let mut matched = rrf_fuse(&records, &lists, min as f32, limit, &["lab"]);
        let fused = hits(&matched);
        if expand {
            graph_walk(&mut matched, &records, min as f32, &["lab"]);
        }
        let graph = hits(&matched);
        if expand {
            causal_walk(&mut matched, &records, min as f32, &["lab"]);
        }
        let causal = hits(&matched);
        apply_recency_scoring(&mut matched, limit, Some(&config));
        cases.push(json!({"name":name,"input":input,"expected":{"fused":fused,"graph":graph,"causal":causal,"ranked":hits(&matched)}}));
    }
    println!(
        "{}",
        serde_json::to_string_pretty(&json!({
            "schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/recall.rs:L1661-L1716","namespace":"lab","documents":documents,
            "nodes":nodes,"cases":cases
        }))
        .unwrap()
    );
}
