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

fn experience_signals() -> Vec<Value> {
    use aura::{
        experience::{ExperienceEvent, ExperienceSource, PlasticityMode},
        sdr::SDRInterpreter,
    };
    let root = tempfile::tempdir().unwrap();
    let db = Aura::open(root.path().to_str().unwrap()).unwrap();
    let mut cfg = db.get_maintenance_config();
    cfg.consolidation_enabled = false;
    db.configure_maintenance(cfg);
    let original = "The north gate of the orchard opens to visitors every Monday at 9 AM";
    let related = "The north gate of the orchard opens to visitors every Monday morning";
    let store = |text: &str| {
        db.store(
            text,
            Some(Level::Working),
            Some(vec!["orchard".into(), "gate".into(), "hours".into()]),
            None,
            None,
            Some("recorded"),
            None,
            Some(false),
            None,
            Some("lab"),
            Some("fact"),
        )
        .unwrap()
    };
    let record = store(original);
    let _related = store(related);
    let _ = db.run_maintenance();
    let belief = db
        .get_belief_for_record(&record.id)
        .expect("missing belief after maintenance");
    db.set_plasticity_mode(PlasticityMode::Limited);
    let s = SDRInterpreter::default();
    let bits = s.text_to_sdr(original, false);
    let mut rows = Vec::new();
    let changed_hour = "The north gate of the orchard opens to visitors every Monday at 8 AM";
    let never = "The north gate of the orchard never opens to visitors every Monday at 9 AM";
    let incorrect =
        "It is incorrect that the north gate of the orchard opens to visitors every Monday at 9 AM";
    let lower = original.to_lowercase();
    let upper = original.to_uppercase();
    let examples = [
        ("UP-012", "lab", original),
        ("UP-012", "lab", changed_hour),
        ("UP-012", "lab", never),
        ("UP-012", "lab", incorrect),
        ("UP-013", "other", original),
        ("UP-014", "lab", &lower),
        ("UP-014", "lab", &upper),
    ];
    for (issue, namespace, text) in examples {
        let c = db
            .capture_experience_in_namespace(
                "test",
                &[],
                text,
                None,
                ExperienceSource::ModelInference,
                namespace,
            )
            .unwrap();
        let (event, target) = match c.raw_events.as_slice() {
            [ExperienceEvent::Confirmation { belief_id, .. }] => {
                ("Confirmation", Some(*belief_id == belief.id))
            }
            [ExperienceEvent::Contradiction { belief_id, .. }] => {
                ("Contradiction", Some(*belief_id == belief.id))
            }
            [ExperienceEvent::Claim { .. }] => ("Claim", None),
            _ => panic!("unrecognized event"),
        };
        // Recompute this specific pair in both encodings. Only the event comes from capture.
        let cached_pair = s.tanimoto_sparse(&bits, &s.text_to_sdr_lowered(text, false));
        let normalized = s.tanimoto_sparse(&bits, &s.text_to_sdr(text, false));
        let input = json!({
            "original": original, "related": related, "sourceNamespace": "lab",
            "namespace": namespace, "text": text
        });
        let expected = json!({
            "event": event, "targetsOriginalBelief": target,
            "cachedPair": f64::from(cached_pair), "normalizedPair": f64::from(normalized)
        });
        rows.push(json!({"issue": issue, "input": input, "expected": expected}));
    }
    db.close().unwrap();
    rows
}

fn frozen_capture(namespace: &str, freeze: bool) -> Value {
    use aura::experience::{ExperienceSource, PlasticityMode};
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().to_str().unwrap();
    let db = Aura::open(path).unwrap();
    db.set_plasticity_mode(PlasticityMode::Limited);
    if freeze {
        db.freeze_namespace_plasticity(namespace).unwrap();
    }
    let text = "The birch orchard probably has seven gates";
    let capture = db
        .capture_experience_in_namespace(
            "test",
            &[],
            text,
            None,
            ExperienceSource::ModelInference,
            namespace,
        )
        .unwrap();
    let preview = capture.plasticity_report.clone();
    let queued = db.ingest_experience_batch(vec![capture]).unwrap();
    let maintenance = db.run_maintenance();
    let state = |handle: &Aura| {
        let (stored, count) = handle.list_memories(0, 10, None);
        assert_eq!(stored.len(), count);
        let mut rows = Vec::new();
        for entry in stored {
            let r = handle.get(&entry.id).unwrap();
            assert_eq!(r.content, text);
            rows.push(json!([r.namespace, r.source_type, f64::from(r.confidence)]));
        }
        rows
    };
    let rows = state(&db);
    db.close().unwrap();
    drop(db);
    let db = Aura::open(path).unwrap();
    let reopened = state(&db);
    db.close().unwrap();
    let expected = json!({
        "previewCount":preview.new_records_stored,"skipped":preview.skipped_reasons,
        "queued":queued,"inserted":maintenance.experience_injected,
        "rows":rows,"reopened":reopened
    });
    json!({"issue":"UP-015","input":{"namespace":namespace,"freeze":freeze,"text":text},"expected":expected})
}

fn witness(id: &str, confidence: f32) -> aura::Record {
    let mut row = aura::Record::new(format!("Orchard schedule {id}"), Level::Working);
    row.id = id.to_string();
    row.created_at = 0.0;
    row.last_activated = 0.0;
    row.tags = vec!["orchard".to_string()];
    row.confidence = confidence;
    row
}

fn belief_validity(future: bool) -> Value {
    let mut other = witness("other", 0.75);
    other.valid_from = Some(if future { 100_000_000_000.0 } else { 0.0 });
    other.valid_until = if future { None } else { Some(1.0) };
    let current = witness("current", 0.75);
    let input = json!({"validFrom":other.valid_from,"validUntil":other.valid_until});
    let clock = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_secs_f64();
    let valid = other.is_valid_at(clock);
    let records = [current, other]
        .map(|r| (r.id.clone(), r))
        .into_iter()
        .collect();
    let mut engine = aura::belief::BeliefEngine::new();
    engine.update(&records);
    let h = engine.hypothesis_for_record("current").unwrap();
    let expected = json!({
        "otherValid":valid,"groupSize":h.prototype_record_ids.len(),
        "score":f64::from(h.score),"recency":f64::from(h.recency)
    });
    json!({"issue":"UP-016","input":input,"expected":expected})
}

fn ordered_witnesses() -> [aura::Record; 3] {
    [witness("a", 0.9), witness("b", 0.9), witness("c", 0.4)]
}

fn order_result(h: &aura::belief::Hypothesis) -> Value {
    // Hold recency at 1 for this reduction-order experiment only.
    let mut h = h.clone();
    h.recency = 1.0;
    h.refresh_score();
    json!({"confidence": f64::from(h.confidence), "scoreAtAgeZero": f64::from(h.score)})
}

fn reduction_order(rotation: usize) -> Value {
    let mut rows = ordered_witnesses();
    rows.rotate_left(rotation);
    let h = aura::belief::Hypothesis::from_records("orchard", &rows.each_ref());
    let input =
        json!({"ids":h.prototype_record_ids,"confidences":rows.map(|r|f64::from(r.confidence))});
    json!({"issue":"UP-017","input":input,"expected":order_result(&h)})
}

fn observe_belief_order() {
    let rows = ordered_witnesses()
        .map(|r| (r.id.clone(), r))
        .into_iter()
        .collect();
    let mut engine = aura::belief::BeliefEngine::new();
    engine.update(&rows);
    let h = engine.hypothesis_for_record("a").unwrap();
    println!("{} {}", h.prototype_record_ids.join(""), order_result(h));
}

fn hypothesis_ids() -> Value {
    let id = |ids: &[&str]| {
        let rows: Vec<_> = ids.iter().map(|id| witness(id, 0.75)).collect();
        let refs: Vec<_> = rows.iter().collect();
        aura::belief::Hypothesis::from_records("orchard", &refs).id
    };
    let groups = [vec!["a", "b", "c"], vec!["a\0b", "c"], vec!["a", "b\0c"]];
    let ids = groups.each_ref().map(|g| id(g));
    json!({"issue":"UP-018","input":{"beliefId":"orchard","groups":groups},"expected":ids})
}

fn relation_probe(name: &str) -> Value {
    let mut a = witness("a", 0.9);
    let b = witness("b", 0.3);
    a.add_typed_connection(&b.id, 1., name);
    let records = [a, b].map(|r| (r.id.clone(), r)).into_iter().collect();
    let mut engine = aura::belief::BeliefEngine::new();
    engine.update(&records);
    let belief = engine.belief_for_record("a").unwrap();
    let state = format!("{:?}", belief.state);
    let n = belief.hypothesis_ids.len();
    json!({"issue":"UP-019","input":{"relation":name},"expected":{"state":state,"hypotheses":n}})
}

fn stale_stats() -> Value {
    let mut belief = aura::belief::Belief::new("orchard".to_string());
    let mut old = witness("a", 0.75);
    old.support_mass = 2;
    old.conflict_mass = 1;
    let h = aura::belief::Hypothesis::from_records(&belief.id, &[&old]);
    belief.resolve(&[&h]);
    belief.resolve(&[&h]);
    belief.resolve(&[]);
    let expected = json!({"state":format!("{:?}",belief.state), "winnerId":belief.winner_id,
        "score":belief.score, "confidence":belief.confidence, "supportMass":belief.support_mass,
        "conflictMass":belief.conflict_mass, "stability":belief.stability});
    json!({"issue":"UP-020","input":{"cycles":2,"confidence":0.75,"supportMass":2,"conflictMass":1},"expected":expected})
}

fn inspect_issues(entries: Vec<(&str, String)>, namespace: &str, trace_order: bool) -> Value {
    use aura::belief::BeliefEngine;
    use aura::causal::CausalEngine;
    use aura::concept::{ConceptEngine, ConceptSurfaceMode};
    use aura::epistemic_runtime::EpistemicRuntime;
    use aura::policy::PolicyEngine;
    use parking_lot::RwLock;
    use std::sync::atomic::AtomicU64;
    let mut data = std::collections::HashMap::new();
    for (i, (ns, tag)) in entries.iter().enumerate() {
        for j in [0, 1] {
            let mut r = witness(&format!("r{i}-{j}"), 0.7);
            r.namespace = ns.to_string();
            r.tags = vec![tag.clone()];
            if trace_order {
                r.tags.push("shared".to_string());
            }
            data.insert(r.id.clone(), r);
        }
    }
    let mut engine = BeliefEngine::new();
    engine.update(&data);
    let keys: std::collections::HashMap<_, _> = engine
        .beliefs
        .iter()
        .map(|(id, b)| (id.clone(), b.key.clone()))
        .collect();
    let records = RwLock::new(data);
    let belief = RwLock::new(engine);
    let concept = RwLock::new(ConceptEngine::new());
    let causal = RwLock::new(CausalEngine::new());
    let policy = RwLock::new(PolicyEngine::new());
    let calls = AtomicU64::new(0);
    let rt = EpistemicRuntime::new(
        records.read(),
        belief.read(),
        concept.read(),
        causal.read(),
        policy.read(),
        ConceptSurfaceMode::Off,
        &calls,
        &calls,
        &calls,
        &calls,
        &calls,
    );
    let summary = rt.get_belief_instability_summary();
    let all = rt.get_contradiction_clusters(None, Some(100));
    let scoped = rt.get_contradiction_clusters(Some(namespace), Some(100));
    if trace_order {
        assert_eq!(scoped.len(), 1);
        let cluster = &scoped[0];
        assert_eq!(cluster.belief_ids.len(), 3);
        let positions: Vec<usize> = cluster
            .belief_ids
            .iter()
            .map(|id| {
                cluster
                    .belief_keys
                    .iter()
                    .position(|key| key == &keys[id])
                    .unwrap()
            })
            .collect();
        return json!(positions);
    }
    let mut selected: Vec<_> = scoped.iter().flat_map(|c| c.record_ids.clone()).collect();
    selected.sort();
    let mut summary = json!({"summaryCount":summary.contradiction_cluster_count,"beliefs": summary.total_beliefs,"upTo100":all.len(),"scoped":scoped.len()});
    if entries.len() <= 2 {
        summary["scopedIds"] = json!(selected)
    }
    summary
}
fn observe_cluster_order() -> Value {
    let entries = ["east", "north", "west"]
        .map(|tag| ("lab", tag.to_string()))
        .to_vec();
    inspect_issues(entries, "lab", true)
}
fn cluster_observations() -> Vec<Value> {
    let mut out = vec![];
    for n in [20, 21, 101] {
        let data = (0..n).map(|i| ("lab", format!("t{i}"))).collect();
        let expected = inspect_issues(data, "lab", false);
        out.push(json!({"issue":"UP-021","input":{"groups":n},"expected":expected}));
    }
    for query in ["org:west", "org"] {
        let entries = vec![
            ("org:west", "pear".to_string()),
            ("org:east", "pear".to_string()),
        ];
        let expected = inspect_issues(entries.clone(), query, false);
        assert!(aura::Record::validate_namespace("org:west").is_err());
        out.push(
            json!({"issue":"UP-022","input":{"entries":entries,"query":query},"expected":expected}),
        );
    }
    let entries = vec![
        ("org:west", "pear".to_string()),
        ("org", "west:pear".to_string()),
    ];
    let expected = inspect_issues(entries.clone(), "org", false);
    out.push(
        json!({"issue":"UP-022","input":{"entries":entries,"query":"org"},"expected":expected}),
    );
    out
}

fn linked_verdict(namespace: &str, target: &str, outcome: &str, trust: i32) -> Value {
    let root = tempfile::tempdir().unwrap();
    let db = Aura::open(root.path().to_str().unwrap()).unwrap();
    let mut cfg = db.get_maintenance_config();
    cfg.consolidation_enabled = false;
    db.configure_maintenance(cfg);
    let original = "The north gate of the orchard opens to visitors every Monday at 9 AM";
    let related = "The north gate of the orchard opens to visitors every Monday morning";
    let store = |text: &str| {
        db.store(
            text,
            Some(Level::Working),
            Some(vec!["orchard".into(), "gate".into(), "hours".into()]),
            None,
            None,
            Some("recorded"),
            None,
            Some(false),
            None,
            Some("lab"),
            Some("fact"),
        )
        .unwrap()
    };
    let record = store(original);
    let _related = store(related);
    let _ = db.run_maintenance();
    let belief = db
        .get_belief_for_record(&record.id)
        .expect("missing belief after maintenance");

    let key = match target {
        "record" => record.id.clone(),
        "belief" => belief.id.clone(),
        "prefixed" => format!("belief:{}", belief.id),
        _ => unreachable!(),
    };
    let links = [("evidence".to_string(), key)].into_iter().collect();
    let unit = db
        .capture_consequence(
            "visit orchard",
            "check gate",
            outcome,
            trust,
            None,
            None,
            Some(links),
            Some(namespace),
        )
        .unwrap();
    let verdict = |a: &Aura| {
        format!(
            "{:?}",
            a.get_beliefs(None)
                .iter()
                .find(|b| b.id == belief.id)
                .unwrap()
                .world_verdict
        )
    };
    let after = verdict(&db);
    let row = db.get(&unit.record_id).unwrap();
    let edge = row.connections.contains_key(&record.id);
    let stored = row.namespace.clone();
    let polarity = unit.polarity().as_str();
    db.close().unwrap();
    drop(db);
    let db = Aura::open(root.path().to_str().unwrap()).unwrap();
    let reopened = verdict(&db);
    db.close().unwrap();
    let conflicting = matches!((outcome, trust), ("REFUTES", 1) | ("SUPPORTS", -1));
    json!({"issue":if conflicting {"UP-025"} else {"UP-024"},
      "input":{"namespace":namespace,"target":target,"targetNamespace":"lab","outcome":outcome,"trust":trust},
      "expected":{"before":format!("{:?}",belief.world_verdict),"after":after,"reopened":reopened,"edge":edge,"storedIn":stored,"polarity":polarity}})
}

fn main() {
    if std::env::args().nth(1).as_deref() == Some("--observe-clusters") {
        println!("{}", observe_cluster_order());
        return;
    }
    if std::env::args().nth(1).as_deref() == Some("--observe-belief") {
        observe_belief_order();
        return;
    }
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
    cases.extend(experience_signals());
    for namespace in ["default", "lab"] {
        for freeze in [false, true] {
            cases.push(frozen_capture(namespace, freeze));
        }
    }
    cases.push(belief_validity(false));
    cases.push(belief_validity(true));
    cases.push(reduction_order(0));
    cases.push(reduction_order(1));
    cases.push(hypothesis_ids());
    for name in [
        "contradicts",
        "non_conflicting",
        "not_contradictory",
        "supports",
        "CONTRADICTS",
    ] {
        cases.push(relation_probe(name));
    }
    cases.push(stale_stats());
    cases.extend(cluster_observations());
    for namespace in ["lab", "other"] {
        for target in ["record", "belief", "prefixed"] {
            cases.push(linked_verdict(namespace, target, "REFUTES", -1));
        }
    }
    cases.push(linked_verdict("other", "record", "SUPPORTS", 1));
    cases.push(linked_verdict("lab", "record", "REFUTES", 1));
    cases.push(linked_verdict("lab", "record", "SUPPORTS", -1));
    println!(
        "{}",
        json!({"schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f","sourceAnchor":"src/aura.rs:L870-L884","cases":cases})
    );
}
