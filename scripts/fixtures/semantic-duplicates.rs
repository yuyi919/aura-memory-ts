// Original insertion and per-word quota, including repeated and self edges.
use aura::semantic::SynonymExpander;
use serde_json::{json, Value};

fn sample(
    name: &str,
    defaults: bool,
    groups: &[&[&str]],
    pairs: &[(&str, &str)],
    word: &str,
    limit: usize,
) -> Value {
    let mut lexicon = if defaults {
        SynonymExpander::new()
    } else {
        SynonymExpander::empty()
    };
    for group in groups {
        lexicon.add_group(group);
    }
    for (left, right) in pairs {
        lexicon.add_pair(left, right);
    }
    json!({"issue":"UP-033","name":name,
        "input":{"defaults":defaults,"groups":groups,"pairs":pairs,"word":word,"limit":limit},
        "expected":{"synonyms":lexicon.get_synonyms(word),"expanded":lexicon.expand_text(word,limit)}})
}

fn main() {
    let cases = [
        sample(
            "default-repeated",
            true,
            &[],
            &[("car", "AUTO"), ("car", "coach")],
            "Car",
            4,
        ),
        sample(
            "case-alias",
            false,
            &[&["Dog", "dog", "hound"]],
            &[],
            "DOG",
            1,
        ),
        sample(
            "repeated-peer",
            false,
            &[&["alpha", "beta", "beta", "gamma"]],
            &[],
            "alpha",
            2,
        ),
        sample(
            "overlap",
            false,
            &[&["alpha", "beta"], &["alpha", "beta", "gamma"]],
            &[],
            "alpha",
            2,
        ),
        sample("self-pair", false, &[], &[("A", "a"), ("a", "b")], "A", 1),
        sample(
            "reverse-pair",
            false,
            &[],
            &[("a", "b"), ("B", "A"), ("a", "c")],
            "a",
            2,
        ),
    ];
    println!(
        "{}",
        serde_json::to_string_pretty(&json!({
          "schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
          "sourceAnchor":"src/semantic/synonym.rs:L156-L213","cases":cases
        }))
        .unwrap()
    );
}
