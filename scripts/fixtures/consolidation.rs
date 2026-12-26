// Run as an example of the pinned, unmodified upstream crate.
use aura::{
    cognitive_store::CognitiveStore,
    consequence::{CONSEQUENCE_REFUTE_TAG as REFUTE, CONSEQUENCE_SUPPORT_TAG as SUPPORT},
    consolidation::{consolidate, CONSOLIDATION_SOFT_THRESHOLD, CONSOLIDATION_THRESHOLD},
    ngram::NGramIndex,
    Level, Record,
};
use serde_json::{json, Value};
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::{fs, path::Path};

const NS: &str = "lab";
const Z: &str = "zzzzzzzzzzzz";
const A: &str = "aaaaaaaaaaaa";
const B: &str = "bbbbbbbbbbbb";
const FACT: &str = "Deployment runbook fact BENIGN_12_TOKEN staging checks pass before production rollout health gate stays enabled rollback plan 12 is reviewed";

type Records = HashMap<String, Record>;
type Tags = HashMap<String, HashSet<String>>;
type Aliases = HashMap<String, String>;

fn node(id: &str, strength: f32) -> Record {
    Record {
        id: id.into(),
        namespace: NS.into(),
        created_at: 10.0,
        last_activated: 10.0,
        strength,
        ..Record::new("North star".into(), Level::Working)
    }
}

fn project(r: &Record) -> Value {
    let mut record = json!({"namespace": r.namespace, "id": r.id, "content": r.content});
    if !r.tags.is_empty() {
        record["tags"] = json!(r.tags);
    }
    let weights: BTreeMap<_, _> = r.connections.iter().collect();
    let types: BTreeMap<_, _> = r.connection_types.iter().collect();
    let connections: Vec<_> = weights
        .into_iter()
        .map(|(id, weight)| json!({"id": id, "weight": weight}))
        .collect();
    let kinds: Vec<_> = types
        .into_iter()
        .map(|(id, kind)| json!({"id": id, "kind": kind}))
        .collect();
    let mut graph = json!({
        "record": record, "level": r.level.value(), "sourceType": r.source_type,
        "strength": r.strength, "salience": r.salience, "activationCount": r.activation_count,
        "connections": connections, "connectionTypes": kinds
    });
    if let Some(id) = &r.aura_id {
        graph["auraId"] = json!(id);
    }
    if let Some(id) = &r.caused_by_id {
        graph["causedById"] = json!(id);
    }
    graph
}

// Keep legacy cases sparse. For the new cases carry the actual metadata
// from each input, decoded journal entry and reopened record.
type Projection = fn(&Record) -> Value;

fn project_fact(r: &Record) -> Value {
    let mut row = project(r);
    let record = &mut row["record"];
    record["pinned"] = json!(r.pinned);
    if let Some(from) = r.valid_from {
        record["validFrom"] = json!(from);
    }
    if let Some(until) = r.valid_until {
        record["validUntil"] = json!(until);
    }
    row
}

fn snapshot(records: &Records, project: Projection) -> Vec<Value> {
    let mut rows: Vec<_> = records.values().collect();
    rows.sort_by_key(|r| &r.id);
    rows.into_iter().map(project).collect()
}

// src/ngram.rs:L211-L236. The first unfiltered row is (id0, id1),
// (id0, id2), ... in the actual signature table's traversal order. Only
// accept an instance whose order matches our input, then use it unchanged.
fn ordered_index(rows: &[Record]) -> NGramIndex {
    for _ in 0..256 {
        let mut index = NGramIndex::new(None, None);
        for r in rows {
            index.add(&r.id, &r.content);
        }
        let ids: Vec<_> = rows
            .iter()
            .filter(|r| index.contains(&r.id))
            .map(|r| &r.id)
            .collect();
        assert_eq!(ids.len(), index.len());
        assert!(ids.len() <= 3);
        if ids.len() < 2 {
            return index;
        }
        let pairs = index.find_similar_pairs(0.0);
        let order =
            std::iter::once(&pairs[0].0).chain(pairs.iter().take(ids.len() - 1).map(|p| &p.1));
        if order.eq(ids) {
            return index;
        }
    }
    panic!("requested signature order not observed");
}

fn indexes(rows: &[Record], index: &NGramIndex, tags: &Tags, aura: &Aliases) -> Value {
    let members: BTreeSet<_> = rows
        .iter()
        .filter(|r| index.contains(&r.id))
        .map(|r| &r.id)
        .collect();
    assert_eq!(members.len(), index.len());
    let buckets: BTreeMap<_, _> = tags
        .iter()
        .map(|(tag, ids)| (tag, ids.iter().collect::<BTreeSet<_>>()))
        .collect();
    let aliases: BTreeMap<_, _> = aura.iter().collect();
    json!({"ngram": members, "tags": buckets, "aura": aliases})
}

fn reopen(dir: &Path) -> Records {
    let store = CognitiveStore::new(dir).unwrap();
    let rows = store.load_all().unwrap();
    store.close().unwrap();
    rows
}

// src/cognitive_store.rs:L254-L370,L423-L445,L468-L487. Check every prefix
// against a fresh upstream reader. A survivor can be updated more than once.
fn frames(
    journal: &[u8],
    prefix: &[u8],
    mut replay: Records,
    reopened: &Records,
    project: Projection,
) -> Vec<Value> {
    #[derive(serde::Deserialize)]
    struct Batch {
        u: Vec<Record>,
        d: Vec<String>,
    }

    let mut bytes = journal.strip_prefix(prefix).unwrap();
    let mut frames = vec![];
    while !bytes.is_empty() {
        assert_eq!(bytes[0], 6);
        let len = u32::from_le_bytes(bytes[1..5].try_into().unwrap()) as usize;
        let crc = u32::from_le_bytes(bytes[5..9].try_into().unwrap());
        let payload = &bytes[9..9 + len];
        assert_eq!(crc32fast::hash(payload), crc);
        let batch: Batch = serde_json::from_slice(payload).unwrap();
        for id in &batch.d {
            assert!(replay.remove(id).is_some());
        }
        let mut upserts = vec![];
        for row in batch.u {
            upserts.push(row.id.clone());
            assert!(replay.insert(row.id.clone(), row).is_some());
        }
        upserts.sort();
        bytes = &bytes[9 + len..];

        let dir = tempfile::tempdir().unwrap();
        fs::write(
            dir.path().join("brain.cog"),
            &journal[..journal.len() - bytes.len()],
        )
        .unwrap();
        assert_eq!(replay, reopen(dir.path()));
        frames.push(
            json!({"upserts": upserts, "deletes": batch.d, "records": snapshot(&replay, project)}),
        );
    }
    assert_eq!(&replay, reopened);
    frames
}

fn capture(name: &str, rows: &[Record], closed: bool) -> Value {
    capture_with(name, rows, closed, project)
}

fn capture_with(name: &str, rows: &[Record], closed: bool, project: Projection) -> Value {
    let dir = tempfile::tempdir().unwrap();
    let store = CognitiveStore::new(dir.path()).unwrap();
    let log = dir.path().join("brain.cog");
    let mut records = Records::new();
    let mut index = ordered_index(rows);
    let mut tags = Tags::new();
    let mut aura = Aliases::new();
    for r in rows {
        assert!(r.id.is_ascii() && r.id.len() == 12 && r.namespace == NS);
        store.append_store(r).unwrap();
        for tag in &r.tags {
            tags.entry(tag.clone()).or_default().insert(r.id.clone());
        }
        if let Some(alias) = &r.aura_id {
            assert!(aura.insert(alias.clone(), r.id.clone()).is_none());
        }
        assert!(records.insert(r.id.clone(), r.clone()).is_none());
    }
    let before = records.clone();
    let initial = indexes(rows, &index, &tags, &aura);
    let prefix = fs::read(&log).unwrap();
    if closed {
        store.close().unwrap();
    }
    let result = consolidate(&mut records, &mut index, &mut tags, &mut aura, &store);
    let after = indexes(rows, &index, &tags, &aura);
    store.close().unwrap();
    drop(store);
    let journal = fs::read(&log).unwrap();
    let reopened = reopen(dir.path());
    assert_eq!(records, reopened);
    if closed {
        assert_eq!(before, records);
        assert_eq!(initial, after);
        assert_eq!(prefix, journal);
    }
    let frames = frames(&journal, &prefix, before, &reopened, project);
    assert_eq!(result.merged, frames.len());
    assert_eq!(result.merged_ids.len(), frames.len());
    for (frame, id) in frames.iter().zip(&result.merged_ids) {
        assert_eq!(frame["deletes"], json!([id]));
    }
    json!({
        "name": name,
        "input": {"namespace": NS, "closed": closed, "records": rows.iter().map(project).collect::<Vec<_>>()},
        "expected": {
            "checked": result.checked, "merged": result.merged, "mergedIds": result.merged_ids,
            "records": snapshot(&records, project), "indexes": after, "frames": frames, "reopened": snapshot(&reopened, project)
        }
    })
}

fn pair(name: &str, left: Record, right: Record) -> Value {
    capture(name, &[left, right], false)
}

fn text(name: &str, left: &str, right: &str) -> Value {
    let mut z = node(Z, 0.5);
    let mut a = node(A, 0.5);
    z.content = left.into();
    a.content = right.into();
    pair(name, z, a)
}

fn fact(id: &str, content: &str) -> Record {
    Record {
        content: content.into(),
        pinned: false,
        ..node(id, 0.5)
    }
}

fn fact_cases(cases: &mut Vec<Value>) {
    let orchard = "The orchard has a green gate";
    let pin = "The pin is on the bulletin board";
    let mut early = fact(Z, orchard);
    let mut late = fact(A, orchard);
    early.set_validity(Some(10.0), Some(20.0)).unwrap();
    late.set_validity(Some(30.0), Some(40.0)).unwrap();
    for (row, visible) in [(&early, [true, false]), (&late, [false, true])] {
        assert_eq!([15.0, 35.0].map(|at| row.is_valid_at(at)), visible);
    }
    let mut pinned = fact(Z, pin);
    pinned.pinned = true;
    let mut decisions = fact(A, pin);
    decisions.level = Level::Decisions;

    // Reverse the actual signature order, keeping the IDs and facts bound.
    for (name, left, right) in [
        (
            "sign",
            fact(Z, "The balance is +10 USD"),
            fact(A, "The balance is -10 USD"),
        ),
        (
            "roles",
            fact(
                Z,
                "The owner is Alice and the reviewer is Bob and both agreed.",
            ),
            fact(
                A,
                "The owner is Bob and the reviewer is Alice and both agreed.",
            ),
        ),
        ("time", early.clone(), late),
        ("pin", pinned.clone(), decisions),
    ] {
        let mut rows = [left, right];
        cases.push(capture_with(
            &format!("{name}-z-a"),
            &rows,
            false,
            project_fact,
        ));
        rows.reverse();
        cases.push(capture_with(
            &format!("{name}-a-z"),
            &rows,
            false,
            project_fact,
        ));
    }

    let pair = |name: &str, left, right| capture_with(name, &[left, right], false, project_fact);
    cases.push(pair(
        "explicit-unpinned",
        fact(Z, orchard),
        fact(A, orchard),
    ));
    for (name, from, until) in [
        ("same-window", Some(10.0), Some(20.0)),
        ("missing-start", None, Some(20.0)),
        ("missing-end", Some(10.0), None),
    ] {
        let mut right = fact(A, orchard);
        right.set_validity(from, until).unwrap();
        cases.push(pair(name, early.clone(), right));
    }

    let mut retrieved = fact(A, orchard);
    retrieved.source_type = "retrieved".into();
    cases.push(pair("different-source", fact(Z, orchard), retrieved));
    let mut linked = fact(A, orchard);
    linked.add_typed_connection(Z, 0.4, "related");
    cases.push(pair("different-links", fact(Z, orchard), linked));
    let mut also_pinned = fact(A, pin);
    also_pinned.pinned = true;
    cases.push(pair("both-pinned", pinned, also_pinned));
    cases.push(pair(
        "balance-control",
        fact(Z, "The balance is 10 USD"),
        fact(A, "The balance is 11 USD"),
    ));
}

fn main() {
    let z = node(Z, 0.5);
    let a = node(A, 0.5);
    let mut cases = vec![
        pair("tie-z-a", z.clone(), a.clone()),
        pair("tie-a-z", a.clone(), z.clone()),
        capture(
            "strength-overtakes-third",
            &[z.clone(), node(B, 0.5), node(A, 0.6)],
            false,
        ),
    ];

    // The first frame changes both the survivor's conflict type and
    // the third record's inbound references. Its tag buckets stay live.
    let mut first = node(Z, 0.9);
    first.aura_id = Some("north".into());
    first.tags = vec!["sky".into()];
    first.add_connection(A, 0.2);
    let mut second = node(B, 0.3);
    second.aura_id = Some("polar".into());
    second.tags = vec!["sky".into(), "night".into()];
    second.level = Level::Decisions;
    second.activation_count = 2;
    second.add_typed_connection(A, 0.8, "contradicts");
    let mut third = node(A, 0.7);
    third.caused_by_id = Some(B.into());
    third.add_typed_connection(B, 0.4, "causal");
    let linked = [first, second, third];
    cases.push(capture("transferred-conflict", &linked, false));
    cases.push(capture("closed-writer", &linked, true));

    let mut forward = z.clone();
    forward.add_typed_connection(A, 0.1, "weak-CONTRAdiction");
    cases.push(pair("forward-contradiction", forward, a.clone()));
    let mut reverse = a.clone();
    reverse
        .connection_types
        .insert(Z.into(), "in-ConFLict-with".into());
    cases.push(pair("reverse-conflict-type-only", z.clone(), reverse));
    let mut typed = z.clone();
    typed
        .connection_types
        .insert(A.into(), "pre-REFUTation".into());
    cases.push(pair("forward-refutation-type-only", typed, a.clone()));

    let mut scar = node(Z, 0.1);
    scar.tags = vec![SUPPORT.into(), REFUTE.into()];
    scar.source_type = "generated".into();
    let mut plain = a.clone();
    plain.tags = vec![REFUTE.to_ascii_uppercase()];
    cases.push(pair("scar-left", scar.clone(), plain.clone()));
    cases.push(pair("scar-right", plain, scar.clone()));
    let mut other = a.clone();
    other.tags = vec![REFUTE.into()];
    cases.push(pair("both-scars", scar.clone(), other));
    scar.content = FACT.into();
    other = a.clone();
    other.content = FACT.replace("is reviewed", "is not reviewed");
    cases.push(pair("scar-does-not-erase-negation", scar, other));

    for (name, strong, weak) in [
        ("recorded-beats-retrieved", "retrieved", "recorded"),
        ("retrieved-beats-inferred", "inferred", "retrieved"),
        ("inferred-beats-generated", "generated", "inferred"),
        ("unknown-is-retrieved", "retrieved", "RECORDED"),
        ("unknown-beats-inferred", "inferred", "custom"),
    ] {
        let mut left = node(Z, 0.9);
        left.source_type = strong.into();
        let mut right = node(A, 0.1);
        right.source_type = weak.into();
        cases.push(pair(name, left, right));
    }

    // For these records the fourth successor still ties, the fifth wins.
    let adjacent = f32::from_bits(0.5_f32.to_bits() + 4);
    for (name, left, right) in [
        ("salience-lower-clamp", -1.0, 0.0),
        ("salience-upper-clamp", 1.0, 2.0),
        ("salience-rounded-tie", 0.5, adjacent),
        ("salience-next-wins", 0.5, adjacent.next_up()),
    ] {
        let mut first = z.clone();
        let mut second = a.clone();
        first.salience = left;
        second.salience = right;
        cases.push(pair(name, first, second));
    }

    let mut first = z.clone();
    first.activation_count = 20;
    let mut second = a.clone();
    second.activation_count = 21;
    cases.push(pair("activations-capped", first, second));
    let mut connected = a.clone();
    connected.add_typed_connection(Z, 0.01, "related");
    let mut unindexed = node(B, 0.5);
    unindexed.content = "!".into();
    cases.push(capture(
        "one-weak-link-and-unindexed-row",
        &[node(Z, 0.505), connected, unindexed],
        false,
    ));

    let sentence = "in the first week after deployment";
    cases.extend([
        text(
            "threshold-109-of-128",
            sentence,
            "in the week first after deployment",
        ),
        text(
            "threshold-108-of-128",
            sentence,
            "in the first week deployment after",
        ),
        text(
            "case-punctuation-repetition",
            FACT,
            &format!("{}! Reviewed.", FACT.to_uppercase()),
        ),
        text("identifier", "foo_bar", "foo bar"),
        text("number", FACT, &FACT.replace("plan 12", "plan 13")),
        text(
            "cyrillic-negation",
            FACT,
            &FACT.replace("is reviewed", "is не reviewed"),
        ),
        // MinHash strips the combining dot from the lowercase form of İ.
        // Splitting the original text before lowercasing retains that dot.
        text("lowercase-after-tokenization", "İ", "i"),
    ]);

    fact_cases(&mut cases);

    let fixture = json!({
        "schemaVersion": 1, "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
        "sourceAnchor": "src/consolidation.rs:L12-L190",
        "threshold": CONSOLIDATION_THRESHOLD, "softThreshold": CONSOLIDATION_SOFT_THRESHOLD,
        "cases": cases
    });
    println!("{}", serde_json::to_string_pretty(&fixture).unwrap());
}
