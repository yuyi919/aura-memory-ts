// Synthetic public-API observations. Preserve the old failures as evidence only.
use aura::{ngram::NGramIndex, Aura, Level};
use serde_json::{json, Value};
use std::time::Duration;

fn state(a: &Aura, ids: &[&str]) -> Value {
    let mut visible = vec![];
    for id in ids {
        if let Some(r) = a.get(id) {
            visible.push(json!([r.content, r.valid_from, r.valid_until, r.pinned]));
        }
    }
    json!(visible)
}
fn by_date(a: &Aura) -> Vec<usize> {
    [15.0, 35.0]
        .iter()
        .map(|&at| {
            a.recall_as_of("orchard", at, Some(5), None, Some(false), Some(&["lab"]))
                .unwrap()
                .len()
        })
        .collect()
}
fn run(case: &str, s: &str, t: &str) -> Value {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().to_str().unwrap();
    let a = Aura::open(path).unwrap();
    let insert = |text: &str, first: bool| {
        if case == "time" {
            let from = if first { 10.0 } else { 30.0 };
            return a
                .store_temporal(
                    text,
                    Some(from),
                    Some(from + 10.0),
                    Some(Level::Working),
                    None,
                    Some("lab"),
                )
                .unwrap();
        }
        let pinned = case == "pin" && first;
        let level = if case == "pin" && !first {
            Level::Decisions
        } else {
            Level::Working
        };
        a.store(
            text,
            Some(level),
            None,
            Some(pinned),
            None,
            None,
            None,
            Some(false),
            None,
            Some("lab"),
            None,
        )
        .unwrap()
    };
    let r = insert(s, true);
    let q = insert(t, false);
    assert_ne!(r.id, q.id);
    let ids: [&str; 2] = [&r.id, &q.id];
    let mut n = NGramIndex::new(None, None);
    n.add(&r.id, s);
    n.add(&q.id, t);
    let score = n.find_similar_pairs(0.)[0].2;
    let before = state(&a, &ids);
    let q1 = (case == "time").then(|| by_date(&a));
    let result = a.consolidate().unwrap();
    let after = state(&a, &ids);
    let q2 = (case == "time").then(|| by_date(&a));
    a.close().unwrap();
    drop(a);
    let reopened = Aura::open(path).unwrap();
    let disk = state(&reopened, &ids);
    let q3 = (case == "time").then(|| by_date(&reopened));
    reopened.close().unwrap();
    json!({"case":case,"standaloneMinHash":score,"before":before,"stats":result,"after":after,"reopened":disk,"asOf15and35":[q1,q2,q3]})
}
fn pin_check() -> Value {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().to_str().unwrap();
    let a = Aura::open(path).unwrap();
    let mut ids = Vec::new();
    for (i, l) in [
        Level::Working,
        Level::Decisions,
        Level::Domain,
        Level::Identity,
    ]
    .into_iter()
    .enumerate()
    {
        let text = format!("Ordinary green orchard note number {i}");
        let row = a
            .store(
                &text,
                Some(l),
                None,
                Some(false),
                None,
                None,
                None,
                Some(false),
                None,
                Some("lab"),
                None,
            )
            .unwrap();
        assert_eq!(row.level, l);
        assert!(!row.pinned);
        ids.push(row.id);
    }
    let snapshot = |db: &Aura| {
        ids.iter()
            .map(|id| {
                let r = db.get(id).unwrap();
                (r.level.value(), r.pinned)
            })
            .collect::<Vec<_>>()
    };
    let before = snapshot(&a);
    a.close().unwrap();
    drop(a);
    let b = Aura::open(path).unwrap();
    let after = snapshot(&b);
    b.close().unwrap();
    drop(b);
    let c = Aura::open(path).unwrap();
    let again = snapshot(&c);
    c.close().unwrap();
    json!({"case":"explicit-pin-false","before":before,"reopened":after,"secondOpen":again})
}
fn association(extra: bool) -> Value {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().to_str().unwrap();
    let a = Aura::open(path).unwrap();
    let insert = |i, ns: &str, shared| {
        a.store(
            &format!("Garden record {i}"),
            Some(Level::Working),
            if shared {
                Some(vec!["quartz".to_string()])
            } else {
                None
            },
            Some(false),
            None,
            None,
            None,
            Some(false),
            None,
            Some(ns),
            None,
        )
        .unwrap()
    };
    let first = insert(0, "lab", true);
    for i in 1..20 {
        insert(i, "other", i < 9 || (i == 9 && extra));
    }
    let last = insert(20, "lab", true);
    let row = a.get(&last.id).unwrap();
    let result = json!({"case":"tag-heat","otherTagged":if extra {9}else{8},"connectedWithinLab":row.connections.contains_key(&first.id),"localWeight":row.connections.get(&first.id),"totalEdges":row.connections.len()});
    a.close().unwrap();
    result
}
fn observe() {
    for (key, s, t) in [
        ("sign", "The balance is +10 USD", "The balance is -10 USD"),
        (
            "roles",
            "The owner is Alice and the reviewer is Bob and both agreed.",
            "The owner is Bob and the reviewer is Alice and both agreed.",
        ),
        (
            "time",
            "The orchard has a green gate",
            "The orchard has a green gate",
        ),
        (
            "pin",
            "The pin is on the bulletin board",
            "The pin is on the bulletin board",
        ),
        ("control", "The balance is 10 USD", "The balance is 11 USD"),
    ] {
        println!("{}", run(key, s, t));
    }
}
fn validity(ms: u64) -> Value {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().to_str().unwrap();
    let db = Aura::open(path).unwrap();
    let start = Duration::from_millis(ms).as_secs_f64();
    let at = start.min(ms as f64 / 1000.0);
    let r = db
        .store_temporal(
            "orchard",
            Some(start),
            None,
            Some(Level::Working),
            None,
            Some("lab"),
        )
        .unwrap();
    let read = |a: &Aura| {
        let row = a.get(&r.id).unwrap();
        let hits = a
            .recall_as_of("orchard", at, Some(1), None, Some(false), Some(&["lab"]))
            .unwrap();
        json!({"validFrom":row.valid_from.unwrap().to_string(),"hits":hits.len(),"visible":row.is_valid_at(at)})
    };
    let before = read(&db);
    db.close().unwrap();
    drop(db);
    let db = Aura::open(path).unwrap();
    let after = read(&db);
    db.close().unwrap();
    json!({"at":at.to_string(),"before":before,"after":after})
}
fn maintenance(temporal: bool, disable: bool) -> Value {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().to_str().unwrap();
    let db = Aura::open(path).unwrap();
    let mut cfg = db.get_maintenance_config();
    assert!(cfg.consolidation_enabled);
    if disable {
        cfg.consolidation_enabled = false;
        db.configure_maintenance(cfg);
    }
    let mut ids = Vec::new();
    for i in 0..2 {
        let row = if temporal {
            let start = 10. + 20. * i as f64;
            db.store_temporal(
                "The orchard has a green gate",
                Some(start),
                Some(start + 10.),
                Some(Level::Working),
                None,
                Some("lab"),
            )
            .unwrap()
        } else {
            let text = if i == 0 {
                "The balance is +10 USD"
            } else {
                "The balance is -10 USD"
            };
            db.store(
                text,
                Some(Level::Working),
                None,
                None,
                None,
                None,
                None,
                None,
                None,
                Some("lab"),
                None,
            )
            .unwrap()
        };
        ids.push(row.id);
    }
    assert_ne!(ids[0], ids[1]);
    let count = |a: &Aura| ids.iter().filter(|id| a.get(id).is_some()).count();
    let before = count(&db);
    let report = db.run_maintenance();
    let after = count(&db);
    db.close().unwrap();
    drop(db);
    let reopened = Aura::open(path).unwrap();
    let disk = count(&reopened);
    reopened.close().unwrap();
    json!({"before":before,"merged":report.consolidation.native_merged,"after":after,"reopened":disk})
}

fn identity(text: &str, rules: bool, level: Option<Level>) -> Value {
    let dir = tempfile::tempdir().unwrap();
    let db = Aura::open(dir.path().to_str().unwrap()).unwrap();
    if rules {
        db.set_claim_rules_enabled(true);
    }
    let write = db
        .store(
            text,
            level,
            None,
            None,
            None,
            Some("recorded"),
            None,
            Some(false),
            None,
            Some("lab"),
            None,
        )
        .unwrap();
    let row = db.get(&write.id).unwrap();
    let records = [(row.id.clone(), row.clone())].into_iter().collect();
    let (block, _) = aura::recall::identity_block(&records, &[], &["lab"], 256);
    db.close().unwrap();
    json!({"certainty":row.metadata.get("claim_certainty"),"level":format!("{:?}", row.level),"inIdentityBlock":block.contains(text)})
}

fn main() {
    if std::env::args().nth(1).as_deref() == Some("--observe") {
        observe();
        return;
    }
    let mut cases = vec![
        json!({"issue":"UP-004","input":{"pinned":false,"levels":[1,2,3,4]},"expected":pin_check()}),
    ];
    for ms in [1118, 1128] {
        cases.push(json!({"issue":"UP-005","input":{"ms":ms},"expected":validity(ms)}));
    }
    for extra in [false, true] {
        cases.push(json!({"issue":"UP-007","input":{"otherTagged":if extra {9}else{8}},"expected":association(extra)}));
    }
    for temporal in [false, true] {
        for disable in [false, true] {
            cases.push(json!({"issue":if temporal {"UP-002"}else{"UP-001"},"input":{"temporal":temporal,"consolidationEnabled":!disable},"expected":maintenance(temporal,disable)}));
        }
    }
    for (text, rules, level) in [
        (r#"Translate "My name is Iris" into French."#, false, None),
        (r#"Translate "My name is Iris" into French."#, true, None),
        (
            r#"Translate "My name is Iris" into French."#,
            true,
            Some(Level::Working),
        ),
        ("I heard my name is Iris.", true, None),
        ("My name is Iris.", true, None),
    ] {
        let given = level.map(|l| format!("{l:?}"));
        cases.push(json!({"issue":"UP-011","input":{"text":text,"rules":rules,"level":given},"expected":identity(text, rules, level)}));
    }
    println!(
        "{}",
        json!({"schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f","sourceAnchor":"src/aura.rs:L870-L884","cases":cases})
    );
}
