// Extract the upstream private gates, test pattern constructor and state decision per README.
#![allow(dead_code, unused_variables, unused_assignments)]
include!("causal-conditions.rs");

use aura::belief::{Belief, BeliefEngine, BeliefState, Hypothesis};
use aura::causal::{classify_causal_edge, classify_causal_edge_from_signals, CausalEngine};
use aura::{Level, Record};
use serde_json::{json, Value};
use std::collections::HashMap;
use CausalEvidenceMode::{ExplicitTrusted, StrictRepeatedWindows, TemporalClusterRecovery};

fn hex(value: f32) -> String {
    format!("{:08x}", value.to_bits())
}

fn from_signals(p: &CausalPattern, lift: f32) -> &'static str {
    classify_causal_edge_from_signals(
        p.support_count,
        p.counterevidence,
        lift,
        p.positive_effect_signals,
        p.negative_effect_signals,
    )
    .as_str()
}

fn decide(mode: CausalEvidenceMode, p: &CausalPattern) -> CausalState {
    Decision {
        evidence_mode: mode,
    }
    .decide(p.clone())
}

fn row(name: &str, mode: CausalEvidenceMode, p: &CausalPattern) -> Value {
    let explicit = p.explicit_support_count;
    let competing_outcomes = p.explicit_effect_variants_for_cause - usize::from(explicit > 0);
    assert_eq!(p.support_count, explicit + p.temporal_support_count);
    assert_eq!(
        p.explicit_support_total_for_cause,
        explicit + p.counterevidence
    );
    assert!(p.support_count + p.counterevidence <= 5000);
    assert_eq!(
        p.temporal_support_count == 0,
        p.unique_temporal_windows == 0
    );
    assert!(p.unique_temporal_windows <= p.temporal_support_count);
    assert_eq!(p.counterevidence == 0, competing_outcomes == 0);
    assert!(competing_outcomes <= p.counterevidence);
    if p.support_count == 0 {
        assert_eq!(name, "zero-support");
        assert_eq!(p.counterevidence, 0);
        assert_eq!(p.effect_record_signature_variants, 0);
    } else {
        assert!((1..=p.support_count).contains(&p.effect_record_signature_variants));
    }
    assert!((0.0..=1.0).contains(&p.transition_lift));
    assert!((0.0..=1.0).contains(&p.causal_strength));
    let kind = classify_causal_edge(p).as_str();
    assert_eq!(kind, from_signals(p, p.transition_lift * 5.0), "{name}");
    json!({
        "name": name,
        "mode": mode,
        "input": {
            "explicitSupport": explicit,
            "temporalSupport": p.temporal_support_count,
            "temporalWindows": p.unique_temporal_windows,
            "competingSupport": p.counterevidence,
            "competingOutcomes": competing_outcomes,
            "effectSignatures": p.effect_record_signature_variants,
            "signals": {"positive": p.positive_effect_signals, "negative": p.negative_effect_signals},
            "normalizedLiftHex": hex(p.transition_lift),
            "strengthHex": hex(p.causal_strength)
        },
        "expected": {
            "support": p.support_count,
            "competitionRatioHex": hex(counterfactual_ratio(p)),
            "explicitDominanceHex": hex(explicit_dominance_ratio(p)),
            "supportMet": meets_support_gate(p, mode),
            "repeated": meets_repeated_evidence_gate(p, mode),
            "competitionMet": meets_counterfactual_gate(p, mode),
            "state": decide(mode, p),
            "kind": kind
        }
    })
}

// Synthetic inputs start after scoring. Vary the thresholds independently.
fn pattern(explicit: usize, temporal: usize, windows: usize) -> CausalPattern {
    let mut p = make_pattern_for_scoring(explicit + temporal, explicit, windows);
    p.transition_lift = 0.5;
    p.causal_strength = 0.75;
    p
}

fn compete(p: &mut CausalPattern, edges: usize, outcomes: usize) {
    p.counterevidence = edges;
    p.explicit_support_total_for_cause = p.explicit_support_count + edges;
    p.explicit_effect_variants_for_cause = usize::from(p.explicit_support_count > 0) + outcomes;
}

fn boundary_cases(cases: &mut Vec<Value>) {
    for (name, threshold) in [("lift", 0.2_f32), ("candidate", 0.5), ("stable", 0.75)] {
        for (side, value) in [
            ("below", threshold.next_down()),
            ("equal", threshold),
            ("above", threshold.next_up()),
        ] {
            let mut p = pattern(2, 0, 0);
            if name == "lift" {
                p.transition_lift = value;
                p.causal_strength = 0.5;
            } else {
                p.causal_strength = value;
            }
            cases.push(row(&format!("{name}-{side}"), StrictRepeatedWindows, &p));
        }
    }
    let mut p = pattern(1, 0, 0);
    p.causal_strength = 0.15;
    cases.push(row("single-explicit", StrictRepeatedWindows, &p));
    let mut p = pattern(0, 1, 1);
    p.causal_strength = 0.15;
    p.positive_effect_signals = 1;
    cases.push(row("single-temporal", TemporalClusterRecovery, &p));

    let mut p = pattern(5000, 0, 0);
    p.transition_lift = 1.0;
    p.causal_strength = 1.0;
    cases.push(row("full-support", StrictRepeatedWindows, &p));
    let mut p = pattern(0, 5000, 5000);
    p.transition_lift = 0.0;
    p.causal_strength = 0.0;
    cases.push(row("zero-scores", StrictRepeatedWindows, &p));
}

fn repetition_cases(cases: &mut Vec<Value>) {
    let mut p = pattern(0, 2, 1);
    p.positive_effect_signals = 1;
    for mode in [
        StrictRepeatedWindows,
        TemporalClusterRecovery,
        ExplicitTrusted,
    ] {
        cases.push(row(&format!("cluster-{mode:?}"), mode, &p));
        let mut repeated = p.clone();
        repeated.unique_temporal_windows = 2;
        repeated.positive_effect_signals = 0;
        repeated.negative_effect_signals = 1;
        cases.push(row(&format!("two-windows-{mode:?}"), mode, &repeated));
    }

    let mut neutral = p.clone();
    neutral.positive_effect_signals = 0;
    cases.push(row("cluster-neutral", TemporalClusterRecovery, &neutral));
    let mut mixed = p.clone();
    mixed.negative_effect_signals = 1;
    cases.push(row("cluster-mixed", TemporalClusterRecovery, &mixed));
    let mut diverse = p.clone();
    diverse.effect_record_signature_variants = 2;
    cases.push(row("cluster-signatures", TemporalClusterRecovery, &diverse));
    compete(&mut p, 1, 1);
    cases.push(row("cluster-competition", TemporalClusterRecovery, &p));

    let mut mixed_sources = pattern(1, 2, 1);
    mixed_sources.positive_effect_signals = 1;
    for mode in [
        StrictRepeatedWindows,
        TemporalClusterRecovery,
        ExplicitTrusted,
    ] {
        cases.push(row(
            &format!("mixed-sources-{mode:?}"),
            mode,
            &mixed_sources,
        ));
    }
}

fn competition_cases(cases: &mut Vec<Value>) {
    for explicit in [3499, 3500, 3501] {
        let mut p = pattern(explicit, 0, 0);
        compete(&mut p, 5000 - explicit, 1);
        cases.push(row(
            &format!("dominance-{explicit}"),
            StrictRepeatedWindows,
            &p,
        ));
    }
    // With no explicit support, one competing outcome still leaves a single variant.
    for edges in [1, 2, 3] {
        let mut p = pattern(0, 2, 2);
        p.negative_effect_signals = 1;
        compete(&mut p, edges, 1);
        cases.push(row(
            &format!("temporal-competitors-{edges}"),
            StrictRepeatedWindows,
            &p,
        ));
    }
    let mut p = pattern(0, 2, 2);
    compete(&mut p, 2, 2);
    cases.push(row("two-other-outcomes", ExplicitTrusted, &p));

    let mut p = pattern(2, 2, 1);
    for edges in [1, 4, 5] {
        compete(&mut p, edges, 1);
        for mode in [StrictRepeatedWindows, ExplicitTrusted] {
            cases.push(row(
                &format!("mixed-competitors-{edges}-{mode:?}"),
                mode,
                &p,
            ));
        }
    }
}

fn polarity_cases(cases: &mut Vec<Value>) {
    for (name, positive, negative) in [
        ("neutral", 0, 0),
        ("positive", 1, 0),
        ("negative", 0, 1),
        ("mixed", 1, 1),
    ] {
        let mut p = pattern(2, 0, 0);
        p.effect_record_signature_variants = 2;
        p.positive_effect_signals = positive;
        p.negative_effect_signals = negative;
        for mode in [StrictRepeatedWindows, ExplicitTrusted] {
            cases.push(row(&format!("two-signatures-{name}-{mode:?}"), mode, &p));
        }
    }
    // Dominant explicit support with an alternative outcome isolates the polarity gate.
    let mut p = pattern(4, 0, 0);
    compete(&mut p, 1, 1);
    p.effect_record_signature_variants = 2;
    p.transition_lift = 0.2;
    for (positive, negative) in [(2, 1), (1, 2), (2, 2)] {
        p.positive_effect_signals = positive;
        p.negative_effect_signals = negative;
        cases.push(row(
            &format!("conflict-{positive}-{negative}"),
            StrictRepeatedWindows,
            &p,
        ));
    }
    p.effect_record_signature_variants = 1;
    cases.push(row("same-signature-tie", StrictRepeatedWindows, &p));
    cases.push(row("trusted-mixed-tie", ExplicitTrusted, &p));
}

fn lift_observation() -> Value {
    let p = pattern(2, 0, 0);
    let mut observation = row("lift-units", StrictRepeatedWindows, &p);
    let unscaled = from_signals(&p, p.transition_lift);
    let scaled = from_signals(&p, p.transition_lift * 5.0);
    assert_ne!(unscaled, scaled);
    observation["issue"] = json!("UP-039");
    observation["expected"]["unscaledSignals"] = json!(unscaled);
    observation["expected"]["scaledSignals"] = json!(scaled);
    observation
}

// Probe the public classifiers with a signal that has no supporting edge.
// A pattern with zero edges cannot be obtained from discover().
fn zero_support() -> Value {
    let mut p = make_pattern_for_scoring(0, 0, 0);
    p.effect_record_signature_variants = 0;
    p.positive_effect_signals = 1;
    p.transition_lift = 0.5;
    assert_eq!(from_signals(&p, 2.5), "causes");
    assert_eq!(decide(StrictRepeatedWindows, &p), CausalState::Rejected);
    let mut observation = row("zero-support", StrictRepeatedWindows, &p);
    observation["issue"] = json!("UP-040");
    observation
}

fn single_edge(total: usize, mode: CausalEvidenceMode, negative: bool) -> Value {
    let mut records = HashMap::new();
    for i in 0..total {
        let mut record = Record::new(format!("event {i}"), Level::Domain);
        record.id = format!("r{i}");
        record.namespace = "one".to_owned();
        record.created_at = if i <= 1 {
            100.0 + i as f64
        } else {
            i as f64 * 700_000.0
        };
        if i == 1 {
            record.caused_by_id = Some("r0".into());
            if negative {
                record.metadata.insert("outcome".into(), "negative".into());
            }
        }
        records.insert(record.id.clone(), record);
    }

    let p = discover(&records, &BeliefEngine::default(), mode, 1);
    let polarity = if negative { "negative" } else { "neutral" };
    let mut observation = row(&format!("single-{total}-{mode:?}-{polarity}"), mode, &p);
    observation["issue"] = json!("UP-040");
    observation["recordCount"] = json!(total);
    observation
}

fn discover(
    records: &HashMap<String, Record>,
    beliefs: &BeliefEngine,
    mode: CausalEvidenceMode,
    edges: usize,
) -> CausalPattern {
    let mut engine = CausalEngine::new();
    engine.evidence_mode = mode;
    let report = engine.discover(beliefs, records, &HashMap::new());
    assert_eq!(
        (
            report.edges_found,
            report.explicit_edges_found,
            engine.patterns.len()
        ),
        (edges, edges, 1)
    );
    let p = engine.patterns.values().next().unwrap();
    assert_eq!(p.state, decide(mode, p));
    assert_eq!(
        report.patterns_meeting_support_gate,
        usize::from(meets_support_gate(p, mode))
    );
    assert_eq!(
        report.patterns_meeting_repeated_window_gate,
        usize::from(meets_repeated_evidence_gate(p, mode))
    );
    assert_eq!(
        report.patterns_meeting_counterfactual_gate,
        usize::from(meets_counterfactual_gate(p, mode))
    );

    engine.patterns.into_values().next().unwrap()
}

fn paired(mixed: bool) -> Value {
    let mut records = HashMap::new();
    for i in 0..3 {
        let mut rec = Record::new(format!("event {i}"), Level::Domain);
        rec.id = format!("r{i}");
        rec.namespace = "one".to_owned();
        rec.created_at = if i == 0 { 100.0 } else { 101.0 };
        rec.strength = 0.5;
        if i > 0 {
            rec.caused_by_id = Some("r0".into());
            rec.tags = vec!["flag".into()];
            if mixed {
                rec.metadata.insert(
                    "outcome".into(),
                    if i == 1 { "positive" } else { "negative" }.into(),
                );
            }
        }
        records.insert(rec.id.clone(), rec);
    }
    let mut beliefs = BeliefEngine::default();
    let mut belief = Belief::new("one:effects".to_owned());
    belief.id = "effects".into();
    belief.state = BeliefState::Singleton;
    let mut hypothesis = Hypothesis::from_records(&belief.id, &[&records["r1"], &records["r2"]]);
    hypothesis.id = "pair".into();
    belief.hypothesis_ids = vec![hypothesis.id.clone()];
    for id in ["r1", "r2"] {
        beliefs
            .record_index
            .insert(id.into(), hypothesis.id.clone());
    }
    beliefs.hypotheses.insert(hypothesis.id.clone(), hypothesis);
    beliefs.beliefs.insert(belief.id.clone(), belief);
    let p = discover(&records, &beliefs, StrictRepeatedWindows, 2);
    let name = if mixed {
        "paired-mixed"
    } else {
        "paired-neutral"
    };
    let mut observation = row(name, StrictRepeatedWindows, &p);
    observation["issue"] = json!("UP-041");
    observation["mixed"] = json!(mixed);
    observation
}

fn main() {
    let mut cases = Vec::new();
    boundary_cases(&mut cases);
    repetition_cases(&mut cases);
    competition_cases(&mut cases);
    polarity_cases(&mut cases);
    for case in &cases {
        assert!(case["expected"]["support"].as_u64().unwrap() > 0);
    }
    let mut observations = vec![lift_observation()];
    for total in [2, 5] {
        for mode in [StrictRepeatedWindows, ExplicitTrusted] {
            for negative in [false, true] {
                observations.push(single_edge(total, mode, negative));
            }
        }
    }
    observations.extend([zero_support(), paired(false), paired(true)]);
    println!(
        "{}",
        json!({
            "schemaVersion": 1,
            "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor": "src/causal.rs:L1284-L1403",
            "cases": cases,
            "observations": observations
        })
    );
}
