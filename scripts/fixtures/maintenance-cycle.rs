#![recursion_limit = "256"]
// src/aura.rs:L6422-L6636, L6667-L6676, L9718-L9725. Run against the
// temporary archive with visibility and clock bridges in the fixtures README.
use aura::{
    background_brain::{BackgroundBrain, MaintenanceConfig, MaintenanceHotspots, PhaseTimings},
    belief::{BeliefEngine, BeliefStore, WorldVerdict},
    causal::{CausalEngine, CausalEvidenceMode, CausalStore, TemporalEdgeBudgetMode},
    clocks,
    cognitive_store::CognitiveStore,
    concept::{ConceptEngine, ConceptStore},
    epistemic_runtime::EpistemicRuntime,
    maintenance_service::MaintenanceService as Service,
    ngram::NGramIndex,
    policy::{PolicyEngine, PolicyStore},
    sdr::SDRInterpreter,
    trust::TagTaxonomy,
    Level, Record,
};
use parking_lot::RwLock;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};

const COMMIT: &str = "739081e6d9c5ed3b1411f97ac27ea663be36e29f";
const AT: &str = "2026-02-28T12:00:00Z";
const NOW: u64 = 1_772_280_000;
const NS: &str = "ops";
type Records = HashMap<String, Record>;

fn bits(n: f32) -> String {
    format!("{:08x}", n.to_bits())
}

fn input(r: &Record) -> Value {
    json!({
        "id":r.id, "content":r.content, "tags":r.tags,
        "strength":bits(r.strength), "salience":bits(r.salience),
        "confidence":bits(r.confidence), "activationCount":r.activation_count,
        "level":r.level.value(), "createdAt":r.created_at, "causedById":r.caused_by_id,
        "metadataOutcome":r.metadata.get("outcome"), "dueDate":r.metadata.get("due_date"),
        "status":r.metadata.get("status"), "completedAt":r.metadata.get("completed_at")
    })
}

fn survivors(records: &Records) -> Vec<Value> {
    let mut rows: Vec<_> = records.values().collect();
    rows.sort_unstable_by_key(|r| &r.id);
    rows.into_iter()
        .map(|r| {
            json!({
                "id":r.id, "strength":bits(r.strength), "level":r.level.value(),
                "supportMass":r.support_mass, "conflictMass":r.conflict_mass,
                "volatility":bits(r.volatility)
            })
        })
        .collect()
}

fn verify(store: &CognitiveStore, records: &Records) {
    store.flush().unwrap();
    let saved = store.load_all().unwrap();
    assert_eq!(&saved, records);
    assert_eq!(survivors(&saved), survivors(records));
}

fn replay(rows: &[Record], config: &MaintenanceConfig, count: u64) -> Value {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let store = CognitiveStore::new(root).unwrap();
    store.append_atomic_upserts(rows).unwrap();
    let records: RwLock<Records> =
        RwLock::new(rows.iter().map(|r| (r.id.clone(), r.clone())).collect());
    assert_eq!(records.read().len(), rows.len());
    verify(&store, &records.read());

    let beliefs = RwLock::new(BeliefEngine::new());
    let concepts = RwLock::new(ConceptEngine::new());
    let causal = RwLock::new(CausalEngine::new());
    causal.write().temporal_budget_mode = TemporalEdgeBudgetMode::NearbySuccessors;
    causal.write().evidence_mode = CausalEvidenceMode::StrictRepeatedWindows;
    let policy = RwLock::new(PolicyEngine::new());
    let belief_store = BeliefStore::new(root.join("belief"));
    let concept_store = ConceptStore::new(root.join("concept"));
    let causal_store = CausalStore::new(root.join("causal"));
    let policy_store = PolicyStore::new(root.join("policy"));
    let prev_b = RwLock::default();
    let prev_c = RwLock::default();
    let prev_a = RwLock::default();
    let prev_p = RwLock::default();
    let sdr = SDRInterpreter::default();
    let cache = RwLock::default();
    let taxonomy = TagTaxonomy::default();
    let bg = BackgroundBrain::new();
    let mut trends = Vec::new();
    let mut reflections = Vec::new();
    let mut steps = Vec::new();
    for cycle in 1..=count {
        let before: Vec<_> = records.read().keys().cloned().collect();
        let mut timings = PhaseTimings::default();
        let mut hotspots = MaintenanceHotspots::default();
        let initial = Service::run_initial_phases(
            &mut records.write(),
            config,
            &taxonomy,
            &store,
            cycle,
            &mut timings,
            &mut hotspots,
        );
        let snapshot = records.read().clone();
        verify(&store, &snapshot);
        assert!(snapshot
            .values()
            .all(|r| r.namespace == NS && r.is_valid_at(NOW as f64)));
        let vectors =
            Service::build_sdr_lookup(&sdr, &cache, &snapshot, &mut timings, &mut hotspots);
        let discovery = Service::run_discovery_phases(
            &beliefs,
            &belief_store,
            &concepts,
            &concept_store,
            &causal,
            &causal_store,
            &policy,
            &policy_store,
            &snapshot,
            &vectors,
            &mut timings,
            &mut hotspots,
            None,
        );
        let stability = Service::compute_layer_stability(
            &beliefs.read(),
            &concepts.read(),
            &causal.read(),
            &policy.read(),
            &prev_b,
            &prev_c,
            &prev_a,
            &prev_p,
        );
        // Upstream writes are best effort. Verify the files and the post-feedback save.
        for file in [
            "belief/beliefs.cog",
            "concept/concepts.cog",
            "causal/causal.cog",
            "policy/policies.cog",
        ] {
            assert!(root.join(file).metadata().unwrap().len() > 0);
        }
        let saved = belief_store.load().unwrap();
        assert_eq!(saved.key_index, beliefs.read().key_index);
        assert_eq!(
            concept_store.load().unwrap().key_index,
            concepts.read().key_index
        );
        assert_eq!(
            causal_store.load().unwrap().key_index,
            causal.read().key_index
        );
        assert_eq!(
            policy_store.load().unwrap().key_index,
            policy.read().key_index
        );
        for b in beliefs.read().beliefs.values() {
            assert_eq!(b.world_verdict, WorldVerdict::EvidenceDebt);
            let stored = &saved.beliefs[&b.id];
            assert_eq!(stored.confidence, b.confidence);
            assert_eq!(stored.volatility, b.volatility);
            assert_eq!(stored.stability, b.stability);
        }

        // Only active records enter the indexes. No embeddings or aura IDs.
        let mut ngram = NGramIndex::new(None, None);
        let mut tags: HashMap<String, HashSet<String>> = HashMap::new();
        for r in snapshot.values() {
            ngram.add(&r.id, &r.content);
            for tag in &r.tags {
                tags.entry(tag.clone()).or_default().insert(r.id.clone());
            }
        }
        let post = Service::run_post_discovery_phases(
            &records,
            &RwLock::new(ngram),
            &RwLock::new(tags),
            &RwLock::default(),
            &store,
            Some(&bg),
            config,
            &taxonomy,
            &mut timings,
            &mut hotspots,
        );
        let current = records.read();
        verify(&store, &current);
        let mut removed = initial.removed_ids;
        removed.extend(post.removed_ids);
        removed.sort_unstable();
        let mut missing: Vec<_> = before
            .into_iter()
            .filter(|id| !current.contains_key(id))
            .collect();
        missing.sort_unstable();
        assert_eq!(removed, missing);
        assert_eq!(
            removed.len(),
            initial.decay.archived
                + initial.reflect.archived
                + post.records_archived
                + post.consolidation.native_merged
        );

        // Neither elapsed time nor external corrections are part of the fixture.
        hotspots.dominant_phase = "unmeasured".into();
        timings.total_ms = 0.0;
        let trend = Service::build_trend_snapshot(
            AT.into(),
            initial.total_records,
            post.records_archived,
            initial.insights_found,
            &initial.epistemic,
            &discovery.belief,
            &discovery.causal,
            &discovery.policy,
            &discovery.feedback,
            &timings,
            &hotspots,
            0,
            0,
        );
        Service::push_trend_snapshot(&mut trends, trend);
        let summary = Service::summarize_trends(&trends);
        let counters = [const { std::sync::atomic::AtomicU64::new(0) }; 5];
        let runtime = EpistemicRuntime::new(
            records.read(),
            beliefs.read(),
            concepts.read(),
            causal.read(),
            policy.read(),
            Default::default(),
            &counters[0],
            &counters[1],
            &counters[2],
            &counters[3],
            &counters[4],
        );
        let clusters = runtime.get_contradiction_clusters(None, Some(4));
        let reflection = Service::build_reflection_summary(
            AT.into(),
            &current,
            &config.task_tag,
            &clusters,
            &summary,
            &hotspots,
        );
        assert!(reflection.findings.iter().all(|f| f.namespace == NS));
        Service::push_reflection_summary(&mut reflections, reflection);
        let digest =
            Service::summarize_reflections(&reflections[reflections.len().saturating_sub(8)..]);
        let surfaced = runtime.get_surfaced_policy_hints_for_namespace(NS, None);
        assert_eq!(discovery.policy.hints_found, discovery.policy.stable_hints);
        assert_eq!(surfaced.len(), discovery.policy.stable_hints);
        assert!(policy.read().hints.values().all(|h| h
            .supporting_record_ids
            .iter()
            .all(|id| current.contains_key(id))));
        let f = discovery.feedback;
        steps.push(json!({
            "totalRecords":initial.total_records, "decayed":initial.decay.decayed,
            "decayArchived":initial.decay.archived, "promoted":initial.reflect.promoted,
            "reflectArchived":initial.reflect.archived, "updatedRecords":initial.epistemic.updated_records,
            "volatileRecords":initial.epistemic.volatile_records, "insightsFound":initial.insights_found,
            "beliefs":discovery.belief.total_beliefs, "hypotheses":discovery.belief.total_hypotheses,
            "concepts":discovery.concept.candidates_found, "patterns":discovery.causal.candidates_found,
            "hints":discovery.policy.hints_found, "surfaced":surfaced.len(),
            "feedbackTouched":f.beliefs_touched, "feedbackNetConfidenceDelta":bits(f.net_confidence_delta),
            "feedbackNetVolatilityDelta":bits(f.net_volatility_delta),
            "beliefChurn":bits(discovery.belief.churn_rate), "layerBeliefChurn":bits(stability.belief_churn),
            "merged":post.consolidation.native_merged, "archived":post.records_archived,
            "reminders":post.task_reminders, "connections":post.cross_connections,
            "removedIds":removed, "records":survivors(&current), "trendCount":summary.snapshot_count,
            "avgRejectionRate":bits(summary.avg_causal_rejection_rate),
            "avgSuppressionRate":bits(summary.avg_policy_suppression_rate),
            "summaryCount":digest.summary_count, "totalFindings":digest.total_findings,
            "highSeverityFindings":digest.high_severity_findings,
            "topScores":digest.top_findings.iter().map(|f|bits(f.score)).collect::<Vec<_>>()
        }));
    }
    store.close().unwrap();
    json!({"steps":steps})
}

fn case(name: &str, rows: Vec<Record>, config: MaintenanceConfig, count: u64) -> Value {
    let expected = replay(&rows, &config, count);
    for _ in 1..4 {
        assert_eq!(
            expected,
            replay(&rows, &config, count),
            "{name}: unstable output"
        );
    }
    json!({"name":name,"expected":expected,"input":{
        "records":rows.iter().map(input).collect::<Vec<_>>(),
        "decayEnabled":config.decay_enabled,"reflectEnabled":config.reflect_enabled,
        "insightsEnabled":config.insights_enabled,"consolidationEnabled":config.consolidation_enabled,
        "synthesisEnabled":config.synthesis_enabled,"archivalEnabled":config.archival_enabled,
        "cycles":(1..=count).map(|i|i.to_string()).collect::<Vec<_>>()
    }})
}

fn row(n: u16, content: &str, tags: &[&str]) -> Record {
    Record {
        id: format!("{n:012x}"),
        namespace: NS.into(),
        tags: tags.iter().map(|s| s.to_string()).collect(),
        strength: 0.75,
        salience: 0.4,
        confidence: 0.85,
        activation_count: 2,
        support_mass: 2,
        ..Record::new(content.into(), Level::Working)
    }
}

fn task(n: u16, content: &str, due: &str, salience: f32) -> Record {
    let mut r = row(n, content, &["scheduled-task"]);
    r.salience = salience;
    r.metadata.insert("status".into(), "active".into());
    r.metadata.insert("due_date".into(), due.into());
    r
}

// Distinct time windows isolate the explicit chain from temporal successors.
fn chain(links: usize, outcome: Option<&str>, gap: f64) -> Vec<Record> {
    let mut rows = Vec::new();
    for i in 1..=2 {
        let mut cause = row(i, "Run a migration", &["deploy"]);
        cause.created_at -= gap;
        cause.last_activated = cause.created_at;
        let mut effect = row(i + 2, "Migration completed", &["result"]);
        if i as usize <= links {
            effect.caused_by_id = Some(cause.id.clone());
        }
        if let Some(label) = outcome {
            effect.metadata.insert("outcome".into(), label.into());
        }
        rows.extend([cause, effect]);
    }
    rows
}

fn main() {
    clocks::set(NOW * 1000);
    let all = MaintenanceConfig::default();
    let quiet = MaintenanceConfig {
        decay_enabled: false,
        reflect_enabled: false,
        insights_enabled: false,
        consolidation_enabled: false,
        synthesis_enabled: false,
        archival_enabled: false,
        ..all.clone()
    };
    let no_decay = MaintenanceConfig {
        decay_enabled: false,
        ..all.clone()
    };
    let separate = MaintenanceConfig {
        consolidation_enabled: false,
        ..no_decay.clone()
    };
    let frequent = Record {
        strength: 1.0,
        activation_count: 20,
        ..row(1, "Open the lab at dawn", &[])
    };
    let fragile = Record {
        strength: 0.0625,
        ..row(2, "Short notice", &[])
    };
    let past = task(5, "Verify the manifest", "2026-02-24T17:00:00Z", 0.55);
    let today = task(6, "Check the tide", "2026-02-28T10:00:00Z", 0.62);
    let tomorrow = task(7, "Collect samples", "2026-03-01T06:00:00Z", 0.95);
    let mut done = row(8, "Repair the west gate", &["todo-item"]);
    done.created_at -= 40.0 * 86400.0;
    done.last_activated = done.created_at;
    done.metadata.insert("status".into(), "completed".into());
    done.metadata
        .insert("completed_at".into(), "2026-01-25T10:00:00Z".into());
    let text = "The observatory stores photometry logs in a green cabinet.";
    let east = vec![
        row(1, text, &["east", "lab"]),
        row(2, text, &["east", "lab"]),
    ];
    let west = vec![
        row(3, text, &["lab", "west"]),
        row(4, text, &["lab", "west"]),
    ];
    let copies = vec![
        row(3, text, &[]),
        Record {
            strength: 0.35,
            ..row(4, text, &[])
        },
    ];
    let mut mixed = copies.clone();
    mixed.extend([
        Record {
            strength: 0.05,
            ..fragile.clone()
        },
        done.clone(),
        past.clone(),
    ]);
    let cases = vec![
        case("empty", vec![], all.clone(), 2),
        case(
            "switches-off",
            vec![
                frequent.clone(),
                fragile.clone(),
                today.clone(),
                done.clone(),
            ],
            quiet,
            2,
        ),
        case(
            "promote-one-level-per-cycle",
            vec![frequent.clone()],
            no_decay.clone(),
            4,
        ),
        case(
            "decay-before-promotion",
            vec![frequent.clone()],
            all.clone(),
            2,
        ),
        case("health-and-decay-archive", vec![fragile], all.clone(), 3),
        case(
            "reflect-archive",
            vec![Record {
                strength: 0.01,
                ..row(1, "Transient note", &[])
            }],
            no_decay.clone(),
            2,
        ),
        case(
            "level-fix-at-ten",
            vec![Record {
                level: Level::Identity,
                ..row(1, "Temporary assignment", &[])
            }],
            all.clone(),
            10,
        ),
        case(
            "insights-without-promotion",
            vec![frequent],
            MaintenanceConfig {
                reflect_enabled: false,
                ..no_decay.clone()
            },
            2,
        ),
        case(
            "reminder-order",
            vec![
                tomorrow.clone(),
                today,
                past.clone(),
                task(9, "Update charts", "2026-02-27T02:00:00Z", 0.2),
            ],
            all.clone(),
            2,
        ),
        case("tomorrow-only", vec![tomorrow], all.clone(), 1),
        case(
            "eight-summary-window",
            vec![past.clone()],
            no_decay.clone(),
            10,
        ),
        case("completed-archive", vec![done], all.clone(), 2),
        case("isolated-copies", copies, all.clone(), 2),
        case("both-removal-stages", mixed, all.clone(), 3),
        case("repeat-belief", east.clone(), separate.clone(), 3),
        case("concept", [east, west].concat(), separate.clone(), 3),
        case(
            "positive",
            chain(2, Some("positive"), 800_000.0),
            separate.clone(),
            3,
        ),
        case(
            "negative",
            chain(2, Some("negative"), 800_000.0),
            separate.clone(),
            3,
        ),
        case("unlabelled", chain(2, None, 800_000.0), separate.clone(), 2),
        case(
            "rejected",
            chain(1, Some("positive"), 800_000.0),
            separate.clone(),
            3,
        ),
        case("temporal", chain(0, None, 100.0), separate.clone(), 2),
        case(
            "advice-and-blocker",
            [chain(2, Some("positive"), 800_000.0), vec![past]].concat(),
            separate,
            2,
        ),
    ];
    println!(
        "{}",
        json!({
            "schemaVersion":1, "upstreamCommit":COMMIT,
            "sourceAnchor":"src/aura.rs:L6422-L6636", "cases":cases
        })
    );
}
