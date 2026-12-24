// Call graph::auto_connect directly, including pre-populated edges and partial
// indexes that cannot be constructed through a normal public write.
use aura::{graph::auto_connect, Level, Record};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};

const NEW: &str = "new";

fn row(id: &str) -> Record {
    Record {
        id: id.into(),
        namespace: if id == "foreign" { "archive" } else { "lab" }.into(),
        ..Record::new(id.into(), Level::Working)
    }
}

fn snapshot(r: &Record) -> Value {
    let mut links: Vec<_> = r.connections.iter().collect();
    links.sort_by_key(|(key, _)| *key);
    let connections: Vec<_> = links
        .into_iter()
        .map(|(id, weight)| {
            json!({
                "id":id,"bits":weight.to_bits(),"kind":r.connection_types.get(id)
            })
        })
        .collect();
    assert!(r
        .connection_types
        .keys()
        .all(|id| r.connections.contains_key(id)));
    json!({"id":r.id,"namespace":r.namespace,"connections":connections})
}

#[derive(Default)]
struct Case<'a> {
    tags: &'a [&'a str],
    index: &'a [(&'a str, &'a [&'a str])],
    total: usize,
    edges: &'a [(&'a str, &'a str, f32, &'a str)],
    fill: Option<(&'a str, u32)>,
    at_limit: Option<&'a str>,
}

fn sample(name: &str, case: Case) -> Value {
    let mut new = row(NEW);
    new.tags = case.tags.iter().map(|tag| tag.to_string()).collect();
    let mut records = HashMap::new();
    let mut index = HashMap::new();
    let mut postings = Vec::new();
    for &(tag, ids) in case.index {
        let mut set = HashSet::new();
        let mut entries = Vec::new();
        for &id in ids {
            if !set.insert(id.to_owned()) {
                continue;
            }
            let record = row(id);
            entries.push(json!({"namespace":record.namespace,"id":id}));
            if id != NEW && id != "missing" {
                records.insert(id.to_owned(), record);
            }
        }
        assert!(index.insert(tag.to_string(), set).is_none());
        postings.push(json!({"tag":tag,"entries":entries}));
    }
    for &(from, to, weight, label) in case.edges {
        let source = if from == NEW {
            &mut new
        } else {
            records.get_mut(from).unwrap()
        };
        source.add_typed_connection(to, weight, label);
    }
    if let Some((id, n)) = case.fill {
        let source = if id == NEW {
            &mut new
        } else {
            records.get_mut(id).unwrap()
        };
        for i in 0..n {
            source.add_typed_connection(&format!("previous-{i:02}"), 0.5, "causal");
        }
    }
    let mut ids: Vec<_> = records.keys().cloned().collect();
    ids.sort();
    // Padding records have no tags or edges. Their only input is the denominator.
    for i in records.len()..case.total {
        let id = format!("padding-{i}");
        records.insert(id.clone(), row(&id));
    }
    let existing = |rows: &HashMap<String, Record>| {
        ids.iter().map(|id| snapshot(&rows[id])).collect::<Vec<_>>()
    };
    let input = json!({"incoming":snapshot(&new),"tags":new.tags,"index":postings,
        "existing":existing(&records),"total":u32::try_from(records.len()).unwrap()});
    let run = || {
        let mut fresh = new.clone();
        let mut others = records.clone();
        let count = auto_connect(&mut fresh, &index, &mut others);
        let value = json!({"connected":u32::try_from(count).unwrap(),"incoming":snapshot(&fresh),
                         "existing":existing(&others)});
        (value, fresh)
    };
    let expected = if let Some(target) = case.at_limit {
        // Two candidates compete for one free slot. Observe both Rust outcomes,
        // and replay both by varying the TS posting order. Never rewrite an edge.
        let mut outcomes = HashMap::new();
        for _ in 0..256 {
            let (result, updated) = run();
            let winner = match (
                updated.connections.contains_key("a"),
                updated.connections.contains_key("b"),
            ) {
                (true, false) => "a",
                (false, true) => "b",
                _ => panic!("one slot must be filled"),
            };
            outcomes.insert(winner, result);
            if outcomes.len() == 2 {
                break;
            }
        }
        assert_eq!(outcomes.len(), 2);
        outcomes.remove(target).unwrap()
    } else {
        run().0
    };
    json!({"name":name,"input":input,"expected":expected})
}

fn main() {
    let pair = &[("topic", &["a", NEW][..])];
    let basic = || Case {
        tags: &["topic"],
        index: pair,
        ..Default::default()
    };
    let mut cases = vec![
        sample(
            "empty",
            Case {
                tags: &[],
                ..basic()
            },
        ),
        sample(
            "absent-posting",
            Case {
                tags: &["other"],
                ..basic()
            },
        ),
        sample(
            "self",
            Case {
                index: &[("topic", &[NEW])],
                ..basic()
            },
        ),
        sample(
            "foreign-only",
            Case {
                index: &[("topic", &["foreign", NEW])],
                ..basic()
            },
        ),
        sample(
            "dangling",
            Case {
                index: &[("topic", &["missing", "a", "foreign"])],
                ..basic()
            },
        ),
        sample(
            "raw-tags",
            Case {
                tags: &["", "Topic", "π", "́"],
                index: &[
                    ("", &["a"]),
                    ("topic", &["b"]),
                    ("π", &["c"]),
                    ("́", &["a", "foreign"]),
                ],
                ..Default::default()
            },
        ),
        sample(
            "overwrites-existing",
            Case {
                edges: &[(NEW, "a", 1.0, "causal"), ("a", NEW, 0.95, "family.child")],
                ..basic()
            },
        ),
        sample(
            "full-incoming",
            Case {
                fill: Some((NEW, 50)),
                ..basic()
            },
        ),
        sample(
            "full-reverse",
            Case {
                fill: Some(("a", 50)),
                ..basic()
            },
        ),
        sample(
            "full-reverse-untouched",
            Case {
                edges: &[("a", NEW, 0.95, "family.child")],
                fill: Some(("a", 49)),
                ..basic()
            },
        ),
        sample(
            "last-slot-a",
            Case {
                index: &[("topic", &["a", "b", NEW])],
                fill: Some((NEW, 49)),
                at_limit: Some("a"),
                ..basic()
            },
        ),
        sample(
            "last-slot-b",
            Case {
                index: &[("topic", &["b", "a", NEW])],
                fill: Some((NEW, 49)),
                at_limit: Some("b"),
                ..basic()
            },
        ),
    ];
    let many = &["a", "b", "c", "d", "e", "f", "g", "h", "i", "foreign", NEW];
    for (total, count) in [
        (19, 11),
        (20, 9),
        (20, 10),
        (20, 11),
        (21, 10),
        (21, 11),
        (22, 11),
    ] {
        cases.push(sample(
            &format!("total-{total}-members-{count}"),
            Case {
                total,
                index: &[("topic", &many[..count])],
                ..basic()
            },
        ));
    }
    for n in [1, 2, 3, 4, 5, 50] {
        cases.push(sample(
            &format!("occurrences-{n}"),
            Case {
                tags: &vec!["topic"; n],
                ..basic()
            },
        ));
    }
    println!(
        "{}",
        json!({
            "schemaVersion":1,
            "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/graph.rs:L161-L226","cases":cases,
        })
    );
}
