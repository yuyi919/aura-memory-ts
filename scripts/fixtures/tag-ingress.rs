use aura::{Aura, Level};
use serde_json::json;
fn main() {
    let dir = tempfile::tempdir().unwrap();
    let aura = Aura::open(dir.path().to_str().unwrap()).unwrap();
    let mut cases = vec![];
    for (n, tags) in [
        vec![],
        vec![""],
        vec![" a ", "op", "op", "OP", "A\u{0}B"],
        vec!["consequence-unit"],
        vec!["consequence-support"],
        vec!["consequence-refute"],
        vec!["ok", "consequence-inconclusive"],
        vec!["Consequence-Support", "consequence-refute "],
        vec!["dup"; 50],
        vec!["dup"; 51],
    ]
    .iter()
    .enumerate()
    {
        let text = format!("Tag validation sample number {n}.");
        let result = aura.store_temporal(
            &text,
            None,
            None,
            Some(Level::Working),
            Some(tags.iter().map(|t| t.to_string()).collect()),
            Some("lab"),
        );
        let expected = match result {
            Ok(r) => json!({"accepted":true,"tags":r.tags}),
            Err(e) => json!({"accepted":false, "error":e.to_string()}),
        };
        cases.push(
            json!({"input":{"id":n.to_string(),"content":text,"tags":tags},"expected":expected}),
        );
    }
    println!(
        "{}",
        serde_json::to_string_pretty(&json!({
            "schemaVersion":1, "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/ingress.rs:L40-L70", "namespace":"lab", "cases":cases
        }))
        .unwrap()
    );
}
