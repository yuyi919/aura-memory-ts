// Extract src/belief.rs:L40-L44 and L209-L329 verbatim from the pinned archive.
// Only the clock is supplied here. Keep f64 times in memory until final emission.
use aura::{Level, Record};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::cell::Cell;

thread_local! { static AT: Cell<f64> = const { Cell::new(0.0) }; }
fn now_secs() -> f64 {
    AT.get()
}

include!("fixed/hypothesis.rs");

const NS: &str = "lab";
const FORTNIGHT: f64 = 14.0 * 86400.0;

fn record(
    id: &str,
    created_at: f64,
    confidence: f32,
    support_mass: u32,
    conflict_mass: u32,
) -> Record {
    Record {
        id: id.into(),
        namespace: NS.into(),
        created_at,
        last_activated: created_at,
        confidence,
        support_mass,
        conflict_mass,
        ..Record::new(id.into(), Level::Working)
    }
}

fn project(r: &Record) -> Value {
    let mut value = json!({
        "id": r.id, "namespace": r.namespace,
        "createdAt": r.created_at, "lastActivated": r.last_activated,
        "confidence": f64::from(r.confidence),
        "supportMass": r.support_mass, "conflictMass": r.conflict_mass
    });
    if let Some(start) = r.valid_from {
        value["validFrom"] = json!(start);
    }
    if let Some(end) = r.valid_until {
        value["validUntil"] = json!(end);
    }
    value
}

fn case(name: &str, belief: &str, at: f64, mut rows: Vec<Record>) -> Value {
    rows.sort_by(|a, b| a.id.cmp(&b.id));
    assert!(!rows.is_empty() && rows.windows(2).all(|w| w[0].id != w[1].id));
    for r in &rows {
        assert!(r.is_valid_at(at) && (0.0..=at).contains(&r.created_at));
        assert!((r.created_at..=at).contains(&r.last_activated));
    }
    AT.set(at);
    let records: Vec<_> = rows.iter().collect();
    let h = Hypothesis::from_records(belief, &records);
    // Epoch evidence decays to zero under the linked crate's wall clock.
    // Check that score directly. For other cases replay the fixed recency.
    let mut live = aura::belief::Hypothesis::from_records(belief, &records);
    assert_eq!(live.id, h.id);
    if h.recency == 0.0 {
        assert_eq!(live.recency, h.recency);
    } else {
        live.recency = h.recency;
        live.refresh_score();
    }
    assert_eq!(live.score.to_bits(), h.score.to_bits());
    let evidence: Vec<_> = rows.iter().map(project).collect();
    json!({
        "name": name,
        "input": {"namespace": NS, "beliefId": belief, "at": at, "evidence": evidence},
        "expected": {
            "id": h.id, "beliefId": h.belief_id, "prototypeRecordIds": h.prototype_record_ids,
            "score": f64::from(h.score), "confidence": f64::from(h.confidence),
            "supportMass": f64::from(h.support_mass), "conflictMass": f64::from(h.conflict_mass),
            "recency": f64::from(h.recency), "consistency": f64::from(h.consistency)
        }
    })
}

fn main() {
    let at = 2.0 * FORTNIGHT;
    let old = record("rule", 0.0, 0.8, 3, 0);
    let mut touched = old.clone();
    touched.last_activated = at;
    let fresh = record("rule", at, 0.8, 3, 0);
    let mut backdated = fresh.clone();
    backdated
        .set_validity(Some(0.0), Some(at.next_up()))
        .unwrap();
    let mut effective = old.clone();
    effective.set_validity(Some(at), None).unwrap();

    let mut cases = vec![
        case("stale", "policy", at, vec![old]),
        case("stale-recalled-again", "policy", at, vec![touched]),
        case("fresh", "policy", at, vec![fresh]),
        case("valid-from-zero", "policy", at, vec![backdated]),
        case("effective-now", "policy", at, vec![effective]),
        case(
            "newest-evidence-in-middle",
            "policy",
            at,
            vec![
                record("a", 12.5, 0.25, 1, 2),
                Record {
                    valid_from: Some(FORTNIGHT + 0.125),
                    ..record("b", 0.0, 0.8, 9, 0)
                },
                Record {
                    valid_from: Some(120.0),
                    ..record("c", at, 0.95, 3, 0)
                },
            ],
        ),
        case(
            "zero-support-base",
            "claim",
            0.0,
            vec![record("a", 0.0, 0.75, 0, 0)],
        ),
        case(
            "minimum-positive-confidence",
            "claim",
            0.0,
            vec![record("a", 0.0, f32::from_bits(1), 0, 0)],
        ),
        case(
            "equal-confidence",
            "claim",
            0.0,
            vec![record("a", 0.0, 0.5, 0, 0), record("b", 0.0, 0.5, 0, 0)],
        ),
        case(
            "sample-variance",
            "claim",
            0.0,
            vec![record("a", 0.0, 0.0, 0, 0), record("b", 0.0, 1.0, 0, 0)],
        ),
        case(
            "confidence-addition-order",
            "claim",
            at,
            vec![
                record("a", at, 0.9, 0, 0),
                record("b", at, 0.9, 0, 0),
                record("c", at, 0.4, 0, 0),
            ],
        ),
        case(
            "conflict-floor",
            "claim",
            0.0,
            vec![record("a", 0.0, 1.0, 3, u32::MAX)],
        ),
        case(
            "conflict-weight",
            "claim",
            0.0,
            vec![record("a", 0.0, 0.8, 3, 7)],
        ),
        case(
            "support-logf-rounding",
            "claim",
            0.0,
            vec![record("a", 0.0, 1.0, 1578, 0)],
        ),
        case(
            "conflict-logf-rounding",
            "claim",
            0.0,
            vec![record("a", 0.0, 1.0, 10, 3099)],
        ),
        case(
            "u32-masses-rounded-per-add",
            "claim",
            0.0,
            vec![
                record("a", 0.0, 1.0, u32::MAX, 16_777_216),
                record("b", 0.0, 0.1, 200, 1),
                record("c", 0.0, 0.25, 200, 1),
            ],
        ),
        case(
            "utf8-order",
            "观点🌱",
            0.0,
            vec![
                record("𐀀", 0.0, 0.2, 0, 0),
                record("Ａ", 0.0, 0.4, 0, 0),
                record("é", 0.0, 0.6, 0, 0),
                record("e\u{301}", 0.0, 0.8, 0, 0),
            ],
        ),
        case(
            "long-id",
            "claim",
            0.0,
            vec![record(&"🪐".repeat(258), 0.0, 1.0, 1, 0)],
        ),
        case(
            "minimum-hex-width",
            "claim",
            0.0,
            vec![record("r801003", 0.0, 1.0, 1, 0)],
        ),
        case(
            "all-51-records",
            "claim",
            at,
            (0..51)
                .map(|i| {
                    record(
                        &format!("id-{i:02}"),
                        at - i as f64 * 3600.0,
                        (i % 11) as f32 / 10.0,
                        i,
                        i % 3,
                    )
                })
                .collect(),
        ),
    ];
    for (name, seconds) in [
        ("exp-midpoint-1", 822747.2105611059),
        ("exp-midpoint-2", 820886.7188356743),
        ("exp-midpoint-3", 820652.1027422722),
        ("subnormal-recency", 103.0 * FORTNIGHT),
        ("f32-underflow", 104.0 * FORTNIGHT),
        ("f64-underflow", 746.0 * FORTNIGHT),
    ] {
        cases.push(case(
            name,
            "age",
            seconds,
            vec![record("epoch", 0.0, 1.0, 0, 0)],
        ));
    }
    println!(
        "{}",
        serde_json::to_string_pretty(&json!({
            "schemaVersion": 1,
            "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor": "src/belief.rs:L209-L329",
            "cases": cases
        }))
        .unwrap()
    );
}
