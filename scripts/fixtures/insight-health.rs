use aura::{
    consequence::CONSEQUENCE_REFUTE_TAG,
    guards,
    insights::{detect_phase0, Insight},
    trust::TagTaxonomy,
    Level::{self, Decisions, Domain, Identity, Working},
    Record,
};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap};

fn row(id: &str, level: Level, strength: f32, activation_count: u32) -> Record {
    Record {
        id: id.into(),
        namespace: "one".into(),
        strength,
        activation_count,
        created_at: 0.0,
        last_activated: 0.0,
        ..Record::new(id.into(), level)
    }
}

fn project(r: &Record, taxonomy: &TagTaxonomy) -> Value {
    assert_eq!(r.content, r.id);
    assert_eq!(r.source_type, "recorded");
    json!({
        "id": r.id, "level": r.level.value(), "pinned": r.pinned,
        "strengthHex": format!("{:08x}", r.strength.to_bits()),
        "activationCount": r.activation_count, "tags": r.tags,
        "validUntil": r.valid_until, "supersededAt": r.superseded_at,
        "archiveProtected": guards::is_archive_protected(&r.tags, taxonomy),
    })
}

fn insight(mut value: Insight) -> Value {
    // Only these two collections come from unordered maps.
    value.record_ids.sort();
    let evidence: BTreeMap<_, _> = value.evidence.into_iter().collect();
    let pairs: Vec<_> = evidence
        .into_iter()
        .map(|(key, value)| json!({"key": key, "value": value}))
        .collect();
    json!({
        "insightType": value.insight_type,
        "severity": format!("{:?}", value.severity),
        "phase": format!("{:?}", value.phase),
        "recordIds": value.record_ids,
        "description": value.description,
        "evidence": pairs,
    })
}

fn sample(name: &str, rows: &[Record], taxonomy: &TagTaxonomy) -> Value {
    let records: HashMap<_, _> = rows.iter().map(|r| (r.id.clone(), r.clone())).collect();
    assert_eq!(records.len(), rows.len());
    let input: Vec<_> = rows.iter().map(|r| project(r, taxonomy)).collect();
    let expected: Vec<_> = detect_phase0(&records).into_iter().map(insight).collect();
    json!({"name": name, "input": input, "expected": expected})
}

fn observation(name: &str, mut rows: Vec<Record>, taxonomy: &TagTaxonomy) -> Value {
    let mut result = sample(name, &rows, taxonomy);
    let mut protected = vec![];
    let mut archived = vec![];
    for r in &mut rows {
        if guards::is_lifecycle_protected(r, taxonomy) {
            protected.push(r.id.clone());
        }
        // src/maintenance_service.rs:L97-L119, one enabled maintenance tick.
        r.apply_route_state_decay();
        if !r.is_alive() && !guards::is_lifecycle_protected(r, taxonomy) {
            archived.push(r.id.clone());
        }
    }
    protected.sort();
    archived.sort();
    result["issue"] = json!("UP-066");
    result["protected"] = json!(protected);
    result["archived"] = json!(archived);
    result
}

fn main() {
    let taxonomy = TagTaxonomy::default();
    let case = |name: &str, rows: &[Record]| sample(name, rows, &taxonomy);
    let mut cases = vec![case("empty", &[])];
    for (name, strength) in [
        ("zero", 0.0),
        ("below-floor", 0.05_f32.next_down()),
        ("at-floor", 0.05),
        ("above-floor", 0.05_f32.next_up()),
        ("below-risk-limit", 0.15_f32.next_down()),
        ("at-risk-limit", 0.15),
        ("above-risk-limit", 0.15_f32.next_up()),
        ("below-promotion", 0.7_f32.next_down()),
        ("at-promotion", 0.7),
        ("above-promotion", 0.7_f32.next_up()),
        ("one", 1.0),
    ] {
        cases.push(case(name, &[row("record", Working, strength, 5)]));
    }

    for level in [Working, Decisions, Domain, Identity] {
        for count in [4, 5, 20, u32::MAX] {
            let name = format!("level-{}-visits-{count}", level.value());
            cases.push(case(&name, &[row("record", level, 0.7, count)]));
        }
    }
    // src/record.rs:L433-L493 distinguishes eligibility from automatic promotion.
    let domain = row("domain", Domain, 0.9, 19);
    assert!(domain.can_promote() && !domain.can_auto_promote());
    let ready = row("ready", Domain, 0.9, 20);
    assert!(ready.can_auto_promote());
    cases.push(case("domain-tenure", &[ready, domain.clone()]));

    cases.push(case(
        "protected-promotion",
        &[
            Record {
                pinned: true,
                ..row("pinned", Working, 0.8, 5)
            },
            Record {
                tags: vec!["contact".into()],
                ..row("contact", Decisions, 0.9, 20)
            },
            Record {
                tags: vec![CONSEQUENCE_REFUTE_TAG.into()],
                ..row("refuted", Domain, 1.0, 5)
            },
            Record {
                valid_until: Some(0.0),
                ..row("closed", Working, 1.0, 5)
            },
            Record {
                superseded_at: Some(0.0),
                ..row("superseded", Working, 1.0, 5)
            },
        ],
    ));
    cases.push(case(
        "exact-tag-matching",
        &[
            Record {
                tags: vec!["Contact".into()],
                ..row("uppercase", Working, 0.06, 0)
            },
            Record {
                tags: vec!["CONSEQUENCE-REFUTE".into()],
                ..row("case", Domain, 0.06, 5)
            },
            Record {
                tags: vec!["financial".into()],
                ..row("sensitive", Decisions, 0.06, u32::MAX)
            },
        ],
    ));
    cases.push(case(
        "utf8-order",
        &[
            row("p\u{10000}", Domain, 0.9, 20),
            row("r\u{10000}", Decisions, 0.1, 20),
            row("p\u{e000}", Working, 1.0, 5),
            row("r\u{e000}", Working, 0.05, 4),
            row("p文", Decisions, 0.7, u32::MAX),
            row("r文", Domain, 0.08, 0),
        ],
    ));
    cases.push(case(
        "mixed-boundaries",
        &[
            row("strong", Working, 1.0, 5),
            row("weak", Working, 0.06, 0),
            row("dead", Domain, 0.04, 5),
            row("below-limit", Decisions, 0.15_f32.next_down(), 5),
            row("limit", Decisions, 0.15, 5),
            row("ceiling", Identity, 1.0, u32::MAX),
            row("infrequent", Domain, 1.0, 4),
            row("eligible", Decisions, 0.7, 5),
        ],
    ));

    let mut mixed = vec![
        Record {
            pinned: true,
            ..row("pinned", Working, 0.06, 0)
        },
        row("identity", Identity, 0.06, 0),
        Record {
            tags: vec![CONSEQUENCE_REFUTE_TAG.into()],
            ..row("refuted", Working, 0.06, 0)
        },
        Record {
            valid_until: Some(0.0),
            ..row("valid-until", Working, 0.06, 0)
        },
        Record {
            superseded_at: Some(0.0),
            ..row("superseded-at", Working, 0.06, 0)
        },
        Record {
            tags: vec!["contact".into()],
            ..row("contact", Working, 0.06, 0)
        },
    ];
    let mut observations: Vec<_> = mixed
        .iter()
        .map(|r| observation(&r.id, vec![r.clone()], &taxonomy))
        .collect();
    mixed.extend([
        row("ordinary-b", Working, 0.06, 0),
        domain,
        row("ordinary-a", Working, 0.06, 0),
        row("promotable", Working, 0.7, 5),
    ]);
    observations.push(observation("mixed", mixed, &taxonomy));

    let fixture = json!({
        "schemaVersion": 1,
        "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
        "sourceAnchor": "src/insights.rs:L60-L65",
        "cases": cases, "observations": observations,
    });
    println!("{}", serde_json::to_string_pretty(&fixture).unwrap());
}
