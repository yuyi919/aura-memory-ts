// Include the pinned MaintenanceService methods intact. Only belief.rs reads the
// fixture clock. Keep real engine IDs throughout discovery and key comparison.
use aura::{
    background_brain::{self, LayerStability},
    belief::{BeliefEngine, BeliefState, BeliefStore, SdrLookup, WorldVerdict},
    causal::{CausalEngine, CausalEvidenceMode, CausalStore, TemporalEdgeBudgetMode},
    clocks,
    concept::{ConceptEngine, ConceptStore},
    policy::{PolicyEngine, PolicyStore},
    sdr::SDRInterpreter,
    topology, Level, Record,
};
use parking_lot::RwLock;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};

include!("discovery/methods.rs");

const COMMIT: &str = "739081e6d9c5ed3b1411f97ac27ea663be36e29f";

fn bits(n: f32) -> String {
    format!("{:08x}", n.to_bits())
}

fn layer(retained: usize, added: usize, dropped: usize, churn: f32) -> Value {
    json!({"retained":retained, "added":added, "dropped":dropped, "churn":bits(churn)})
}

fn project(report: DiscoveryPhaseResult, s: LayerStability) -> Value {
    let DiscoveryPhaseResult {
        belief: b,
        concept: c,
        causal: a,
        policy: p,
        feedback: f,
    } = report;
    json!({
        "belief":{
            "beliefsCreated":b.beliefs_created, "beliefsPruned":b.beliefs_pruned,
            "revisions":b.revisions, "resolved":b.resolved, "unresolved":b.unresolved,
            "totalBeliefs":b.total_beliefs, "totalHypotheses":b.total_hypotheses,
            "churnRate":bits(b.churn_rate)
        },
        "concept":{
            "seedsFound":c.seeds_found, "seedsCapped":c.seeds_capped,
            "pairwiseComparisons":c.pairwise_comparisons,
            "pairwiseAboveThreshold":c.pairwise_above_threshold,
            "candidates":c.candidates_found, "stable":c.stable_count, "rejected":c.rejected_count
        },
        "causal":{
            "explicitEdges":a.explicit_edges_found, "temporalEdges":a.temporal_edges_found,
            "patterns":a.candidates_found, "stable":a.stable_count, "rejected":a.rejected_count,
            "averageStrength":bits(a.avg_causal_strength)
        },
        "policy":{
            "hints":p.hints_found, "stable":p.stable_hints, "suppressed":p.suppressed_hints,
            "rejected":p.rejected_hints, "averageStrength":bits(p.avg_policy_strength)
        },
        "feedback":{
            "beliefsTouched":f.beliefs_touched, "beliefsBoosted":f.beliefs_boosted,
            "beliefsDampened":f.beliefs_dampened, "entries":f.entries.len(),
            "netConfidenceDelta":bits(f.net_confidence_delta),
            "netVolatilityDelta":bits(f.net_volatility_delta)
        },
        "stability":{
            "belief":layer(s.belief_retained, s.belief_new, s.belief_dropped, s.belief_churn),
            "concept":layer(s.concept_retained, s.concept_new, s.concept_dropped, s.concept_churn),
            "causal":layer(s.causal_retained, s.causal_new, s.causal_dropped, s.causal_churn),
            "policy":layer(s.policy_retained, s.policy_new, s.policy_dropped, s.policy_churn)
        }
    })
}

fn replay(steps: &[&[Record]]) -> Value {
    let beliefs = RwLock::new(BeliefEngine::new());
    let concepts = RwLock::new(ConceptEngine::new());
    let causal = RwLock::new(CausalEngine::new());
    causal.write().temporal_budget_mode = TemporalEdgeBudgetMode::NearbySuccessors;
    causal.write().evidence_mode = CausalEvidenceMode::StrictRepeatedWindows;
    let policy = RwLock::new(PolicyEngine::new());
    let prev_b = RwLock::default();
    let prev_c = RwLock::default();
    let prev_a = RwLock::default();
    let prev_p = RwLock::default();

    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let belief_store = BeliefStore::new(root.join("belief"));
    let concept_store = ConceptStore::new(root.join("concept"));
    let causal_store = CausalStore::new(root.join("causal"));
    let policy_store = PolicyStore::new(root.join("policy"));
    let files = [
        "belief/beliefs.cog",
        "concept/concepts.cog",
        "causal/causal.cog",
        "policy/policies.cog",
    ];
    assert!(files.iter().all(|path| !root.join(path).exists()));

    let mut outputs = Vec::new();
    for rows in steps {
        clocks::set(1_000_000_000);
        let records: HashMap<_, _> = rows.iter().map(|r| (r.id.clone(), r.clone())).collect();
        assert_eq!(records.len(), rows.len());
        assert!(rows.iter().all(|r| r.is_alive()
            && r.is_valid_at(1_000_000.0)
            && r.connection_types.is_empty()
            && r.caused_by_id
                .as_ref()
                .is_none_or(|id| records.contains_key(id))));
        let interpreter = SDRInterpreter::default();
        let vectors = records
            .iter()
            .map(|(id, r)| (id.clone(), interpreter.text_to_sdr(&r.content, false)))
            .collect();
        let report = MaintenanceService::run_discovery_phases(
            &beliefs,
            &belief_store,
            &concepts,
            &concept_store,
            &causal,
            &causal_store,
            &policy,
            &policy_store,
            &records,
            &vectors,
            &mut Default::default(),
            &mut Default::default(),
            None,
        );
        let b = beliefs.read();
        let c = concepts.read();
        let a = causal.read();
        let p = policy.read();
        let stability = MaintenanceService::compute_layer_stability(
            &b, &c, &a, &p, &prev_b, &prev_c, &prev_a, &prev_p,
        );

        // Upstream saves are best-effort. Check all four stores, including the
        // second belief save after feedback, without reloading into live state.
        for path in files {
            assert!(root.join(path).metadata().unwrap().len() > 0);
        }
        let saved = belief_store.load().unwrap();
        assert_eq!(saved.key_index, b.key_index);
        assert_eq!(concept_store.load().unwrap().key_index, c.key_index);
        assert_eq!(causal_store.load().unwrap().key_index, a.key_index);
        assert_eq!(policy_store.load().unwrap().key_index, p.key_index);
        for belief in b.beliefs.values() {
            assert_eq!(belief.world_verdict, WorldVerdict::EvidenceDebt);
            assert_eq!(belief.state, BeliefState::Singleton);
            assert_eq!(belief.hypothesis_ids.len(), 1);
            assert_eq!(belief.winner_id.as_ref(), belief.hypothesis_ids.first());
            let stored = &saved.beliefs[&belief.id];
            assert_eq!(stored.confidence, belief.confidence);
            assert_eq!(stored.volatility, belief.volatility);
            assert_eq!(stored.stability, belief.stability);
        }
        assert_eq!(report.belief.total_beliefs, b.beliefs.len());
        assert_eq!(report.belief.total_hypotheses, b.hypotheses.len());
        assert_eq!(report.concept.candidates_found, c.concepts.len());
        assert_eq!(report.causal.candidates_found, a.patterns.len());
        assert_eq!(report.policy.hints_found, p.hints.len());
        assert!(p.hints.len() <= 1);
        assert_eq!(
            report.causal.explicit_edges_found,
            rows.iter().filter(|r| r.caused_by_id.is_some()).count()
        );
        outputs.push(project(report, stability));
    }
    json!({"steps":outputs})
}

fn input(r: &Record) -> Value {
    json!({
        "id":r.id, "content":r.content, "tags":r.tags, "createdAt":r.created_at,
        "metadataOutcome":r.metadata.get("outcome"), "causedById":r.caused_by_id
    })
}

fn case(name: &str, steps: &[&[Record]]) -> Value {
    assert!(steps.len() >= 2);
    let expected = replay(steps);
    for _ in 1..4 {
        assert_eq!(replay(steps), expected, "{name}: unstable projection");
    }
    let inputs: Vec<_> = steps
        .iter()
        .map(|rows| json!({"records":rows.iter().map(input).collect::<Vec<_>>()}))
        .collect();
    json!({"name":name, "input":{"steps":inputs}, "expected":expected})
}

fn row(id: String, content: &str, tags: &[&str], created_at: f64) -> Record {
    Record {
        id,
        namespace: "ops".into(),
        semantic_type: "event".into(),
        source_type: "recorded".into(),
        tags: tags.iter().map(|s| s.to_string()).collect(),
        created_at,
        last_activated: created_at,
        support_mass: 2,
        conflict_mass: 0,
        strength: 0.75,
        confidence: 0.85,
        ..Record::new(content.into(), Level::Working)
    }
}

fn pair(prefix: &str, content: &str, tags: &[&str]) -> Vec<Record> {
    [0, 1]
        .map(|i| row(format!("{prefix}{i}"), content, tags, 0.0))
        .into()
}

fn groups(cases: &mut Vec<Value>) {
    let log = "The observatory stores photometry logs in a green cabinet.";
    let refund = "Quarterly travel refunds require receipts and signed approval.";
    let lone = [row("lone".into(), log, &["archive"], 0.0)];
    let east = pair("e", log, &["lab", "east"]);
    let west = pair("w", log, &["lab", "west"]);
    let north = pair("n", refund, &["pay", "north"]);
    let south = pair("s", refund, &["pay", "south"]);
    let lab = [east.clone(), west.clone()].concat();
    let pay = [north.clone(), south.clone()].concat();
    let both = [lab.clone(), pay.clone()].concat();
    let three = [lab.clone(), north.clone()].concat();
    let disjoint = [west.clone(), north.clone()].concat();
    let chinese = [
        pair("甲", "报销 需要 纸质 收据", &["财务", "东区"]),
        pair("乙", "报销 需要 电子 收据", &["西区", "财务"]),
    ]
    .concat();
    cases.extend([
        case("empty", &[&[], &[]]),
        case("single-record", &[&lone, &lone, &[]]),
        case("second-win", &[&[], &east, &east]),
        case("return-after-empty", &[&east, &east, &[], &east, &east]),
        case("replace-belief", &[&east, &west, &west]),
        case("disjoint-tags", &[&disjoint, &disjoint]),
        case("concept-after-second-win", &[&lab, &lab, &lab]),
        case("lose-one-seed", &[&lab, &lab, &east, &lab, &lab]),
        case("retain-one-add-two", &[&east, &three, &three, &east]),
        case("retain-one-drop-two-add-one", &[&three, &three, &pay, &pay]),
        case("replace-concept", &[&lab, &both, &pay, &pay]),
        case("retain-one-concept", &[&both, &both, &lab, &both, &both]),
        case("drop-beliefs-and-concepts", &[&both, &both, &[]]),
        case("chinese-concept", &[&chinese, &chinese, &chinese, &[]]),
    ]);
}

// The 800,000-second gap isolates explicit evidence. A short gap is used
// only for the dedicated temporal samples, well within the successor budget.
fn chain(prefix: &str, links: usize, outcome: Option<&str>, gap: f64) -> Vec<Record> {
    let mut rows = pair(
        &format!("{prefix}a"),
        "Run a migration",
        &[&format!("{prefix}deploy")],
    );
    for i in 0..links.max(2) {
        let mut r = row(
            format!("{prefix}e{i}"),
            "Migration completed",
            &[&format!("{prefix}result")],
            gap,
        );
        if i < links {
            r.caused_by_id = Some(format!("{prefix}a{}", i % 2));
        }
        if let Some(label) = outcome {
            r.metadata.insert("outcome".into(), label.into());
        }
        rows.push(r);
    }
    rows
}

fn evidence(cases: &mut Vec<Value>) {
    let positive = chain("p", 2, Some("positive"), 800_000.0);
    let negative = chain("n", 2, Some("negative"), 800_000.0);
    let pending = chain("u", 2, Some("pending"), 800_000.0);
    let missing = chain("m", 2, None, 800_000.0);
    let rejected = chain("r", 1, Some("positive"), 800_000.0);
    let temporal = chain("t", 0, None, 100.0);
    let mixed = chain("b", 2, Some("positive"), 100.0);
    let extra = pair("x", "Archive database backup copies", &["backup"]);
    let expanded = [positive.clone(), extra.clone()].concat();
    let lab = [
        pair("l", "Analyze the sample in a clean room", &["lab", "east"]),
        pair("w", "Analyze the sample in a clean room", &["lab", "west"]),
    ]
    .concat();
    let all = [lab.clone(), positive.clone()].concat();
    cases.extend([
        case("positive", &[&positive, &positive]),
        case("negative", &[&negative, &negative]),
        case("unknown-outcome", &[&pending, &pending]),
        case("absent-outcome", &[&missing, &missing]),
        case(
            "rejected-pressure",
            &[&rejected, &rejected, &rejected, &rejected],
        ),
        case("temporal-only", &[&temporal, &temporal, &[]]),
        case("explicit-and-temporal", &[&mixed, &mixed]),
        case(
            "drop-and-restore-effect",
            &[&positive, &positive[..2], &positive, &positive],
        ),
        case("replace-policy-chain", &[&positive, &negative, &negative]),
        case("refresh-same-chain", &[&positive, &expanded, &positive]),
        case("lose-and-restore-chain", &[&negative, &[], &negative]),
        case("retain-concept-drop-policy", &[&all, &all, &lab, &all]),
        case("all-four-layers", &[&all, &all, &all, &[]]),
    ]);
}

fn main() {
    let mut cases = Vec::new();
    groups(&mut cases);
    evidence(&mut cases);
    println!(
        "{}",
        json!({
            "schemaVersion":1, "upstreamCommit":COMMIT,
            "sourceAnchor":"src/maintenance_service.rs:L244-L516", "cases":cases
        })
    );
}
