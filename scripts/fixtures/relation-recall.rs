// Actual stored structural edges, no shared tags or other implicit links.
// The public business-time path is read-only, so every comparison has the same starting graph.
use aura::{relation::is_structural_relation_type, trust::TrustConfig, Aura, Level};
use serde_json::{json, Value};
use std::collections::{BTreeMap, BTreeSet, HashMap};

fn main() {
    let dir = tempfile::tempdir().unwrap();
    let aura = Aura::open(dir.path().to_str().unwrap()).unwrap();
    aura.set_trust_config(TrustConfig {
        recency_boost_max: 0.,
        ..Default::default()
    });
    let namespace = "lab";
    let mut aliases = BTreeMap::new();
    let mut documents = Vec::new();
    let mut tie_keys = BTreeSet::new();
    for (id, content, tag, project) in [
        ("home", "quartz atlas", Some("user-profile"), None),
        ("sister", "my sister repairs clocks", None, Some("lab-x")),
        (
            "lab",
            "cedar report",
            Some("research-project"),
            Some("lab-x"),
        ),
        ("report", "piano workshop", None, Some("lab-x")),
        ("sand", "juniper", None, None),
    ] {
        let tags = tag.map(|v| vec![v.to_string()]).unwrap_or_default();
        let metadata =
            project.map(|key| HashMap::from([("project_id".to_string(), key.to_string())]));
        let doc = aura
            .store(
                content,
                Some(Level::Working),
                Some(tags.clone()),
                None,
                None,
                None,
                metadata,
                Some(false),
                None,
                Some(namespace),
                None,
            )
            .unwrap();
        // No equal score can fall through to the random ID tie breaker.
        assert!(tie_keys.insert(aura::Record::tie_key(&doc.content)));
        assert_eq!(doc.tags, tags);
        assert_eq!(doc.source_type, "recorded");
        assert_eq!(doc.strength, 1.);
        assert_eq!(doc.metadata["source"], "agent");
        assert_eq!(doc.metadata["trust_score"], "0.50");
        let mut entry =
            json!({"record":{"id":id,"namespace":namespace,"tags":tags,"content":doc.content}});
        if let Some(key) = project {
            assert_eq!(doc.metadata["project_id"], key);
            entry["projectId"] = json!(key);
        }
        documents.push(entry);
        assert!(aliases.insert(doc.id, id).is_none());
    }
    for id in aliases.keys() {
        let doc = aura.get(id).unwrap();
        assert_eq!(doc.connections.len(), doc.connection_types.len());
        assert!(doc
            .connection_types
            .values()
            .all(|ty| is_structural_relation_type(ty)));
    }
    assert_eq!(aura.get_structural_relations(None).len(), 3);
    let mut cases: Vec<Value> = vec![];
    for query in [
        "quartz",
        "clocks",
        "cedar",
        "workshop",
        "juniper",
        "user-profile",
        "research-project",
    ] {
        for (limit, expand) in [(5, false), (5, true), (2, true)] {
            let rows = aura
                .recall_as_of(
                    query,
                    123.,
                    Some(limit),
                    Some(0.),
                    Some(expand),
                    Some(&[namespace]),
                )
                .unwrap();
            let hits: Vec<_> = rows
                .into_iter()
                .map(|(score, row)| json!({"id":aliases[&row.id],"score":score}))
                .collect();
            cases.push(json!({"input":{"query":query,"at":123.,"limit":u32::try_from(limit).unwrap(),"expandConnections":expand},"expected":hits}));
        }
    }
    aura.close().unwrap();
    println!(
        "{}",
        json!({
            "schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/aura.rs:L7994-L7999","namespace":namespace,"records":documents,
            "minStrength":0.,"recencyBoostMax":0.,"cases":cases
        })
    );
}
