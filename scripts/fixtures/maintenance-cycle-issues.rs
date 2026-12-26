// Fixed UTC clock. Real lifecycle and journal. See scripts/fixtures/README.md.
use aura::{
    background_brain::MaintenanceConfig, clocks, cognitive_store::CognitiveStore,
    maintenance_service::MaintenanceService, trust::TagTaxonomy, Level, Record,
};
use serde_json::{json, Value};

const NOW: f64 = 1_772_280_000.0;
const A: &str = "000000000001";
const B: &str = "000000000002";

fn sample(name: &str) -> Value {
    clocks::set(1_772_280_000_000);
    let mut first = Record::new("Payment confirmation is required".into(), Level::Decisions);
    first.id = A.into();
    first.tags = vec!["billing".into(), "rollout".into()];
    first.namespace = "ops".into();
    first.created_at = 10.;
    first.last_activated = 10.;
    first.strength = 0.95;
    first.activation_count = 23;
    first.confidence = 0.85;
    first.support_mass = 0;
    first.salience = 0.25;
    let mut peer = first.clone();
    peer.id = B.into();
    peer.content = "Payment confirmation has been revoked".into();
    peer.activation_count = 0;
    peer.semantic_type = "contradiction".into();
    let include = match name {
        "live" => {
            first.valid_from = Some(NOW);
            false
        }
        "retired" => {
            first.valid_until = Some(NOW);
            false
        }
        "future" => {
            first.valid_from = Some(NOW + 1.0);
            false
        }
        "hot-conflict" => true,
        "expired-conflict" => {
            peer.valid_until = Some(NOW);
            true
        }
        "future-conflict" => {
            peer.valid_from = Some(NOW + 1.0);
            true
        }
        _ => unreachable!(),
    };
    let input = json!({"start":first.valid_from,"end":first.valid_until,"conflict":include,"peerStart":peer.valid_from,"peerEnd":peer.valid_until});
    let mut rows = vec![first];
    if include {
        rows.push(peer);
    }
    let dir = tempfile::tempdir().unwrap();
    let store = CognitiveStore::new(dir.path()).unwrap();
    store.append_atomic_upserts(&rows).unwrap();
    let mut records = rows.into_iter().map(|r| (r.id.clone(), r)).collect();
    let config = MaintenanceConfig {
        decay_enabled: false,
        insights_enabled: false,
        ..Default::default()
    };
    let initial = MaintenanceService::run_initial_phases(
        &mut records,
        &config,
        &TagTaxonomy::default(),
        &store,
        1,
        &mut Default::default(),
        &mut Default::default(),
    );
    store.flush().unwrap();
    let saved = store.load_all().unwrap();
    assert_eq!(saved, records);
    let row = &saved[A];
    json!({"issue":"UP-113","name":name,"input":input,"expected":{"visible":row.is_valid_at(NOW),"promoted":initial.reflect.promoted,"level":row.level as u8,"conflictMass":row.conflict_mass,"totalConflictLinks":initial.epistemic.total_conflict_links,"volatility":format!("{:08x}",row.volatility.to_bits())}})
}

fn main() {
    let mut cases = vec![];
    for name in [
        "live",
        "retired",
        "future",
        "hot-conflict",
        "expired-conflict",
        "future-conflict",
    ] {
        let s = sample(name);
        for _ in 1..8 {
            assert_eq!(s, sample(name));
        }
        cases.push(s);
    }
    println!(
        "{}",
        json!({"schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f","sourceAnchor":"src/maintenance_service.rs:L147-L161","cases":cases})
    );
}
