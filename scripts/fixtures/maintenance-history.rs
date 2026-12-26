// The three includes are unmodified extracts from the pinned upstream archive.
// src/maintenance_service.rs:L69-L76,L685-L773,L983-L1082
use aura::background_brain::{
    self, BeliefPhaseReport, CausalPhaseReport, EpistemicPhaseReport, FeedbackAuditReport,
    MaintenanceHotspots, MaintenanceTrendSnapshot, PhaseTimings, PolicyPhaseReport,
    ReflectionDigest, ReflectionFinding, ReflectionJobReport, ReflectionSummary,
};
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::{BTreeSet, HashMap};

include!("history/methods.rs");

// src/aura.rs:L6652-L6676, substituting the in-memory slice for the read lock.
fn recent(history: &[ReflectionSummary], limit: Option<usize>) -> Vec<ReflectionSummary> {
    include!("history/recent.rs")
}

fn digest(history: &[ReflectionSummary], limit: Option<usize>) -> ReflectionDigest {
    include!("history/digest.rs")
}

// Native structs from src/background_brain.rs:L383-L414,L564-L620.
// Project the two f64 time fields as numbers and all other floats as exact f32 bits.
fn project(data: impl Serialize) -> Value {
    fn field(name: &str, value: Value) -> Value {
        match value {
            Value::Array(items) => Value::Array(items.into_iter().map(|v| field("", v)).collect()),
            Value::Object(map) => Value::Object(
                map.into_iter()
                    .map(|(key, v)| {
                        let mut words = key.split('_');
                        let mut camel = words.next().unwrap().to_owned();
                        for word in words {
                            let mut chars = word.chars();
                            camel.push(chars.next().unwrap().to_ascii_uppercase());
                            camel.push_str(chars.as_str());
                        }
                        (camel, field(&key, v))
                    })
                    .collect(),
            ),
            Value::Number(ref n)
                if n.is_f64() && !matches!(name, "cycle_time_ms" | "avg_cycle_time_ms") =>
            {
                let raw = n.as_f64().unwrap();
                let f = raw as f32;
                assert_eq!(raw.to_bits(), f64::from(f).to_bits());
                json!(format!("{:08x}", f.to_bits()))
            }
            _ => value,
        }
    }
    field("", serde_json::to_value(data).unwrap())
}

#[derive(Default, Serialize)]
struct Metrics {
    timestamp: String,
    total_records: usize,
    records_archived: usize,
    insights_found: usize,
    volatile_records: usize,
    belief_churn: f32,
    stable_causes: usize,
    rejected_causes: usize,
    stable_hints: usize,
    suppressed_hints: usize,
    rejected_hints: usize,
    feedback_beliefs_touched: usize,
    feedback_net_confidence_delta: f32,
    feedback_net_volatility_delta: f32,
    cumulative_corrections: usize,
    cycle_time_ms: f64,
    dominant_phase: String,
}

impl Metrics {
    fn snapshot(&self, history: &[MaintenanceTrendSnapshot]) -> MaintenanceTrendSnapshot {
        // src/aura.rs:L6565-L6583
        let previous = history
            .last()
            .map(|s| s.cumulative_corrections)
            .unwrap_or(self.cumulative_corrections);
        MaintenanceService::build_trend_snapshot(
            self.timestamp.clone(),
            self.total_records,
            self.records_archived,
            self.insights_found,
            &EpistemicPhaseReport {
                volatile_records: self.volatile_records,
                ..Default::default()
            },
            &BeliefPhaseReport {
                churn_rate: self.belief_churn,
                ..Default::default()
            },
            &CausalPhaseReport {
                stable_count: self.stable_causes,
                rejected_count: self.rejected_causes,
                ..Default::default()
            },
            &PolicyPhaseReport {
                stable_hints: self.stable_hints,
                suppressed_hints: self.suppressed_hints,
                rejected_hints: self.rejected_hints,
                ..Default::default()
            },
            &FeedbackAuditReport {
                beliefs_touched: self.feedback_beliefs_touched,
                net_confidence_delta: self.feedback_net_confidence_delta,
                net_volatility_delta: self.feedback_net_volatility_delta,
                ..Default::default()
            },
            &PhaseTimings {
                total_ms: self.cycle_time_ms,
                ..Default::default()
            },
            &MaintenanceHotspots {
                dominant_phase: self.dominant_phase.clone(),
                ..Default::default()
            },
            self.cumulative_corrections,
            previous,
        )
    }
}

#[derive(Default)]
struct Cycle {
    metrics: Metrics,
    findings: Vec<ReflectionFinding>,
}

fn measurements(metrics: Metrics) -> Cycle {
    Cycle {
        metrics,
        ..Default::default()
    }
}

fn findings(items: Vec<ReflectionFinding>) -> Cycle {
    Cycle {
        findings: items,
        ..Default::default()
    }
}

fn finding(
    kind: &str,
    namespace: &str,
    title: &str,
    score: f32,
    severity: &str,
) -> ReflectionFinding {
    ReflectionFinding {
        kind: kind.into(),
        namespace: namespace.into(),
        title: title.into(),
        score,
        severity: severity.into(),
        ..Default::default()
    }
}

// The summaries are synthetic inputs, independent of the job that discovers findings.
fn replay(
    cycles: Vec<Cycle>,
    limit: Option<usize>,
) -> (Value, Vec<MaintenanceTrendSnapshot>, Vec<ReflectionSummary>) {
    let mut input = vec![];
    let mut snapshots = vec![];
    let mut history = vec![];
    for (
        i,
        Cycle {
            mut metrics,
            mut findings,
        },
    ) in cycles.into_iter().enumerate()
    {
        metrics.timestamp = format!("2026-01-01T00:00:{i:02}Z");
        metrics.dominant_phase = ["belief", "causal", "policy"][i % 3].into();
        let mut report = ReflectionJobReport {
            jobs_run: 3,
            total_findings: findings.len(),
            ..Default::default()
        };
        assert!(findings.len() <= MaintenanceService::REFLECTION_FINDING_LIMIT);
        for (j, f) in findings.iter_mut().enumerate() {
            f.detail = format!("detail {i}/{j}");
            f.related_ids = vec![format!("r{i}-{j}")];
            match f.kind.as_str() {
                "repeated_blocker" => report.blocker_findings += 1,
                "unresolved_contradiction" => report.contradiction_findings += 1,
                _ => report.trend_findings += 1,
            }
        }
        let summary = ReflectionSummary {
            timestamp: metrics.timestamp.clone(),
            dominant_phase: metrics.dominant_phase.clone(),
            digest: format!("cycle {i}"),
            report,
            findings,
        };
        input.push(json!({"metrics": project(&metrics), "reflection": project(&summary)}));
        let snapshot = metrics.snapshot(&snapshots);
        MaintenanceService::push_trend_snapshot(&mut snapshots, snapshot);
        MaintenanceService::push_reflection_summary(&mut history, summary);
    }
    (json!({"cycles":input,"limit":limit}), snapshots, history)
}

fn sample(name: &str, cycles: Vec<Cycle>, limit: Option<usize>) -> Value {
    let (input, snapshots, history) = replay(cycles, limit);
    let mut result = digest(&history, limit);
    // Stabilize only complete ties after Rust truncation. No case ties across rank 12.
    for group in result.kinds.chunk_by_mut(|a, b| {
        a.high_severity_count == b.high_severity_count
            && a.count == b.count
            && a.avg_score.to_bits() == b.avg_score.to_bits()
    }) {
        group.sort_by(|a, b| a.kind.cmp(&b.kind));
    }
    json!({
        "name": name, "input": input,
        "expected": {
            "trends": project(MaintenanceService::summarize_trends(&snapshots)),
            "digest": project(result),
            "recent": project(recent(&history, limit)),
        }
    })
}

fn observation(name: &str, leaders: usize) -> Value {
    let mut items: Vec<_> = (1..=leaders)
        .map(|i| {
            finding(
                &format!("k{i}"),
                "lab",
                "leader",
                0.5 + i as f32 / 32.0,
                "high",
            )
        })
        .collect();
    items.extend([
        finding("z", "lab", "first", 0.5, "high"),
        finding("a", "lab", "second", 0.5, "high"),
    ]);
    let (input, _, history) = replay(batches(items), None);
    let mut orders = BTreeSet::new();
    for _ in 0..256 {
        let result = digest(&history, None);
        for (k, i) in result.kinds.iter().zip((1..=leaders).rev()) {
            assert_eq!(k.kind, format!("k{i}"));
        }
        // Retain only the tied tail, including the last available slot at rank 12.
        let tail: Vec<_> = result
            .kinds
            .into_iter()
            .skip(leaders)
            .map(|k| k.kind)
            .collect();
        assert_eq!(
            tail.len(),
            (MaintenanceService::REFLECTION_KIND_LIMIT - leaders).min(2)
        );
        orders.insert(tail);
    }
    assert_eq!(orders.len(), 2);
    json!({"issue":"UP-077", "name":name, "input":input, "expected":orders})
}

fn corrections(values: &[usize]) -> Vec<Cycle> {
    values
        .iter()
        .map(|&cumulative_corrections| {
            measurements(Metrics {
                cumulative_corrections,
                ..Default::default()
            })
        })
        .collect()
}

fn rounding(numerators: [usize; 3]) -> Vec<Cycle> {
    let scale = 1 << 24;
    numerators
        .into_iter()
        .map(|n| {
            let score = n as f32 / scale as f32;
            Cycle {
                metrics: Metrics {
                    belief_churn: score,
                    rejected_causes: n,
                    stable_causes: scale - n,
                    suppressed_hints: n,
                    rejected_hints: scale - n,
                    cycle_time_ms: if n == 1 { f64::EPSILON / 2.0 } else { 1.0 },
                    ..Default::default()
                },
                findings: vec![finding("trend_tension", "lab", "signal", score, "low")],
            }
        })
        .collect()
}

fn window(count: usize) -> Vec<Cycle> {
    (0..count)
        .map(|i| Cycle {
            metrics: Metrics {
                total_records: 50 + i,
                records_archived: i % 3,
                insights_found: i % 4,
                volatile_records: i % 5,
                belief_churn: i as f32 / 40.0,
                stable_causes: 1,
                rejected_causes: i,
                stable_hints: i,
                suppressed_hints: 2,
                rejected_hints: 1,
                cumulative_corrections: 9 + i * i,
                cycle_time_ms: i as f64 + 0.125,
                ..Default::default()
            },
            findings: if i == 0 || i == 1 || i + 1 == count {
                vec![finding("trend_tension", "default", "signal", 1.0, "low")]
            } else {
                vec![]
            },
        })
        .collect()
}

fn batches(items: Vec<ReflectionFinding>) -> Vec<Cycle> {
    items
        .chunks(MaintenanceService::REFLECTION_FINDING_LIMIT)
        .map(|chunk| findings(chunk.to_vec()))
        .collect()
}

fn main() {
    let mut cases = vec![
        sample("empty", vec![], None),
        sample("zero-denominators", vec![Cycle::default()], None),
        sample("initial-corrections", corrections(&[91]), None),
        sample("reset-and-recover", corrections(&[9, 12, 2, 2, 7]), None),
        sample(
            "correction-total-cast",
            corrections(&[0, 16_777_216, 16_777_217]),
            None,
        ),
        sample(
            "negative-zero",
            vec![Cycle {
                metrics: Metrics {
                    belief_churn: -0.0,
                    ..Default::default()
                },
                findings: vec![finding("trend_tension", "x", "zero", -0.0, "low")],
            }],
            None,
        ),
        sample(
            "feedback-and-rates",
            vec![measurements(Metrics {
                total_records: 19,
                records_archived: 2,
                insights_found: 3,
                volatile_records: 5,
                belief_churn: 0.125,
                stable_causes: 7,
                rejected_causes: 3,
                stable_hints: 11,
                suppressed_hints: 5,
                rejected_hints: 1,
                feedback_beliefs_touched: 4,
                feedback_net_confidence_delta: -0.3,
                feedback_net_volatility_delta: -0.7,
                cycle_time_ms: 7.123456789,
                ..Default::default()
            })],
            None,
        ),
        sample(
            "denominator-rounds-down",
            vec![measurements(Metrics {
                stable_causes: 16_777_216,
                rejected_causes: 1,
                stable_hints: 16_777_213,
                suppressed_hints: 3,
                rejected_hints: 1,
                ..Default::default()
            })],
            None,
        ),
        sample(
            "numerator-and-denominator",
            vec![measurements(Metrics {
                stable_causes: 2,
                rejected_causes: 16_777_217,
                stable_hints: 1,
                suppressed_hints: 16_777_217,
                rejected_hints: 1,
                ..Default::default()
            })],
            None,
        ),
        sample("round-each-addition", rounding([1 << 24, 1, 1]), None),
        sample("small-addends-first", rounding([1, 1, 1 << 24]), None),
    ];
    for (name, count, limit) in [
        ("default-eight", 9, None),
        ("zero-limit", 2, Some(0)),
        ("one-limit", 2, Some(1)),
        ("partial-window", 4, Some(3)),
        ("reflection-overflow", 17, Some(33)),
        ("trend-overflow", 33, Some(32)),
    ] {
        cases.push(sample(name, window(count), limit));
    }

    cases.push(sample(
        "jobs",
        vec![findings(vec![
            finding("repeated_blocker", "x", "delayed", 4.5, "high"),
            finding("unresolved_contradiction", "lab", "conflict", 1.5, "medium"),
            finding("trend_tension", "default", "change", 0.5, "medium"),
        ])],
        None,
    ));
    cases.push(sample(
        "severity-count-average",
        vec![findings(vec![
            finding("a", "lab", "a", 0.9, "low"),
            finding("b", "lab", "b", 0.2, "medium"),
            finding("c", "lab", "c", 0.01, "high"),
            finding("b", "lab", "b", 0.1, "low"),
            finding("d", "lab", "d", 0.8, "medium"),
        ])],
        None,
    ));
    cases.push(sample(
        "average-adjacent-bits",
        vec![findings(vec![
            finding("a", "lab", "high", 0.5, "high"),
            finding("z", "lab", "high", 0.5_f32.next_up(), "high"),
        ])],
        None,
    ));
    cases.push(sample(
        "internal-kind-tie",
        vec![findings(vec![
            finding("z", "x", "one", 0.5, "medium"),
            finding("m", "x", "two", 0.7, "medium"),
            finding("a", "x", "three", 0.5, "low"),
        ])],
        None,
    ));

    // UTF-8 orders the BMP private-use character before the supplementary one.
    // Four identical titles straddle the top-six cutoff in encounter order.
    let titles = [
        "same", "🌌", "same", "a", "b", "c", "same", "same", "\u{e000}",
    ];
    cases.push(sample(
        "stable-title-cutoff",
        batches(
            titles
                .into_iter()
                .map(|title| finding("k", "lab", title, 1.0, "medium"))
                .collect(),
        ),
        None,
    ));
    cases.push(sample(
        "title-utf8",
        vec![findings(vec![
            finding("k", "lab", "🌌", 1.0, "high"),
            finding("k", "lab", "\u{e000}", 1.0, "low"),
            finding("k", "lab", "z", 0.2, "medium"),
        ])],
        None,
    ));
    let namespaces = ["🌌", "a", "b", "c", "d", "e", "f", "\u{e000}", "z", "z"];
    cases.push(sample(
        "namespace-cutoff",
        batches(
            namespaces
                .into_iter()
                .map(|ns| finding("k", ns, "title", 0.1, "medium"))
                .collect(),
        ),
        None,
    ));
    cases.push(sample(
        "thirteen-kinds",
        batches(
            (1..=13)
                .map(|i| finding(&format!("k{i}"), "lab", "title", i as f32 / 16.0, "low"))
                .collect(),
        ),
        None,
    ));

    println!(
        "{}",
        json!({
            "schemaVersion":1,
            "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/maintenance_service.rs:L685-L1082",
            "cases":cases,
            "observations":[
                observation("equal-kind-order", 0),
                observation("equal-kind-cutoff", 11)
            ]
        })
    );
}
