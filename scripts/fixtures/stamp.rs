// Standalone trust primitives, including caller-claimed fields absent from public TS writes.
use aura::trust::{
    get_provenance, infer_volatility, source_type_for_channel, stamp_provenance, TagTaxonomy,
    TrustConfig,
};
use chrono::{DateTime, Utc};
use serde_json::{json, Value};
use std::collections::{BTreeSet, HashMap, HashSet};

fn sorted(tags: &HashSet<String>) -> BTreeSet<&String> {
    tags.iter().collect()
}

fn defaults() -> Value {
    let t = TagTaxonomy::default();
    let c = TrustConfig::default();
    json!({
        "identityTags":sorted(&t.identity_tags),
        "stableTags":sorted(&t.stable_tags),
        "volatileTags":sorted(&t.volatile_tags),
        "nonIdentityTags":sorted(&t.non_identity_tags),
        "consolidationSkipTags":sorted(&t.consolidation_skip_tags),
        "archiveProtectedTags":sorted(&t.archive_protected_tags),
        "sensitiveTags":sorted(&t.sensitive_tags),
        "sourceTrust":c.source_trust,
        "sourceAuthority":c.source_authority,
        "recencyBoostMax":c.recency_boost_max,
        "recencyHalfLifeDays":c.recency_half_life_days,
        "fusionMode":c.fusion_mode
    })
}

fn sample(channel: Option<&str>, tags: &[&str], claimed: &[(&str, &str)], custom: bool) -> Value {
    let mut t = TagTaxonomy::default();
    let mut c = TrustConfig::default();
    if custom {
        t.stable_tags = HashSet::from(["stable".into(), "both".into()]);
        t.volatile_tags = HashSet::from(["volatile".into(), "both".into()]);
        c.source_trust.insert("worker".into(), 0.125);
        c.source_trust.insert("user-voice".into(), 0.375);
    }
    let tags: Vec<_> = tags.iter().map(|t| t.to_string()).collect();
    let mut metadata: HashMap<String, String> = claimed
        .iter()
        .map(|(k, v)| (k.to_string(), v.to_string()))
        .collect();
    let input = json!({"channel":channel,"tags":tags,"metadata":metadata,"custom":custom});
    let start = Utc::now();
    let prov = get_provenance(channel, &c);
    stamp_provenance(&mut metadata, channel, &tags, &t, &c);
    let end = Utc::now();
    let instant = DateTime::parse_from_rfc3339(&prov.timestamp)
        .unwrap()
        .to_utc();
    assert!((start..=end).contains(&instant));
    if input["metadata"]["timestamp"].as_str() != Some(&metadata["timestamp"]) {
        let stamp = DateTime::parse_from_rfc3339(&metadata["timestamp"])
            .unwrap()
            .to_utc();
        assert!((instant..=end).contains(&stamp));
        metadata.insert("timestamp".into(), "@write".into());
    }
    json!({
        "input":input,
        "expected":{
            "sourceType":channel.map(source_type_for_channel).unwrap_or(aura::record::DEFAULT_SOURCE_TYPE),
            "provenance":{"source":prov.source,"verified":prov.verified,"trustScore":prov.trust_score,"volatility":prov.volatility,"timestamp":"@write"},
            "inferredVolatility":infer_volatility(&tags,&t),
            "metadata":metadata
        }
    })
}

fn time(ms: i64, value: &str) -> Value {
    let now = DateTime::<Utc>::from_timestamp_millis(ms).unwrap();
    let future = DateTime::parse_from_rfc3339(value).is_ok_and(|dt| dt.to_utc() > now);
    json!({"input":{"ms":ms.to_string(),"value":value},"expected":{"now":now.to_rfc3339(),"future":future}})
}

fn main() {
    let mut cases = vec![sample(None, &[], &[], false)];
    for channel in [
        "",
        "agent",
        "agent-autonomous",
        "agent-interactive",
        "agent-worker",
        "agent-inference",
        "AGENT-oracle",
        " Agent",
        "agentweb",
        "user",
        "user-",
        "user-confirmed",
        "User-Desktop",
        "userland",
        "USER",
        "telegram",
        "voice",
        "desktop",
        " Telegram ",
        "system",
        "web_scrape",
        "api",
        "email",
        "system-user",
        "user-访客",
        "SYSTEM",
        "agent-",
        "ſystem",
        "Kit",
        "\u{85}agEnt\u{85}",
        "\u{feff}user",
        "aGENT\n",
        "constructor",
        "__proto__",
        " user-voice ",
        "voice\u{200b}",
    ] {
        cases.push(sample(Some(channel), &[], &[], false));
    }
    for tags in [
        &["identity", "cache"][..],
        &["cache", "financial"],
        &["todo-item", "todo-item"],
        &["Cache"],
        &[" cache "],
        &["session-summary"],
        &["credential"],
        &["user-profile"],
        &["consequence-support"],
        &["scheduled-task"],
        &["web-search-cache"],
        &["person"],
        &["contact"],
        &["volatile"],
        &[""],
    ] {
        cases.push(sample(None, tags, &[], false));
    }
    for tags in [
        &["cache", "contact"][..],
        &["volatile"],
        &["volatile", "both"],
        &["stable"],
        &["both"],
    ] {
        cases.push(sample(Some("worker"), tags, &[("extra", "kept")], true));
    }
    cases.push(sample(
        Some("voice"),
        &["stable"],
        &[("trust_score", "0.375")],
        true,
    ));
    for claims in [
        &[
            ("source", "user-confirmed"),
            ("verified", "true"),
            ("trust_score", "1"),
            ("volatility", "frozen"),
            ("timestamp", "9999-12-31T23:59:59.123Z"),
        ][..],
        &[
            ("source", "agent"),
            ("verified", "false"),
            ("trust_score", "0.50"),
            ("claimed_source", "before"),
            ("claimed_verified", "also"),
            ("claimed_trust_score", "first"),
        ],
        &[
            ("source", ""),
            ("verified", "False"),
            ("trust_score", "0.5"),
            ("claimed_source", "before"),
            ("claimed_verified", "also"),
            ("claimed_trust_score", "first"),
        ],
        &[
            ("source", "agent"),
            ("verified", "false"),
            ("trust_score", "0.50"),
            ("volatility", ""),
            ("timestamp", ""),
        ],
        &[("timestamp", "2021-09-04T16:54:38.001-08:00")],
        &[("timestamp", "2000-01-01T19:00:00.000000001Z")],
        &[("timestamp", "9999-02-29T12:00:00Z")],
        &[("timestamp", "9999-01-01T00:00:00+25:03")],
        &[("timestamp", "9998-12-31t23:59:60.9z")],
        &[("timestamp", "9999-12-30 03:00:00\u{2212}03:00")],
        &[
            ("timestamp", "not-a-time"),
            ("source", "user-voice"),
            ("created_at", "old"),
            ("kind", "regular"),
        ],
        &[
            ("x", "original"),
            ("channel", "user-voice"),
            ("claimed_source", "kept"),
            ("other", "标签"),
        ],
    ] {
        cases.push(sample(None, &["cache"], claims, false));
    }
    let mut boundaries = Vec::new();
    for value in [
        "1970-01-01T00:00:00.123000000Z",
        "1970-01-01T00:00:00.123000001Z",
        "1970-01-01T00:00:00.122999999Z",
        "1970-01-01T00:00:00.1230000009Z",
        "1970-01-01T01:00:00.123+01:00",
        "1969-12-31T23:00:00.123000001-01:00",
        "1969-12-31T23:59:60.999Z",
        "1970-01-01T00:00:00+00:01",
        "1970-01-01T00:00:00.124",
        "",
        "1970-01-01t00:00:00.12301z",
    ] {
        boundaries.push(time(123, value));
    }
    for (ms, value) in [
        (0, "1970-01-01T00:00:00Z"),
        (999, "1970-01-01T00:00:01Z"),
        (59999, "1970-01-01T00:00:60Z"),
        (60000, "1970-01-01T00:00:60.999999999Z"),
        (1001, "1970-01-01T00:00:01.001Z"),
        (1700000000125, "2023-11-14T22:13:20.125000001Z"),
        (253402300799999, "9999-12-31T23:59:59.999000001Z"),
    ] {
        boundaries.push(time(ms, value));
    }
    println!(
        "{}",
        json!({
            "schemaVersion":1,
            "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/trust.rs:L18-L290",
            "defaults":defaults(), "cases":cases, "boundaries":boundaries,
        })
    );
}
