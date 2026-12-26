// Copy into examples/ in the pinned archive. All signals come from the public API.
use aura::{
    outcome::{self, Outcome, OutcomeClassifier, META_OUTCOME},
    Level, Record,
};
use serde_json::{json, Value};
use std::sync::Arc;

fn weights((positive, negative): (usize, usize)) -> Value {
    json!({"positive":positive,"negative":negative})
}

fn main() {
    let classify: OutcomeClassifier = Arc::new(Outcome::parse);
    let parse: Vec<_> = [
        "positive",
        "negative",
        " NEGATIVE\t",
        "\u{85}PoSiTive\u{2007}",
        "\u{b}\u{2028}NEGATIVE\u{3000}",
        "\u{feff}positive",
        "negative\u{200b}",
        "positive\0",
        "poſitive",
        "negatİve",
        "pos itive",
        "",
        "+1",
        "failure",
        "constructor",
        "支持",
    ]
    .into_iter()
    .map(|input| json!({"input":input,"expected":classify(input).map(Outcome::as_str)}))
    .collect();
    let rows: &[(&str, &str, &[&str], &str, Option<&str>)] = &[
        (
            "text only",
            "Після релізу платежі лежали дві години",
            &["outage", "failure"],
            "fact",
            None,
        ),
        (
            "keywords",
            "SUCCESS, OK",
            &["positive", "supports"],
            "positive",
            None,
        ),
        ("support", "失败", &["consequence-support"], "fact", None),
        ("refute", "成功", &["consequence-refute"], "fact", None),
        (
            "metadata positive",
            "",
            &[],
            "",
            Some("\u{85}PosITive\u{a0}"),
        ),
        ("metadata negative", "", &[], "", Some("Negative")),
        ("metadata invalid", "", &[], "", Some("no")),
        ("contradiction", "", &[], "contradiction", None),
        (
            "no folding",
            "",
            &["Consequence-support", "consequence-refute "],
            "Contradiction",
            Some("\u{feff}negative"),
        ),
        (
            "duplicates",
            "",
            &[
                "consequence-support",
                "consequence-support",
                "consequence-refute",
                "consequence-refute",
            ],
            "fact",
            None,
        ),
        (
            "conflict",
            "",
            &["consequence-refute", "consequence-support"],
            "contradiction",
            Some("positive"),
        ),
        (
            "stacked",
            "",
            &["consequence-refute", "consequence-refute"],
            "contradiction",
            Some("negative"),
        ),
    ];
    let mut records = Vec::new();
    let mut cases = Vec::new();
    for &(name, text, tags, kind, metadata) in rows {
        let mut r = Record::new(text.to_owned(), Level::Domain);
        r.tags = tags.iter().map(|s| s.to_string()).collect();
        r.semantic_type = kind.to_owned();
        let mut input = json!({"tags":r.tags,"semanticType":r.semantic_type});
        if let Some(v) = metadata {
            r.metadata.insert(META_OUTCOME.into(), v.into());
            input["metadataOutcome"] = json!(v);
        }
        r.metadata.insert("Outcome".into(), "negative".into());
        cases.push(json!({"name":name,"text":r.content,"input":input,"expected":weights(outcome::record_signals(&r))}));
        records.push(r);
    }
    let batches: Vec<_> = [
        vec![],
        vec![0, 1],
        vec![2, 3],
        vec![10, 11, 10],
        (0..records.len()).collect(),
    ]
    .into_iter()
    .map(|ids: Vec<usize>| {
        let total = outcome::signal_counts(ids.iter().map(|i| &records[*i]));
        json!({"input":ids,"expected":weights(total)})
    })
    .collect();
    let fixture = json!({
        "schemaVersion":1,
        "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
        "sourceAnchor":"src/outcome.rs:L19-L82",
        "metadataKey":META_OUTCOME,
        "cases":cases,"parse":parse,"batches":batches
    });
    println!("{}", serde_json::to_string_pretty(&fixture).unwrap());
}
