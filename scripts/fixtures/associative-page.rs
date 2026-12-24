// Use public writes and read back both directions after the last insertion.
// UUIDs are random. Each (namespace, id) pair is a stable alias for one UUID.
use aura::{trust::TrustConfig, Aura, Level};
use serde_json::{json, Value};
use std::collections::HashMap;

const AT: f64 = 7_000_000_000.0;
const MIN_STRENGTH: f32 = 0.0;
const RECENCY_BOOST_MAX: f32 = 0.0;

type Document<'a> = (&'a str, &'a str, &'a str, &'a [&'a str]);
type Query<'a> = (&'a str, &'a str, usize);

fn sample(name: &str, rows: &[Document], requests: &[Query]) -> Value {
    let dir = tempfile::tempdir().unwrap();
    let aura = Aura::open(dir.path().to_str().unwrap()).unwrap();
    aura.set_trust_config(TrustConfig {
        recency_boost_max: RECENCY_BOOST_MAX,
        ..Default::default()
    });
    let mut aliases = HashMap::new();
    let mut ids = HashMap::new();
    let mut documents = Vec::new();
    for &(namespace, id, content, tags) in rows {
        let stored = aura
            .store(
                content,
                Some(Level::Working),
                Some(tags.iter().map(|tag| tag.to_string()).collect()),
                None,
                None,
                None,
                None,
                None,
                None,
                Some(namespace),
                None,
            )
            .unwrap();
        assert_eq!(stored.namespace, namespace);
        assert_eq!(stored.content, content);
        assert_eq!(stored.tags, tags);
        assert_eq!(stored.source_type, "recorded");
        assert_eq!(stored.metadata["trust_score"], "0.50");
        assert_eq!(stored.strength, 1.0);
        assert!(aliases.insert(stored.id.clone(), (namespace, id)).is_none());
        assert!(ids.insert((namespace, id), stored.id).is_none());
        documents.push(json!({"namespace":namespace, "id":id, "content":content, "tags":tags}));
    }

    let mut nodes = Vec::new();
    for &(namespace, id, _, _) in rows {
        let record = aura.get(&ids[&(namespace, id)]).unwrap();
        assert_eq!(record.connection_types.len(), record.connections.len());
        let mut neighbors: Vec<_> = record.connections.iter().collect();
        neighbors.sort_by_key(|(key, _)| aliases[*key]);
        let connections: Vec<_> = neighbors
            .into_iter()
            .map(|(key, weight)| {
                let (scope, target) = aliases[key];
                assert_eq!(scope, namespace);
                assert_ne!(target, id);
                let kind = &record.connection_types[key];
                assert_eq!(kind, "associative");
                json!({"id":target, "weight":weight, "type":kind})
            })
            .collect();
        nodes.push(json!({"namespace":record.namespace, "id":id, "tags":record.tags, "connections":connections}));
    }

    let mut queries = Vec::new();
    let mut pages = Vec::new();
    for &(namespace, query, limit) in requests {
        let read = |expand| {
            let hits = aura
                .recall_as_of(
                    query,
                    AT,
                    Some(limit),
                    Some(MIN_STRENGTH),
                    Some(expand),
                    Some(&[namespace]),
                )
                .unwrap();
            assert!(hits.windows(2).all(|pair| pair[0].0 > pair[1].0));
            hits.into_iter()
                .map(|(score, record)| {
                    let (scope, id) = aliases[&record.id];
                    assert_eq!(scope, namespace);
                    json!({"id":id, "score":score})
                })
                .collect::<Vec<_>>()
        };
        queries.push(
            json!({"namespace":namespace, "query":query, "limit":u32::try_from(limit).unwrap()}),
        );
        pages.push(json!({"direct":read(false), "expanded":read(true)}));
    }
    for key in aliases.keys() {
        assert_eq!(aura.get(key).unwrap().activation_count, 0);
    }
    aura.close().unwrap();
    json!({
        "name":name,
        "input":{"documents":documents, "queries":queries, "at":AT,
                 "minStrength":MIN_STRENGTH, "recencyBoostMax":RECENCY_BOOST_MAX},
        "expected":{"nodes":nodes, "pages":pages}
    })
}

fn main() {
    // Duplicate occurrences on the incoming row count twice. Duplicate
    // occurrences in a previous row index that UUID only once.
    let repeated = sample(
        "duplicate tags and namespace-local aliases",
        &[
            (
                "lab",
                "stone",
                "quartz",
                &["bond", "bond", "bond", "Bridge"],
            ),
            (
                "archive",
                "stone",
                "quartz",
                &["bond", "bond", "bond", "Bridge"],
            ),
            ("lab", "tree", "pine", &["bond", "bond", "bridge"]),
            ("archive", "tree", "pine", &["bridge"]),
        ],
        &[
            ("lab", "quartz", 2),
            ("lab", "pine", 2),
            ("archive", "quartz", 2),
        ],
    );
    let pages = &repeated["expected"]["pages"];
    assert_eq!(pages[0]["direct"].as_array().unwrap().len(), 1);
    assert_eq!(pages[0]["expanded"][1]["id"], "tree");
    assert_eq!(pages[1]["expanded"][1]["id"], "stone");
    assert_eq!(pages[2]["direct"], pages[2]["expanded"]);

    // Nine foreign UUIDs count toward tag popularity, but can never be
    // neighbors. Eight untagged records also count toward the denominator.
    let popular = &["early", "common", "half", "odd"];
    let threshold = sample(
        "global tag sets include the incoming ID before the record count advances",
        &[
            ("lab", "stone", "quartz", &["early", "common", "odd"]),
            ("lab", "tree", "pine", &["half", "half"]),
            ("a", "stone", "amber", popular),
            ("b", "stone", "birch", popular),
            ("c", "stone", "cedar", popular),
            ("d", "stone", "delta", popular),
            ("e", "stone", "elm", popular),
            ("f", "stone", "fir", popular),
            ("g", "stone", "grove", popular),
            ("h", "stone", "hazel", popular),
            ("i", "stone", "iris", &["early", "common"]),
            ("lab", "empty", "coral", &[]),
            ("a", "empty", "oak", &[]),
            ("b", "empty", "olive", &[]),
            ("c", "empty", "maple", &[]),
            ("d", "empty", "ash", &[]),
            ("e", "empty", "rose", &[]),
            ("f", "empty", "reed", &[]),
            ("g", "empty", "lily", &[]),
            // 19 prior records: both tags still link (11 and 10 members).
            ("lab", "before", "brass", &["early", "odd"]),
            // 20 prior records: common (11) is skipped, half (10) links.
            ("lab", "boundary", "jade", &["common", "half"]),
            // 21 prior records: odd (11) is skipped. Counting 22 would link.
            ("lab", "after", "wool", &["odd"]),
        ],
        &[("lab", "quartz", 6), ("lab", "pine", 6), ("lab", "wool", 6)],
    );
    let nodes = &threshold["expected"]["nodes"];
    assert_eq!(nodes[19]["connections"][0]["weight"], 0.5);
    assert_eq!(nodes[20]["connections"].as_array().unwrap().len(), 1);
    assert_eq!(nodes[20]["connections"][0]["id"], "tree");
    assert_eq!(nodes[21]["connections"], json!([]));
    println!(
        "{}",
        serde_json::to_string_pretty(&json!({
            "schemaVersion":1, "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/aura.rs:L1934-L1974", "cases":[repeated, threshold]
        }))
        .unwrap()
    );
}
