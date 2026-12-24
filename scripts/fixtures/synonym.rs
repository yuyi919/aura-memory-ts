use aura::synonym::SynonymRing;
use serde_json::{json, Value};
use std::collections::BTreeSet;

fn sample(
    name: &str,
    groups: &[Vec<&str>],
    pairs: &[(&str, &str)],
    tokens: &[&str],
    texts: &[&str],
    order: &[&str],
) -> Value {
    // Observe both possible orders of BIG's neighbors on real Rust rings. Never sort expand().
    for _ in 0..256 {
        let mut ring = SynonymRing::new();
        for group in groups {
            ring.add_group(group);
        }
        for (a, b) in pairs {
            ring.add_pair(a, b);
        }
        let observed: Vec<_> = if order.is_empty() {
            vec![]
        } else {
            ring.get("BIG")
                .unwrap()
                .iter()
                .map(String::as_str)
                .collect()
        };
        if observed != order {
            continue;
        }
        // Only serialize unordered memberships canonically. Keep observed order and expanded bytes.
        let lookups: Vec<_> = tokens
            .iter()
            .map(|word| {
                let members = ring
                    .get(word)
                    .map(|set| set.iter().collect::<BTreeSet<_>>());
                json!({"contains":ring.contains(word),"members":members})
            })
            .collect();
        let expanded: Vec<_> = texts.iter().map(|text| ring.expand(text)).collect();
        return json!({
            "name":name,
            "input":{"groups":groups,"pairs":pairs,"tokens":tokens,"texts":texts,"iterationOrder":observed},
            "expected":{"size":ring.len(),"empty":ring.is_empty(),"lookups":lookups,"expanded":expanded}
        });
    }
    panic!("failed to observe required neighbor order for {name}");
}

fn main() {
    let cases = [
        sample(
            "empty-still-collapses-whitespace",
            &[vec![], vec!["Only"]],
            &[],
            &["Only", ""],
            &["", "\u{85}\t  ", "  Hi\u{85}THERE\u{feff}!\u{3000} "],
            &[],
        ),
        sample(
            "one-hop-preserves-duplicates",
            &[],
            &[("A", "B"), ("b", "C"), ("B", "a")],
            &["A", "B", "c", "D"],
            &["A", "c", "A a A", "A C", "B c", "b A C", "B A"],
            &[],
        ),
        sample(
            "append-in-original-word-order",
            &[],
            &[("FAST", "Quick"), ("Cat", "Kitten")],
            &["fast", "QUICK", "CAT", "kitten", "fast!"],
            &[
                "Fast\tCAT fast",
                "Cat FAST fast CAT",
                "FAST Quick",
                "cat!\u{85}FAST",
                "\u{feff}Fast Cat",
            ],
            &[],
        ),
        sample(
            "self-edges-and-empty-words",
            &[vec!["same", "SAME"], vec!["x", "X", "Y"]],
            &[("", "skip"), ("tag", "Two Words")],
            &["SAME", "x", "Y", "", "SKIP", "TWO WORDS"],
            &["Same", "X", "X y", "SKIP", "Tag TAG"],
            &[],
        ),
        sample(
            "lowercase-no-diacritic-fold",
            &[],
            &[
                ("CAFÉ", "Kaffee"),
                ("ΟΣ", "End"),
                ("İ", "Dotted"),
                ("КІТ", "猫"),
            ],
            &["cafe", "café", "Κ", "οσ", "ος", "i\u{307}", "кіт", "猫"],
            &["cafe CAFÉ ΟΣ İ Кіт", "猫 КІТ", "ΟΣ end İ DOTTED"],
            &[],
        ),
        sample(
            "large-first",
            &[vec!["BIG", "large", "huge"]],
            &[],
            &["big", "LARGE", "huge"],
            &["BIG", "Big BIG", "Big HUGE", "BIG large HUGE"],
            &["large", "huge"],
        ),
        sample(
            "huge-first",
            &[vec!["BIG", "large", "huge"]],
            &[],
            &["big", "LARGE", "huge"],
            &["BIG", "Big BIG", "Big HUGE", "BIG large HUGE"],
            &["huge", "large"],
        ),
    ];
    let result = json!({
        "schemaVersion":1,
        "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
        "sourceAnchor":"src/synonym.rs:L12-L116",
        "cases":cases
    });
    println!("{}", serde_json::to_string_pretty(&result).unwrap());
}
