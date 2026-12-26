// Replay public causal and policy discovery on one namespace. No injected patterns or scores.
use aura::{
    belief::{Belief, BeliefEngine, Hypothesis},
    causal::{CausalEngine, CausalEvidenceMode, TemporalEdgeBudgetMode},
    concept::ConceptEngine,
    policy::{PolicyEngine, PolicyHint},
    Level, Record,
};
use serde_json::{json, Value};
use std::collections::HashMap;

fn hex(value: f32) -> String {
    format!("{:08x}", value.to_bits())
}

fn row(id: &str, content: &str, tag: &str, created_at: f64) -> Record {
    let mut r = Record::new(content.into(), Level::Domain);
    r.id = id.into();
    r.namespace = "one".into();
    r.tags = vec![tag.into()];
    r.created_at = created_at;
    r.source_type = "recorded".into();
    r.semantic_type = "event".into();
    r.strength = 0.5;
    r.confidence = 1.0;
    r
}

fn cause(id: &str) -> Record {
    row(id, "Run a migration", "deploy", 0.0)
}

fn effect(id: &str, cause_id: &str, outcome: Option<&str>) -> Record {
    // Beyond the seven-day window so only explicit edges contribute.
    let mut r = row(id, "Migration completed", "result", 800000.0);
    r.caused_by_id = Some(cause_id.into());
    if let Some(label) = outcome {
        r.metadata.insert("outcome".into(), label.into());
    }
    r
}

fn pair(outcome: Option<&str>) -> Vec<Record> {
    vec![
        cause("c0"),
        effect("e0", "c0", outcome),
        effect("e1", "c0", outcome),
    ]
}

fn bind(b: &mut BeliefEngine, id: &str, rows: &[&Record]) {
    let mut item = Belief::new(id.into());
    item.id = id.into();
    let h = Hypothesis::from_records(id, rows);
    item.hypothesis_ids.push(h.id.clone());
    item.resolve(&[&h]);
    for r in rows {
        b.record_index.insert(r.id.clone(), h.id.clone());
    }
    b.hypotheses.insert(h.id.clone(), h);
    b.beliefs.insert(item.id.clone(), item);
}

fn record_input(r: &Record) -> Value {
    json!({
        "id":r.id, "content":r.content, "tags":r.tags, "createdAt":r.created_at,
        "metadataOutcome":r.metadata.get("outcome"), "causedById":r.caused_by_id,
        "strengthHex":hex(r.strength), "confidenceHex":hex(r.confidence),
        "sourceType":r.source_type, "claimCertainty":r.metadata.get("claim_certainty"),
        "relayedByModel":r.metadata.get("relayed_by_model").is_some_and(|v| v == "true")
    })
}

fn hint_output(h: &PolicyHint) -> Value {
    // Record sets inherit HashMap traversal order. Keep trigger order and text unchanged.
    let mut supporting = h.supporting_record_ids.clone();
    supporting.sort();
    let mut causes = h.cause_record_ids.clone();
    causes.sort();
    json!({
        "id":h.id, "key":h.key, "namespace":h.namespace, "domain":h.domain,
        "actionKind":h.action_kind, "recommendation":h.recommendation,
        "triggerCausalIds":h.trigger_causal_ids, "triggerBeliefIds":h.trigger_belief_ids,
        "triggerConceptIds":h.trigger_concept_ids,
        "supportingRecordIds":supporting, "causeRecordIds":causes,
        "confidenceHex":hex(h.confidence), "utilityHex":hex(h.utility_score),
        "riskHex":hex(h.risk_score), "policyHex":hex(h.policy_strength),
        "state":h.state, "evidenceSourceFloor":h.evidence_source_floor
    })
}

type Group<'a> = (&'a str, &'a [&'a str]);
const BOTH: &[Group] = &[("C", &["c0"]), ("E", &["e0", "e1"])];

fn discover(
    name: &str,
    mode: CausalEvidenceMode,
    rows: Vec<Record>,
    groups: &[Group],
    links: &[(&str, &str)],
) -> Value {
    let input: Vec<_> = rows.iter().map(record_input).collect();
    let mut records: HashMap<_, _> = rows.into_iter().map(|r| (r.id.clone(), r)).collect();
    let mut extra = Vec::new();
    for &(from, to) in links {
        let source = records.get_mut(from).unwrap();
        source.connections.insert(to.into(), 0.5);
        source.connection_types.insert(to.into(), "causal".into());
        extra.push(json!({"causeId":from, "effectId":to}));
    }

    let mut b = BeliefEngine::default();
    let mut beliefs = Vec::new();
    for &(id, ids) in groups {
        let members: Vec<_> = ids.iter().map(|&rid| &records[rid]).collect();
        bind(&mut b, id, &members);
        beliefs.push(json!({"beliefId":id, "recordIds":ids}));
    }

    let mut causal = CausalEngine::new();
    causal.temporal_budget_mode = TemporalEdgeBudgetMode::NearbySuccessors;
    causal.evidence_mode = mode;
    causal.discover(&b, &records, &HashMap::new());
    let mut policy = PolicyEngine::new();
    let report = policy.discover(&causal, &ConceptEngine::new(), &b, &records);
    let mut hints: Vec<_> = policy.hints.values().collect();
    hints.sort_by(|a, b| a.key.cmp(&b.key));
    assert_eq!(report.hints_found, hints.len());
    json!({
        "name":name,
        "input":{"mode":format!("{mode:?}"), "records":input, "beliefs":beliefs, "extraLinks":extra},
        "expected":{
            "hints":hints.into_iter().map(hint_output).collect::<Vec<_>>(),
            "stable":report.stable_hints, "suppressed":report.suppressed_hints,
            "rejected":report.rejected_hints, "averageHex":hex(report.avg_policy_strength)
        }
    })
}

fn strict(name: &str, rows: Vec<Record>) -> Value {
    discover(
        name,
        CausalEvidenceMode::StrictRepeatedWindows,
        rows,
        BOTH,
        &[],
    )
}

fn main() {
    use CausalEvidenceMode::{ExplicitTrusted, StrictRepeatedWindows, TemporalClusterRecovery};
    let positive = Some("positive");
    let negative = Some("negative");

    let mut single = effect("e0", "c0", positive);
    single.tags = vec!["consequence-support".into()];
    let mut cases = vec![
        discover("empty", StrictRepeatedWindows, vec![], &[], &[]),
        discover(
            "one-edge-two-votes",
            StrictRepeatedWindows,
            vec![cause("c0"), single],
            &[("C", &["c0"]), ("E", &["e0"])],
            &[],
        ),
        strict("positive", pair(positive)),
        strict("negative", pair(negative)),
        strict("no-signals", pair(None)),
        strict("unknown-outcome", pair(Some("pending"))),
    ];

    let mut one_vote = pair(None);
    one_vote[1]
        .metadata
        .insert("outcome".into(), "positive".into());
    cases.push(strict("one-vote", one_vote));
    for (name, outcome) in [
        ("variable-positive", positive),
        ("variable-negative", negative),
    ] {
        let mut rows = pair(outcome);
        rows[1].strength = 0.375;
        rows[2].strength = 0.625;
        cases.push(strict(name, rows));
    }

    // The same evidence without a cause belief tests both eligibility and effect-only confidence.
    for (name, mode) in [
        ("missing-cause", StrictRepeatedWindows),
        ("trusted-effect-only", ExplicitTrusted),
    ] {
        let mut rows = pair(positive);
        rows[0].confidence = 0.1;
        rows[1].confidence = 0.6;
        rows[2].confidence = 0.9;
        cases.push(discover(name, mode, rows, &BOTH[1..], &[]));
    }

    let mut confidence = pair(negative);
    confidence[0].confidence = 0.125;
    confidence[1].confidence = 0.2;
    confidence[2].confidence = 0.3;
    cases.push(strict("unequal-belief-sizes", confidence));

    let mut simultaneous = pair(positive);
    for r in &mut simultaneous {
        r.created_at = 0.0;
        r.confidence = 0.01;
    }
    cases.push(strict("below-causal-floor", simultaneous.clone()));
    // One isolated record raises lift without changing evidence or confidence.
    simultaneous.push(row("x", "Independent event", "other", 0.0));
    cases.push(strict("low-policy-strength", simultaneous));

    let mut multiple = vec![cause("c0"), cause("c1"), effect("e0", "c0", positive)];
    multiple[0].tags.push("发布".into());
    multiple[1].confidence = 0.25;
    multiple[2].tags = vec!["consequence-support".into()];
    cases.push(discover(
        "two-domain-tags-cause-only",
        StrictRepeatedWindows,
        multiple,
        &[("C", &["c0", "c1"])],
        &[("c1", "e0")],
    ));
    let mut empty_domain = pair(positive);
    empty_domain[0].tags.clear();
    cases.push(strict("empty-domain", empty_domain));

    for (name, index, source, claim, relayed) in [
        ("relayed-cause", 0, "recorded", None, true),
        ("hearsay-effect", 2, "recorded", Some("hearsay"), false),
        (
            "relayed-speculation",
            1,
            "recorded",
            Some("speculative"),
            true,
        ),
        ("generated-cause", 0, "generated", Some("hearsay"), true),
        ("retrieved-effect", 2, "retrieved", None, false),
        ("recorded-hedge", 1, "recorded", Some("hedged"), false),
    ] {
        let mut rows = pair(negative);
        let target = &mut rows[index];
        target.source_type = source.into();
        if let Some(value) = claim {
            target
                .metadata
                .insert("claim_certainty".into(), value.into());
        }
        if relayed {
            target
                .metadata
                .insert("relayed_by_model".into(), "true".into());
        }
        cases.push(strict(name, rows));
    }

    // 77 scalars + a decomposed accent. Scalar 80 occupies two UTF-16 code units.
    for (n, suffix) in [(79, ""), (80, "🚀"), (81, "🚀末")] {
        let mut rows = pair(positive);
        rows[0].content = format!("{}e\u{301}{suffix}", "界".repeat(77));
        assert_eq!(rows[0].content.chars().count(), n);
        cases.push(strict(&format!("unicode-{n}"), rows));
    }

    for (name, mode, second_time) in [
        ("one-window", StrictRepeatedWindows, 120.0),
        ("cluster-recovery", TemporalClusterRecovery, 120.0),
        ("two-windows", StrictRepeatedWindows, 86500.0),
    ] {
        let mut rows = pair(positive);
        rows[1].caused_by_id = None;
        rows[2].caused_by_id = None;
        rows[1].created_at = 60.0;
        rows[2].created_at = second_time;
        cases.push(discover(name, mode, rows, BOTH, &[]));
    }

    // Each competing effect has two explicit observations and half the support.
    // Vary confidence to avoid the upstream HashMap tie break.
    for (name, weaker) in [("weaker-negative", 3), ("weaker-positive", 1)] {
        let mut rows = pair(positive);
        rows.push(effect("f0", "c0", negative));
        rows.push(effect("f1", "c0", negative));
        rows[weaker].confidence = 0.25;
        rows[weaker + 1].confidence = 0.25;
        cases.push(discover(
            name,
            ExplicitTrusted,
            rows,
            &[("C", &["c0"]), ("E", &["e0", "e1"]), ("F", &["f0", "f1"])],
            &[],
        ));
    }

    println!(
        "{}",
        json!({
            "schemaVersion":1,
            "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/policy.rs:L270-L435",
            "cases":cases
        })
    );
}
