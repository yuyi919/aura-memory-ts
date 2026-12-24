use aura::{lexical::LexicalIndex, Level, Record};
use serde_json::{json, Value};
use std::collections::HashMap;

fn case(name: &str, query: &str, limit: usize, rows: &[(&str, &str, &str)]) -> Value {
    let mut records = HashMap::new();
    let mut input = Vec::new();
    for &(namespace, id, content) in rows {
        let record = Record {
            id: id.into(),
            namespace: namespace.into(),
            created_at: 0.0,
            last_activated: 0.0,
            ..Record::new(content.into(), Level::Working)
        };
        records.insert(record.id.clone(), record);
        input.push(json!({"id": id, "namespace": namespace, "content": content}));
    }
    let hits = LexicalIndex::from_records(&records).search(query, limit, &records, &["lab"]);
    let expected: Vec<_> = hits
        .into_iter()
        .map(|(id, score)| json!({"id": id, "score": score}))
        .collect();
    json!({
        "name": name,
        "input": {"records": input, "request": {"namespace":"lab", "query":query, "at":0, "limit":limit}},
        "expected": expected
    })
}

fn main() {
    // Optional diagnostic sweep of the f32 expression at lexical.rs:194-196.
    if std::env::args().nth(1).as_deref() == Some("--idf") {
        for count in 1..=1024 {
            for frequency in 1..=count {
                let n = count as f32;
                let df = frequency as f32;
                let input = 1.0 + (n - df + 0.5) / (df + 0.5);
                println!("{} {}", input.to_bits(), input.ln().to_bits());
            }
        }
        return;
    }
    let ties = [
        ("lab", "a", "lake amber"),
        ("lab", "b", "lake blue"),
        ("lab", "c", "lake green"),
        ("lab", "d", "lake 🌌星光"),
    ];
    let ids: Vec<_> = (0..17).map(|n| format!("r{n}")).collect();
    let repeated: Vec<_> = ids.iter().map(|id| ("lab", id.as_str(), "x")).collect();
    let mut cases = vec![
        case("IDF at document frequency 17", "x", 1, &repeated),
        case("content tie before id", "lake", 4, &ties),
        case("truncate after tie", "lake", 1, &ties),
        case(
            "UTF-8 ID fallback",
            "lake",
            2,
            &[("lab", "\u{10000}", "lake"), ("lab", "\u{e000}", "lake")],
        ),
        case(
            "case and identifier",
            "ERR_AUTH_431  err_auth_431",
            10,
            &[
                ("lab", "e", "deployment failed with err_auth_431"),
                ("lab", "n", "deployment 431"),
                ("lab", "p", "🌌 !!!"),
                ("private", "x", "ERR_AUTH_431"),
            ],
        ),
        case(
            "Unicode and full lowercase",
            "İ ΟΣ Ⅷ 观测台",
            10,
            &[
                ("lab", "a", "İ ος"),
                ("lab", "b", "ΟΣ ⅷ"),
                ("lab", "c", "观测台,观测台"),
                ("lab", "d", "观测台前"),
            ],
        ),
        case(
            "sorted distinct terms and repeated words",
            "gamma BETA beta alpha delta",
            3,
            &[
                ("lab", "d1", "gamma beta alpha alpha delta"),
                ("lab", "d2", "alpha alpha beta"),
                ("lab", "d3", "beta beta beta alpha"),
                ("lab", "d4", "gamma delta"),
            ],
        ),
        case(
            "UTF-8 query term summation",
            "\u{10000} ｚ a",
            2,
            &[("lab", "a", "a a ｚ \u{10000}"), ("lab", "b", "\u{10000}")],
        ),
        case(
            "Unicode 18 boundaries",
            "\u{558} \u{3d000}",
            3,
            &[
                ("lab", "mark", "\u{558}"),
                ("lab", "astral", "\u{3d000}"),
                ("lab", "whole", "a\u{558}"),
            ],
        ),
        case(
            "Unicode 18 lowercase and contextual sigma",
            "\u{a7dd}Σ A\u{558}Σ AΣ\u{558}A \u{1df40}",
            6,
            &[
                ("lab", "new", "\u{277}ς"),
                ("lab", "ignore-before", "a\u{558}ς"),
                ("lab", "ignore-after", "aσ\u{558}a"),
                ("lab", "mapped", "\u{1df41}"),
                ("lab", "other", "aσ\u{558}"),
            ],
        ),
        case("no tokens", "!!!", 1, &ties),
        case("empty index", "lake", 1, &[]),
        case(
            "no scoped documents",
            "lake",
            1,
            &[("private", "p", "lake")],
        ),
        case("only punctuation", "lake", 1, &[("lab", "p", "!!!")]),
        case("no posting", "river", 1, &ties),
    ];
    cases.push(case(
        "no compatibility normalization",
        "Café",
        3,
        &[
            ("lab", "decomposed", "Cafe\u{301}"),
            ("lab", "composed", "CAFÉ"),
            ("lab", "fullwidth", "ＣＡＦÉ"),
        ],
    ));
    let keys: Vec<_> = [
        0, 1, 2, 3, 4, 8, 9, 16, 17, 32, 33, 64, 65, 96, 97, 128, 129, 239, 240, 241, 256, 1024,
        1025, 2049,
    ]
    .into_iter()
    .map(|len| {
        let text: String = ('!'..='~').cycle().take(len).collect();
        json!({"length":len, "key":Record::tie_key(&text).to_string()})
    })
    .collect();
    let fixture = json!({
        "schemaVersion": 1,
        "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
        "sourceAnchor": "src/lexical.rs:L10-L244",
        "tieAnchor": "src/record.rs:L255-L260",
        "tieKeys": keys,
        "cases": cases,
    });
    println!("{}", serde_json::to_string_pretty(&fixture).unwrap());
}
