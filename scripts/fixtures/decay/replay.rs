pub fn run_fixture_initial(
    records: &mut std::collections::HashMap<String, Record>,
    config: &background_brain::MaintenanceConfig,
    taxonomy: &trust::TagTaxonomy,
    store: &cognitive_store::CognitiveStore,
) -> background_brain::DecayReport {
    let old = records.clone();
    let result = maintenance_service::MaintenanceService::run_initial_phases(
        records,
        config,
        taxonomy,
        store,
        1,
        &mut Default::default(),
        &mut Default::default(),
    );
    assert_eq!(result.total_records, old.len());
    assert_eq!(result.removed_ids.len(), result.decay.archived);
    assert_eq!(result.reflect.promoted, 0);
    assert_eq!(result.insights_found, 0);
    for (id, r) in records.iter() {
        let prev = &old[id];
        let before = (
            prev.support_mass,
            prev.conflict_mass,
            prev.volatility,
            prev.confidence,
        );
        let after = (r.support_mass, r.conflict_mass, r.volatility, r.confidence);
        if before != after {
            eprintln!("epistemic {id}: {before:?} -> {after:?}");
        }
    }
    result.decay
}
