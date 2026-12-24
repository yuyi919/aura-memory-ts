// Invoke the upstream tracker directly. Serialize the f32 bits on every edge.
// Rust uses randomly ordered sets. Never pick the first sample of an asymmetric
// pair. Require both attainable outputs for both activation orders.
use aura::{graph::SessionTracker, Level, Record};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap};

type Edge<'a> = (&'a str, &'a str, f32, Option<&'a str>);
type Page<'a> = (&'a str, &'a [&'a str]);
type Rows = HashMap<String, Record>;

pub mod sessions;
use sessions::{counts, snapshot};

fn sample(
    name: &str,
    records: &[(&str, &str)],
    edges: &[Edge],
    pages: &[Page],
    rounds: u32,
    order: Option<usize>,
) -> Value {
    let mut initial = Rows::new();
    for &(namespace, id) in records {
        initial.insert(
            id.to_owned(),
            Record {
                id: id.to_owned(),
                namespace: namespace.to_owned(),
                ..Record::new(id.to_owned(), Level::Working)
            },
        );
    }
    for &(from, to, weight, kind) in edges {
        let row = initial.get_mut(from).unwrap();
        row.connections.insert(to.to_owned(), weight);
        if let Some(label) = kind {
            row.connection_types.insert(to.to_owned(), label.to_owned());
        }
    }
    let execute = || {
        let mut tracker = SessionTracker::new();
        let mut rows = initial.clone();
        let mut history = Vec::new();
        for _ in 0..rounds {
            for &(namespace, ids) in pages {
                for &id in ids {
                    if let Some(r) = initial.get(id) {
                        assert_eq!(r.namespace, namespace);
                    }
                }
                tracker.track_activation(
                    "visit",
                    &ids.iter().map(|id| id.to_string()).collect::<Vec<_>>(),
                );
            }
            let stats = tracker.end_session("visit", &mut rows);
            let again = tracker.end_session("visit", &mut rows);
            assert!(again.is_empty());
            history
                .push(json!({"stats":counts(stats),"again":counts(again),"rows":snapshot(&rows)}));
        }
        (history, rows)
    };
    let expected = if let Some(index) = order {
        let mut outcomes = BTreeMap::new();
        for _ in 0..256 {
            let (history, rows) = execute();
            outcomes.insert(rows["a"].connections["b"].to_bits(), history);
            if outcomes.len() == 2 {
                break;
            }
        }
        assert_eq!(outcomes.len(), 2);
        // A->B starts lower than B->A. Use the first activated endpoint as the
        // deterministic tie-breaker in the TS replay of these observed outcomes.
        outcomes.into_values().nth(index).unwrap()
    } else {
        execute().0
    };
    json!({
        "name":name,
        "input":{
            "session":"visit","rounds":rounds,
            "records":records.iter().map(|&(namespace,id)| json!({"namespace":namespace,"id":id})).collect::<Vec<_>>(),
            "edges":edges.iter().map(|&(from,to,weight,kind)| json!({"from":from,"to":to,"bits":weight.to_bits(),"kind":kind})).collect::<Vec<_>>(),
            "pages":pages.iter().map(|&(namespace,ids)|json!({"namespace":namespace,"ids":ids})).collect::<Vec<_>>(),
        },
        "expected":expected,
    })
}

fn main() {
    let pair = &[("lab", "a"), ("lab", "b")];
    let both = &[("lab", &["a", "b"][..])];
    let asymmetric = &[("a", "b", 0.2, Some("causal")), ("b", "a", 0.8, None)];
    let prior = (0..50).map(|i| format!("prior-{i}")).collect::<Vec<_>>();
    let full = prior
        .iter()
        .map(|id| ("a", id.as_str(), 0.5, Some("associative")))
        .collect::<Vec<_>>();
    let mut cases = vec![
        sample("absent", pair, &[], &[], 1, None),
        sample("empty", pair, &[], &[("lab", &[])], 1, None),
        sample(
            "duplicate",
            pair,
            &[],
            &[("lab", &["a", "a"]), ("lab", &["a"])],
            1,
            None,
        ),
        sample(
            "missing-and-foreign",
            &[("lab", "a"), ("lab", "b"), ("home", "c"), ("home", "d")],
            &[],
            &[
                ("lab", &["a", "gone"]),
                ("home", &["c", "d"]),
                ("lab", &["b", "gone", "b"]),
            ],
            1,
            None,
        ),
        sample(
            "three-pages",
            &[("lab", "a"), ("lab", "b"), ("lab", "c")],
            &[],
            &[("lab", &["a", "b"]), ("lab", &["b", "c"]), ("lab", &[])],
            3,
            None,
        ),
        sample(
            "typed-pair",
            pair,
            &[
                ("a", "b", 0.125, Some("family.child")),
                ("b", "a", 0.125, Some("associative")),
            ],
            both,
            2,
            None,
        ),
        sample(
            "one-type-only",
            pair,
            &[("a", "b", 0.75, Some("causal")), ("b", "a", 0.75, None)],
            both,
            2,
            None,
        ),
        sample("asymmetric-a-first", pair, asymmetric, both, 1, Some(0)),
        sample(
            "asymmetric-b-first",
            pair,
            asymmetric,
            &[("lab", &["b", "a"])],
            1,
            Some(1),
        ),
        sample("session-exceeds-auto-limit", pair, &full, both, 1, None),
    ];
    for bits in [
        0u32, 1, 0x00800000, 0x3dcccccd, 0x3effffff, 0x3f000000, 0x3f7fffff, 0x3f800000,
    ] {
        let w = f32::from_bits(bits);
        cases.push(sample(
            &format!("f32-{bits:08x}"),
            pair,
            &[("a", "b", w, None), ("b", "a", w, None)],
            both,
            3,
            None,
        ));
    }
    println!(
        "{}",
        json!({
            "schemaVersion":1,
            "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/graph.rs:L14-L159",
            "cases":cases,
        })
    );
}
