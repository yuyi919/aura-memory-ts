// src/background_brain.rs:L727-L951 and src/record.rs:L596-L634.
// Every suffix has the same peers within its copy. Assert uniform results before compression.
use aura::{background_brain::update_epistemic_state, Level, Record};
use serde_json::{json, Value};
use std::collections::HashMap;

const COMMIT: &str = "739081e6d9c5ed3b1411f97ac27ea663be36e29f";
fn batch(copies: usize, sparse: bool) -> Value {
    let definitions = [
        ("a", Level::Working, "decision", vec!["x", "x"], None),
        (
            "b",
            Level::Decisions,
            "fact",
            vec!["x", "y"],
            Some(("c", "conflict")),
        ),
        (
            "c",
            Level::Decisions,
            "decision",
            vec!["x", "y"],
            Some(("b", "conflict")),
        ),
        ("d", Level::Domain, "contradiction", vec!["x"], None),
        ("e", Level::Identity, "preference", vec!["x", "z"], None),
        (
            "f",
            Level::Domain,
            "decision",
            vec!["z"],
            Some(("a", "causal")),
        ),
    ];
    let mut roles = vec![];
    let mut rows = HashMap::new();
    for (role, level, semantic, tags, link) in &definitions {
        let shared: Vec<&str> = if sparse { vec![] } else { tags.clone() };
        roles.push(json!({"prefix":role,"level":level.value(),"semanticType":semantic,"tags":shared,"edge":link.map(|(peer,kind)|json!({"peer":peer,"kind":kind}))}));
        for i in 0..copies {
            let id = format!("{role}-{i:04}");
            let mut r = Record::new(id.clone(), *level);
            r.id = id.clone();
            r.namespace = "ops".into();
            r.semantic_type = semantic.to_string();
            r.strength = 1.0;
            r.confidence = 1.0;
            r.tags = shared.iter().map(|s| s.to_string()).collect();
            r.tags.push(format!("local-{i}"));
            if let Some((peer, kind)) = link {
                r.add_typed_connection(&format!("{peer}-{i:04}"), 0.5, kind);
            }
            assert!(rows.insert(id, r).is_none());
        }
    }
    let report = update_epistemic_state(&mut rows);
    let mut signals = vec![];
    for (role, ..) in &definitions {
        let project = |i: usize| {
            let r = &rows[&format!("{role}-{i:04}")];
            json!({"prefix":role,"supportMass":r.support_mass,"conflictMass":r.conflict_mass,
            "volatility":format!("{:08x}",r.volatility.to_bits()),"health":format!("{:08x}",r.epistemic_health().to_bits())})
        };
        let first = project(0);
        for i in 1..copies {
            assert_eq!(first, project(i));
        }
        signals.push(first);
    }
    json!({"name":format!("{}-{copies}",if sparse{"sparse"}else{"mixed"}),
        "input":{"namespace":"ops","copies":copies,"roles":roles},
        "expected":{"signals":signals,"report":{"updatedRecords":report.updated_records,"volatileRecords":report.volatile_records,
        "totalSupportLinks":report.total_support_links,"totalConflictLinks":report.total_conflict_links}}})
}
fn main() {
    let mut cases: Vec<_> = [1, 6, 7, 16, 17, 32, 33, 256]
        .into_iter()
        .map(|n| batch(n, false))
        .collect();
    cases.push(batch(512, true));
    println!(
        "{}",
        json!({"schemaVersion":1,"upstreamCommit":COMMIT,"sourceAnchor":"src/background_brain.rs:L727-L951","cases":cases})
    );
}
