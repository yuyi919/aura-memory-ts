// Keep the original input numbers for JS. Rust consumes f32 settings and
// round-trippable metadata strings at the compute_effective_trust boundary.
use aura::{
    record::DEFAULT_SOURCE_TYPE,
    trust::{compute_effective_trust, TrustConfig},
};
use chrono::DateTime;
use serde_json::{json, Value};
use std::collections::HashMap;

fn case(name: &str, evidence: Value, now: f64, settings: Value) -> Value {
    let mut config = TrustConfig::default();
    if let Some(weights) = settings["sourceAuthority"].as_object() {
        for (source, weight) in weights {
            config
                .source_authority
                .insert(source.clone(), weight.as_f64().unwrap() as f32);
        }
    }
    if let Some(boost) = settings["recencyBoostMax"].as_f64() {
        config.recency_boost_max = boost as f32;
    }
    if let Some(days) = settings["recencyHalfLifeDays"].as_f64() {
        config.recency_half_life_days = days as f32;
    }

    let mut metadata = HashMap::new();
    for (key, field) in [
        ("source", "source"),
        ("timestamp", "timestamp"),
        ("createdAt", "created_at"),
    ] {
        if let Some(value) = evidence[key].as_str() {
            metadata.insert(field.into(), value.to_owned());
        }
    }
    if let Some(score) = evidence["trustScore"].as_f64() {
        metadata.insert("trust_score".into(), (score as f32).to_string());
    }
    let source_type = evidence["sourceType"]
        .as_str()
        .unwrap_or(DEFAULT_SOURCE_TYPE);
    let expected = compute_effective_trust(&metadata, now, &config, source_type);
    json!({
        "name":name, "input":{"evidence":evidence,"nowUnix":now,"settings":settings},
        "expected":expected
    })
}

fn main() {
    let epoch = "1970-01-01T00:00:00.999999999999Z";
    let mut cases = vec![case("defaults", json!({}), 0., json!({}))];
    for (name, now) in [
        ("future", -3600.),
        ("fresh", 0.),
        ("before-hour", 3599.999),
        ("whole-hour", 3600.),
        ("last-hour", 604799.999),
        ("week", 604800.),
        ("past-week", 608400.),
    ] {
        cases.push(case(name, json!({"timestamp":epoch}), now, json!({})));
    }
    for source in [
        "user-telegram",
        "user-desktop",
        "user-voice",
        "user-confirmed",
        "agent-interactive",
        "system",
        "agent",
        "agent-autonomous",
        "agent-worker",
        "agent-inference",
        "SYSTEM",
        "constructor",
    ] {
        cases.push(case(
            &format!("source-{source}"),
            json!({"source":source}),
            0.,
            json!({}),
        ));
    }
    for kind in [
        "recorded",
        "retrieved",
        "inferred",
        "generated",
        "unknown",
        "",
    ] {
        cases.push(case(
            &format!("type-{kind}"),
            json!({"sourceType":kind}),
            0.,
            json!({}),
        ));
    }

    let long = json!({"recencyHalfLifeDays":28});
    let weights = json!({"sourceAuthority":{"system":0.41, "lab":1.27}});
    cases.extend([
        case("created",json!({"createdAt":epoch}),0.,json!({})),
        case("timestamp-first",json!({"timestamp":"1970-01-01T00:30:00+01:30", "createdAt":epoch}),0.,json!({})),
        case("empty-timestamp",json!({"timestamp":"", "createdAt":epoch}),0.,long.clone()),
        case("bad-date",json!({"timestamp":"1970-02-29T00:00:00Z", "createdAt":epoch}),0.,long.clone()),
        case("unknown-age",json!({}),0.,long),
        case("override",json!({"source":"system"}),0.,weights.clone()),
        case("additional",json!({"source":"lab"}),0.,weights.clone()),
        case("retained",json!({"source":"user-confirmed"}),0.,weights),
        case("absent-source",json!({}),0.,json!({"sourceAuthority":{"":1.16}})),
        case("zero-boost",json!({"timestamp":epoch}),0.,json!({"recencyBoostMax":0})),
        case("zero-weight",json!({"source":"system"}),0.,json!({"sourceAuthority":{"system":0}})),
        case("lower",json!({"trustScore":0,"sourceType":"generated"}),0.,json!({})),
        case("upper",json!({"trustScore":1,"timestamp":epoch,"source":"user-voice"}),0.,json!({})),
        case("clamp-last",json!({"trustScore":0.97,"timestamp":epoch,"sourceType":"generated","source":"agent"}),0.,json!({})),
        case("round-each-step",
            json!({"trustScore":0.43,"timestamp":epoch,"sourceType":"inferred","source":"lab"}),7200.,
            json!({"sourceAuthority":{"lab":0.733},"recencyBoostMax":0.239,"recencyHalfLifeDays":2.25})),
    ]);

    // Omitting any one f32 rounding of max, half-life, days, division,
    // subtraction or multiplication changes this result.
    cases.push(case(
        "round-decay",
        json!({"trustScore":0.12,"timestamp":epoch}),
        31. * 3600.,
        json!({"recencyBoostMax":0.15,"recencyHalfLifeDays":3.7}),
    ));

    let timestamps: Vec<_> = [
        epoch,
        "1970-01-01 00:00:00Z",
        "1969-12-31t23:59:59.999z",
        "1970-01-01T00:00:00−01:30",
        "1970-01-01T00:00:00-01:30",
        "1970-01-01T00:00:00-00:00",
        "1970-01-01T00:00:00+23:59",
        "0000-02-29T00:00:00Z",
        "0001-01-01T00:00:00+23:59",
        "0099-01-01T00:00:00Z",
        "9999-12-31T23:59:59-23:59",
        "2000-02-29T08:09:10.1+05:45",
        "2016-12-31T23:59:60Z",
        "1970-01-01T01:00:60.123456789012+01:00",
        "1900-02-29T00:00:00Z",
        "2023-04-31T00:00:00Z",
        "2023-01-00T00:00:00Z",
        "2023-13-01T00:00:00Z",
        "1970-01-01T24:00:00Z",
        "1970-01-01T00:60:00Z",
        "1970-01-01T00:00:61Z",
        "1970-01-01T00:00:00.Z",
        "1970-01-01T00:00:00,1Z",
        "1970-01-01T00:00:00",
        "1970-01-01T00:00:00+0100",
        "1970-01-01T00:00:00+01",
        "1970-01-01T00:00:00-24:00",
        "1970-01-01T00:00:00+00:60",
        "1970-01-01T00:00:00Z\n",
        " 1970-01-01T00:00:00Z",
        "1970-01-01T00:00:00 Z",
        "1970-01-01\t00:00:00Z",
        "1970-1-01T00:00:00Z",
        "+001970-01-01T00:00:00Z",
        "1970-01-01",
        "",
    ]
    .into_iter()
    .map(|input| {
        let expected = DateTime::parse_from_rfc3339(input)
            .ok()
            .map(|dt| dt.timestamp().to_string());
        json!({"input":input,"expected":expected})
    })
    .collect();

    println!(
        "{}",
        json!({
            "schemaVersion":1,
            "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/trust.rs:L299-L346",
            "cases":cases, "timestamps":timestamps
        })
    );
}
