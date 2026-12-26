// Inject scored hints just like src/policy.rs:L1980-L2011. Only the public
// namespace-filtered surface function produces the expected rows.
use aura::policy::{
    surface_policy_hints_filtered, PolicyActionKind, PolicyEngine, PolicyHint, PolicyState,
    SurfacedPolicyHint,
};
use serde_json::{json, Value};

fn hex(value: f32) -> String {
    format!("{:08x}", value.to_bits())
}

fn hint(i: usize) -> PolicyHint {
    PolicyHint {
        id: format!("h{i}"),
        key: format!("k{i}"),
        namespace: "one".into(),
        domain: "deploy".into(),
        action_kind: PolicyActionKind::Prefer,
        recommendation: format!("Test recommendation for deploy {i}"),
        trigger_causal_ids: vec!["causal_1".into()],
        trigger_concept_ids: vec![],
        trigger_belief_ids: vec!["belief_1".into()],
        supporting_record_ids: vec!["rec_1".into(), "rec_2".into()],
        cause_record_ids: vec!["rec_1".into()],
        confidence: 0.70,
        utility_score: 0.5,
        risk_score: 0.0,
        policy_strength: 0.80,
        state: PolicyState::Stable,
        last_updated: 0.0,
        evidence_source_floor: "recorded".into(),
    }
}

fn input(h: &PolicyHint) -> Value {
    json!({
        "id":h.id, "key":h.key, "namespace":h.namespace, "domain":h.domain,
        "recommendation":h.recommendation, "state":h.state, "actionKind":h.action_kind,
        "triggerCausalIds":h.trigger_causal_ids, "triggerConceptIds":h.trigger_concept_ids,
        "triggerBeliefIds":h.trigger_belief_ids, "supportingRecordIds":h.supporting_record_ids,
        "evidenceSourceFloor":h.evidence_source_floor,
        "policyHex":hex(h.policy_strength), "confidenceHex":hex(h.confidence), "riskHex":hex(h.risk_score)
    })
}

fn output(h: &SurfacedPolicyHint) -> Value {
    json!({
        "id":h.id, "namespace":h.namespace, "domain":h.domain,
        "recommendation":h.recommendation, "state":h.state, "actionKind":h.action_kind,
        "triggerCausalIds":h.trigger_causal_ids, "triggerConceptIds":h.trigger_concept_ids,
        "triggerBeliefIds":h.trigger_belief_ids, "supportingRecordIds":h.supporting_record_ids,
        "evidenceSourceFloor":h.evidence_source_floor, "untrustedEvidence":h.untrusted_evidence,
        "policyHex":hex(h.policy_strength), "confidenceHex":hex(h.confidence), "riskHex":hex(h.risk_score)
    })
}

fn case(name: &str, limit: Option<usize>, hints: Vec<PolicyHint>) -> Value {
    let inputs: Vec<_> = hints.iter().map(input).collect();
    let mut engine = PolicyEngine::new();
    for h in hints {
        assert!(engine.hints.insert(h.id.clone(), h).is_none());
    }
    let surfaced = surface_policy_hints_filtered(&engine, limit, Some("one"));
    let expected: Vec<_> = surfaced.iter().map(output).collect();
    json!({"name":name, "input":{"limit":limit, "hints":inputs}, "expected":expected})
}

fn single(name: &str, configure: impl FnOnce(&mut PolicyHint)) -> Value {
    let mut h = hint(0);
    configure(&mut h);
    case(name, None, vec![h])
}

fn main() {
    use PolicyActionKind::{Avoid, Prefer, Recommend, VerifyFirst, Warn};
    use PolicyState::{Candidate, Rejected, Stable, Suppressed};

    let mut cases = vec![
        case("empty", None, vec![]),
        single("suppressed", |h| h.state = Suppressed),
        single("rejected", |h| h.state = Rejected),
        single("missing-causal", |h| h.trigger_causal_ids.clear()),
        single("missing-records", |h| h.supporting_record_ids.clear()),
        single("empty-domain", |h| h.domain.clear()),
        single("empty-recommendation", |h| h.recommendation.clear()),
        single("stable-low-confidence", |h| {
            h.confidence = 0.0;
            h.trigger_belief_ids.clear();
        }),
        single("preserve-provenance-order", |h| {
            h.trigger_causal_ids.insert(0, "causal_2".into());
            h.trigger_belief_ids.insert(0, "belief_2".into());
            h.trigger_concept_ids = vec!["concept_2".into(), "concept_1".into()];
            h.supporting_record_ids.reverse();
        }),
    ];

    let p = 0.70_f32;
    let c = 0.55_f32;
    for (name, strength, confidence) in [
        ("candidate-thresholds", p, c),
        ("candidate-strength-below", p.next_down(), c),
        ("candidate-strength-above", p.next_up(), c),
        ("candidate-confidence-below", p, c.next_down()),
        ("candidate-confidence-above", p, c.next_up()),
    ] {
        cases.push(single(name, |h| {
            h.state = Candidate;
            h.policy_strength = strength;
            h.confidence = confidence;
        }));
    }

    let mut actions = vec![];
    for (i, action) in [Prefer, Recommend, Avoid, Warn, VerifyFirst]
        .into_iter()
        .enumerate()
    {
        let mut h = hint(i);
        h.domain = format!("domain{i}");
        h.action_kind = action;
        actions.push(h);
    }
    cases.push(case("action-names", None, actions));

    let mut floors = vec![];
    for (i, floor) in ["recorded", "retrieved", "inferred", "generated", "unknown"]
        .into_iter()
        .enumerate()
    {
        let mut h = hint(i);
        h.domain = format!("domain{i}");
        h.action_kind = VerifyFirst;
        h.evidence_source_floor = floor.into();
        floors.push(h);
    }
    cases.push(case("source-floors", None, floors));

    // Lower-priority fields favor h0. Each pair tests the first differing field.
    for (name, left, right) in [
        (
            "strength",
            (Stable, 0.79, 0.8, 0.3),
            (Candidate, 0.80, 0.7, 0.2),
        ),
        (
            "confidence",
            (Stable, 0.8, 0.7, 0.3),
            (Candidate, 0.8, 0.8, 0.2),
        ),
        ("risk", (Stable, 0.8, 0.7, 0.2), (Candidate, 0.8, 0.7, 0.3)),
        ("state", (Candidate, 0.8, 0.7, 0.2), (Stable, 0.8, 0.7, 0.2)),
    ] {
        let mut rows = vec![hint(0), hint(1)];
        for (h, scores) in rows.iter_mut().zip([left, right]) {
            (h.state, h.policy_strength, h.confidence, h.risk_score) = scores;
        }
        cases.push(case(&format!("sort-{name}"), None, rows));
    }
    // UTF-16 would place U+10000 before U+E000.
    let mut keys = vec![hint(0), hint(1)];
    keys[0].key = "k\u{10000}".into();
    keys[1].key = "k\u{e000}".into();
    cases.push(case("sort-utf8-key", None, keys));

    let mut stronger = hint(1);
    stronger.policy_strength = 0.9;
    let mut duplicate = hint(0);
    duplicate.key = stronger.key.clone();
    cases.push(case(
        "duplicate-key",
        None,
        vec![duplicate, stronger.clone()],
    ));
    let mut repeated = hint(0);
    repeated.recommendation = stronger.recommendation.clone();
    repeated.domain = "release".into();
    cases.push(case(
        "duplicate-text-across-domains",
        None,
        vec![repeated, stronger.clone()],
    ));

    let mut foreign = hint(2);
    foreign.namespace = "One".into();
    foreign.policy_strength = 1.0;
    cases.push(case(
        "limit-one-after-filter",
        Some(1),
        vec![hint(0), foreign, stronger],
    ));
    cases.push(case("limit-zero", Some(0), vec![hint(0)]));

    // Keep the original duplicate-text test and a control that reaches the cap
    // (src/policy.rs:L2244-L2269). Each group differs only in the text suffix.
    let mut rows = vec![];
    for i in 0..6 {
        let mut h = hint(i);
        h.policy_strength = 0.80 - i as f32 * 0.01;
        rows.push(h);
    }
    cases.push(case("same-domain-distinct", None, rows.clone()));
    for h in &mut rows {
        h.recommendation = "Test recommendation for deploy".into();
    }
    cases.push(case("same-domain-duplicate", None, rows));

    // Four in the first domain, then eight across the others. Filling all ten
    // slots requires skipping a capped row and continuing down the ranking.
    let mut across = vec![];
    for i in 0..12 {
        let mut h = hint(i);
        h.domain = format!("domain{}", i.saturating_sub(1) / 3);
        h.policy_strength = 1.0 - i as f32 * 0.01;
        across.push(h);
    }
    cases.push(case("limit-default", None, across.clone()));
    cases.push(case("limit-above-cap", Some(11), across));

    // The 200th scalar is non-BMP. The decomposed acute accent counts separately.
    for (n, suffix) in [(199, ""), (200, "🚀"), (201, "🚀末")] {
        cases.push(single(&format!("unicode-{n}"), |h| {
            h.recommendation = format!("{}e\u{301}{suffix}", "界".repeat(197));
            assert_eq!(h.recommendation.chars().count(), n);
        }));
    }

    println!(
        "{}",
        json!({
            "schemaVersion":1,
            "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/policy.rs:L953-L1072",
            "cases":cases
        })
    );
}
