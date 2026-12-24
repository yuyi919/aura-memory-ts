// JSON numbers lose negative zero and non-finites. Widen before printing so
// Number() recovers the precise f32, including subnormals.
use aura::trust::{compute_effective_trust, stamp_provenance, TagTaxonomy, TrustConfig};
use serde_json::json;
use std::collections::HashMap;

fn number(value: f32) -> String {
    f64::from(value).to_string().replace("inf", "Infinity")
}

fn main() {
    let source = "agent-interactive";
    let mut config = TrustConfig {
        recency_boost_max: 0.0,
        ..TrustConfig::default()
    };
    assert_eq!(config.source_authority[source], 1.0);
    let cases: Vec<_> = [
        None,
        Some(""),
        Some(" "),
        Some(" 0.9"),
        Some("0.9\n"),
        Some("0x1"),
        Some("0b1"),
        Some("0_1"),
        Some("."),
        Some("+"),
        Some("1e"),
        Some("-e1"),
        Some("１２"),
        Some(".7"),
        Some("1."),
        Some("-.25"),
        Some("+003.1E-1"),
        Some("7.e-1"),
        Some("-0"),
        Some("0e9999999999999999"),
        Some("1e9999999999999999"),
        Some("-1e-9999999999999999"),
        Some("nAn"),
        Some("+NaN"),
        Some("-NaN"),
        Some("inf"),
        Some("+inFiniTy"),
        Some("-InF"),
        Some("Infinity "),
        Some("1e-45"),
        Some("7e-46"),
        Some("1.17549435e-38"),
        Some("3.4028235e38"),
        // Below, on and above exact f32 midpoints, including overflow and underflow.
        Some("340282356779733661637539395458142568447"),
        Some("340282356779733661637539395458142568448"),
        Some("700649232162408535461864791644958065640130970938257885878534141944895541342930300743319094181060791015625e-150"),
        Some("700649232162408535461864791644958065640130970938257885878534141944895541342930300743319094181060791015626e-150"),
        Some("0.5000000298023223876953125"),
        Some("0.50000002980232238769531250001"),
        Some("-0050000002980232238769531250001e-29"),
        Some("0.50000008940696716308593749999"),
        Some("0.5000000894069671630859375"),
    ].into_iter().map(|input| {
        let mut metadata = HashMap::from([("source".to_owned(), source.to_owned())]);
        if let Some(raw) = input {
            metadata.insert("trust_score".into(), raw.to_owned());
        }
        let parsed = input.and_then(|s| s.parse::<f32>().ok()).unwrap_or(0.5);
        let effective = compute_effective_trust(&metadata, 0.0, &config, "recorded");
        json!({"input":input, "expected":{"parsed":number(parsed), "effective":number(effective)}})
    }).collect();

    let taxonomy = TagTaxonomy::default();
    let stamps: Vec<_> = [
        "-0", "0", "0.005", "0.125", "0.375", "0.625", "0.875", "0.995", "1",
    ]
    .into_iter()
    .map(|input| {
        config
            .source_trust
            .insert(source.into(), input.parse::<f64>().unwrap() as f32);
        let mut metadata = HashMap::new();
        stamp_provenance(&mut metadata, Some(source), &[], &taxonomy, &config);
        json!({"input":input, "expected":metadata["trust_score"]})
    })
    .collect();
    println!(
        "{}",
        json!({
            "schemaVersion":1,
            "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/trust.rs:L249-L345",
            "cases":cases, "stamps":stamps
        })
    );
}
