// Compare the exact structured page and the public provenance-ranked page.
// Keep only stable aliases and the evidence read back from the store.
use aura::{consequence::META_PROVENANCE, trust::TrustConfig, Aura, Level};
use serde_json::{json, Value};
use std::collections::BTreeMap;

const NAMESPACE: &str = "lab";

enum Write<'a> {
    Store(&'a str, &'a str, &'a str),
    Capture(&'a str, &'a str, i32, &'a [&'a str]),
}

fn sample(name: &str, writes: &[Write], query: &str, limit: usize) -> Value {
    let dir = tempfile::tempdir().unwrap();
    let aura = Aura::open(dir.path().to_str().unwrap()).unwrap();
    aura.set_trust_config(TrustConfig {
        recency_boost_max: 0.0,
        ..Default::default()
    });
    let mut aliases = BTreeMap::new();
    let mut documents = Vec::new();
    for write in writes {
        let (id, key) = match *write {
            Write::Store(id, text, source) => {
                let record = aura
                    .store(
                        text,
                        Some(Level::Working),
                        None,
                        None,
                        None,
                        Some(source),
                        None,
                        None,
                        None,
                        Some(NAMESPACE),
                        None,
                    )
                    .unwrap();
                assert_eq!(record.level, Level::Working);
                assert_eq!(record.source_type, source);
                assert!(record.tags.is_empty());
                assert!(!record.metadata.contains_key(META_PROVENANCE));
                (id, record.id)
            }
            Write::Capture(id, outcome, trust, provenance) => {
                let unit = aura
                    .capture_consequence(
                        "quartz cedar",
                        "check sensor",
                        outcome,
                        trust,
                        None,
                        Some(provenance.iter().map(|s| s.to_string()).collect()),
                        None,
                        Some(NAMESPACE),
                    )
                    .unwrap();
                (id, unit.record_id)
            }
        };
        let record = aura.get(&key).unwrap();
        assert_eq!(record.namespace, NAMESPACE);
        assert_eq!(record.metadata["source"], "agent");
        assert_eq!(record.metadata["trust_score"], "0.50");
        assert_eq!(record.strength, 1.0);
        let mut document = json!({
            "id":id, "content":record.content, "sourceType":record.source_type, "tags":record.tags
        });
        if let Write::Capture(..) = write {
            assert_eq!(record.level, Level::Decisions);
            document["cuProvenance"] = json!(record.metadata[META_PROVENANCE]);
        }
        documents.push(document);
        assert!(aliases.insert(key, id).is_none());
    }

    // Identical arguments and no session allow the second call to reuse the
    // structured page, without a second round of activation influencing it.
    // recall_core_unfinalized widens its input before bounded reranking
    // (src/aura.rs:L3734-L3742). The public calls still receive the page limit.
    let candidate_limit = limit.saturating_mul(2).max(limit).min(100);
    let expand_connections = false;
    let namespaces = [NAMESPACE];
    let scope = Some(namespaces.as_slice());
    let plain = aura
        .recall_structured(
            query,
            Some(limit),
            Some(0.0),
            Some(expand_connections),
            None,
            scope,
        )
        .unwrap();
    let ranked = aura
        .recall_provenance_ranked(
            query,
            Some(limit),
            Some(0.0),
            Some(expand_connections),
            None,
            scope,
        )
        .unwrap();
    let mut bases = BTreeMap::new();
    let plain: Vec<_> = plain
        .into_iter()
        .map(|(score, record)| {
            assert!(bases.insert(record.id.clone(), score).is_none());
            json!({"id":aliases[&record.id], "score":score})
        })
        .collect();
    let ranked: Vec<_> = ranked
        .into_iter()
        .map(|(score, base, kind, record)| {
            assert_eq!(bases.remove(&record.id), Some(base));
            json!({"id":aliases[&record.id],"baseScore":base,"score":score,"kind":kind.as_str()})
        })
        .collect();
    assert!(bases.is_empty());
    aura.close().unwrap();
    json!({
        "name":name,
        "input":{
            "namespace":NAMESPACE,"query":query,"limit":limit,"candidateLimit":candidate_limit,
            "expandConnections":expand_connections,"documents":documents
        },
        "expected":{"plain":plain,"ranked":ranked}
    })
}

fn main() {
    use Write::*;
    let query = "quartz cedar";
    let mixed = [
        Store("report", "quartz", "recorded"),
        Store("draft", "quartz cedar", "generated"),
    ];
    let cases = [
        sample(
            "recorded report overtakes generated draft",
            &mixed,
            query,
            2,
        ),
        sample("top one excludes the would-be winner", &mixed, query, 1),
        sample(
            "uniform model multiplier preserves an exact tie",
            &[
                Store("alpha", "archive plan", "generated"),
                Store("middle", "quartz archive post", "generated"),
                Store("zulu", "quartz cedar kiln", "generated"),
            ],
            "cedar archive",
            6,
        ),
        sample(
            "wider structured candidate window crosses the SDR cutoff",
            &[
                Store("lead", "quartz cedar kiln", "generated"),
                Store("alpha", "cedar archive post", "generated"),
                Store("zulu", "cedar north depot", "generated"),
            ],
            query,
            3,
        ),
        sample(
            "retrieved and inferred sources",
            &[
                Store("manual", "cedar map", "retrieved"),
                Store("guess", "quartz cedar post", "inferred"),
            ],
            query,
            2,
        ),
        sample(
            "support overrides model provenance",
            &[
                Capture("observed", "passed", 1, &["llm:generated"]),
                Store("draft", "quartz cedar kiln archive", "generated"),
            ],
            "quartz cedar kiln archive",
            2,
        ),
        sample(
            "refutation and inconclusive captures",
            &[
                Capture("failed", "failed", -1, &["model:generated"]),
                Capture("unknown", "unknown", 0, &["model:generated"]),
                Capture("default", "waiting", 0, &[]),
                Capture(
                    "source",
                    "pending",
                    0,
                    &["model:generated", "archive:report"],
                ),
            ],
            query,
            4,
        ),
        sample("empty structured page", &mixed, "🪐", 2),
    ];
    println!(
        "{}",
        serde_json::to_string_pretty(&json!({
            "schemaVersion":1, "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/aura.rs:L3002-L3047","cases":cases
        }))
        .unwrap()
    );
}
