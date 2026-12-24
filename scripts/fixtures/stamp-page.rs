// Reproduce with the pinned upstream: cargo run --locked --no-default-features --example stamp-page
// Use the same texts for each channel so only the write policy changes across pages.
use aura::{trust::TrustConfig, Aura, Level};
use chrono::{DateTime, Utc};
use serde_json::{json, Value};
use std::collections::BTreeMap;

const NAMESPACE: &str = "lab";
const QUERY: &str = "quartz cedar";
const DOCUMENTS: &[(&str, &str, &[&str])] = &[
    ("map", "cedar map", &["cache", "contact"]),
    ("report", "quartz cedar", &["todo-item"]),
    ("note", "quartz archive post", &[]),
];

fn sample(
    name: &str,
    channel: Option<&str>,
    source_type: Option<&str>,
    source_trust: Option<(&str, f32)>,
) -> Value {
    let dir = tempfile::tempdir().unwrap();
    let aura = Aura::open(dir.path().to_str().unwrap()).unwrap();
    let mut config = TrustConfig {
        recency_boost_max: 0.0,
        ..Default::default()
    };
    let boost = config.recency_boost_max;
    let weight_override = source_trust.map(|(source, weight)| {
        config.source_trust.insert(source.into(), weight);
        json!({"source":source,"weight":weight})
    });
    aura.set_trust_config(config);

    let mut aliases = BTreeMap::new();
    let mut documents = Vec::new();
    let mut stored = Vec::new();
    for &(id, text, tags) in DOCUMENTS {
        let before = Utc::now();
        let write = aura
            .store_with_channel(
                text,
                Some(Level::Working),
                Some(tags.iter().map(|t| t.to_string()).collect()),
                None,
                None,
                source_type,
                None,
                None,
                None,
                channel,
                Some(false),
                Some(NAMESPACE),
                None,
            )
            .unwrap();
        let after = Utc::now();
        let record = aura.get(&write.id).unwrap();
        assert_eq!(record.namespace, NAMESPACE);
        assert_eq!(record.level, Level::Working);
        assert_eq!(record.strength, 1.0);
        assert_eq!(record.content, text);
        assert_eq!(record.tags, tags);
        let meta = &record.metadata;
        let timestamp = DateTime::parse_from_rfc3339(&meta["timestamp"]).unwrap();
        assert!(before <= timestamp && timestamp <= after);
        assert!(aliases.insert(write.id, id).is_none());
        documents.push(json!({"id":id,"content":text,"tags":tags}));
        stored.push(json!({
            "id":id, "source":meta["source"], "sourceType":record.source_type,
            "verified":meta["verified"], "trustScore":meta["trust_score"],
            "volatility":meta["volatility"], "channel":meta.get("channel")
        }));
    }

    let limit = documents.len();
    let min_strength = 0.0;
    let expand_connections = false;
    let ranked: Vec<_> = aura
        .recall_provenance_ranked(
            QUERY,
            Some(limit),
            Some(min_strength),
            Some(expand_connections),
            None,
            Some(&[NAMESPACE]),
        )
        .unwrap()
        .into_iter()
        .map(|(score, base, kind, record)| {
            let id = aliases.remove(&record.id).unwrap();
            json!({"id":id, "kind":kind.as_str(), "baseScore":base, "score":score})
        })
        .collect();
    assert!(aliases.is_empty());
    aura.close().unwrap();
    json!({
        "name":name,
        "input":{
            "namespace":NAMESPACE, "query":QUERY, "limit":limit,
            "minStrength":min_strength, "expandConnections":expand_connections,
            "recencyBoostMax":boost, "channel":channel, "sourceType":source_type,
            "sourceTrust":weight_override, "documents":documents
        },
        "expected":{"stored":stored,"ranked":ranked}
    })
}

fn main() {
    let cases = [
        sample("default without a channel", None, None, None),
        sample("explicit agent channel", Some("agent"), None, None),
        sample("worker channel", Some("agent-worker"), None, None),
        sample("bare user", Some("user"), None, None),
        sample("confirmed user", Some("user-confirmed"), None, None),
        sample("telegram alias", Some("telegram"), None, None),
        sample("desktop alias", Some("desktop"), None, None),
        sample("voice alias", Some("voice"), None, None),
        sample("uppercase alias", Some("TELEGRAM"), None, None),
        sample(
            "padded mixed-case agent",
            Some("  Agent-WORKER\t"),
            None,
            None,
        ),
        sample("blank channel", Some("  "), None, None),
        sample("host configuration", Some("system"), None, None),
        sample("external feed", Some("web_scrape"), None, None),
        sample(
            "explicit generated overrides user",
            Some("telegram"),
            Some("generated"),
            None,
        ),
        sample(
            "explicit recorded overrides external",
            Some("web_scrape"),
            Some("recorded"),
            None,
        ),
        sample(
            "round trust after resolving alias",
            Some("voice"),
            None,
            Some(("user-voice", 0.125)),
        ),
    ];
    println!(
        "{}",
        serde_json::to_string_pretty(&json!({
            "schemaVersion":1, "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/aura.rs:L1870-L1885","cases":cases
        }))
        .unwrap()
    );
}
