// Inject one scored pattern per run, as in src/policy.rs:L1086-L1192.
// Keep strength independent of the other gates so a missing gate is observable.
use aura::belief::{Belief, BeliefEngine, BeliefState};
use aura::causal::{CausalEngine, CausalEvidenceMode, CausalPattern, CausalState};
use aura::certainty::effective_source_type;
use aura::concept::ConceptEngine;
use aura::consequence::{CONSEQUENCE_REFUTE_TAG, CONSEQUENCE_SUPPORT_TAG};
use aura::outcome::{signal_counts, Outcome, META_OUTCOME};
use aura::policy::PolicyEngine;
use aura::{Level, Record};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use CausalEvidenceMode::{ExplicitTrusted, StrictRepeatedWindows, TemporalClusterRecovery};

const P: Option<Outcome> = Some(Outcome::Positive);
const N: Option<Outcome> = Some(Outcome::Negative);

#[derive(Clone, Copy)]
struct Case {
    mode: CausalEvidenceMode,
    outcomes: &'static [Option<Outcome>], // one effect record per supporting edge
    tag: Option<&'static str>,
    split_tags: bool,
    temporal: (usize, usize),  // temporal edges and windows
    competing: (usize, usize), // other explicit edges and distinct outcomes
    strength: f32,
    consistency: f32,
    stability: f32,
    cause: Option<f32>,
    effect: Option<f32>,
    record: f32,
    floor: &'static str,
}

fn hex(value: f32) -> String {
    format!("{:08x}", value.to_bits())
}

fn belief(
    engine: &mut BeliefEngine,
    id: &str,
    confidence: Option<f32>,
    state: BeliefState,
) -> Vec<String> {
    let Some(confidence) = confidence else {
        return vec![];
    };
    let mut b = Belief::new(id.into());
    b.id = id.into();
    b.state = state;
    b.confidence = confidence;
    engine.beliefs.insert(b.id.clone(), b);
    vec![id.into()]
}

fn run(name: &str, c: Case) -> Value {
    let mut beliefs = BeliefEngine::new();
    let mut records = HashMap::new();
    let mut add = |id: String, tag: &str, outcome: Option<Outcome>| {
        let mut r = Record::new(id.clone(), Level::Domain);
        r.id = id.clone();
        r.namespace = "demo".into();
        r.source_type = c.floor.into();
        r.confidence = c.record;
        r.tags = vec![tag.into()];
        if let Some(value) = outcome {
            r.metadata
                .insert(META_OUTCOME.into(), value.as_str().into());
        }
        records.insert(id.clone(), r);
        id
    };
    let cause_ids = vec![add("cause".into(), "topic", None)];
    let effect_ids: Vec<_> = c
        .outcomes
        .iter()
        .enumerate()
        .map(|(i, &outcome)| {
            let tag = if c.split_tags && i == 0 {
                "alternate"
            } else {
                c.tag.unwrap_or("result")
            };
            add(format!("effect-{i}"), tag, outcome)
        })
        .collect();
    let effects = effect_ids.iter().map(|id| &records[id]);
    // Each record has exactly one lowercase tag (src/causal.rs:L1405-L1421).
    let signatures = effects
        .clone()
        .map(|r| &r.tags)
        .collect::<HashSet<_>>()
        .len();
    let (positive, negative) = signal_counts(effects);
    let support = effect_ids.len();
    let (temporal, windows) = c.temporal;
    let explicit = support - temporal;
    let (competing, alternatives) = c.competing;
    assert!(windows <= temporal && (windows == 0) == (temporal == 0));
    assert!(alternatives <= competing && (alternatives == 0) == (competing == 0));
    assert!(c.mode != ExplicitTrusted || (support >= 2 && c.strength >= 0.65));
    assert!(
        c.cause.is_none() && c.effect.is_none()
            || c.cause.unwrap_or_default() + c.effect.unwrap_or_default() > 0.0
    );
    assert!(records
        .values()
        .all(|r| effective_source_type(r) == c.floor));
    let record_mean = records.values().map(|r| r.confidence).sum::<f32>() / records.len() as f32;

    let pattern = CausalPattern {
        id: "p".into(),
        key: "demo:cause→effect".into(),
        namespace: "demo".into(),
        cause_belief_ids: belief(&mut beliefs, "a", c.cause, BeliefState::Singleton),
        effect_belief_ids: belief(&mut beliefs, "b", c.effect, BeliefState::Resolved),
        cause_record_ids: cause_ids,
        effect_record_ids: effect_ids,
        support_count: support,
        explicit_support_count: explicit,
        temporal_support_count: temporal,
        unique_temporal_windows: windows,
        effect_record_signature_variants: signatures,
        positive_effect_signals: positive,
        negative_effect_signals: negative,
        counterevidence: competing,
        explicit_support_total_for_cause: explicit + competing,
        explicit_effect_variants_for_cause: usize::from(explicit > 0) + alternatives,
        transition_lift: 0.5,
        temporal_consistency: c.consistency,
        outcome_stability: c.stability,
        causal_strength: c.strength,
        state: if c.strength >= 0.75 {
            CausalState::Stable
        } else if c.strength >= 0.5 {
            CausalState::Candidate
        } else {
            CausalState::Rejected
        },
        invalidation_reason: None,
        invalidated_at: None,
        last_updated: 0.0,
    };
    let mut causal = CausalEngine::new();
    causal.evidence_mode = c.mode;
    causal.patterns.insert(pattern.id.clone(), pattern);
    let mut engine = PolicyEngine::new();
    engine.discover(&causal, &ConceptEngine::new(), &beliefs, &records);
    assert!(engine.hints.len() <= 1);
    let expected = engine.hints.values().next().map(|hint| {
        assert_eq!(hint.evidence_source_floor, c.floor, "{name}");
        json!({
            "actionKind": hint.action_kind,
            "confidenceHex": hex(hint.confidence),
            "utilityHex": hex(hint.utility_score),
            "riskHex": hex(hint.risk_score),
            "policyHex": hex(hint.policy_strength),
            "state": hint.state
        })
    });
    json!({
        "name": name,
        "input": {
            "mode": c.mode,
            "explicitSupport": explicit,
            "temporalSupport": temporal,
            "temporalWindows": windows,
            "competingSupport": competing,
            "competingOutcomes": alternatives,
            "effectSignatures": signatures,
            "positive": positive,
            "negative": negative,
            "strengthHex": hex(c.strength),
            "temporalHex": hex(c.consistency),
            "stabilityHex": hex(c.stability),
            "causeHex": c.cause.map(hex),
            "effectHex": c.effect.map(hex),
            "recordHex": hex(record_mean),
            "floor": c.floor
        },
        "expected": expected
    })
}

fn scan() {
    let mut cases = vec![];
    for i in 0..12288u32 {
        let x = i % 4096;
        let axis = i / 4096;
        let axis_value = |v: f32| f32::from_bits(v.to_bits() + x - 2048);
        let (strength, consistency, stability, conf) = match axis {
            0 => (axis_value(0.65), 0.625, 0.625, 0.97),
            1 => (0.75, 0., 0., axis_value(0.95)),
            _ => (1., 0.5, 1., axis_value(0.8)),
        };
        cases.push(run(
            &format!("scan-{i}"),
            Case {
                mode: StrictRepeatedWindows,
                outcomes: if i % 2 == 0 { &[P, P] } else { &[N, N] },
                tag: None,
                split_tags: false,
                temporal: (0, 0),
                competing: (0, 0),
                strength,
                consistency,
                stability,
                cause: Some(conf),
                effect: Some(conf),
                record: 0.5,
                floor: "recorded",
            },
        ));
    }
    println!("{}", json!({"cases":cases}));
}

fn main() {
    if std::env::args().nth(1).as_deref() == Some("scan") {
        return scan();
    }
    let base = Case {
        mode: StrictRepeatedWindows,
        outcomes: &[P, P],
        tag: None,
        split_tags: false,
        temporal: (0, 0),
        competing: (0, 0),
        strength: 0.8,
        consistency: 1.0,
        stability: 1.0,
        cause: Some(0.75),
        effect: Some(0.875),
        record: 0.5,
        floor: "recorded",
    };
    let negative = Case {
        outcomes: &[N, N],
        ..base
    };
    let neutral = Case {
        outcomes: &[None, None],
        ..base
    };
    let trusted = Case {
        mode: ExplicitTrusted,
        ..base
    };
    let windows = Case {
        temporal: (2, 2),
        ..base
    };
    let cluster = Case {
        mode: TemporalClusterRecovery,
        temporal: (2, 1),
        ..base
    };
    let diverse = Case {
        split_tags: true,
        ..base
    };

    let mut cases = Vec::new();
    let mut add = |name: &str, c| cases.push(run(name, c));
    for (label, value, c) in [
        ("seed", 0.65_f32, base),
        ("positive", 0.75, base),
        ("negative", 0.75, negative),
    ] {
        for (side, strength) in [
            ("below", value.next_down()),
            ("equal", value),
            ("above", value.next_up()),
        ] {
            add(&format!("{label}-{side}"), Case { strength, ..c });
        }
    }

    macro_rules! vary {
        ($name:literal, $base:ident, $($field:ident = $value:expr),+) => {
            add($name, Case { $($field: $value,)+ ..$base });
        }
    }
    vary!(
        "one-edge-two-votes",
        base,
        outcomes = &[P],
        tag = Some(CONSEQUENCE_SUPPORT_TAG)
    );
    vary!("one-of-each", base, temporal = (1, 1));
    vary!("trusted-one-of-each", trusted, temporal = (1, 1));
    vary!("single-window", cluster, mode = StrictRepeatedWindows);
    vary!("cluster-one-vote", cluster, outcomes = &[P, None]);
    vary!("cluster-no-votes", cluster, outcomes = neutral.outcomes);
    vary!("cluster-negative", cluster, outcomes = &[P, N]);
    vary!("cluster-diverse", cluster, split_tags = true);
    vary!("cluster-competition", cluster, competing = (1, 1));
    vary!(
        "recovery-strict-path",
        windows,
        mode = TemporalClusterRecovery,
        outcomes = negative.outcomes
    );

    vary!("competition-half", windows, competing = (2, 1));
    vary!("competition-excess", windows, competing = (3, 1));
    vary!("trusted-competition-half", trusted, competing = (2, 2));
    vary!("trusted-competition-excess", trusted, competing = (3, 2));
    vary!(
        "dominance-equal",
        base,
        outcomes = &[P; 7],
        competing = (3, 2)
    );
    vary!(
        "dominance-above",
        base,
        outcomes = &[P; 8],
        competing = (3, 2)
    );
    add("diverse", diverse);
    vary!("trusted-diverse", trusted, split_tags = true);
    vary!("trusted-mixed", trusted, outcomes = &[P, N]);
    vary!(
        "diverse-dominant-mixed",
        diverse,
        outcomes = &[P, P, N, N],
        competing = (1, 1)
    );
    vary!(
        "diverse-dominant",
        diverse,
        outcomes = &[P, P, P, N],
        competing = (1, 1)
    );

    vary!("missing-cause", base, cause = None);
    vary!(
        "trusted-temporal-missing-cause",
        windows,
        cause = None,
        mode = ExplicitTrusted
    );
    vary!("trusted-effect-only", trusted, cause = None);
    vary!(
        "trusted-record-mean",
        trusted,
        cause = None,
        effect = None,
        record = 0.6875
    );
    vary!(
        "zero-cause-nonzero-effect",
        base,
        cause = Some(0.0),
        effect = Some(0.61)
    );

    add("no-votes", neutral);
    vary!("two-windows-one-negative", windows, outcomes = &[N, None]);
    vary!("equal-weight", base, tag = Some(CONSEQUENCE_REFUTE_TAG));
    vary!(
        "negative-majority",
        base,
        outcomes = &[P, None],
        tag = Some(CONSEQUENCE_REFUTE_TAG)
    );

    vary!("retrieved-prefer", base, floor = "retrieved");
    vary!(
        "inferred-recommend",
        base,
        floor = "inferred",
        strength = 0.7
    );
    vary!("generated-avoid", negative, floor = "generated");
    vary!("unknown-warn", neutral, floor = "unknown");

    vary!(
        "fractional-utility",
        base,
        consistency = 0.73,
        stability = 0.89,
        cause = Some(0.71),
        effect = Some(0.58)
    );

    // Choose belief inputs that land on consecutive f32 policy scores at each state boundary.
    for (label, confidence, offsets, consistency, stability) in [
        ("candidate", 0.3_f32, [-3, 0, 6], 0.6, 0.5),
        ("stable", 0.9, [-3, 0, 1], 0.8, 0.75),
    ] {
        for (side, offset) in ["below", "equal", "above"].into_iter().zip(offsets) {
            let cause = Some(f32::from_bits(
                confidence.to_bits().checked_add_signed(offset).unwrap(),
            ));
            add(
                &format!("policy-{label}-{side}"),
                Case {
                    strength: 0.7,
                    consistency,
                    stability,
                    cause,
                    effect: None,
                    ..base
                },
            );
        }
    }
    println!(
        "{}",
        json!({
            "schemaVersion": 1,
            "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor": "src/policy.rs:L286-L435",
            "cases": cases
        })
    );
}
