use aura::{
    background_brain::{self, DecayReport, MaintenanceConfig},
    consequence::{
        CONSEQUENCE_INCONCLUSIVE_TAG as DEBT, CONSEQUENCE_REFUTE_TAG as REFUTE,
        CONSEQUENCE_SUPPORT_TAG as SUPPORT,
    },
    guards,
    trust::TagTaxonomy,
    Level, Record,
};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap};

const NS: &str = "lab";
type Records = HashMap<String, Record>;

fn decay(records: &mut Records, config: &MaintenanceConfig, taxonomy: &TagTaxonomy) -> DecayReport {
    // src/maintenance_service.rs:L98-L144, wrapped in { ... decay } in the archive.
    include!("decay/body.rs")
}

fn node(id: &str, strength: f32, tags: &[&str]) -> Record {
    Record {
        id: id.into(),
        namespace: NS.into(),
        strength,
        tags: tags.iter().map(|&s| s.into()).collect(),
        created_at: 10.0,
        last_activated: 10.0,
        ..Record::new(id.into(), Level::Working)
    }
}

fn project(r: &Record, taxonomy: &TagTaxonomy) -> Value {
    let mut record = json!({"id": r.id, "namespace": r.namespace, "content": r.content});
    if !r.tags.is_empty() {
        record["tags"] = json!(r.tags);
    }
    if let Some(start) = r.valid_from {
        record["validFrom"] = json!(start);
    }
    if let Some(end) = r.valid_until {
        record["validUntil"] = json!(end);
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
        "strength": r.strength, "activationCount": r.activation_count,
        "connections": connections, "connectionTypes": kinds
    });
    if let Some(id) = &r.aura_id {
        graph["auraId"] = json!(id);
    }
    if let Some(id) = &r.caused_by_id {
        graph["causedById"] = json!(id);
    }
    json!({
        "graph": graph, "pinned": r.pinned, "supersededAt": r.superseded_at,
        "archiveProtected": guards::is_archive_protected(&r.tags, taxonomy)
    })
}

fn snapshot(records: &Records, taxonomy: &TagTaxonomy) -> Vec<Value> {
    let mut rows: Vec<_> = records.values().collect();
    rows.sort_by_key(|r| &r.id);
    rows.into_iter().map(|r| project(r, taxonomy)).collect()
}

fn case(name: &str, rows: Vec<Record>, steps: &[bool], taxonomy: &TagTaxonomy) -> Value {
    let mut records = Records::new();
    for r in rows {
        assert!(records.insert(r.id.clone(), r).is_none());
    }
    let input = json!({"namespace": NS, "records": snapshot(&records, taxonomy), "steps": steps});
    let mut expected = vec![];
    for &decay_enabled in steps {
        let config = MaintenanceConfig {
            decay_enabled,
            reflect_enabled: false,
            insights_enabled: false,
            ..Default::default()
        };
        let mut before: Vec<_> = records.keys().cloned().collect();
        let report = decay(&mut records, &config, taxonomy);
        before.retain(|id| !records.contains_key(id));
        before.sort();
        assert_eq!(before.len(), report.archived);
        expected.push(json!({
            "decayed": u32::try_from(report.decayed).unwrap(),
            "archived": u32::try_from(report.archived).unwrap(),
            "archivedIds": before, "records": snapshot(&records, taxonomy)
        }));
    }
    json!({"name": name, "input": input, "expected": expected})
}

fn main() {
    let default = TagTaxonomy::default();
    let custom = TagTaxonomy {
        archive_protected_tags: ["vault".to_string()].into(),
        ..default.clone()
    };
    let mut cases = vec![case("empty", vec![], &[false, true], &default)];

    let mut source = node("source", 1.0, &[]);
    source.add_typed_connection("weak", 0.75, "causal");
    source.add_connection("ghost", 0.01);
    cases.push(case(
        "toggle",
        vec![source, node("weak", 0.01, &[])],
        &[false, true, false],
        &default,
    ));

    // Three adjacent confirmed inputs yield the predecessor, exact floor
    // and successor of 0.05f32. All three start above the floor.
    let at = 0.051020406_f32;
    cases.push(case(
        "alive-after-decay",
        vec![
            node("below", at.next_down(), &[SUPPORT]),
            node("equal", at, &[SUPPORT]),
            node("above", at.next_up(), &[SUPPORT]),
            node("starts-at-floor", 0.05, &[]),
        ],
        &[true, true, true],
        &default,
    ));

    cases.push(case(
        "routes-before-promotion",
        vec![
            Record {
                activation_count: u32::MAX,
                ..node("frequent", 1.0, &[])
            },
            Record {
                level: Level::Decisions,
                ..node("debt", 0.83, &[DEBT])
            },
            Record {
                level: Level::Domain,
                ..node("confirmed", 0.83, &[DEBT, SUPPORT])
            },
        ],
        &[true],
        &default,
    ));

    cases.push(case(
        "anchors",
        vec![
            Record {
                pinned: true,
                ..node("pinned", 0.02, &[SUPPORT])
            },
            Record {
                level: Level::Identity,
                ..node("identity", 0.02, &[])
            },
            node("scar", 0.02, &[DEBT, SUPPORT, REFUTE]),
            node("uppercase", 0.02, &["CONSEQUENCE-REFUTE"]),
        ],
        &[true],
        &default,
    ));

    cases.push(case(
        "history",
        vec![
            Record {
                valid_from: Some(0.0),
                ..node("start-only", 0.04, &[])
            },
            Record {
                valid_until: Some(0.0),
                ..node("closed", 0.04, &[])
            },
            Record {
                valid_from: Some(10.0),
                valid_until: Some(4_000_000_000.0),
                ..node("future", 0.04, &[DEBT])
            },
            Record {
                superseded_at: Some(0.0),
                ..node("superseded", 0.04, &[SUPPORT])
            },
        ],
        &[true],
        &default,
    ));

    let tagged = vec![
        node("default", 0.04, &["contact"]),
        node("custom", 0.04, &["other", "vault"]),
        node("uppercase", 0.04, &["Contact"]),
    ];
    cases.push(case("default-taxonomy", tagged.clone(), &[true], &default));
    cases.push(case("custom-taxonomy", tagged, &[true], &custom));

    let mut hub = Record {
        source_type: "inferred".into(),
        aura_id: Some("external".into()),
        caused_by_id: Some("later".into()),
        ..node("hub", 0.71, &[])
    };
    let mut later = node("later", 0.06, &[]);
    later.add_connection("hub", 0.6);
    hub.add_typed_connection("later", 0.6, "causal");
    hub.add_typed_connection("before", 1.0, "associative");
    hub.connection_types
        .insert("type-only".into(), "custom".into());
    cases.push(case(
        "incoming-and-orphan-types",
        vec![
            hub,
            later,
            node("before", 0.0, &[]),
            node("type-only", 0.0, &[]),
        ],
        &[true],
        &default,
    ));

    let mut pinned = Record {
        pinned: true,
        ..node("pinned", 0.01, &[])
    };
    pinned.add_typed_connection("below", 0.05_f32.next_down(), "weak");
    pinned.add_typed_connection("equal", 0.05, "floor");
    pinned.add_connection("above", 0.05_f32.next_up());
    pinned.add_typed_connection("dangling", 0.73, "custom");
    cases.push(case(
        "edge-floor-before-scaling",
        vec![pinned],
        &[true, true],
        &default,
    ));

    let mut left = node("left", 0.0625, &["shared"]);
    let mut right = node("right", 0.75, &["shared"]);
    left.add_typed_connection("right", 0.8, "associative");
    right.add_typed_connection("left", 0.6, "associative");
    cases.push(case(
        "surviving-pair-then-archive",
        vec![left, right],
        &[true, true],
        &default,
    ));

    cases.push(case(
        "refuted-through-toggles",
        vec![
            node("bare", 0.0, &[REFUTE]),
            node("mixed", 0.01, &[REFUTE, SUPPORT, DEBT]),
            node("strong", 0.75, &[REFUTE]),
            node("support", 0.01, &[SUPPORT]),
        ],
        &[true, false, true, true],
        &default,
    ));

    let fixture = json!({
        "schemaVersion": 1,
        "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
        "sourceAnchor": "src/maintenance_service.rs:L98-L144",
        "cases": cases
    });
    println!("{}", serde_json::to_string_pretty(&fixture).unwrap());
}
