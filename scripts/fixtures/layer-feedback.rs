// Run as an example in a clean archive of COMMIT. Keep the native hash seeds.
use aura::{
    belief::{Belief, BeliefEngine, BeliefFeedbackEntry, BeliefState},
    causal::{CausalEngine, CausalPattern, CausalState},
    policy::{PolicyActionKind, PolicyEngine, PolicyHint, PolicyState},
};
use serde_json::{json, Value};
use PolicyActionKind::{Avoid, Prefer, Recommend, VerifyFirst, Warn};
use PolicyState::{Candidate, Stable};

const COMMIT: &str = "739081e6d9c5ed3b1411f97ac27ea663be36e29f";

fn hex(n: f32) -> String {
    format!("{:08x}", n.to_bits())
}

fn belief(id: &str, confidence: f32, score: f32, volatility: f32, stability: f32) -> Belief {
    let mut b = Belief::new(format!("ops:{id}:fact"));
    b.id = id.into();
    b.state = BeliefState::Singleton;
    b.hypothesis_ids = vec![format!("winner-{id}")];
    b.winner_id = b.hypothesis_ids.first().cloned();
    b.confidence = confidence;
    b.score = score;
    b.volatility = volatility;
    b.stability = stability;
    b
}

fn hint(
    id: &str,
    action_kind: PolicyActionKind,
    state: PolicyState,
    policy_strength: f32,
    targets: &[&str],
) -> PolicyHint {
    PolicyHint {
        id: id.into(),
        key: format!("ops:policy:{id}"),
        namespace: "ops".into(),
        domain: "deploy".into(),
        action_kind,
        recommendation: "example".into(),
        trigger_causal_ids: vec![format!("c-{id}")],
        trigger_concept_ids: vec![],
        trigger_belief_ids: targets.iter().map(|s| s.to_string()).collect(),
        supporting_record_ids: vec![format!("r-{id}")],
        cause_record_ids: vec![format!("r-{id}")],
        confidence: 0.8,
        utility_score: 0.6,
        risk_score: 0.7,
        policy_strength,
        state,
        last_updated: 0.0,
        evidence_source_floor: "recorded".into(),
    }
}

fn pattern(
    id: &str,
    state: CausalState,
    strength: f32,
    support: usize,
    counterevidence: usize,
    cause: Option<&str>,
    effect: Option<&str>,
) -> CausalPattern {
    CausalPattern {
        id: id.into(),
        key: format!("ops:causal:{id}"),
        namespace: "ops".into(),
        cause_belief_ids: cause.into_iter().map(String::from).collect(),
        effect_belief_ids: effect.into_iter().map(String::from).collect(),
        cause_record_ids: vec![format!("cause-{id}")],
        effect_record_ids: vec![format!("effect-{id}")],
        support_count: support,
        explicit_support_count: support,
        temporal_support_count: 0,
        unique_temporal_windows: 0,
        effect_record_signature_variants: 1,
        positive_effect_signals: 0,
        negative_effect_signals: 0,
        counterevidence,
        explicit_support_total_for_cause: support + counterevidence,
        explicit_effect_variants_for_cause: 1 + usize::from(counterevidence > 0),
        transition_lift: 0.8,
        temporal_consistency: 0.9,
        outcome_stability: 0.85,
        causal_strength: strength,
        invalidation_reason: None,
        invalidated_at: None,
        state,
        last_updated: 0.0,
    }
}

fn snapshot(b: &Belief) -> Value {
    json!({
        "beliefId":b.id, "confidence":hex(b.confidence), "score":hex(b.score),
        "volatility":hex(b.volatility), "stability":hex(b.stability)
    })
}

fn entry(e: &BeliefFeedbackEntry) -> Value {
    json!({
        "beliefId":e.belief_id, "sourceKind":e.source_kind, "sourceId":e.source_id,
        "reason":e.reason, "deltaRequested":hex(e.delta_requested), "deltaApplied":hex(e.delta_applied),
        "confidenceBefore":hex(e.confidence_before), "confidenceAfter":hex(e.confidence_after),
        "volatilityBefore":hex(e.volatility_before), "volatilityAfter":hex(e.volatility_after),
        "volatilityDeltaApplied":hex(e.volatility_delta_applied),
        "stabilityBefore":hex(e.stability_before), "stabilityAfter":hex(e.stability_after),
        "stabilityDeltaApplied":hex(e.stability_delta_applied)
    })
}

fn run(beliefs: &[Belief], hints: &[PolicyHint], patterns: &[CausalPattern]) -> Value {
    let mut engine = BeliefEngine::new();
    let mut policy = PolicyEngine::new();
    let mut causal = CausalEngine::new();
    for b in beliefs {
        assert!(engine.beliefs.insert(b.id.clone(), b.clone()).is_none());
    }
    for h in hints {
        assert!(policy.hints.insert(h.id.clone(), h.clone()).is_none());
    }
    for p in patterns {
        assert!(causal.patterns.insert(p.id.clone(), p.clone()).is_none());
    }
    let mut report = engine.apply_layer_feedback(&causal, &policy);
    assert_eq!(engine.beliefs.len(), beliefs.len());
    let after: Vec<_> = beliefs
        .iter()
        .map(|b| {
            let updated = &engine.beliefs[&b.id];
            assert_eq!(updated.winner_id, b.winner_id);
            assert_eq!(updated.state, b.state);
            assert_eq!(updated.stability.to_bits(), b.stability.to_bits());
            snapshot(updated)
        })
        .collect();
    // Normalize report presentation only, after the upstream arithmetic.
    report.entries.sort_unstable_by_key(|e| {
        (
            e.belief_id.clone(),
            e.source_kind != "policy",
            e.source_id.clone(),
        )
    });
    json!({
        "beliefs":after, "beliefsTouched":report.beliefs_touched,
        "beliefsBoosted":report.beliefs_boosted, "beliefsDampened":report.beliefs_dampened,
        "netConfidenceDelta":hex(report.net_confidence_delta),
        "netVolatilityDelta":hex(report.net_volatility_delta),
        "entries":report.entries.iter().map(entry).collect::<Vec<_>>()
    })
}

fn replay(
    name: &str,
    mut beliefs: Vec<Belief>,
    mut hints: Vec<PolicyHint>,
    mut patterns: Vec<CausalPattern>,
) -> Value {
    beliefs.sort_unstable_by(|a, b| a.id.cmp(&b.id));
    hints.sort_unstable_by(|a, b| a.id.cmp(&b.id));
    patterns.sort_unstable_by(|a, b| a.id.cmp(&b.id));
    let input = json!({
        "beliefs":beliefs.iter().map(snapshot).collect::<Vec<_>>(),
        "hints":hints.iter().map(|h| json!({
            "id":h.id, "actionKind":format!("{:?}",h.action_kind), "state":format!("{:?}",h.state),
            "policyStrength":hex(h.policy_strength), "triggerBeliefIds":h.trigger_belief_ids
        })).collect::<Vec<_>>(),
        "patterns":patterns.iter().map(|p| json!({
            "id":p.id, "state":format!("{:?}",p.state), "strength":hex(p.causal_strength),
            "support":p.support_count, "counterevidence":p.counterevidence,
            "causeBeliefId":p.cause_belief_ids.first(), "effectBeliefId":p.effect_belief_ids.first()
        })).collect::<Vec<_>>()
    });
    let expected = run(&beliefs, &hints, &patterns);
    for _ in 1..32 {
        assert_eq!(
            run(&beliefs, &hints, &patterns),
            expected,
            "{name}: unstable output"
        );
    }
    json!({"name":name, "input":input, "expected":expected})
}

fn base() -> Belief {
    belief("a", 0.55, 1.25, 0.4, 3.0)
}

fn single(name: &str, hints: Vec<PolicyHint>, patterns: Vec<CausalPattern>) -> Value {
    replay(name, vec![base()], hints, patterns)
}

fn policies(cases: &mut Vec<Value>) {
    for state in [
        Stable,
        Candidate,
        PolicyState::Suppressed,
        PolicyState::Rejected,
    ] {
        for action in [Avoid, VerifyFirst, Warn, Prefer, Recommend] {
            cases.push(single(
                &format!("policy-{state:?}-{action:?}").to_lowercase(),
                vec![hint("h", action, state, 0.83, &["a"])],
                vec![],
            ));
        }
    }
    cases.extend([
        replay("empty", vec![], vec![], vec![]),
        single("no-sources", vec![], vec![]),
        single(
            "no-targets",
            vec![hint("h", Avoid, Stable, 1.0, &[])],
            vec![pattern("c", CausalState::Stable, 1.0, 4, 0, None, None)],
        ),
        single(
            "unknown-targets",
            vec![hint("h", Prefer, Stable, 1.0, &["missing"])],
            vec![pattern(
                "c",
                CausalState::Rejected,
                0.1,
                2,
                4,
                Some("missing"),
                None,
            )],
        ),
        single(
            "zero-strength",
            vec![hint("h", Avoid, Stable, 0.0, &["a"])],
            vec![],
        ),
        replay(
            "one-known-target",
            vec![base(), belief("b", 0.24, 0.7, 0.12, 1.0)],
            vec![hint("h", Warn, Stable, 0.7, &["a", "missing"])],
            vec![],
        ),
    ]);
}

fn causals(cases: &mut Vec<Value>) {
    use CausalState::{Candidate, Invalidated, Rejected, Stable};
    for (name, state, strength, support, counter) in [
        ("stable", Stable, 0.93, 3, 1),
        ("candidate", Candidate, 0.53, 2, 0),
        ("invalidated", Invalidated, 1.0, 4, 0),
        ("zero-strength", Stable, 0.0, 2, 0),
        ("rejected-no-evidence", Rejected, 0.0, 0, 0),
        ("rejected-no-counter", Rejected, 0.1, 1, 0),
        ("rejected-one-third", Rejected, 0.25, 2, 1),
        ("rejected-half", Rejected, 0.0, 2, 2),
        ("rejected-high", Rejected, 0.0, 1, 4999),
        ("rejected-only-counter", Rejected, 0.0, 0, 4),
    ] {
        cases.push(single(
            &format!("causal-{name}"),
            vec![],
            vec![pattern(
                "c",
                state,
                strength,
                support,
                counter,
                Some("a"),
                None,
            )],
        ));
    }
    for (name, cause, effect) in [
        ("effect-only", None, Some("a")),
        ("same-target", Some("a"), Some("a")),
        ("two-targets", Some("a"), Some("b")),
        ("missing-cause", Some("missing"), Some("b")),
    ] {
        cases.push(replay(
            name,
            vec![base(), belief("b", 0.2, 0.7, 0.08, 10.0)],
            vec![],
            vec![pattern("c", Stable, 1.0, 3, 0, cause, effect)],
        ));
    }
}

fn limits(cases: &mut Vec<Value>) {
    for (name, confidence, score, volatility, action) in [
        ("confidence-ceiling", 0.99, 0.4, 0.5, Prefer),
        ("confidence-floor", 0.06, 1.2, 0.1, Avoid),
        ("volatility-ceiling", 0.8, 1.1, 0.999, Avoid),
        ("volatility-floor", 0.7, 1.3, 0.001, Prefer),
        ("both-high-confidence-low-volatility", 1.0, 0.6, 0.0, Prefer),
        ("both-low-confidence-high-volatility", 0.05, 1.4, 1.0, Avoid),
        ("zero-confidence", 0.0, 0.73, 0.0, Prefer),
        ("zero-score", 0.4, 0.0, 0.2, Recommend),
    ] {
        cases.push(replay(
            name,
            vec![belief("a", confidence, score, volatility, 0.0)],
            vec![hint("h", action, Stable, 1.0, &["a"])],
            vec![],
        ));
    }
    for (name, units) in [("below", 10.0), ("at", 20.0), ("above", 30.0)] {
        cases.push(replay(
            &format!("confidence-epsilon-{name}"),
            vec![belief("a", 0.5, 1.25, 0.0, 2.0)],
            vec![hint("h", Prefer, Stable, units * f32::EPSILON, &["a"])],
            vec![],
        ));
    }
    for (name, units) in [("below", 40.0), ("at", 50.0), ("above", 60.0)] {
        cases.push(single(
            &format!("volatility-epsilon-{name}"),
            vec![],
            vec![pattern(
                "c",
                CausalState::Stable,
                units * f32::EPSILON,
                4,
                0,
                Some("a"),
                None,
            )],
        ));
    }
    cases.extend([
        single(
            "boost-limit",
            vec![
                hint("z", Prefer, Stable, 0.87, &["a"]),
                hint("a", Prefer, Stable, 1.0, &["a"]),
            ],
            vec![],
        ),
        single(
            "damping-limit",
            vec![
                hint("z", Avoid, Stable, 0.93, &["a"]),
                hint("a", Avoid, Stable, 1.0, &["a"]),
            ],
            vec![],
        ),
        single(
            "volatility-relief-limit",
            vec![],
            (0..4)
                .map(|i| {
                    pattern(
                        &format!("c{i}"),
                        CausalState::Stable,
                        0.95,
                        3,
                        0,
                        Some("a"),
                        None,
                    )
                })
                .collect(),
        ),
        single(
            "volatility-increase-limit",
            vec![],
            (0..2)
                .map(|i| {
                    pattern(
                        &format!("c{i}"),
                        CausalState::Rejected,
                        0.0,
                        1,
                        9,
                        Some("a"),
                        None,
                    )
                })
                .collect(),
        ),
    ]);
}

fn mixed(cases: &mut Vec<Value>) {
    cases.extend([
        single(
            "exact-cancellation",
            vec![
                hint("z", Avoid, Stable, 0.5, &["a"]),
                hint("a", Prefer, Stable, 1.0, &["a"]),
            ],
            vec![],
        ),
        single(
            "partial-cancellation",
            vec![
                hint("z", VerifyFirst, Stable, 0.8, &["a"]),
                hint("a", Recommend, Candidate, 0.9, &["a"]),
            ],
            vec![],
        ),
        single(
            "volatility-cancellation",
            vec![hint("h", Avoid, Stable, 1.0, &["a"])],
            vec![pattern(
                "c",
                CausalState::Stable,
                0.5,
                3,
                0,
                Some("a"),
                None,
            )],
        ),
        single(
            "shared-source-id",
            vec![hint("s", Prefer, Stable, 0.91, &["a"])],
            vec![pattern(
                "s",
                CausalState::Rejected,
                0.1,
                1,
                7,
                None,
                Some("a"),
            )],
        ),
        single(
            "mixed-clipped",
            vec![hint("h", Prefer, Stable, 1.0, &["a"])],
            vec![
                pattern("a", CausalState::Stable, 0.93, 3, 0, Some("a"), None),
                pattern("b", CausalState::Stable, 0.93, 3, 0, None, Some("a")),
            ],
        ),
        replay(
            "opposite-targets",
            vec![base(), belief("b", 0.88, 0.31, 0.12, 9.0)],
            vec![hint("h", Prefer, Candidate, 0.64, &["a", "b"])],
            vec![pattern(
                "c",
                CausalState::Rejected,
                0.0,
                1,
                6,
                Some("a"),
                None,
            )],
        ),
    ]);
    let (low, high) = ("\u{e000}", "\u{10000}");
    cases.push(replay(
        "utf8-multi-source",
        vec![
            belief(high, 0.7, 0.84, 0.1, 5.0),
            belief(low, 0.23, 0.56, 0.6, 7.0),
        ],
        vec![
            hint(high, Prefer, Stable, 0.82, &[low, high]),
            hint(low, Warn, Candidate, 0.62, &[low]),
        ],
        vec![
            pattern(high, CausalState::Stable, 0.94, 4, 0, Some(high), Some(low)),
            pattern(low, CausalState::Stable, 0.94, 4, 0, Some(low), Some(high)),
        ],
    ));
}

fn observations() -> Vec<Value> {
    [
        ("floor-from-zero", "UP-100", Avoid, 1.0, 0.0, 0.0),
        ("floor-from-low", "UP-100", Avoid, 1.0, 0.01, 0.5),
        ("floor-without-pressure", "UP-100", Avoid, 0.0, 0.0, 0.0),
        ("floor-exceeds-boost", "UP-100", Prefer, 0.1, 0.01, 0.3),
        ("relief-at-ceiling", "UP-101", Prefer, 1.0, 1.0, 0.2),
        ("increase-at-floor", "UP-101", Avoid, 1.0, 0.05, 0.5),
    ]
    .into_iter()
    .map(|(name, issue, action, strength, initial, volatility)| {
        let mut result = replay(
            name,
            vec![belief("b", initial, initial, volatility, 0.0)],
            vec![hint("p", action, Stable, strength, &["b"])],
            vec![],
        );
        result["issue"] = json!(issue);
        result
    })
    .collect()
}

fn main() {
    let mut cases = vec![];
    policies(&mut cases);
    causals(&mut cases);
    limits(&mut cases);
    mixed(&mut cases);
    println!(
        "{}",
        json!({
            "schemaVersion":1, "upstreamCommit":COMMIT, "sourceAnchor":"src/belief.rs:L1868-L2045",
            "cases":cases, "observations":observations()
        })
    );
}
