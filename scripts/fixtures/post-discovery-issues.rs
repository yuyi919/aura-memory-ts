// src/maintenance_service.rs:L518-L619 with fixture UTC clock and test-only visibility.
use aura::{
    background_brain::{BackgroundBrain, MaintenanceConfig},
    cognitive_store::CognitiveStore,
    maintenance_service::MaintenanceService,
    ngram::NGramIndex,
    trust::TagTaxonomy,
    Level, Record,
};
use parking_lot::RwLock;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};

const AT: f64 = 1_772_280_000.0;
const SOURCE: &str = "000000000001";
const VIA: &str = "000000000002";
const TASK: &str = "000000000003";

fn node(id: &str, text: &str) -> Record {
    let mut r = Record::new(text.into(), Level::Working);
    r.id = id.into();
    r.namespace = "ops".into();
    r.source_type = "recorded".into();
    r.semantic_type = "fact".into();
    r.strength = 0.75;
    r.support_mass = 2;
    r.confidence = 0.85;
    r.salience = 0.25;
    r.created_at = 10.;
    r.last_activated = 10.;
    r
}

fn sample(name: &str) -> Value {
    let mut source = node(SOURCE, "Deploy payment service");
    let mut via = node(VIA, "Audit account roles");
    let mut task = node(TASK, "Review old access request");
    source.add_connection(VIA, 0.5);
    via.add_connection(SOURCE, 0.5);
    via.add_connection(TASK, 0.5);
    task.tags.push("scheduled-task".into());
    task.metadata.insert("status".into(), "active".into());
    task.metadata.insert("due_date".into(), "2026-02-28".into());
    match name {
        "live" => {
            task.valid_from = Some(AT);
        }
        "expired" => {
            task.valid_until = Some(AT);
        }
        "not-yet-valid" => {
            task.valid_from = Some(AT + 1.);
        }
        "expired-via" => {
            via.valid_until = Some(AT);
        }
        "archived" => {
            task.tags.push("web-search-cache".into());
        }
        "archived-via" => {
            via.tags.push("web-search-cache".into());
        }
        _ => unreachable!(),
    }
    let input = json!({"from":task.valid_from,"until":task.valid_until,"viaUntil":via.valid_until,"cacheTask":task.tags.len()>1,"cacheVia":!via.tags.is_empty()});
    let dir = tempfile::tempdir().unwrap();
    let store = CognitiveStore::new(dir.path()).unwrap();
    let rows = [source, via, task];
    store.append_atomic_upserts(&rows).unwrap();
    let mut tags: HashMap<String, HashSet<String>> = HashMap::new();
    let mut index = NGramIndex::new(None, None);
    for r in &rows {
        index.add(&r.id, &r.content);
        for t in &r.tags {
            tags.entry(t.clone()).or_default().insert(r.id.clone());
        }
    }
    let records = RwLock::new(rows.into_iter().map(|r| (r.id.clone(), r)).collect());
    let bg = BackgroundBrain::new();
    let stage = MaintenanceService::run_post_discovery_phases(
        &records,
        &RwLock::new(index),
        &RwLock::new(tags),
        &RwLock::default(),
        &store,
        Some(&bg),
        &MaintenanceConfig::default(),
        &TagTaxonomy::default(),
        &mut Default::default(),
        &mut Default::default(),
    );
    store.flush().unwrap();
    let saved = store.load_all().unwrap();
    assert_eq!(saved, *records.read());
    assert_eq!(stage.consolidation.native_merged, 0);
    let visible = |id: &str| saved.get(id).is_some_and(|r| r.is_valid_at(AT));
    let hints = bg.last_cross_connections.read();
    assert_eq!(stage.cross_connections, hints.len());
    json!({"name":name,"issue":"UP-112","input":input,"expected":{"archived":stage.records_archived,
    "removedIds":stage.removed_ids,"taskVisible":visible(TASK),"viaVisible":visible(VIA),
    "reminders":stage.task_reminders,"connections":*hints}})
}

fn main() {
    let mut cases = vec![];
    for name in [
        "live",
        "expired",
        "not-yet-valid",
        "expired-via",
        "archived",
        "archived-via",
    ] {
        let value = sample(name);
        for _ in 1..8 {
            assert_eq!(value, sample(name));
        }
        cases.push(value);
    }
    println!(
        "{}",
        json!({"schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f","sourceAnchor":"src/maintenance_service.rs:L559-L617","cases":cases})
    );
}
