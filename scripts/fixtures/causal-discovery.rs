// Public API only, run as an example of the pinned upstream crate.
use aura::{
    belief::{Belief, BeliefEngine, Hypothesis},
    causal::{CausalEngine, CausalEvidenceMode, CausalPattern, TemporalEdgeBudgetMode},
    outcome::{Outcome, META_OUTCOME},
    Level, Record,
};
use serde_json::{json, Value};
use std::collections::HashMap;
use CausalEvidenceMode::{ExplicitTrusted, StrictRepeatedWindows, TemporalClusterRecovery};
use Outcome::{Negative, Positive};

fn record(id: &str, time: f64) -> Record {
    let mut r = Record::new(id.into(), Level::Domain);
    r.id = id.into();
    r.created_at = time;
    r.namespace = "one".into();
    r.strength = 0.5;
    r.semantic_type = "event".into();
    r.tags = vec!["same".into()];
    r
}

fn effect(id: &str, time: f64, cause: &str) -> Record {
    let mut r = record(id, time);
    r.caused_by_id = Some(cause.into());
    r
}

fn outcome(mut r: Record, polarity: Outcome) -> Record {
    r.metadata
        .insert(META_OUTCOME.into(), polarity.as_str().into());
    r
}

fn describe(r: &Record) -> Value {
    let mut input = json!({"id":r.id, "createdAt":r.created_at});
    if let Some(parent) = &r.caused_by_id {
        input["causedById"] = json!(parent);
    }
    if let Some(value) = r.metadata.get(META_OUTCOME) {
        input["outcome"] = json!(value);
    }
    input
}

struct Group<'a> {
    id: &'a str,
    hypotheses: Vec<(&'a [&'a str], f32)>,
}

fn singleton<'a>(id: &'a str, ids: &'a [&'a str]) -> Group<'a> {
    Group {
        id,
        hypotheses: vec![(ids, 1.0)],
    }
}

fn resolve(group: &Group, records: &HashMap<String, Record>, engine: &mut BeliefEngine) -> Value {
    let mut belief = Belief::new(format!("one:{}", group.id));
    belief.id = group.id.into();
    let mut hypotheses = Vec::new();
    for &(ids, score) in &group.hypotheses {
        let rows: Vec<_> = ids.iter().map(|id| &records[*id]).collect();
        let mut h = Hypothesis::from_records(&belief.id, &rows);
        // Pin scores before resolution so wall-clock recency cannot affect these inputs.
        h.score = score;
        for r in rows {
            assert!(engine
                .record_index
                .insert(r.id.clone(), h.id.clone())
                .is_none());
        }
        hypotheses.push(json!({"id":h.id, "recordIds":h.prototype_record_ids}));
        belief.hypothesis_ids.push(h.id.clone());
        assert!(engine.hypotheses.insert(h.id.clone(), h).is_none());
    }
    let refs: Vec<_> = belief
        .hypothesis_ids
        .iter()
        .map(|id| &engine.hypotheses[id])
        .collect();
    belief.resolve(&refs);
    let input = json!({
        "beliefId": belief.id, "state": format!("{:?}", belief.state).to_ascii_lowercase(),
        "winnerId": belief.winner_id, "hypotheses": hypotheses
    });
    assert!(engine
        .key_index
        .insert(belief.key.clone(), belief.id.clone())
        .is_none());
    assert!(engine.beliefs.insert(belief.id.clone(), belief).is_none());
    input
}

fn hex(x: f32) -> String {
    format!("{:08x}", x.to_bits())
}

fn pattern(mut p: CausalPattern) -> Value {
    p.cause_belief_ids.sort();
    p.effect_belief_ids.sort();
    p.cause_record_ids.sort();
    p.effect_record_ids.sort();
    json!({
        "key": p.key, "id": p.id, "causeBeliefIds": p.cause_belief_ids,
        "effectBeliefIds": p.effect_belief_ids, "causeRecordIds": p.cause_record_ids,
        "effectRecordIds": p.effect_record_ids, "support": p.support_count,
        "explicit": p.explicit_support_count, "temporal": p.temporal_support_count,
        "windows": p.unique_temporal_windows, "variants": p.effect_record_signature_variants,
        "positive": p.positive_effect_signals, "negative": p.negative_effect_signals,
        "counterevidence": p.counterevidence, "explicitTotal": p.explicit_support_total_for_cause,
        "explicitVariants": p.explicit_effect_variants_for_cause, "liftHex": hex(p.transition_lift),
        "temporalHex": hex(p.temporal_consistency), "stabilityHex": hex(p.outcome_stability),
        "strengthHex": hex(p.causal_strength), "state": p.state
    })
}

fn case(name: &str, rows: &[Record], groups: &[Group], mode: CausalEvidenceMode) -> Value {
    let mut records = HashMap::new();
    for r in rows {
        assert!(records.insert(r.id.clone(), r.clone()).is_none());
    }
    let mut beliefs = BeliefEngine::new();
    let inputs: Vec<_> = groups
        .iter()
        .map(|g| resolve(g, &records, &mut beliefs))
        .collect();
    let input = json!({
        "records": rows.iter().map(describe).collect::<Vec<_>>(),
        "beliefs": inputs, "mode": mode
    });
    let mut engine = CausalEngine::new();
    engine.temporal_budget_mode = TemporalEdgeBudgetMode::NearbySuccessors;
    engine.evidence_mode = mode;
    let r = engine.discover(&beliefs, &records, &HashMap::new());
    assert!(!r.skipped);
    assert_eq!(r.candidates_found, engine.patterns.len());
    // At most two terms in the upstream f32 sum, regardless of hash iteration order.
    assert!(r.candidates_found <= 2, "{name}");
    let mut patterns: Vec<_> = engine.patterns.into_values().collect();
    patterns.sort_by(|a, b| a.key.cmp(&b.key));
    json!({"name":name, "input":input, "expected":{
        "edges":r.edges_found, "explicit":r.explicit_edges_found, "temporal":r.temporal_edges_found,
        "patterns":patterns.into_iter().map(pattern).collect::<Vec<_>>(),
        "candidates": r.candidates_found, "supportMet": r.patterns_meeting_support_gate,
        "repeated": r.patterns_meeting_repeated_window_gate,
        "competitionMet": r.patterns_meeting_counterfactual_gate,
        "blockedEvidence": r.patterns_blocked_by_evidence_gates,
        "blockedCompetition": r.patterns_blocked_by_counterfactual_gate,
        "stable": r.stable_count, "rejected": r.rejected_count,
        "averageHex": hex(r.avg_causal_strength)
    }})
}

fn competition(name: &str, first: &[&str], second: &[&str], mode: CausalEvidenceMode) -> Value {
    let mut rows = vec![record("c", 1.0)];
    for id in first.iter().chain(second) {
        rows.push(effect(id, 2.0, "c"));
    }
    case(
        name,
        &rows,
        &[singleton("left", first), singleton("right", second)],
        mode,
    )
}

fn successor_budget() -> Value {
    // Grouping the 17 later rows must not let the source see its 17th successor.
    let mut rows = vec![record("c", 0.0)];
    let ids: Vec<_> = (1..=17).map(|i| format!("e{i:02}")).collect();
    for (i, id) in ids.iter().enumerate() {
        rows.push(record(id, (i + 1) as f64));
    }
    let effects: Vec<_> = ids.iter().map(String::as_str).collect();
    case(
        "budget-before-grouping",
        &rows,
        &[singleton("effects", &effects)],
        StrictRepeatedWindows,
    )
}

fn main() {
    let effects = [singleton("effects", &["x", "y"])];
    let cluster = [
        record("c", 1.0),
        outcome(record("x", 2.0), Positive),
        record("y", 2.0),
    ];
    let mixed = [record("c", 1.0), effect("x", 2.0, "c"), record("y", 2.0)];
    // No incidental temporal edges. The internal a0 → a is never a competing result.
    let separate = [
        record("a0", 1.0),
        effect("a", 1.0, "a0"),
        record("b", 1.0),
        effect("x1", 700000.0, "a"),
        effect("x2", 700000.0, "a"),
        effect("y1", 700000.0, "b"),
        effect("y2", 700000.0, "b"),
    ];
    let long_id = "测试😀".repeat(26);
    let cases = vec![
        case("empty", &[], &[], StrictRepeatedWindows),
        case(
            "one-record-empty-belief",
            &[record("c", 1.0)],
            &[Group {
                id: "empty",
                hypotheses: vec![],
            }],
            StrictRepeatedWindows,
        ),
        case(
            "explicit-orphans",
            &[effect("e", 2.0, "c"), record("c", 1.0)],
            &[],
            StrictRepeatedWindows,
        ),
        case(
            "temporal-orphans-seven-days",
            &[record("c", 0.5), record("e", 604800.5)],
            &[],
            StrictRepeatedWindows,
        ),
        case(
            "internal-links-only",
            &[record("a", 1.0), effect("b", 2.0, "a"), record("c", 3.0)],
            &[singleton("one-group", &["a", "b", "c"])],
            StrictRepeatedWindows,
        ),
        case(
            "resolved-second-wins",
            &[
                record("a", 1.0),
                record("b", 1.0),
                outcome(record("e", 2.0), Positive),
                record("isolated", 800000.0),
            ],
            &[
                Group {
                    id: "cause",
                    hypotheses: vec![(&["isolated"], 0.1), (&["a", "b"], 0.9)],
                },
                singleton("result", &["e"]),
            ],
            TemporalClusterRecovery,
        ),
        case(
            "unresolved-effects-stay-separate",
            &[
                record("c", 1.0),
                effect("x", 2.0, "c"),
                effect("y", 2.0, "c"),
            ],
            &[Group {
                id: "undecided",
                hypotheses: vec![(&["x"], 0.5), (&["y"], 0.5)],
            }],
            StrictRepeatedWindows,
        ),
        case(
            "same-instant-explicit-floor",
            &[
                record("c", 1.0),
                effect("x", 1.0, "c"),
                effect("y", 1.0, "c"),
            ],
            &effects,
            StrictRepeatedWindows,
        ),
        case(
            "explicit-outside-window",
            &[
                record("c", 1.0),
                outcome(effect("x", 700000.0, "c"), Negative),
                outcome(effect("y", 700000.0, "c"), Negative),
            ],
            &effects,
            StrictRepeatedWindows,
        ),
        case(
            "two-temporal-buckets",
            &[
                record("c", 1.0),
                record("x", 86399.75),
                record("y", 86400.0),
            ],
            &effects,
            StrictRepeatedWindows,
        ),
        case(
            "one-bucket-strict",
            &cluster,
            &effects,
            StrictRepeatedWindows,
        ),
        case(
            "one-bucket-recovery",
            &cluster,
            &effects,
            TemporalClusterRecovery,
        ),
        case(
            "negative-blocks-recovery",
            &[
                cluster[0].clone(),
                cluster[1].clone(),
                outcome(record("y", 2.0), Negative),
            ],
            &effects,
            TemporalClusterRecovery,
        ),
        case("mixed-strict", &mixed, &effects, StrictRepeatedWindows),
        case("mixed-trusted", &mixed, &effects, ExplicitTrusted),
        case(
            "mixed-polarity-trusted",
            &[
                record("c", 1.0),
                outcome(effect("x", 2.0, "c"), Positive),
                outcome(effect("y", 2.0, "c"), Negative),
            ],
            &effects,
            ExplicitTrusted,
        ),
        competition(
            "equal-competition-strict",
            &["a", "b"],
            &["x", "y"],
            StrictRepeatedWindows,
        ),
        competition(
            "equal-competition-trusted",
            &["a", "b"],
            &["x", "y"],
            ExplicitTrusted,
        ),
        competition(
            "majority-trusted",
            &["a", "b", "d"],
            &["x", "y"],
            ExplicitTrusted,
        ),
        competition(
            "dominant-strict",
            &["a", "b", "d"],
            &["x"],
            StrictRepeatedWindows,
        ),
        case(
            "distinct-causes-do-not-compete",
            &separate,
            &[
                singleton("cause", &["a", "a0"]),
                singleton("left", &["x1", "x2"]),
                singleton("right", &["y1", "y2"]),
            ],
            StrictRepeatedWindows,
        ),
        case(
            "grouped-causes-compete",
            &separate,
            &[
                singleton("cause", &["a", "a0", "b"]),
                singleton("left", &["x1", "x2"]),
                singleton("right", &["y1", "y2"]),
            ],
            StrictRepeatedWindows,
        ),
        case(
            "temporal-alternative",
            &[
                record("c", 1.0),
                effect("x", 2.0, "c"),
                effect("y", 2.0, "c"),
                record("other", 2.0),
            ],
            &effects,
            StrictRepeatedWindows,
        ),
        case(
            "unicode-long-key",
            &[
                record("😀", 1.0),
                record("\u{e000}", 1.0),
                effect("果", 2.0, "😀"),
                record("🍎", 2.0),
            ],
            &[
                singleton(&long_id, &["\u{e000}", "😀"]),
                singleton("结果", &["果", "🍎"]),
            ],
            StrictRepeatedWindows,
        ),
        successor_budget(),
    ];
    let fixture = json!({
        "schemaVersion":1,
        "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
        "sourceAnchor":"src/causal.rs:L607-L787",
        "cases":cases
    });
    println!("{}", serde_json::to_string_pretty(&fixture).unwrap());
}
