// Public session replay. Only stable document aliases cross the fixture boundary.
// One fresh store per case. Reusing a session ID after end starts a new buffer.
use aura::{trust::TrustConfig, Aura, Level};
use serde_json::{json, Value};
use std::collections::BTreeMap;

pub mod sessions;

const NAMESPACE: &str = "lab";
const SESSION: &str = "visit";
const FUTURE: f64 = 7_000_000_000.0;
const MIN_STRENGTH: f32 = 0.0;
const RECENCY_BOOST_MAX: f32 = 0.0;

type Document<'a> = (&'a str, &'a str, &'a str);
enum Step {
    At(&'static str, usize),
    AsOf(&'static str, usize),
    Ranked(&'static str, usize),
    End,
}

fn sample(name: &str, rows: &[Document], expand: bool, actions: &[Step]) -> Value {
    use Step::*;
    let dir = tempfile::tempdir().unwrap();
    let aura = Aura::open(dir.path().to_str().unwrap()).unwrap();
    aura.set_trust_config(TrustConfig {
        recency_boost_max: RECENCY_BOOST_MAX,
        ..Default::default()
    });
    let mut aliases = BTreeMap::new();
    let mut documents = Vec::new();
    for &(id, content, source) in rows {
        let record = aura
            .store(
                content,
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
        assert_eq!(record.content, content);
        assert_eq!(record.namespace, NAMESPACE);
        assert_eq!(record.level, Level::Working);
        assert_eq!(record.source_type, source);
        assert_eq!(record.metadata["source"], "agent");
        assert_eq!(record.metadata["trust_score"], "0.50");
        assert_eq!(record.strength, 1.0);
        assert!(record.tags.is_empty() && record.created_at < FUTURE);
        assert!(aliases.insert(record.id, id).is_none());
        documents.push(json!({"id":id,"content":content,"sourceType":source}));
    }
    for key in aliases.keys() {
        let record = aura.get(key).unwrap();
        assert!(record.connections.is_empty());
        assert_eq!(record.activation_count, 0);
    }
    let namespaces = [NAMESPACE];
    let scope = Some(namespaces.as_slice());
    let minimum = Some(MIN_STRENGTH);
    let walk = Some(expand);
    let mut steps = Vec::new();
    let mut expected = Vec::new();
    for action in actions {
        let mut snapshot = match *action {
            End => {
                steps.push(json!({"kind":"end"}));
                json!({"stats":sessions::counts(aura.end_session(SESSION).unwrap())})
            }
            At(query, limit) | AsOf(query, limit) => {
                let (kind, page) = match action {
                    At(..) => (
                        "at",
                        aura.recall_at(
                            query,
                            FUTURE,
                            Some(limit),
                            minimum,
                            walk,
                            Some(SESSION),
                            scope,
                        ),
                    ),
                    _ => (
                        "asOf",
                        aura.recall_as_of(query, FUTURE, Some(limit), minimum, walk, scope),
                    ),
                };
                steps
                    .push(json!({"kind":kind,"query":query,"limit":u32::try_from(limit).unwrap()}));
                let hits: Vec<_> = page
                    .unwrap()
                    .into_iter()
                    .map(|(score, record)| json!({"id":aliases[&record.id],"score":score}))
                    .collect();
                json!({"hits":hits})
            }
            Ranked(query, limit) => {
                steps.push(
                    json!({"kind":"ranked","query":query,"limit":u32::try_from(limit).unwrap()}),
                );
                let page = aura
                    .recall_provenance_ranked(
                        query,
                        Some(limit),
                        minimum,
                        walk,
                        Some(SESSION),
                        scope,
                    )
                    .unwrap();
                let hits: Vec<_> = page
                    .into_iter()
                    .map(|(score, base, kind, record)| {
                        json!({
                            "id":aliases[&record.id], "score":score,
                            "baseScore":base, "kind":kind.as_str()
                        })
                    })
                    .collect();
                json!({"hits":hits})
            }
        };
        let counts: BTreeMap<_, _> = aliases
            .iter()
            .map(|(key, id)| (*id, aura.get(key).unwrap().activation_count))
            .collect();
        assert_eq!(counts.len(), rows.len());
        snapshot["activationCounts"] = json!(counts);
        expected.push(snapshot);
    }
    aura.close().unwrap();
    json!({
        "name":name,
        "input":{"namespace":NAMESPACE,"sessionId":SESSION,"at":FUTURE,"expandConnections":expand,
                "minStrength":MIN_STRENGTH,"recencyBoostMax":RECENCY_BOOST_MAX,
                "documents":documents,"steps":steps},
        "expected":{"steps":expected}
    })
}

fn main() {
    use Step::*;
    let pair = [
        ("stone", "quartz", "recorded"),
        ("tree", "pine", "recorded"),
    ];
    let empty = sample(
        "missing, read-only, empty and consumed sessions",
        &pair,
        true,
        &[
            End,
            AsOf("pine", 2),
            End,
            At("🪐", 2),
            End,
            End,
            Ranked("🪐", 2),
            End,
            At("quartz", 1),
            AsOf("pine", 1),
            End,
        ],
    );
    // Disjoint SDR and lexical signals. Before the second session ends, no
    // page contains both records, so only end_session can link them.
    let cross = sample(
        "separate queries expand only after two sessions",
        &pair,
        true,
        &[
            At("quartz", 2),
            At("quartz", 2),
            Ranked("pine", 2),
            AsOf("quartz", 2),
            End,
            AsOf("quartz", 2),
            Ranked("quartz", 2),
            At("pine", 2),
            End,
            AsOf("quartz", 2),
            AsOf("pine", 2),
            End,
        ],
    );
    let snapshots = &cross["expected"]["steps"];
    for index in [0, 1, 2, 3, 5, 6, 7] {
        assert_eq!(snapshots[index]["hits"].as_array().unwrap().len(), 1);
    }
    assert_eq!(snapshots[9]["hits"][1]["id"], "tree");
    assert_eq!(snapshots[10]["hits"][1]["id"], "stone");

    // The draft falls from tenth to eleventh after provenance adjustment.
    // Looking up the promoted post separately adds one more session member.
    let stations = [
        ("amber", "observatory beacon amber", "recorded"),
        ("birch", "observatory beacon birch", "recorded"),
        ("cedar", "observatory beacon cedar", "recorded"),
        ("delta", "observatory beacon delta", "recorded"),
        ("elm", "observatory beacon elm", "recorded"),
        ("fir", "observatory beacon fir", "recorded"),
        ("grove", "observatory beacon grove", "recorded"),
        ("hazel", "observatory beacon hazel", "recorded"),
        ("iris", "observatory beacon iris", "recorded"),
        ("draft", "observatory beacon", "generated"),
        ("post", "beacon post", "recorded"),
    ];
    let cutoff = sample(
        "only the first ten before provenance adjustment participate",
        &stations,
        false,
        &[
            AsOf("observatory beacon", 22),
            Ranked("observatory beacon", 11),
            End,
            Ranked("observatory beacon", 11),
            At("post", 1),
            End,
            At("observatory beacon", 11),
            End,
        ],
    );
    let snapshots = &cutoff["expected"]["steps"];
    assert_eq!(snapshots[0]["hits"][9]["id"], "draft");
    assert_eq!(snapshots[1]["hits"][10]["id"], "draft");
    assert_eq!(snapshots[1]["activationCounts"]["draft"], 1);
    assert_eq!(snapshots[1]["activationCounts"]["post"], 0);
    assert_eq!(snapshots[2]["stats"]["session_records"], 10);
    assert_eq!(snapshots[5]["stats"]["session_records"], 11);
    println!(
        "{}",
        serde_json::to_string_pretty(&json!({
            "schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/aura.rs:L5702-L5707","cases":[empty,cross,cutoff]
        }))
        .unwrap()
    );
}
