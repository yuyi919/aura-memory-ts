// Exercise Aura's public temporal paths on fresh stores. Only aliases cross the
// fixture boundary. A document alias in "at" means its exact creation instant.
use aura::{trust::TrustConfig, Aura, Level, Record};
use serde_json::{json, Value};
use std::collections::BTreeMap;

const NAMESPACE: &str = "lab";
const FUTURE: f64 = 7_000_000_000.0;

type Document<'a> = (&'a str, &'a str, Option<f64>, Option<f64>);
enum Read {
    AsOf,
    At,
}
enum Time {
    Unix(f64),
    Created(&'static str),
}
type Step = (Read, Time, &'static str, usize);

fn sample(name: &str, rows: &[Document], queries: &[Step]) -> Value {
    let dir = tempfile::tempdir().unwrap();
    let aura = Aura::open(dir.path().to_str().unwrap()).unwrap();
    aura.set_trust_config(TrustConfig {
        recency_boost_max: 0.0,
        ..Default::default()
    });
    let mut documents = Vec::new();
    let mut saved = BTreeMap::<&str, Record>::new();
    let mut aliases = BTreeMap::new();
    for &(id, content, from, until) in rows {
        let mut document = json!({"id":id, "content":content});
        if let Some(t) = from {
            document["validFrom"] = json!(t);
        }
        if let Some(t) = until {
            document["validUntil"] = json!(t);
        }
        documents.push(document);
        let record = aura
            .store_temporal(
                content,
                from,
                until,
                Some(Level::Working),
                None,
                Some(NAMESPACE),
            )
            .unwrap();
        // Guard the replay assumptions against auto-promotion and implicit tags.
        assert_eq!(record.level, Level::Working);
        assert!(record.tags.is_empty() && record.connections.is_empty());
        assert_eq!(record.metadata["source"], "agent");
        assert_eq!(record.metadata["trust_score"], "0.50");
        assert_eq!(record.source_type, "recorded");
        assert!(aliases.insert(record.id.clone(), id).is_none());
        assert!(saved.insert(id, record).is_none());
    }
    let counts = || {
        saved
            .iter()
            .map(|(&id, rec)| (id, aura.get(&rec.id).unwrap().activation_count))
            .collect::<BTreeMap<_, _>>()
    };
    let initial = counts();
    let mut steps = Vec::new();
    let mut expected = Vec::new();
    for (read, time, query, limit) in queries {
        let (timestamp, at) = match *time {
            Time::Created(id) => (saved[id].created_at, json!(id)),
            Time::Unix(t) if t.is_nan() => (t, json!("NaN")),
            Time::Unix(t) if t.is_infinite() => (
                t,
                json!(if t.is_sign_positive() {
                    "Infinity"
                } else {
                    "-Infinity"
                }),
            ),
            Time::Unix(t) => (t, json!(t)),
        };
        let namespaces = [NAMESPACE];
        let scope = Some(namespaces.as_slice());
        let expand = false;
        let (kind, result) = match read {
            Read::AsOf => (
                "asOf",
                aura.recall_as_of(query, timestamp, Some(*limit), None, Some(expand), scope),
            ),
            Read::At => (
                "at",
                aura.recall_at(
                    query,
                    timestamp,
                    Some(*limit),
                    None,
                    Some(expand),
                    None,
                    scope,
                ),
            ),
        };
        steps.push(
            json!({"kind":kind,"at":at,"query":query,"limit":limit,"expandConnections":expand}),
        );
        let mut snapshot = json!({"activationCounts":counts()});
        match result {
            Ok(records) => {
                assert!(timestamp.is_finite());
                let hits: Vec<_> = records.into_iter().map(|(score, record)| {
                    assert_eq!(score, record.recall_relevance.unwrap() * 0.425_f32);
                    json!({"id":aliases[&record.id],"score":score,"activationCount":record.activation_count})
                }).collect();
                snapshot["hits"] = json!(hits);
            }
            Err(error) => {
                assert!(!timestamp.is_finite(), "{error}");
                snapshot["error"] = json!(error.to_string());
            }
        }
        expected.push(snapshot);
    }
    aura.close().unwrap();
    json!({
        "name":name,
        "input":{"namespace":NAMESPACE,"documents":documents,"steps":steps},
        "expected":{"initial":initial,"steps":expected}
    })
}

fn main() {
    use Read::*;
    use Time::*;
    let boundary = FUTURE + 0.25;
    let mut errors = vec![(At, Unix(FUTURE), "archive", 1)];
    for t in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
        errors.push((At, Unix(t), "archive", 1));
        errors.push((AsOf, Unix(t), "archive", 1));
    }
    errors.push((At, Unix(FUTURE), "archive", 1));
    let stations: Vec<_> = [
        "amber", "birch", "cedar", "delta", "elm", "fir", "grove", "hazel", "iris", "jade", "kelp",
        "lily",
    ]
    .into_iter()
    .map(|id| (id, format!("observatory beacon {id}")))
    .collect();
    let cases = [
        sample(
            "backfilled fact and half-open interval",
            &[("entry", "harbor ledger", Some(10.25), Some(20.5))],
            &[
                (AsOf, Unix(10.25), "ledger", 2),
                (At, Unix(10.25), "ledger", 2),
                (AsOf, Unix(10.0), "ledger", 2),
                (AsOf, Unix(20.25), "ledger", 2),
                (AsOf, Unix(20.5), "ledger", 2),
                (At, Unix(FUTURE), "ledger", 2),
            ],
        ),
        sample(
            "write boundary, repeated reads and empty match",
            &[
                ("chart", "tide chart", None, None),
                ("coast", "tide coast", None, None),
            ],
            &[
                (At, Created("chart"), "tide", 2),
                (AsOf, Created("chart"), "tide", 2),
                (At, Created("coast"), "tide", 2),
                (At, Created("coast"), "tide", 2),
                (AsOf, Created("coast"), "tide", 2),
                (At, Unix(-1_000_000.0), "tide", 2),
                (AsOf, Unix(-1_000_000.0), "tide", 2),
                (At, Unix(FUTURE), "tide", 1),
                (At, Unix(FUTURE), "🪐", 2),
            ],
        ),
        sample(
            "adjacent open-ended windows on known facts",
            &[
                ("old", "gauge north", None, Some(boundary)),
                ("new", "gauge south", Some(boundary), None),
            ],
            &[
                (At, Unix(FUTURE), "gauge", 2),
                (At, Unix(boundary), "gauge", 2),
                (AsOf, Unix(boundary), "gauge", 2),
            ],
        ),
        sample(
            "visible pair alone",
            &[
                ("tree", "cedar", None, None),
                ("stone", "quartz map", None, None),
            ],
            &[(AsOf, Unix(100.0), "quartz cedar", 2)],
        ),
        sample(
            "invisible documents change namespace statistics",
            &[
                ("tree", "cedar", None, None),
                ("stone", "quartz map", None, None),
                ("key", "cedar key", Some(FUTURE), None),
                ("post", "cedar post", Some(FUTURE), None),
            ],
            &[
                (AsOf, Unix(100.0), "quartz cedar", 2),
                (At, Created("stone"), "quartz cedar", 2),
                (At, Unix(FUTURE), "quartz cedar", 4),
            ],
        ),
        sample(
            "invalid timestamps between successful reads",
            &[("item", "archive", None, None)],
            &errors,
        ),
        sample(
            "only ten of twelve returned records activate",
            &stations
                .iter()
                .map(|(id, content)| (*id, content.as_str(), None, None))
                .collect::<Vec<_>>(),
            &[
                (At, Unix(FUTURE), "observatory beacon", 12),
                (AsOf, Unix(FUTURE), "observatory beacon", 12),
            ],
        ),
    ];
    println!(
        "{}",
        serde_json::to_string_pretty(&json!({
            "schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/aura.rs:L3049-L3163","cases":cases
        }))
        .unwrap()
    );
}
