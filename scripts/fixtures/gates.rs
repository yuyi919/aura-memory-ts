use aura::gates::GateRegistry;
use serde_json::json;

macro_rules! gates {
    ($($key:ident),+ $(,)?) => {
        vec![$(json!({"input":{"name": stringify!($key)}, "expected": GateRegistry::$key})),+]
    }
}

fn main() {
    let cases = gates![
        BELIEF_CHURN_SHADOW_MAX,
        BELIEF_CHURN_STABLE_MAX,
        CONCEPT_FALSE_MERGE_MAX,
        CONCEPT_MISLEADING_MAX,
        CONCEPT_CHURN_SHADOW_MAX,
        CONCEPT_CHURN_RELAXED_MAX,
        CONCEPT_CHURN_STABLE_MAX,
        CAUSAL_CHURN_SHADOW_MAX,
        CAUSAL_CHURN_RELAXED_MAX,
        CAUSAL_CHURN_STABLE_MAX,
        POLICY_CHURN_SHADOW_MAX,
        POLICY_CHURN_RELAXED_MAX,
        POLICY_CHURN_STABLE_MAX,
        CONCEPT_REPLAY_COUNT_DRIFT_MAX,
        CONCEPT_REPLAY_CHURN_BASELINE_MAX,
        CONCEPT_REPLAY_CHURN_ADAPTIVE_MAX,
        CONCEPT_REPLAY_DISTINCT_LATE_MAX,
        CONCEPT_REPLAY_DOMINANT_LATE_MIN,
        SURFACED_CONCEPT_REPLAY_COUNT_DRIFT_MAX,
        SURFACED_CONCEPT_REPLAY_DISTINCT_LATE_MAX,
        SURFACED_CONCEPT_REPLAY_DOMINANT_LATE_MIN,
        RECALL_LATENCY_MAX_MS,
    ];
    println!(
        "{}",
        serde_json::to_string_pretty(&json!({
            "schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/gates.rs:L8-L38","cases":cases,
        }))
        .unwrap()
    );
}
