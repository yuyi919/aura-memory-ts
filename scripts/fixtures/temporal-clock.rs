// Substitute the clock import only in a pinned archive (see README).
// Query live records, before a persistence round trip can change their f64.
use aura::{clocks, cognitive_store::CognitiveStore, trust::TrustConfig, Aura, Level, Record};
use serde_json::{json, Value};
use std::time::Duration;

fn activity(r: Record) -> Value {
    json!({
        "createdAt":r.created_at,"lastActivated":r.last_activated,
        "strength":r.strength,"activationVelocity":r.activation_velocity,
        "activationCount":r.activation_count
    })
}

fn sample(millis: u64, bound: &str) -> Value {
    let instant = Duration::from_millis(millis).as_secs_f64();
    let quotient = millis as f64 / 1000.0;
    let (written, from, until) = match bound {
        "open" => (millis, None, None),
        "start" => (0, Some(quotient), None),
        "end" => (0, None, Some(quotient)),
        _ => unreachable!(),
    };
    clocks::set(written);
    let dir = tempfile::tempdir().unwrap();
    let aura = Aura::open(dir.path().to_str().unwrap()).unwrap();
    aura.set_trust_config(TrustConfig {
        recency_boost_max: 0.0,
        ..Default::default()
    });
    let scope = Some(["lab"].as_slice());
    let query = "quartz";
    let row = aura
        .store_temporal(query, from, until, Some(Level::Working), None, Some("lab"))
        .unwrap();
    assert_eq!(row.created_at, Duration::from_millis(written).as_secs_f64());
    let current = || activity(aura.get(&row.id).unwrap());
    let initial = current();
    clocks::set(millis);
    let times = [instant.next_down(), instant, quotient, instant.next_up()];
    let mut steps = Vec::new();
    for at in times {
        let before = current();
        let business = aura
            .recall_as_of(query, at, Some(1), None, Some(false), scope)
            .unwrap();
        assert_eq!(before, current());
        let system = aura
            .recall_at(query, at, Some(1), None, Some(false), None, scope)
            .unwrap();
        let scores = |page: Vec<(f32, Record)>| {
            page.into_iter()
                .map(|(score, record)| {
                    assert_eq!(record.id, row.id);
                    score
                })
                .collect::<Vec<_>>()
        };
        steps.push(
            json!({"business":scores(business),"system":scores(system),"activity":current()}),
        );
    }
    let ranked: Vec<_> = aura
        .recall_provenance_ranked(query, Some(1), None, Some(false), None, scope)
        .unwrap()
        .into_iter()
        .map(|(score, base, kind, record)| {
            assert_eq!(record.id, row.id);
            json!({"score":score,"baseScore":base,"kind":kind.as_str()})
        })
        .collect();
    let final_state = current();
    aura.close().unwrap();

    // Diagnostic only. The pre-reopen state above is the in-memory oracle.
    if bound == "open" && matches!(millis, 1118 | 1128) {
        let wire = serde_json::to_string(&row.created_at).unwrap();
        assert_ne!(row.created_at, quotient);
        assert_eq!(serde_json::from_str::<f64>(&wire).unwrap(), quotient);
        let temp = tempfile::tempdir().unwrap();
        let journal = CognitiveStore::new(temp.path()).unwrap();
        journal.append_store(&row).unwrap();
        journal.close().unwrap();
        drop(journal);
        let reopened = CognitiveStore::new(temp.path()).unwrap();
        assert_eq!(reopened.load_all().unwrap()[&row.id].created_at, quotient);
        reopened.close().unwrap();
    }
    json!({
        "name":format!("{millis} ms, {bound}"),
        "input":{"namespace":"lab","content":query,"written":written.to_string(),"read":millis.to_string(),
            "validFrom":from,"validUntil":until,"times":times},
        "expected":{"initial":initial,"steps":steps,"ranked":ranked,"final":final_state}
    })
}

fn main() {
    let mut cases = Vec::new();
    for ms in [
        1118,
        1128,
        1347,
        1910,
        1_000_001,
        1_700_000_000_118,
        2_147_483_000_004,
    ] {
        cases.push(sample(ms, "open"));
        if matches!(ms, 1118 | 1128 | 1347) {
            cases.push(sample(ms, "start"));
            cases.push(sample(ms, "end"));
        }
    }
    println!(
        "{}",
        serde_json::to_string_pretty(&json!({
            "schemaVersion":1,
            "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/record.rs:L214-L230","cases":cases
        }))
        .unwrap()
    );
}
