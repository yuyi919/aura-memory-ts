// src/maintenance_service.rs:L69-L74,L685-L981 at the pinned commit.
// The extract substitutes only the clock. No score, finding or order is reconstructed.
use aura::background_brain::{
    BeliefPhaseReport, CausalPhaseReport, EpistemicPhaseReport, FeedbackAuditReport,
    MaintenanceHotspots, MaintenanceTrendSnapshot, PhaseTimings, PolicyPhaseReport,
};
use aura::epistemic_runtime::ContradictionCluster;
use aura::{background_brain, epistemic_runtime, record, Level, Record};
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::HashMap;

include!("reflection/methods.rs");

const AT: &str = "2026-02-28T12:00:00Z";
const TAG: &str = "scheduled-task";
const NS: &str = record::DEFAULT_NAMESPACE;

fn fixed_now() -> chrono::DateTime<chrono::Utc> {
    chrono::DateTime::parse_from_rfc3339(AT).unwrap().to_utc()
}

// Native reports from src/background_brain.rs:L383-L414,L564-L606.
// Preserve binary32 bits and leave f64 milliseconds numeric, except for "-0":
// JSON reserialization in JavaScript would otherwise turn negative zero into 0.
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
            Value::Number(ref n) if name == "cycle_time_ms" => {
                if n.as_f64().unwrap().to_bits() == (-0.0_f64).to_bits() {
                    json!("-0")
                } else {
                    value
                }
            }
            Value::Number(ref n) if n.is_f64() => {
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

// Match the maintenance-schedule input projection. Only past UTC days here.
fn task(id: &str, days: u32, salience: f32, strength: f32) -> Record {
    assert!((1..28).contains(&days));
    let mut rec = Record::new(format!("Check {id}"), Level::Working);
    rec.id = id.into();
    rec.tags = vec![TAG.into()];
    rec.metadata.insert("status".into(), "active".into());
    rec.metadata.insert(
        "due_date".into(),
        format!("2026-02-{:02}T00:00:00Z", 28 - days),
    );
    rec.salience = salience;
    rec.strength = strength;
    rec
}

fn schedule(namespace: &str, records: &[Record]) -> Value {
    let tasks: Vec<_> = records
        .iter()
        .map(|r| {
            json!({
                "id": r.id,
                "namespace": r.namespace,
                "content": r.content,
                "tags": r.tags,
                "status": r.metadata.get("status"),
                "dueDate": r.metadata.get("due_date"),
                "description": r.metadata.get("description"),
                "completed": r.metadata.get("completed"),
                "salience": project(r.salience),
                "strength": project(r.strength),
            })
        })
        .collect();
    json!({"namespace": namespace, "at": AT, "taskTag": TAG, "tasks": tasks})
}

// Synthetic members with equal volatility. Use the native struct at the consumer
// boundary, after the upstream four-cluster selection in src/aura.rs:L6593.
fn cluster(
    prefix: &str,
    count: usize,
    volatility: f32,
    mass: f32,
    unresolved: usize,
) -> ContradictionCluster {
    assert!((1..=9).contains(&count) && unresolved <= count);
    ContradictionCluster {
        belief_ids: (1..=count).map(|i| format!("{prefix}-{i}")).collect(),
        belief_keys: (1..=count).map(|i| format!("key-{prefix}-{i}")).collect(),
        record_ids: vec![format!("record-{prefix}")],
        unresolved_belief_count: unresolved,
        high_volatility_belief_count: if volatility >= 0.20 { count } else { 0 },
        avg_volatility: volatility,
        avg_stability: 0.75,
        total_conflict_mass: mass,
        max_conflict_mass: mass,
        ..Default::default()
    }
}

fn sample(
    name: &str,
    namespace: &str,
    mut tasks: Vec<Record>,
    mut clusters: Vec<ContradictionCluster>,
    mut metrics: Vec<Metrics>,
) -> Value {
    for task in &mut tasks {
        task.namespace = namespace.to_owned();
    }
    let records: HashMap<_, _> = tasks.iter().map(|r| (r.id.clone(), r.clone())).collect();
    assert_eq!(records.len(), tasks.len());
    assert!(clusters.len() <= 4);
    for c in &mut clusters {
        c.namespace = namespace.to_owned();
        // src/epistemic_runtime.rs:L434-L438
        let key = format!("{}\0{}", namespace, c.belief_ids.join("\0"));
        c.id = format!("{:012x}", xxhash_rust::xxh3::xxh3_64(key.as_bytes()));
    }
    // Confirm the supplied order in src/epistemic_runtime.rs:L456-L469 without
    // changing the input order when upstream keys tie.
    assert!(clusters.windows(2).all(|pair| {
        let rank = |c: &ContradictionCluster| {
            (c.avg_volatility, c.total_conflict_mass, c.belief_ids.len())
        };
        rank(&pair[0]) >= rank(&pair[1])
    }));

    // src/aura.rs:L6561-L6602. Keep the true predecessor even at the window edge.
    let mut history = Vec::new();
    for (i, m) in (0..metrics.len()).rev().zip(&mut metrics) {
        m.timestamp = (fixed_now() - chrono::Duration::minutes(i as i64))
            .to_rfc3339_opts(chrono::SecondsFormat::Secs, true);
        if m.dominant_phase.is_empty() {
            m.dominant_phase = ["belief", "policy", "causal"][i % 3].into();
        }
        let snapshot = m.snapshot(&history);
        MaintenanceService::push_trend_snapshot(&mut history, snapshot);
    }
    let last = metrics.last().unwrap();
    assert_eq!(last.timestamp, AT);
    let summary = MaintenanceService::build_reflection_summary(
        last.timestamp.clone(),
        &records,
        TAG,
        &clusters,
        &MaintenanceService::summarize_trends(&history),
        &MaintenanceHotspots {
            dominant_phase: last.dominant_phase.clone(),
            ..Default::default()
        },
    );
    json!({
        "name": name,
        "input": {
            "schedule": schedule(namespace, &tasks),
            "clusters": project(clusters),
            "metrics": project(metrics),
        },
        "expected": project(summary)
    })
}

fn trend(name: &str, metrics: Vec<Metrics>) -> Value {
    sample(name, NS, vec![], vec![], metrics)
}

fn churn(belief_churn: f32) -> Metrics {
    Metrics {
        belief_churn,
        ..Default::default()
    }
}

fn suppression(numerator: usize) -> Metrics {
    Metrics {
        suppressed_hints: numerator,
        stable_hints: (1 << 26) - numerator,
        ..Default::default()
    }
}

fn cluster_cases() -> Vec<Value> {
    let mut cases = vec![];
    let mut add = |name: &str, clusters| {
        cases.push(sample(
            name,
            "ops",
            vec![],
            clusters,
            vec![Metrics::default()],
        ))
    };
    add("empty", vec![]);
    add(
        "volatile-but-resolved",
        vec![cluster("quiet", 1, 0.9, 0.0, 0)],
    );
    add("unresolved-only", vec![cluster("open", 1, 0.0, 0.0, 1)]);
    add(
        "positive-mass-only",
        vec![cluster("tiny", 2, 0.0, f32::MIN_POSITIVE, 0)],
    );
    add("negative-zero", vec![cluster("signed", 1, -0.0, -0.0, 1)]);
    let mut tagged = cluster("🌠", 3, 0.125, 0.875, 2);
    tagged.shared_tags = vec!["risk".into(), "风险".into(), "\u{e000}".into(), "🧪".into()];
    add("shared-tags-round-even", vec![tagged]);
    // Equal upstream keys and equal reflection scores crossing the two-slot limit.
    add(
        "stable-four-way-tie",
        ["z", "x", "b", "a"]
            .map(|id| cluster(id, 2, 0.5, 0.5, 1))
            .into(),
    );
    add(
        "tied-scores-different-keys",
        vec![
            cluster("z", 1, 0.75, 0.25, 1),
            cluster("y", 3, 0.5, 0.5, 1),
            cluster("a", 2, 0.25, 0.75, 1),
        ],
    );
    add(
        "filter-before-reranking",
        vec![
            cluster("excluded", 3, 1.0, 0.0, 0),
            cluster("dropped", 1, 0.75, 0.0, 1),
            cluster("second", 2, 0.5, 0.5, 0),
            cluster("first", 4, 0.25, 2.0, 0),
        ],
    );
    for (label, threshold) in [("medium", 0.2_f32), ("high", 0.45)] {
        for (suffix, value) in [
            ("below", threshold.next_down()),
            ("at", threshold),
            ("above", threshold.next_up()),
        ] {
            add(
                &format!("volatility-{label}-{suffix}"),
                vec![cluster("vol", 2, value, 0.0, 1)],
            );
        }
    }
    for (label, threshold) in [("high", 1.0_f32), ("cap", 1.5)] {
        for (suffix, value) in [
            ("below", threshold.next_down()),
            ("at", threshold),
            ("above", threshold.next_up()),
        ] {
            add(
                &format!("mass-{label}-{suffix}"),
                vec![cluster("mass", 2, 0.0, value, 0)],
            );
        }
    }
    cases
}

fn trend_cases() -> Vec<Value> {
    let mut cases = vec![];
    let threshold = 0.10_f32;
    for (name, value) in [
        ("churn-below", threshold.next_down()),
        ("churn-at", threshold),
        ("churn-above", threshold.next_up()),
    ] {
        cases.push(trend(name, vec![churn(value)]));
    }
    let quarter = 1 << 24;
    for (name, value) in [
        ("suppression-below", quarter - 1),
        ("suppression-at", quarter),
        ("suppression-above", quarter + 2),
    ] {
        cases.push(trend(name, vec![suppression(value)]));
    }
    // Reversing only the same three terms moves the f32 mean across each gate.
    let bits = threshold.to_bits();
    for (name, values) in [
        ("churn-sum-forward", [bits - 3, bits + 1, bits]),
        ("churn-sum-reverse", [bits, bits + 1, bits - 3]),
    ] {
        cases.push(trend(name, values.map(|v| churn(f32::from_bits(v))).into()));
    }
    for (name, values) in [
        (
            "suppression-sum-forward",
            [quarter - 3, quarter - 2, quarter + 2],
        ),
        (
            "suppression-sum-reverse",
            [quarter + 2, quarter - 2, quarter - 3],
        ),
    ] {
        cases.push(trend(name, values.map(suppression).into()));
    }

    // These rejection rates, multiplied by ten in the upstream function, give
    // adjacent binary32 pressures on each side of one. Churn exposes stable
    // and improving titles even when pressure does not itself trigger a finding.
    for (suffix, n) in [
        ("below", 13_421_772),
        ("at", 13_421_773),
        ("above", 13_421_774),
    ] {
        let pressure = || Metrics {
            rejected_causes: n,
            stable_causes: (1 << 27) - n,
            ..churn(0.125)
        };
        cases.push(trend(
            &format!("pressure-positive-{suffix}"),
            vec![churn(0.125), pressure()],
        ));
        cases.push(trend(
            &format!("pressure-negative-{suffix}"),
            vec![pressure(), churn(0.125)],
        ));
    }
    for (name, cycle_time_ms) in [
        ("millis-half-even", 2.5),
        ("millis-half-odd", 3.5),
        ("millis-exponent", 1e23),
        ("millis-positive-zero", 0.0),
        ("millis-negative-zero", -0.0),
    ] {
        cases.push(trend(
            name,
            vec![Metrics {
                cycle_time_ms,
                belief_churn: -0.0,
                suppressed_hints: 1,
                stable_hints: 3,
                ..Default::default()
            }],
        ));
    }
    cases.push(trend(
        "pressure-four-factors",
        vec![
            Metrics {
                total_records: 8,
                volatile_records: 5,
                cumulative_corrections: 31,
                ..Default::default()
            },
            Metrics {
                total_records: 9,
                volatile_records: 2,
                cumulative_corrections: 32,
                stable_hints: 3,
                suppressed_hints: 1,
                rejected_hints: 1,
                stable_causes: 4,
                rejected_causes: 1,
                dominant_phase: "发现🌏".into(),
                ..Default::default()
            },
        ],
    ));
    // Round churn plus suppression before adding the worsening bonus.
    cases.push(trend(
        "trend-score-rounds-before-bonus",
        vec![
            churn(0.07),
            Metrics {
                suppressed_hints: 1,
                ..churn(0.07)
            },
        ],
    ));
    let large = 1 << 24;
    // Each additional unit rounds away from 2^24 when added separately.
    cases.push(trend(
        "pressure-addition-rounds-each-term",
        vec![
            Metrics {
                total_records: large,
                volatile_records: large,
                ..churn(0.125)
            },
            Metrics {
                total_records: large,
                volatile_records: large,
                cumulative_corrections: 1,
                suppressed_hints: 1,
                stable_hints: 9,
                rejected_causes: 1,
                stable_causes: 9,
                ..churn(0.125)
            },
        ],
    ));
    cases.push(trend(
        "large-churn-small-addends",
        vec![churn(large as f32), churn(1.0), churn(1.0)],
    ));
    cases.push(trend(
        "small-addends-large-churn",
        vec![churn(1.0), churn(1.0), churn(large as f32)],
    ));
    for (name, cumulative) in [
        ("correction-reset", [9, 12, 2]),
        ("correction-recovery", [9, 2, 4]),
    ] {
        cases.push(trend(
            name,
            cumulative
                .map(|cumulative_corrections| Metrics {
                    cumulative_corrections,
                    ..churn(0.125)
                })
                .into(),
        ));
    }
    cases.push(trend(
        "improving-without-trigger",
        vec![
            Metrics {
                total_records: 3,
                volatile_records: 2,
                ..Default::default()
            },
            Metrics::default(),
        ],
    ));
    // Once row 0 is evicted, row 1 retains the four corrections since row 0.
    // The last row has four volatile records. The endpoints now balance.
    cases.push(trend(
        "window-retains-predecessor",
        (0..33)
            .map(|i| Metrics {
                total_records: 20,
                volatile_records: match i {
                    0 => 10,
                    32 => 4,
                    _ => 0,
                },
                cumulative_corrections: if i == 0 { 5 } else { 9 },
                cycle_time_ms: i as f64,
                ..churn(if i == 0 { 1.0 } else { 0.125 })
            })
            .collect(),
    ));
    cases
}

fn mixed_cases() -> Vec<Value> {
    let mut unicode = task("preview", 3, 0.625, 0.875);
    unicode.content = format!("{}🧪尾", "测".repeat(55));
    vec![
        sample(
            "blocker-and-cluster",
            "ops",
            vec![unicode],
            vec![cluster("ops", 3, 0.25, 0.5, 1)],
            vec![Metrics::default()],
        ),
        sample(
            "three-source-tie",
            NS,
            vec![task("equal", 1, 0.25, 0.75)],
            vec![cluster("equal", 2, 0.5, 1.0, 1)],
            vec![Metrics {
                suppressed_hints: 1,
                stable_hints: 1,
                ..churn(1.0)
            }],
        ),
        sample(
            "two-plus-two-plus-one",
            NS,
            vec![
                task("low", 1, 0.0, 1.0),
                task("first", 3, 0.75, 0.5),
                task("second", 1, 0.5, 1.0),
            ],
            vec![
                cluster("low", 1, 0.875, 0.0, 1),
                cluster("first", 2, 0.75, 1.75, 2),
                cluster("second", 3, 0.5, 1.0, 1),
                cluster("last", 2, 0.5, 0.5, 1),
            ],
            vec![
                churn(0.5),
                Metrics {
                    suppressed_hints: 1,
                    ..churn(0.5)
                },
            ],
        ),
        sample(
            "trend-leads-digest",
            NS,
            vec![task("third", 1, 0.0, 1.0)],
            vec![cluster("second", 3, 0.375, 1.0, 0)],
            vec![
                churn(1.0),
                Metrics {
                    suppressed_hints: 1,
                    ..churn(1.0)
                },
            ],
        ),
    ]
}

fn observations() -> Vec<Value> {
    let mut observations = vec![
        sample("nondefault-trend", "ops", vec![], vec![], vec![churn(0.25)]),
        sample(
            "nondefault-with-blocker",
            "ops",
            vec![task("ops", 2, 0.5, 0.5)],
            vec![],
            vec![
                Metrics::default(),
                Metrics {
                    cumulative_corrections: 2,
                    ..Default::default()
                },
            ],
        ),
    ];
    for observation in &mut observations {
        observation["issue"] = json!("UP-083");
        assert!(observation["expected"]["findings"]
            .as_array()
            .unwrap()
            .iter()
            .any(|f| f["kind"] == "trend_tension" && f["namespace"] == NS));
    }
    observations
}

fn main() {
    let mut cases = cluster_cases();
    cases.extend(trend_cases());
    cases.extend(mixed_cases());
    println!(
        "{}",
        json!({
            "schemaVersion": 1,
            "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor": "src/maintenance_service.rs:L774-L981",
            "cases": cases,
            "observations": observations(),
        })
    );
}
