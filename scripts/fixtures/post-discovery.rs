// Run in a temporary archive of COMMIT with the visibility and clock changes
// in the fixtures README. The clock for scheduling and archival is NOW.
use aura::{
    background_brain::{BackgroundBrain, MaintenanceConfig, MaintenanceHotspots},
    cognitive_store::CognitiveStore,
    consolidation::CONSOLIDATION_THRESHOLD,
    maintenance_service::MaintenanceService,
    ngram::NGramIndex,
    trust::TagTaxonomy,
    Level, Record,
};
use parking_lot::RwLock;
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap, HashSet};

const COMMIT: &str = "739081e6d9c5ed3b1411f97ac27ea663be36e29f";
const NOW: &str = "2026-02-28T12:00:00Z";
const OLD: &str = "2025-12-20T08:00:00Z";
const CACHE: &str = "web-search-cache";
const TODO: &str = "todo-item";
const TASK: &str = "scheduled-task";

fn id(n: u16) -> String {
    format!("{n:012x}")
}

fn node(n: u16, content: &str, tags: &[&str]) -> Record {
    Record {
        id: id(n),
        namespace: "ops".into(),
        tags: tags.iter().map(|s| s.to_string()).collect(),
        strength: 0.6,
        salience: 0.4,
        activation_count: 2,
        pinned: false,
        created_at: 10.0,
        last_activated: 10.0,
        confidence: 0.85,
        support_mass: 2,
        ..Record::new(content.into(), Level::Working)
    }
}

fn meta(mut r: Record, fields: &[(&str, &str)]) -> Record {
    for &(key, value) in fields {
        assert!(r.metadata.insert(key.into(), value.into()).is_none());
    }
    r
}

fn links(mut r: Record, edges: &[(u16, f32)]) -> Record {
    for &(target, weight) in edges {
        r.add_connection(&id(target), weight);
    }
    r
}

fn bits(n: f32) -> String {
    format!("{:08x}", n.to_bits())
}

fn project(r: &Record) -> Value {
    let weights: BTreeMap<_, _> = r.connections.iter().collect();
    let connections: Vec<_> = weights
        .into_iter()
        .map(|(id, weight)| json!({"id":id,"weight":bits(*weight)}))
        .collect();
    json!({
        "id":r.id, "content":r.content, "tags":r.tags,
        "strength":bits(r.strength), "salience":bits(r.salience),
        "activationCount":r.activation_count, "pinned":r.pinned, "connections":connections,
        "status":r.metadata.get("status"), "timestamp":r.metadata.get("timestamp"),
        "createdAtMetadata":r.metadata.get("created_at"), "completedAt":r.metadata.get("completed_at"),
        "dueDate":r.metadata.get("due_date"), "description":r.metadata.get("description"),
        "completed":r.metadata.get("completed")
    })
}

fn replay(name: &str, rows: &[Record], config: &MaintenanceConfig) -> Value {
    // New indexes, randomized adjacency maps, storage and background state per run.
    let dir = tempfile::tempdir().unwrap();
    let store = CognitiveStore::new(dir.path()).unwrap();
    store.append_atomic_upserts(rows).unwrap();
    let mut records = HashMap::new();
    let mut ngram = NGramIndex::new(None, None);
    let mut tags: HashMap<String, HashSet<String>> = HashMap::new();
    for row in rows {
        let mut r = row.clone();
        r.connections = row
            .connections
            .iter()
            .map(|(k, v)| (k.clone(), *v))
            .collect();
        ngram.add(&r.id, &r.content);
        for tag in &r.tags {
            tags.entry(tag.clone()).or_default().insert(r.id.clone());
        }
        assert!(records.insert(r.id.clone(), r).is_none(), "{name}");
    }
    // No competing, approximate or tied candidates in the regular fixtures.
    let pairs = ngram.find_similar_pairs(CONSOLIDATION_THRESHOLD);
    assert!(pairs.len() <= 1, "{name}");
    for (a, b, _) in &pairs {
        let (left, right) = (&records[a], &records[b]);
        assert_eq!(left.content, right.content, "{name}");
        assert_ne!(left.importance(), right.importance(), "{name}");
    }
    let records = RwLock::new(records);
    let bg = BackgroundBrain::new();
    let mut hotspots = MaintenanceHotspots::default();
    let result = MaintenanceService::run_post_discovery_phases(
        &records,
        &RwLock::new(ngram),
        &RwLock::new(tags),
        &RwLock::new(HashMap::new()),
        &store,
        Some(&bg),
        config,
        &TagTaxonomy::default(),
        &mut Default::default(),
        &mut hotspots,
    );
    store.flush().unwrap();
    let persisted = store.load_all().unwrap();
    store.close().unwrap();
    let records = records.read();
    assert_eq!(persisted, *records, "{name}: disk replay");
    let merged = result.consolidation.native_merged;
    let archived = result.records_archived;
    let mut removed = result.removed_ids;
    removed.sort_unstable();
    let absent: Vec<_> = rows
        .iter()
        .filter(|r| !records.contains_key(&r.id))
        .map(|r| &r.id)
        .collect();
    assert_eq!(removed.iter().collect::<Vec<_>>(), absent, "{name}");
    assert_eq!(removed.len(), merged + archived, "{name}");
    assert_eq!(hotspots.records_after_cycle, records.len(), "{name}");
    assert_eq!(
        hotspots.task_reminders_found,
        result.task_reminders.len(),
        "{name}"
    );
    assert_eq!(
        hotspots.cross_connections_found, result.cross_connections,
        "{name}"
    );
    assert_eq!(
        bg.last_cross_connections.read().len(),
        result.cross_connections,
        "{name}"
    );
    let mut survivors: Vec<_> = persisted.values().collect();
    survivors.sort_unstable_by_key(|r| &r.id);
    json!({
        "merged":merged, "archived":archived, "removedIds":removed,
        "connections":result.cross_connections, "reminders":result.task_reminders,
        "records":survivors.into_iter().map(project).collect::<Vec<_>>()
    })
}

fn sample(name: &str, mut rows: Vec<Record>, config: MaintenanceConfig) -> Value {
    rows.sort_unstable_by_key(|r| r.id.clone());
    let input = json!({
        "consolidationEnabled":config.consolidation_enabled,
        "synthesisEnabled":config.synthesis_enabled,
        "archivalEnabled":config.archival_enabled,
        "records":rows.iter().map(project).collect::<Vec<_>>()
    });
    let expected = replay(name, &rows, &config);
    for _ in 1..4 {
        assert_eq!(expected, replay(name, &rows, &config), "{name}: drift");
    }
    json!({"name":name, "input":input, "expected":expected})
}

fn case(name: &str, rows: Vec<Record>) -> Value {
    sample(name, rows, MaintenanceConfig::default())
}

fn copies() -> Vec<Record> {
    let text = "The evening dispatch team checks the west loading bay for loose pallets before the final forklift inspection.";
    vec![
        Record {
            strength: 0.32,
            activation_count: 3,
            ..node(1, text, &[])
        },
        Record {
            strength: 0.77,
            activation_count: 8,
            ..node(2, text, &[])
        },
    ]
}

fn chain() -> Vec<Record> {
    vec![
        links(node(3, "Wind gauge", &[]), &[(4, 0.75)]),
        links(node(4, "Harbor log", &[]), &[(3, 0.25), (5, 0.3)]),
        node(5, "Sailing route", &[]),
    ]
}

fn cache(n: u16, text: &str, stamp: &str) -> Record {
    meta(node(n, text, &[CACHE]), &[("timestamp", stamp)])
}

fn finished(n: u16, text: &str, tag: &str, status: &str, at: &str) -> Record {
    meta(
        node(n, text, &[tag]),
        &[("status", status), ("completed_at", at)],
    )
}

fn active(n: u16, text: &str, due: &str, salience: f32) -> Record {
    meta(
        Record {
            salience,
            ..node(n, text, &[TASK])
        },
        &[("status", "active"), ("due_date", due)],
    )
}

fn switches(cases: &mut Vec<Value>) {
    // The task loses one edge at archival but never points into a two-hop path.
    let mut rows = copies();
    rows.extend(chain());
    rows.extend([
        cache(6, "Fuel price history", OLD),
        finished(7, "Dispose of old rope", TODO, "done", OLD),
        links(
            active(8, "Inspect the dock", "2026-02-28", 0.6),
            &[(6, 0.8)],
        ),
    ]);
    for (name, consolidation_enabled, synthesis_enabled, archival_enabled) in [
        ("all-phases", true, true, true),
        ("without-consolidation", false, true, true),
        ("without-synthesis", true, false, true),
        ("without-archival", true, true, false),
        ("consolidation-and-reminders", true, false, false),
        ("synthesis-and-reminders", false, true, false),
        ("archival-and-reminders", false, false, true),
        ("reminders-only", false, false, false),
    ] {
        let config = MaintenanceConfig {
            consolidation_enabled,
            synthesis_enabled,
            archival_enabled,
            ..Default::default()
        };
        let row = sample(name, rows.clone(), config);
        let result = &row["expected"];
        assert_eq!(
            result["merged"],
            usize::from(consolidation_enabled),
            "{name}"
        );
        assert_eq!(
            result["archived"],
            2 * usize::from(archival_enabled),
            "{name}"
        );
        assert_eq!(
            result["connections"],
            usize::from(synthesis_enabled),
            "{name}"
        );
        assert_eq!(
            result["reminders"],
            json!(["Due today: Inspect the dock"]),
            "{name}"
        );
        cases.push(row);
    }
}

fn consolidation(cases: &mut Vec<Value>) {
    cases.push(case("empty", vec![]));
    cases.push(case(
        "ordinary",
        vec![
            node(1, "Ink colors", &["stationery", "blue"]),
            node(2, "Visitor hours", &[]),
        ],
    ));
    cases.push(case("higher-strength-survives", copies()));
    let mut rows = copies();
    rows[0].strength = 0.91;
    rows[1].strength = 0.8;
    cases.push(case("strength-capped", rows));
    let mut rows = copies();
    rows[0].strength = 0.7;
    rows[0].activation_count = 20;
    cases.push(case("activations-outweigh-strength", rows));
}

fn connections(cases: &mut Vec<Value>) {
    cases.push(case("single-path", chain()));
    let mut rows = chain();
    rows[2].add_connection(&id(4), 0.95);
    cases.push(case("both-directions", rows));
    let mut rows = chain();
    rows[0].add_connection(&id(5), 0.0);
    cases.push(case("zero-weight-shortcut", rows));
    let mut rows = chain();
    rows[1].add_connection(&id(6), 0.0);
    rows[1].add_connection(&id(7), 0.55);
    rows.push(node(6, "Storage shed", &[]));
    rows.push(node(7, "Life vests", &[]));
    cases.push(case("three-targets", rows));
    cases.push(case(
        "archive-edge-cleanup",
        vec![
            links(
                node(1, "Inspection log", &[]),
                &[(2, 0.2), (3, 0.6), (4, 0.3), (15, 0.75)],
            ),
            cache(2, "Map tile", OLD),
            finished(3, "Paint the fence", TASK, "cancelled", OLD),
            node(4, "Garden layout", &[]),
        ],
    ));
}

fn archival(cases: &mut Vec<Value>) {
    cases.push(case(
        "cache-cutoff",
        vec![
            cache(1, "Tides", "2026-02-27T11:59:59.999999999Z"),
            cache(2, "Cloud cover", "2026-02-27T12:00:00Z"),
            cache(3, "Surf forecast", "2026-02-27T12:00:00.000000001Z"),
        ],
    ));
    cases.push(case(
        "age-sources",
        vec![
            node(1, "Timetable", &[CACHE]),
            meta(node(2, "Crane positions", &[CACHE]), &[("created_at", NOW)]),
            meta(cache(3, "Flight status", OLD), &[("created_at", NOW)]),
            meta(cache(4, "Rail disruptions", NOW), &[("created_at", OLD)]),
        ],
    ));
    cases.push(case(
        "pinned",
        vec![
            Record {
                pinned: true,
                ..cache(1, "Ice warnings", OLD)
            },
            Record {
                pinned: true,
                ..finished(2, "Test the boiler", TASK, "done", OLD)
            },
            cache(3, "Road closures", OLD),
        ],
    ));
    cases.push(case(
        "salience-cutoff",
        vec![
            Record {
                salience: 0.7_f32.next_down(),
                ..cache(1, "Sensor reading", OLD)
            },
            Record {
                salience: 0.7,
                ..cache(2, "Tower height", OLD)
            },
            Record {
                salience: 0.9,
                ..finished(3, "Review budget", TODO, "done", OLD)
            },
        ],
    ));
    cases.push(case(
        "completion-cutoff",
        vec![
            finished(
                1,
                "Check manifests",
                TASK,
                "done",
                "2026-01-29T11:59:59.999999999Z",
            ),
            finished(2, "Sort boxes", TODO, "completed", "2026-01-29T12:00:00Z"),
            finished(
                3,
                "Order books",
                TASK,
                "cancelled",
                "2026-01-29T12:00:00.000000001Z",
            ),
        ],
    ));
    cases.push(case(
        "completion-statuses",
        vec![
            finished(1, "Close service desk", TASK, "done", OLD),
            finished(2, "Read meter", TODO, "archived", OLD),
            finished(3, "Finish inventory", TASK, "completed", OLD),
            finished(4, "Wash tiles", TODO, "cancelled", OLD),
        ],
    ));
    cases.push(case(
        "completion-before-age-fallback",
        vec![
            meta(
                finished(1, "Fold linen", TODO, "done", NOW),
                &[("timestamp", OLD)],
            ),
            meta(
                finished(2, "Unpack supplies", TASK, "completed", OLD),
                &[("timestamp", NOW)],
            ),
        ],
    ));
    cases.push(case(
        "overlapping-rules",
        vec![meta(
            node(1, "Restock flour", &[TASK, CACHE, TODO]),
            &[
                ("status", "completed"),
                ("completed_at", OLD),
                ("timestamp", OLD),
            ],
        )],
    ));
    // 11 eligible plans with identical times. The default quota keeps 10,
    // including the pinned record. A non-matching finding stays untouched.
    let mut plans: Vec<_> = [
        "Bridge rail",
        "Fountain pump",
        "Market stall",
        "Bike rack",
        "Museum roof",
        "Sidewalk lamps",
        "Fire exit",
        "Solar array",
        "Window locks",
        "Town clock",
        "Picnic table",
    ]
    .into_iter()
    .enumerate()
    .map(|(i, text)| node(i as u16 + 1, text, &["action-plan"]))
    .collect();
    plans[0].pinned = true;
    plans.push(node(12, "Seal migration", &["research-finding"]));
    cases.push(case("keep-recent-tied-plans", plans));
}

fn schedule(cases: &mut Vec<Value>) {
    const PAST: &str = "2026-02-27T23:59:59Z";
    const TODAY: &str = "2026-02-28";
    const TOMORROW: &str = "2026-03-01";
    cases.push(case(
        "today",
        vec![active(1, "Water seedlings", TODAY, 0.4)],
    ));
    cases.push(case(
        "tomorrow",
        vec![active(1, "Deliver parcel", "2026-03-01T18:00:00Z", 0.7)],
    ));
    cases.push(case(
        "overdue",
        vec![active(1, "Confirm tickets", PAST, 0.25)],
    ));
    cases.push(case(
        "later",
        vec![active(1, "Review schedule", "2026-03-02", 1.0)],
    ));
    cases.push(case(
        "inactive",
        vec![
            meta(
                node(1, "Find key", &[TASK]),
                &[("status", "pending"), ("due_date", TODAY)],
            ),
            meta(node(2, "Open blinds", &[TASK]), &[("due_date", TOMORROW)]),
            meta(node(3, "Call florist", &[TASK]), &[("status", "active")]),
            meta(
                node(4, "Reserve table", &[TODO]),
                &[("status", "active"), ("due_date", PAST)],
            ),
            meta(
                finished(5, "Set alarm", TASK, "completed", NOW),
                &[("due_date", TODAY), ("completed", "true")],
            ),
        ],
    ));
    cases.push(case(
        "ordered-reminders",
        vec![
            active(1, "Replace gasket", TOMORROW, 0.92),
            active(2, "Draw curtains", TODAY, 0.65),
            active(3, "Update roster", PAST, 0.15),
            active(4, "Check stores", TOMORROW, 0.3),
            meta(
                active(5, "Review contracts", "2026-02-25T20:00:00Z", 0.58),
                &[("description", "核对采购单"), ("completed", "false")],
            ),
        ],
    ));
}

fn main() {
    let mut cases = vec![];
    consolidation(&mut cases);
    connections(&mut cases);
    archival(&mut cases);
    schedule(&mut cases);
    switches(&mut cases);
    println!(
        "{}",
        json!({
            "schemaVersion":1, "upstreamCommit":COMMIT,
            "sourceAnchor":"src/maintenance_service.rs:L518-L619",
            "cases":cases
        })
    );
}
