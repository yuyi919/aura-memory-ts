// Run the same four upstream collectors as the tag fixture, then retain every
// list selected by fusion_lists, including the unnormalized family merge.
mod signals;
use aura::{
    embedding::EmbeddingStore,
    recall::{fusion_lists, rrf_fuse, FUSION_MODES},
    Level, Record,
};
use serde_json::{json, Value};
use std::collections::HashMap;

type List = Vec<(String, f32)>;

fn pairs(list: &[(String, f32)]) -> Value {
    Value::Array(list.iter().map(|(id, score)| json!([id, score])).collect())
}

fn modes(
    records: &HashMap<String, Record>,
    lexical: Vec<List>,
    vector: Option<List>,
    limit: usize,
) -> Vec<Value> {
    // recall.rs:1688–1698 records BM25's index after filtering out empty lists.
    let position = (!lexical[1].is_empty()).then_some(usize::from(!lexical[0].is_empty()));
    FUSION_MODES.iter().map(|mode| {
        let lists=fusion_lists(records, lexical.clone(),position,vector.clone(),mode);
        let fused=rrf_fuse(records,&lists,0.0,limit,&["lab"]).into_iter().map(|(score,r)|(r.id,score)).collect::<List>();
        json!({"mode":mode,"lists":lists.iter().map(|l|pairs(l)).collect::<Vec<_>>(),"fused":pairs(&fused)})
    }).collect()
}

fn main() {
    let data = json!({
        "documents":[
          {"id":"a","content":"alpha beta","tags":["alpha","route"], "vector":[1.0,0.0,0.0]},
          {"id":"b","content":"alpha beta gamma","tags":["alpha"], "vector":[0.5,1.0,0.0]},
          {"id":"c","content":"alpha","tags":["beta","route"], "vector":[-1.0,0.0,0.0]},
          {"id":"d","content":"delta","tags":["route"], "vector":[0.0,1.0,0.0]},
          {"id":"e","content":"gamma bridge","tags":["alpha"]},
          {"id":"f","content":"zero vector", "vector":[0.0,0.0,0.0]},
          {"id":"\u{10000}","content":"plan one","vector":[0.25,0.5,1.0]},
          {"id":"\u{e000}","content":"plan two","vector":[0.25,0.5,1.0]}
        ],
        "queries":[
          {"id":"all","query":"alpha","vector":[0.3,0.9,0.2]},
          {"id":"no-bm25","query":"route","vector":[0.0,1.0,0.0]},
          {"id":"only-vector","query":"🪐","vector":[0.0,0.0,1.0]},
          {"id":"zero","query":"beta","vector":[0.0,0.0,0.0]},
          {"id":"none","query":"gamma"},
          {"id":"empty","query":"🏔","vector":[0.0,0.0,-1.0]},
          {"id":"dimension","query":"bridge","vector":[1.0]},
          {"id":"negative","query":"plan","vector":[-1.0,0.0,0.0]},
          {"id":"rare-tag","query":"route alpha","vector":[1.0,-1.0,0.5]},
          {"id":"unicode-tie","query":"plan one","vector":[0.0,0.0,1.0]}
        ]
    });
    let mut records = HashMap::new();
    let store = EmbeddingStore::new();
    for row in data["documents"].as_array().unwrap() {
        let id = row["id"].as_str().unwrap();
        let content = row["content"].as_str().unwrap();
        records.insert(
            id.to_owned(),
            Record {
                id: id.into(),
                namespace: "lab".into(),
                ..Record::new(content.into(), Level::Working)
            },
        );
        if let Some(v) = row.get("vector") {
            store
                .insert(id, serde_json::from_value(v.clone()).unwrap())
                .unwrap();
        }
    }
    let limit = 3;
    let collected = signals::collect(&data, limit);
    let mut cases = vec![];
    for (row, item) in data["queries"].as_array().unwrap().iter().zip(collected) {
        assert_eq!(row["id"], item["input"]["id"]);
        let lexical: Vec<List> = ["sdr", "bm25", "ngram", "tags"]
            .iter()
            .map(|key| {
                item["expected"][key]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|hit| {
                        (
                            hit["id"].as_str().unwrap().into(),
                            hit["score"].as_f64().unwrap() as f32,
                        )
                    })
                    .collect()
            })
            .collect();
        let embedding = row.get("vector").map(|v| {
            let v: Vec<f32> = serde_json::from_value(v.clone()).unwrap();
            store.query(&v, limit)
        });
        let vector = pairs(embedding.as_deref().unwrap_or_default());
        cases.push(json!({"input":row,"expected":{"embedding":vector,"modes":modes(&records,lexical,embedding,limit)}}));
    }
    // Isolate the compacted BM25 position even if no text in the corpus has this pattern.
    let mut synthetic = vec![];
    for lexical in [
        [vec![], vec!["b", "a"], vec!["c"], vec!["a"]],
        [vec!["c"], vec![], vec!["a", "c"], vec!["b"]],
        [vec![], vec![], vec![], vec![]],
        [
            vec!["a", "b", "c"],
            vec!["b", "a", "c"],
            vec!["d", "e"],
            vec!["f"],
        ],
    ] {
        let embedding = vec!["a", "d", "b"];
        let ranked = |ids: &[&str]| {
            ids.iter()
                .map(|id| (id.to_string(), 1.0f32))
                .collect::<List>()
        };
        let output = modes(
            &records,
            lexical.iter().map(|ids| ranked(ids)).collect(),
            Some(ranked(&embedding)),
            limit,
        );
        synthetic
            .push(json!({"input":{"lexical":lexical,"embedding":embedding},"expected":output}));
    }
    println!(
        "{}",
        serde_json::to_string_pretty(&json!({
            "schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/recall.rs:L271-L398","namespace":"lab","limit":limit,
            "documents":data["documents"],"cases":cases,"synthetic":synthetic
        }))
        .unwrap()
    );
}
