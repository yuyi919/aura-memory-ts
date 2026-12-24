use aura::{ngram::NGramIndex, synonym::SynonymRing};
use serde_json::{json, Value};

#[derive(Clone, Copy)]
enum Step {
    Add(&'static str, &'static str),
    Remove(&'static str),
}

enum Cut {
    Fixed(f32),
    Equal,
    Above,
}

fn endpoints((left, right): (&str, &str)) -> Value {
    json!({"left":left,"right":right})
}

// Canonicalize only the orientation and iteration order of Rust's unordered pairs.
fn pairs(index: &NGramIndex, threshold: f32) -> Vec<Value> {
    let mut rows = index.find_similar_pairs(threshold);
    for (left, right, _) in &mut rows {
        assert_ne!(left, right);
        if left > right {
            std::mem::swap(left, right);
        }
    }
    rows.sort_by(|a, b| (&a.0, &a.1).cmp(&(&b.0, &b.1)));
    for row in rows.windows(2) {
        assert_ne!((&row[0].0, &row[0].1), (&row[1].0, &row[1].1));
    }
    rows.into_iter()
        .map(|(left, right, score)| json!({"left":left,"right":right,"score":score}))
        .collect()
}

// A multi-neighbor HashSet can produce two different expansions for the same word.
// Require BOTH orders from the original Rust rings, then use the instance corresponding
// to the input order for the TS replay. Never rewrite the expanded string or its signature.
fn build_ring(synonyms: &[(&str, &str)]) -> SynonymRing {
    let create = || {
        let mut ring = SynonymRing::new();
        for (left, right) in synonyms {
            ring.add_pair(left, right);
        }
        ring
    };
    if let [("fast", first), ("fast", second)] = synonyms {
        let forward = format!("fast train {first} {second}");
        let reverse = format!("fast train {second} {first}");
        assert_ne!(forward, reverse);
        let mut observed = std::collections::HashMap::new();
        for _ in 0..256 {
            let ring = create();
            let expansion = ring.expand("fast train");
            assert!(expansion == forward || expansion == reverse);
            observed.insert(expansion, ring);
            if observed.len() == 2 {
                return observed.remove(&forward).unwrap();
            }
        }
        panic!("expected both expansion orders");
    }
    create()
}

fn sample(
    name: &str,
    synonyms: &[(&str, &str)],
    steps: &[Step],
    probe: (&str, &str),
    cut: Cut,
    query: &str,
    limit: u32,
) -> Value {
    let ring = (!synonyms.is_empty()).then(|| build_ring(synonyms));
    let expanded = ring
        .as_ref()
        .map(|r| r.expand(query))
        .unwrap_or_else(|| query.to_owned());
    let mut index = NGramIndex::new(None, ring);
    let mut operations = vec![];
    let mut trace = vec![];
    for &step in steps {
        let id = match step {
            Step::Add(id, text) => {
                assert!(!index.contains(id));
                index.add(id, text);
                operations.push(json!({"op":"add","id":id,"text":text}));
                id
            }
            Step::Remove(id) => {
                index.remove(id);
                operations.push(json!({"op":"remove","id":id}));
                id
            }
        };
        trace.push(json!({"len":u32::try_from(index.len()).unwrap(),
            "isEmpty":index.is_empty(),"contains":index.contains(id)}));
    }
    let similarity = index.jaccard(probe.0, probe.1);
    let threshold = match cut {
        Cut::Fixed(value) => value,
        Cut::Equal => similarity,
        Cut::Above => {
            assert!(similarity > 0.0 && similarity < 1.0);
            similarity.next_up()
        }
    };
    assert!((0.0..=1.0).contains(&threshold));
    let hits: Vec<_> = index
        .query(query, usize::try_from(limit).unwrap())
        .into_iter()
        .map(|(score, id)| json!({"id":id,"score":score}))
        .collect();
    let synonyms: Vec<_> = synonyms.iter().copied().map(endpoints).collect();
    json!({
        "name":name,
        "input":{"steps":operations,"probe":endpoints(probe),"synonyms":synonyms,
            "threshold":threshold,"query":query,"limit":limit},
        "expected":{"expanded":expanded,"trace":trace,"similarity":similarity,"hits":hits,"pairs":pairs(&index, threshold)}
    })
}

fn main() {
    use Cut::*;
    use Step::*;
    let notes = [
        Add(
            "draft",
            "Check the seals before launching the weather balloon.",
        ),
        Add(
            "final",
            "Check the seals before launching the research balloon.",
        ),
        Add(
            "plural",
            "Check the seals before launching the weather balloons.",
        ),
    ];
    let probe = ("draft", "final");
    let query = "check the seals before launching";
    let aliases = [("FAST", "Quick"), ("café", "COFFEE")];
    let trains = [
        Add("a", "fast train"),
        Add("z", "fast train quick"),
        Add("b", "Quick train"),
        Add("c", "quick café"),
        Add("d", "quick café fast coffee"),
    ];
    let neighbors = [
        Add("a", "fast train"),
        Add("z", "fast train quick rapid"),
        Add("c", "fast train rapid quick"),
        Add("b", "Quick train"),
    ];
    let cases = [
        sample(
            "two-neighbors-quick-first",
            &[("fast", "quick"), ("fast", "rapid")],
            &neighbors,
            ("a", "z"),
            Fixed(1.0),
            "fast train",
            4,
        ),
        sample(
            "two-neighbors-rapid-first",
            &[("fast", "rapid"), ("fast", "quick")],
            &neighbors,
            ("a", "z"),
            Fixed(1.0),
            "fast train",
            4,
        ),
        sample(
            "empty",
            &[],
            &[Remove("missing")],
            ("missing", "other"),
            Fixed(0.0),
            "a",
            3,
        ),
        sample(
            "unindexed-punctuation",
            &[],
            &[Add("skip", "🌌!_"), Add("ok", "你"), Remove("skip")],
            ("ok", "skip"),
            Fixed(0.0),
            "🌌!",
            2,
        ),
        sample(
            "zero-includes-disjoint",
            &[],
            &[
                Add("y", "É"),
                Add("x", "é"),
                Add("ab", "AB"),
                Add("a", "a"),
                Add("skip", "?!"),
            ],
            ("a", "ab"),
            Fixed(0.0),
            "É",
            3,
        ),
        sample("equal-score", &[], &notes, probe, Equal, query, 3),
        sample("one-f32-above", &[], &notes, probe, Above, query, 3),
        sample(
            "reverse-rebuild",
            &[],
            &[notes[2], notes[1], notes[0]],
            probe,
            Equal,
            query,
            3,
        ),
        sample(
            "unicode-and-utf8-ties",
            &[],
            &[
                Add("\u{10000}", "你好🌌AΣ\u{301}B A.Σ"),
                Add("\u{e000}", "你好🌌AΣ\u{301}B A.Σ"),
                Add("词", "你好 aσ b a ς"),
                Add("旧", "你好 aς b a σ"),
            ],
            ("词", "旧"),
            Fixed(1.0),
            "你好 AΣ\u{301}B A.Σ",
            4,
        ),
        sample(
            "remove-and-readd",
            &[],
            &[
                Add("old", "yellow tulips"),
                Add("change", "yellow tulips"),
                Remove("change"),
                Remove("change"),
                Add("new", "蓝色鸢尾花"),
                Add("change", "蓝色鸢尾花"),
            ],
            ("change", "new"),
            Fixed(0.0),
            "yellow tulips",
            3,
        ),
        sample(
            "remove-last",
            &[],
            &[Add("solo", "one"), Remove("solo")],
            ("solo", "solo"),
            Fixed(0.0),
            "one",
            2,
        ),
        // The first two expand to identical bytes. The raw content tie key puts z before a.
        sample(
            "original-tie-key",
            &aliases,
            &trains,
            ("a", "z"),
            Fixed(1.0),
            "FAST train",
            5,
        ),
        sample(
            "reverse-synonyms",
            &aliases,
            &trains,
            ("b", "c"),
            Fixed(0.25),
            "QUICK café",
            4,
        ),
    ];
    let result = json!({
        "schemaVersion":1,
        "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
        "sourceAnchor":"src/ngram.rs:L10-L251",
        "cases":cases
    });
    println!("{}", serde_json::to_string_pretty(&result).unwrap());
}
