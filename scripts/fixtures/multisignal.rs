// Feed fixtures/evaluation/lexical-quality.json to the pinned upstream public functions.
// Labels never reach the collectors. We stop at direct RRF, before graph and trust.
mod signals;
use serde_json::{json, Value};
use signals::collect;
use std::io;

fn main() {
    let data: Value = serde_json::from_reader(io::stdin()).unwrap();
    let edges = json!({
        "documents":[
            {"id":"\u{10000}","content":"duplicate"},
            {"id":"\u{e000}","content":"duplicate"},
            {"id":"a","content":"🌌!"},
            {"id":"b","content":"#"}
        ],
        "queries":[
            {"id":"empty","query":"🪐"},
            {"id":"SDR only","query":"🌌!"},
            {"id":"identical text","query":"DUPLICATE"},
            {"id":"partial","query":"duplica"}
        ]
    });
    // For limit=1 the SDR posting pool retains 20 rows before the text and ID tiebreaks.
    let documents: Vec<_> = ('f'..='z')
        .rev()
        .map(|id| json!({"id":id.to_string(),"content":"duplicate"}))
        .collect();
    let mut pool = json!({"documents":documents,"queries":[{"id":"cutoff","query":"duplicate"}]});
    let forward = collect(&pool, 1);
    pool["documents"].as_array_mut().unwrap().reverse();
    let reverse = collect(&pool, 1);
    let result = json!({
        "schemaVersion":1,
        "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
        "sourceAnchor":"src/recall.rs:L353-L398",
        "corpus":"fixtures/evaluation/lexical-quality.json",
        "namespace":"lab", "limit":3, "cases":collect(&data,3),
        "pool":{"documents":documents,"limit":1,"forward":forward[0],"reverse":reverse[0]},
        "edgeDocuments":edges["documents"],"edgeCases":collect(&edges,3)
    });
    println!("{}", serde_json::to_string_pretty(&result).unwrap());
}
