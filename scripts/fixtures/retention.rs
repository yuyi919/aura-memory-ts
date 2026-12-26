use aura::retention::RetentionPolicy;
use serde_json::{json, Value};

fn number(n: f64) -> String {
    if n == f64::INFINITY {
        "Infinity".into()
    } else if n == f64::NEG_INFINITY {
        "-Infinity".into()
    } else {
        n.to_string()
    }
}

// Preserve the original binary64 input to the cast. The policy stores this
// particular field as binary32. String inputs also preserve NaN and usize::MAX.
fn sample(name: &str, days: f64, strength: f64, count: usize) -> Value {
    let value = RetentionPolicy {
        max_age_days: days,
        auto_delete_below_strength: strength as f32,
        max_records: count,
    };
    json!({"name":name, "input":{
        "maxAgeDays":number(days), "autoDeleteBelowStrength":number(strength),
        "maxRecords":count.to_string()
    }, "expected":value.is_active()})
}

fn main() {
    assert_eq!(usize::BITS, 64);
    let default = RetentionPolicy::default();
    let half = f64::from(f32::from_bits(1)) / 2.0;
    let cases = vec![
        json!({"name":"default","input":{}, "expected":default.is_active()}),
        sample("explicit zero", 0.0, 0.0, 0),
        sample("negative zero", -0.0, -0.0, 0),
        sample("negative values", -1.0, -0.1, 0),
        sample("positive age", 0.125, -1.0, 0),
        sample("minimum positive age", f64::from_bits(1), 0.0, 0),
        sample("minimum positive strength", 0.0, 2.0 * half, 0),
        sample("half to zero", 0.0, half, 0),
        sample("before halfway", 0.0, half.next_down(), 0),
        sample("after halfway", 0.0, half.next_up(), 0),
        sample("high strength", -3.0, 2.0, 0),
        sample("only count", 0.0, 0.0, 1),
        sample("safe limit", 0.0, 0.0, (1usize << 53) - 1),
        sample("beyond safe limit", 0.0, 0.0, (1usize << 53) + 1),
        sample("usize max", 0.0, 0.0, usize::MAX),
        sample("combined", 1.0, 0.1, 10),
        sample("quiet NaNs", f64::NAN, f64::NAN, 0),
        sample("NaN age", f64::NAN, 0.1, 0),
        sample("NaN strength", 1.0, f64::NAN, 0),
        sample("count overrides NaNs", f64::NAN, f64::NAN, 2),
        sample("infinite age", f64::INFINITY, f64::NEG_INFINITY, 0),
        sample("infinite strength", f64::NEG_INFINITY, f64::INFINITY, 0),
        sample(
            "negative infinities",
            f64::NEG_INFINITY,
            f64::NEG_INFINITY,
            0,
        ),
    ];
    println!(
        "{}",
        serde_json::to_string_pretty(&json!({
            "schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/retention.rs:L7-L31","cases":cases,
            "defaults":{"maxAgeDays":default.max_age_days,
                "autoDeleteBelowStrength":default.auto_delete_below_strength,
                "maxRecords":default.max_records.to_string()},
        }))
        .unwrap()
    );
}
