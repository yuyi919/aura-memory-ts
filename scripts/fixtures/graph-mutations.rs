// Run against the pinned upstream crate, with a fresh unencrypted journal per case.
use aura::{cognitive_store::CognitiveStore, graph, ngram::NGramIndex, Level, Record};
use serde_json::{json, Value};
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

const NS: &str = "lab";
const KEEP: &str = "aaaaaaaaaaaa";
const REMOVE: &str = "bbbbbbbbbbbb";
const NEIGHBOR: &str = "cccccccccccc";
const NEW: &str = "dddddddddddd";
const INBOUND: &str = "eeeeeeeeeeee";
const TYPE_ONLY: &str = "ffffffffffff";
const CHILD: &str = "111111111111";

type Records = HashMap<String, Record>;
type Tags = HashMap<String, HashSet<String>>;
type Aliases = HashMap<String, String>;

fn node(id: &str, content: &str) -> Record {
    Record {
        id: id.into(),
        namespace: NS.into(),
        created_at: 1000.0,
        last_activated: 1100.0,
        ..Record::new(content.into(), Level::Working)
    }
}

fn pair() -> (Record, Record) {
    // Each round to f32 in 0.45 + 0.3 * 0.56 matters.
    let keep = Record {
        aura_id: Some("alpha".into()),
        source_type: "generated".into(),
        activation_count: 7,
        strength: 0.45,
        tags: vec!["zinc".into(), "both".into()],
        ..node(KEEP, "Copper compass")
    };
    let remove = Record {
        aura_id: Some("beta".into()),
        level: Level::Domain,
        activation_count: 13,
        strength: 0.56,
        tags: vec!["both".into(), "red".into(), "blue".into()],
        ..node(REMOVE, "Magnetic survey")
    };
    (keep, remove)
}

fn linked() -> Vec<Record> {
    let (mut keep, mut remove) = pair();
    keep.add_typed_connection(REMOVE, 0.5, "causal");
    keep.caused_by_id = Some(REMOVE.into());
    keep.add_typed_connection(NEIGHBOR, 0.2, "reflective");
    keep.add_connection(CHILD, 0.9);
    remove.add_typed_connection(KEEP, 0.5, "causal");
    remove.add_typed_connection(NEIGHBOR, 0.8, "associative");
    remove.add_typed_connection(CHILD, 0.3, "coactivation");
    remove.add_typed_connection(NEW, 0.7, "causal");
    remove.caused_by_id = Some(NEIGHBOR.into());

    let mut neighbor = node(NEIGHBOR, "Weather vane");
    neighbor.add_typed_connection(REMOVE, 0.8, "associative");
    neighbor.add_typed_connection(KEEP, 0.2, "reflective");
    neighbor.tags.push("blue".into());
    neighbor.caused_by_id = Some(KEEP.into());
    // An incoming weight, a type without a weight, and an independent causal
    // reference must each suffice to put a record in the atomic upsert list.
    let mut inbound = node(INBOUND, "Iron filings");
    inbound.add_connection(REMOVE, 0.75);
    inbound.add_connection(NEW, 0.25);
    let mut typed = node(TYPE_ONLY, "Field notes");
    typed
        .connection_types
        .insert(REMOVE.into(), "causal".into());
    let mut child = node(CHILD, "Survey result");
    child.caused_by_id = Some(REMOVE.into());
    vec![
        keep,
        remove,
        neighbor,
        node(NEW, "North star"),
        inbound,
        typed,
        child,
    ]
}

fn capacity(count: usize) -> Vec<Record> {
    let (mut keep, mut remove) = pair();
    keep.source_type = "recorded".into();
    remove.source_type = "inferred".into();
    keep.level = Level::Identity;
    keep.strength = 0.95;
    keep.caused_by_id = Some(NEW.into());
    for i in 0..count {
        keep.add_connection(&format!("{i:012x}"), 0.25);
    }
    // At 49 there is only one candidate. At 50 even an existing key
    // cannot gain a higher weight or acquire a relationship type.
    remove.add_connection(NEW, 0.6);
    if count == 50 {
        remove.add_typed_connection("000000000000", 0.75, "reflective");
    }
    vec![keep, remove]
}

fn snapshot(records: &Records) -> Vec<Value> {
    let mut rows: Vec<_> = records.values().collect();
    rows.sort_by_key(|r| &r.id);
    rows.into_iter().map(|r| {
        let weights: BTreeMap<_, _> = r.connections.iter()
            .map(|(id, weight)| (id, f64::from(*weight))).collect();
        let types: BTreeMap<_, _> = r.connection_types.iter().collect();
        json!({
            "namespace":r.namespace,"id":r.id,"content":r.content,"sourceType":r.source_type,
            "level":r.level as u8,"strength":f64::from(r.strength),"activationCount":r.activation_count,
            "tags":r.tags,"auraId":r.aura_id,"causedById":r.caused_by_id,
            "connections":weights,"connectionTypes":types
        })
    }).collect()
}

// Probe all original IDs, including the removed one. Never infer index
// membership from the surviving records or repair the live tag buckets.
fn indexes(original: &Records, ngram: &NGramIndex, tags: &Tags, aura: &Aliases) -> Value {
    let members: BTreeSet<_> = original.keys().filter(|id| ngram.contains(id)).collect();
    assert_eq!(members.len(), ngram.len());
    let buckets: BTreeMap<_, _> = tags
        .iter()
        .map(|(tag, ids)| (tag, ids.iter().collect::<BTreeSet<_>>()))
        .collect();
    let aliases: BTreeMap<_, _> = aura.iter().collect();
    json!({"ngram":members,"tags":buckets,"aura":aliases})
}

// Observe exactly the new portion of brain.cog. Verify the frame length
// and CRC before projecting the unordered set of upserts to sorted IDs.
// src/cognitive_store.rs:L254-L370,L393-L445,L468-L487
fn frames(mut bytes: &[u8], reopened: &Records) -> Vec<Value> {
    let mut frames = vec![];
    while !bytes.is_empty() {
        let op = bytes[0];
        let len = u32::from_le_bytes(bytes[1..5].try_into().unwrap()) as usize;
        let crc = u32::from_le_bytes(bytes[5..9].try_into().unwrap());
        let payload = &bytes[9..9 + len];
        assert_eq!(crc32fast::hash(payload), crc);
        let (mut upserts, deletes): (Vec<String>, Vec<String>) = match op {
            3 => {
                assert_eq!(len, 12);
                (vec![], vec![std::str::from_utf8(payload).unwrap().into()])
            }
            6 => {
                #[derive(serde::Deserialize)]
                struct Batch {
                    u: Vec<Record>,
                    d: Vec<String>,
                }
                let batch: Batch = serde_json::from_slice(payload).unwrap();
                let ids = batch
                    .u
                    .into_iter()
                    .map(|r| {
                        assert_eq!(r, reopened[&r.id]);
                        r.id
                    })
                    .collect();
                (ids, batch.d)
            }
            _ => panic!("unexpected journal operation {op}"),
        };
        upserts.sort();
        frames.push(json!({"op":op,"upserts":upserts,"deletes":deletes}));
        bytes = &bytes[9 + len..];
    }
    frames
}

fn case(name: &str, rows: Vec<Record>, keep: Option<&str>, closed: bool) -> Value {
    let dir = tempfile::tempdir().unwrap();
    let store = CognitiveStore::new(dir.path()).unwrap();
    let log = dir.path().join("brain.cog");
    let mut records = Records::new();
    let mut ngram = NGramIndex::new(None, None);
    let mut tags = Tags::new();
    let mut aura = Aliases::new();
    // Match the open-time index construction in src/aura.rs:L1092-L1111.
    for r in rows {
        assert!(r.id.is_ascii() && r.id.len() == 12 && r.namespace == NS);
        store.append_store(&r).unwrap();
        ngram.add(&r.id, &r.content);
        for tag in &r.tags {
            tags.entry(tag.clone()).or_default().insert(r.id.clone());
        }
        if let Some(alias) = &r.aura_id {
            assert!(aura.insert(alias.clone(), r.id.clone()).is_none());
        }
        assert!(records.insert(r.id.clone(), r).is_none());
    }
    let original = records.clone();
    let before = indexes(&original, &ngram, &tags, &aura);
    let queries = |index: &NGramIndex| {
        original
            .values()
            .map(|r| index.query(&r.content, usize::MAX))
            .collect::<Vec<_>>()
    };
    let initial_hits = queries(&ngram);
    let prefix = std::fs::read(&log).unwrap();
    if closed {
        store.close().unwrap();
    }
    let result = match keep {
        None => graph::remove_record(
            REMOVE,
            &mut records,
            &mut ngram,
            &mut tags,
            &mut aura,
            &store,
        ),
        Some(id) => graph::merge_records(
            id,
            REMOVE,
            &mut records,
            &mut ngram,
            &mut tags,
            &mut aura,
            &store,
        ),
    };
    let after = indexes(&original, &ngram, &tags, &aura);
    store.close().unwrap();
    drop(store);
    let disk = CognitiveStore::new(dir.path()).unwrap();
    let reopened = disk.load_all().unwrap();
    disk.close().unwrap();
    let journal = std::fs::read(&log).unwrap();
    let appended = journal.strip_prefix(prefix.as_slice()).unwrap();
    let missing =
        keep.is_some_and(|id| !original.contains_key(id) || !original.contains_key(REMOVE));
    if missing || !closed {
        assert!(result.is_ok(), "{name}: {result:?}");
    } else {
        assert!(
            result.is_err(),
            "{name}: closed writer unexpectedly succeeded"
        );
    }
    if result.is_err() || missing {
        assert_eq!(records, original);
        assert_eq!(before, after);
        assert_eq!(queries(&ngram), initial_hits);
        assert_eq!(reopened, original);
        assert!(appended.is_empty());
    } else {
        assert!(!appended.is_empty());
        if keep.is_some() {
            assert_eq!(records, reopened);
        }
    }
    json!({
        "name":name,
        "input":{"namespace":NS,"operation":if keep.is_some() {"merge"} else {"remove"},
            "keepId":keep,"removeId":REMOVE,"closed":closed,"records":snapshot(&original),"indexes":before},
        "expected":{"error":result.err().map(|e| e.to_string()),"records":snapshot(&records),
            "indexes":after,"reopened":snapshot(&reopened),"frames":frames(appended,&reopened)}
    })
}

// With 49 links, visiting the new target first prevents even an upgrade
// of an existing edge. Record each actual map traversal as a replay input.
fn competing() -> [Value; 2] {
    const OLD: &str = "000000000000";
    let mut seen = BTreeMap::new();
    for _ in 0..256 {
        let mut rows = capacity(49);
        rows[1].add_typed_connection(OLD, 0.75, "reflective");
        let order: Vec<_> = rows[1].connections.keys().cloned().collect();
        assert_eq!(order.len(), 2);
        let upgrade = order[0] == OLD;
        if seen.contains_key(&upgrade) {
            continue;
        }
        let name = if upgrade {
            "merge-upgrade-first"
        } else {
            "merge-new-first"
        };
        let mut capture = case(name, rows, Some(KEEP), false);
        let result = &capture["expected"]["records"][0];
        assert_eq!(result["connections"].as_object().unwrap().len(), 50);
        assert_eq!(
            result["connections"][OLD],
            if upgrade { 0.75 } else { 0.25 }
        );
        assert_eq!(
            result["connectionTypes"][OLD].as_str(),
            upgrade.then_some("reflective")
        );
        capture["input"]["transferOrder"] = json!(order);
        seen.insert(upgrade, capture);
        if seen.len() == 2 {
            return [seen.remove(&false).unwrap(), seen.remove(&true).unwrap()];
        }
    }
    panic!("both Rust traversal orders must be observed");
}

fn main() {
    let merge = Some(KEEP);
    let linked = linked();
    let missing = vec![linked[0].clone(), linked[5].clone()];
    let mut cases = vec![
        case("remove", linked.clone(), None, false),
        case("merge", linked.clone(), merge, false),
        case("remove-closed", linked[..3].to_vec(), None, true),
        case("merge-closed", linked[..3].to_vec(), merge, true),
        case("remove-missing", missing.clone(), None, false),
        case("merge-missing-remove", missing, merge, true),
        case("merge-missing-keep", linked[1..3].to_vec(), merge, false),
        case("merge-0", capacity(0), merge, false),
        case("merge-49", capacity(49), merge, false),
        case("merge-50", capacity(50), merge, false),
    ];
    cases.extend(competing());
    println!("{}", serde_json::to_string_pretty(&json!({
        "schemaVersion":1, "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
        "sourceAnchor":"src/graph.rs:L228-L405", "storeAnchor":"src/cognitive_store.rs:L393-L445",
        "cases":cases
    })).unwrap());
}
