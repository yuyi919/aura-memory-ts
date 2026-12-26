use aura::{consolidation::CONSOLIDATION_THRESHOLD, ngram::NGramIndex};
use serde_json::{json, Value};

fn indexed(texts: &[String]) -> NGramIndex {
    let mut index = NGramIndex::new(None, None);
    for (i, text) in texts.iter().enumerate() {
        index.add(&i.to_string(), text);
    }
    index
}

fn case(name: &str, texts: Vec<String>) -> Value {
    let index = indexed(&texts);
    let checked = index.find_similar_pairs(CONSOLIDATION_THRESHOLD).len();
    json!({"name":name,"input":texts,"expected":{"checked":checked,"indexed":index.len()}})
}

fn boundary(target: usize) -> Value {
    let mut index = NGramIndex::new(None, None);
    let a = "Pilot records 000000";
    index.add("a", a);
    for i in 1..10_000 {
        let b = format!("Pilot records {i:06}");
        index.add("b", &b);
        if (index.jaccard("a", "b") * 128.0) as usize == target {
            return case(&format!("matching-{target}"), vec![a.into(), b]);
        }
        index.remove("b");
    }
    panic!("missing boundary {target}")
}

fn main() {
    if std::env::args().nth(1).as_deref() == Some("--stress") {
        for n in [1024, 2048, 4096, 8192] {
            let texts: Vec<_> = (0..n).map(|i| format!("Pilot records {i:06}")).collect();
            let count = indexed(&texts)
                .find_similar_pairs(CONSOLIDATION_THRESHOLD)
                .len();
            println!("{n} {count}");
        }
        return;
    }
    let mut cases = vec![case("empty", vec![]), boundary(108), boundary(109)];
    for (name, values) in [
        ("unindexed", vec!["✦", "✦", "—", "_"]),
        ("tiny", vec!["a", "A", "ab", "AB", "a", "b", "B", "✦"]),
        (
            "normalized",
            vec![
                "Test flight",
                "test_flight",
                "Test-flight",
                "Test flight",
                "TEST FLIGHT",
            ],
        ),
        (
            "unicode",
            vec![
                "ΣΟΣ", "σος", "ΣΟσ", "İ", "i", "I", "é", "e\u{301}", "𐀀", "中文", "中文", "𐀀",
            ],
        ),
        (
            "numerals",
            vec!["rate 9.1", "rate 9.1", "rate -9.1", "rate 9.2", "rate +9.1"],
        ),
        (
            "repetitions",
            vec!["abc", "abc", "abc", "abcd", "abc", "xyz", "xyz", "xyz"],
        ),
    ] {
        cases.push(case(name, values.into_iter().map(String::from).collect()));
    }
    for width in [1, 2, 3, 7, 12, 20, 21, 31, 63, 97, 129, 193] {
        let texts = (0..width)
            .map(|i| format!("Pilot records {i:06}"))
            .collect();
        cases.push(case(&format!("template-{width}"), texts));
        let texts = (0..width)
            .map(|i| match i % 5 {
                0 => "★".into(),
                1 => "中文检索".into(),
                2 => format!("PILOT_records {:06}", i / 11),
                3 => format!("Pilot records {:06}", i / 11),
                _ => format!("x{:#x}名", i * 73893),
            })
            .collect();
        cases.push(case(&format!("mixed-{width}"), texts));
    }
    let observations: Vec<_> = [256, 512, 1024]
        .into_iter()
        .map(|n| {
            let value = "Repeated short";
            let index = indexed(&vec![value.to_string(); n]);
            let pairs = index.find_similar_pairs(CONSOLIDATION_THRESHOLD);
            assert!(pairs.iter().all(|(a, b, score)| a != b && *score == 1.0));
            json!({"issue":"UP-140","text":value,"records":n,"materialized":pairs.len()})
        })
        .collect();
    println!(
        "{}",
        json!({"schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f","sourceAnchor":"src/ngram.rs:L211-L238","threshold":CONSOLIDATION_THRESHOLD,"cases":cases,"observations":observations})
    );
}
