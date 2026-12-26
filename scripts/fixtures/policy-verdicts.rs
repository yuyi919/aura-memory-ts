// Replay one maintenance round in the pinned archive with only belief.rs on the fixture clock.
// Keep the original hash seeds and random IDs through policy discovery and feedback.
use aura::{
    belief::{Belief, BeliefEngine, BeliefState, WorldVerdict},
    causal::{CausalEngine, CausalEvidenceMode, TemporalEdgeBudgetMode},
    clocks,
    concept::ConceptEngine,
    policy::PolicyEngine,
    sdr::SDRInterpreter,
    Level, Record,
};
use serde_json::{json, Value};
use std::collections::HashMap;

const COMMIT: &str = "739081e6d9c5ed3b1411f97ac27ea663be36e29f";

fn bits(n: f32) -> String {
    format!("{:08x}", n.to_bits())
}

fn record(id: String, content: &str, tag: &str, created_at: f64) -> Record {
    Record {
        id,
        namespace: "ops".into(),
        semantic_type: "event".into(),
        source_type: "recorded".into(),
        tags: vec![tag.into()],
        created_at,
        last_activated: created_at,
        support_mass: 2,
        conflict_mass: 0,
        strength: 0.75,
        confidence: 0.85,
        ..Record::new(content.into(), Level::Working)
    }
}

// Equal timestamps inside each group and more than seven days between groups.
fn rows(links: usize, outcome: Option<&str>) -> Vec<Record> {
    let mut rows = vec![
        record("a0".into(), "Run a migration", "deploy", 0.0),
        record("a1".into(), "Run a migration", "deploy", 0.0),
    ];
    for i in 0..links.max(2) {
        let mut r = record(format!("e{i}"), "Migration completed", "result", 800_000.0);
        if i < links {
            r.caused_by_id = Some(format!("a{}", i % 2));
        }
        if let Some(label) = outcome {
            r.metadata.insert("outcome".into(), label.into());
        }
        rows.push(r);
    }
    rows
}

fn input(r: &Record) -> Value {
    json!({
        "id":r.id, "content":r.content, "tags":r.tags, "createdAt":r.created_at,
        "confidence":bits(r.confidence), "strength":bits(r.strength),
        "metadataOutcome":r.metadata.get("outcome"), "causedById":r.caused_by_id
    })
}

#[derive(Clone, Copy)]
enum Decision {
    Open,
    Confirm,
    Clear,
}
use Decision::{Clear, Confirm, Open};

// Identify each side through its actual winner and check the entire group, including
// members without causal links. Never inject beliefs, hypotheses or their scores.
fn decide(engine: &mut BeliefEngine, members: &[Record], decision: Decision) -> String {
    assert!(members.len() >= 2);
    let (belief, winner) = engine.resolution_for_record(&members[0].id).unwrap();
    assert_eq!(belief.state, BeliefState::Singleton);
    assert_eq!(belief.stability, 1.0);
    assert_eq!(belief.hypothesis_ids.len(), 1);
    assert_eq!(belief.winner_id.as_ref(), Some(&winner.id));
    assert_eq!(winner.prototype_record_ids.len(), members.len());
    for r in members {
        assert!(winner.prototype_record_ids.contains(&r.id));
    }
    let id = belief.id.clone();
    let b = engine.beliefs.get_mut(&id).unwrap();
    assert_eq!(b.world_verdict, WorldVerdict::EvidenceDebt);
    match decision {
        Open => (),
        Confirm => {
            assert!(b.confirm_by_world());
            assert_eq!(b.world_verdict, WorldVerdict::Confirmed);
        }
        Clear => {
            assert!(b.refute_by_world());
            assert_eq!(b.world_verdict, WorldVerdict::Refuted);
            assert!(b.clear_refutation());
            assert_eq!(b.world_verdict, WorldVerdict::EvidenceDebt);
        }
    }
    id
}

fn target(side: &str, b: &Belief) -> Value {
    json!({
        "side":side, "confidence":bits(b.confidence),
        "score":bits(b.score), "volatility":bits(b.volatility)
    })
}

fn replay(rows: &[Record], cause: Decision, effect: Decision) -> Value {
    let records: HashMap<_, _> = rows.iter().map(|r| (r.id.clone(), r.clone())).collect();
    assert_eq!(records.len(), rows.len());
    let sdr = SDRInterpreter::default();
    let vectors = records
        .iter()
        .map(|(id, r)| (id.clone(), sdr.text_to_sdr(&r.content, false)))
        .collect();
    let mut beliefs = BeliefEngine::new();
    beliefs.update_with_sdr(&records, &vectors);
    assert_eq!(beliefs.beliefs.len(), 2);
    let a = decide(&mut beliefs, &rows[..2], cause);
    let e = decide(&mut beliefs, &rows[2..], effect);
    assert_ne!(a, e);
    let input = json!({
        "causeVerdict":format!("{:?}", beliefs.beliefs[&a].world_verdict),
        "effectVerdict":format!("{:?}", beliefs.beliefs[&e].world_verdict),
        "records":rows.iter().map(input).collect::<Vec<_>>()
    });

    let mut causal = CausalEngine::new();
    causal.temporal_budget_mode = TemporalEdgeBudgetMode::NearbySuccessors;
    causal.evidence_mode = CausalEvidenceMode::StrictRepeatedWindows;
    let report = causal.discover(&beliefs, &records, &vectors);
    assert_eq!(report.temporal_edges_found, 0);
    assert_eq!(
        report.explicit_edges_found,
        rows.iter().filter(|r| r.caused_by_id.is_some()).count()
    );
    assert_eq!(causal.patterns.len(), 1);
    let pattern = causal.patterns.values().next().unwrap();
    assert_eq!(pattern.cause_belief_ids, std::slice::from_ref(&a));
    assert_eq!(pattern.effect_belief_ids, std::slice::from_ref(&e));
    assert_eq!(pattern.support_count, report.explicit_edges_found);

    // First wins have stability 1, below the two wins required to seed concepts.
    let mut policy = PolicyEngine::new();
    let report = policy.discover(&causal, &ConceptEngine::new(), &beliefs, &records);
    assert_eq!(report.hints_found, policy.hints.len());
    assert!(report.hints_found <= 1);
    let hints: Vec<_> = policy
        .hints
        .values()
        .map(|h| {
            assert_eq!(h.domain, "deploy");
            assert_eq!(h.trigger_belief_ids, [&a, &e].map(String::clone));
            json!({
                "actionKind":format!("{:?}", h.action_kind), "state":format!("{:?}", h.state),
                "confidence":bits(h.confidence), "policyStrength":bits(h.policy_strength),
                "riskScore":bits(h.risk_score), "utilityScore":bits(h.utility_score)
            })
        })
        .collect();
    let feedback = beliefs.apply_layer_feedback(&causal, &policy);
    let mut entries = feedback.entries.iter().collect::<Vec<_>>();
    entries.sort_by_key(|v| (v.belief_id != a, v.source_kind != "policy"));
    let audit=entries.iter().map(|v|{
        let side=if v.belief_id==a{"cause"}else{assert_eq!(v.belief_id,e);"effect"};
        if v.source_kind=="policy" { assert!(policy.hints.contains_key(&v.source_id)); } else {assert_eq!(v.source_kind,"causal");assert_eq!(v.source_id,pattern.id);}
        json!({
            "side":side,"sourceKind":v.source_kind,"reason":v.reason,
            "deltaRequested":bits(v.delta_requested),"deltaApplied":bits(v.delta_applied),
            "confidenceBefore":bits(v.confidence_before),"confidenceAfter":bits(v.confidence_after),
            "volatilityBefore":bits(v.volatility_before),"volatilityAfter":bits(v.volatility_after),
            "volatilityDeltaApplied":bits(v.volatility_delta_applied),
            "stabilityBefore":bits(v.stability_before),"stabilityAfter":bits(v.stability_after),
            "stabilityDeltaApplied":bits(v.stability_delta_applied)
        })
    }).collect::<Vec<_>>();
    json!({
        "input":input,
        "expected":{
            "pattern":{
                "state":format!("{:?}", pattern.state), "strength":bits(pattern.causal_strength),
                "support":pattern.support_count
            },
            "hints":hints,
            "feedback":{
                "beliefsTouched":feedback.beliefs_touched, "beliefsBoosted":feedback.beliefs_boosted,
                "beliefsDampened":feedback.beliefs_dampened,
                "netConfidenceDelta":bits(feedback.net_confidence_delta),
                "netVolatilityDelta":bits(feedback.net_volatility_delta),
                "entries":feedback.entries.len(),"audit":audit,
                "targets":[target("cause",&beliefs.beliefs[&a]),target("effect",&beliefs.beliefs[&e])]
            }
        }
    })
}

fn case(name: &str, cause: Decision, effect: Decision, records: Vec<Record>) -> Value {
    let mut result = replay(&records, cause, effect);
    for _ in 1..8 {
        assert_eq!(
            replay(&records, cause, effect),
            result,
            "{name}: unstable projection"
        );
    }
    result["name"] = json!(name);
    result
}

fn main() {
    clocks::set(1_000_000_000);
    let positive = Some("positive");
    let negative = Some("negative");
    let mut cases = vec![];
    for (pair, cause, effect) in [
        ("both-open", Open, Open),
        ("cause-confirmed", Confirm, Open),
        ("effect-confirmed", Open, Confirm),
        ("both-confirmed", Confirm, Confirm),
    ] {
        for (name, outcome) in [
            ("positive", positive),
            ("negative", negative),
            ("missing", None),
            ("pending", Some("pending")),
        ] {
            cases.push(case(
                &format!("{name}-{pair}"),
                cause,
                effect,
                rows(2, outcome),
            ));
        }
    }

    for (name, cause, effect, links, outcome) in [
        ("cleared-cause", Clear, Confirm, 2, positive),
        ("cleared-effect", Confirm, Clear, 2, negative),
        ("cleared-both", Clear, Clear, 2, None),
        ("one-edge", Open, Confirm, 1, positive),
        ("three-positive", Confirm, Confirm, 3, positive),
        ("three-negative", Open, Open, 3, negative),
        ("five-positive", Confirm, Confirm, 5, positive),
        ("five-negative", Confirm, Confirm, 5, negative),
        ("five-uncertain", Open, Open, 5, Some("pending")),
        ("eight-negative", Open, Confirm, 8, negative),
        ("support-cap", Confirm, Open, 20, positive),
        ("above-support-cap", Confirm, Open, 21, positive),
        ("trimmed-negative", Confirm, Open, 2, Some(" NeGaTiVe ")),
    ] {
        cases.push(case(name, cause, effect, rows(links, outcome)));
    }

    let mut tagged = rows(2, None);
    for r in &mut tagged[2..] {
        r.tags.push("consequence-support".into());
    }
    cases.push(case("structural-support", Open, Open, tagged));
    for (name, links, outcome) in [
        ("one-vote", 2, None),
        ("opposite-votes", 2, negative),
        ("negative-majority", 3, negative),
    ] {
        let mut r = rows(links, outcome);
        r[2].metadata.insert("outcome".into(), "positive".into());
        cases.push(case(name, Confirm, Confirm, r));
    }

    // Only two observations have unequal strengths, so even the native HashMap
    // order yields the same variance. Share a single parent for higher lift.
    for (name, shared, low, confidence, outcome) in [
        ("below-seed", false, 0.375, 0.85, positive),
        ("above-seed", false, 0.4375, 0.85, positive),
        ("shared-parent-positive", true, 0.5, 0.85, positive),
        ("shared-parent-negative", true, 0.5, 0.85, negative),
        ("low-utility", true, 0.125, 0.25, negative),
        ("low-confidence", true, 0.0625, 0.125, positive),
        ("confidence-ceiling", true, 0.375, 0.99, positive),
    ] {
        let mut r = rows(2, outcome);
        if shared {
            r[3].caused_by_id = Some("a0".into());
        }
        r[2].strength = low;
        r[3].strength = 1.0 - low;
        for record in &mut r {
            record.confidence = confidence;
        }
        cases.push(case(name, Confirm, Confirm, r));
    }

    let mut heterogeneous = rows(2, negative);
    for (r, confidence) in heterogeneous.iter_mut().zip([0.125, 0.25, 0.625, 0.875]) {
        r.confidence = confidence;
    }
    cases.push(case("unequal-confidence", Open, Confirm, heterogeneous));
    println!(
        "{}",
        json!({
            "schemaVersion":1, "upstreamCommit":COMMIT,
            "sourceAnchor":"src/policy.rs:L270-L435", "cases":cases
        })
    );
}
