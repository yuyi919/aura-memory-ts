use aura::topology::node_id_for;
use serde_json::json;

fn main() {
    let cases: Vec<_> = [
        ("empty", ""),
        ("ascii", "rec-a"),
        ("neighbor", "rec-b"),
        ("capital", "REC-A"),
        ("space", " rec-a "),
        ("embedded-nul", "rec\0a"),
        ("utf8-1-end", "\u{7f}"),
        ("utf8-2-first", "\u{80}"),
        ("utf8-2-end", "\u{7ff}"),
        ("utf8-3-first", "\u{800}"),
        ("before-surrogates", "\u{d7ff}"),
        ("after-surrogates", "\u{e000}"),
        ("utf8-3-end", "\u{ffff}"),
        ("utf8-4-first", "\u{10000}"),
        ("utf8-4-end", "\u{10ffff}"),
        ("precomposed", "café"),
        ("combining", "cafe\u{301}"),
        ("replacement", "\u{fffd}"),
        ("astral-and-joiner", "👩‍💻"),
        ("mixed", "知识:ζ/🤔\r\n"),
    ]
    .iter()
    .map(|(name, text)| {
        json!({"name":name,"input":{"text":text},
        "expected":{"nodeId":format!("0x{:016x}",node_id_for(text))}})
    })
    .collect();
    println!(
        "{}",
        json!({"schemaVersion":1,
        "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
        "sourceAnchor":"src/topology.rs:L53-L76", "cases":cases})
    );
}
