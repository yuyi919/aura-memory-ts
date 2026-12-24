use aura::canonical::{strip_diacritics, CanonicalProjector};
use serde_json::{json, Value};
use std::sync::atomic::{AtomicU64, Ordering};

fn stats(projector: &CanonicalProjector) -> [String; 2] {
    let (hits, misses) = projector.stats();
    [hits.to_string(), misses.to_string()]
}

fn sample(
    name: &str,
    groups: &[Vec<&str>],
    pairs: &[(&str, &str)],
    merge: &[(&str, &str)],
    insert: &[(&str, &str)],
    tokens: &[&str],
    texts: &[&str],
) -> Value {
    let mut projector = if !groups.is_empty() {
        assert!(pairs.is_empty());
        CanonicalProjector::from_groups(groups)
    } else if !pairs.is_empty() {
        CanonicalProjector::from_pairs(pairs)
    } else {
        CanonicalProjector::empty()
    };
    projector.merge(&CanonicalProjector::from_pairs(merge));
    for (from, to) in insert {
        projector.insert(from, to);
    }
    let lookups: Vec<_> = tokens.iter().map(|t| projector.project_token(t)).collect();
    let after_tokens = stats(&projector);
    let projections: Vec<_> = texts
        .iter()
        .map(|text| {
            let result = projector.project(text);
            json!({"text":result,"stats":stats(&projector)})
        })
        .collect();
    json!({
        "name":name,
        "input":{"groups":groups,"pairs":pairs,"merge":merge,"insert":insert,"tokens":tokens,"texts":texts},
        "expected":{"size":projector.len(),"empty":projector.is_empty(),"lookups":lookups,
          "afterTokens":after_tokens,"projections":projections}
    })
}

fn main() {
    let cases = [
        sample(
            "empty-preserves-input",
            &[],
            &[],
            &[],
            &[],
            &["HI", ""],
            &["", "  HI\u{85}\tTHERE  "],
        ),
        sample(
            "skip-short-and-identity",
            &[vec![], vec!["One"], vec!["X", "x"]],
            &[],
            &[],
            &[],
            &["x"],
            &["  X \t Y "],
        ),
        sample(
            "last-group-wins-without-chaining",
            &[
                vec!["Cat", "CAT", "KiTtEn", "Kitty"],
                vec!["Lion", "kitten"],
                vec!["Kitten", "cub", "KITTEN"],
            ],
            &[],
            &[],
            &[],
            &["cat", "kitten", "KITTY", "CUB"],
            &["Cat  KITTEN Kitty CUB", "CUB cub Cat!"],
        ),
        sample(
            "explicit-identity-and-empty-values",
            &[],
            &[
                ("X", "Wrong"),
                ("x", "X"),
                ("Y", ""),
                ("", "Empty"),
                ("Z", "Two Words"),
            ],
            &[],
            &[],
            &["X", "Y", "", "Z", "missing"],
            &["X Y Z Y", " Y ", "", " \u{3000} "],
        ),
        sample(
            "merge-preserves-keys-insert-overwrites",
            &[],
            &[("A", "first"), ("B", "second")],
            &[("a", "ignored"), ("C", "added"), ("B", "ignored")],
            &[("b", "FINAL"), ("D", "New")],
            &["A", "B", "c", "d"],
            &["a B C D", "C C unknown"],
        ),
        sample(
            "lookup-only-folding",
            &[],
            &[("CAFÉ", "inaccessible"), ("resume", "RÉSUMÉ"), ("A", "Æ")],
            &[("ÜBER", "also-inaccessible")],
            &[("NAÏVE", "unreachable")],
            &[
                "café", "CAFE", "résumé", "resume", "Æ", "ÜBER", "NAIVE", "naïve",
            ],
            &[
                "Café CAFE RÉSUMÉ resume Æ Über NAÏVE",
                "re\u{301}sume\u{301} ß Ÿ",
            ],
        ),
        sample(
            "whitespace-punctuation-and-unicode",
            &[],
            &[],
            &[],
            &[
                ("КІТ", "Cat"),
                ("ΟΣ", "End"),
                ("AΣ\u{301}B", "Middle"),
                ("İ", "I"),
                ("猫", "CAT"),
                ("ERR_1", "Code"),
            ],
            &["Кіт", "ος", "οσ", "AΣ\u{301}B", "i\u{307}", "ERR_1", "猫!"],
            &[
                "\tКІТ\u{85}ΟΣ\nAΣ\u{301}B\u{3000}İ\u{a0}猫 ERR_1  ",
                "\u{feff}КІТ 猫! ERR_1, 猫",
                "",
            ],
        ),
    ];
    let marks =
        "ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖ×ØÙÚÛÜÝÞßàáâãäåæçèéêëìíîïðñòóôõö÷øùúûüýþÿ Ÿ œ Ā A\u{301} КІТ 猫 🌌";
    // The projector starts at zero. Probe the exact fetch_add primitive at large counts separately.
    let counters = [(1_u64 << 53) - 1, 1_u64 << 53, u64::MAX - 1, u64::MAX].map(|start| {
        let count = AtomicU64::new(start);
        count.fetch_add(1, Ordering::Relaxed);
        json!({"input":start.to_string(),"expected":count.load(Ordering::Relaxed).to_string()})
    });
    let result = json!({
        "schemaVersion":1,
        "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
        "sourceAnchor":"src/canonical.rs:L27-L220",
        "cases":cases,
        "stripDiacritics":{"input":marks,"expected":strip_diacritics(marks)},
        "counters":counters
    });
    println!("{}", serde_json::to_string_pretty(&result).unwrap());
}
