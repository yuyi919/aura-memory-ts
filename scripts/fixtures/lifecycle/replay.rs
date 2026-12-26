// Append only to the archived src/lib.rs. The service and its return type are crate-private.
pub fn run_fixture_lifecycle(
    records: &mut std::collections::HashMap<String, Record>,
    config: &background_brain::MaintenanceConfig,
    taxonomy: &trust::TagTaxonomy,
    store: &cognitive_store::CognitiveStore,
    cycle: u64,
) -> serde_json::Value {
    let mut result = maintenance_service::MaintenanceService::run_initial_phases(
        records,
        config,
        taxonomy,
        store,
        cycle,
        &mut Default::default(),
        &mut Default::default(),
    );
    assert_eq!(result.insights_found, 0);
    result.removed_ids.sort_unstable();
    serde_json::json!({
        "totalRecords": result.total_records,
        "decay": {
            "decayed": result.decay.decayed,
            "archived": result.decay.archived
        },
        "epistemic": {
            "updatedRecords": result.epistemic.updated_records,
            "volatileRecords": result.epistemic.volatile_records,
            "totalSupportLinks": result.epistemic.total_support_links,
            "totalConflictLinks": result.epistemic.total_conflict_links
        },
        "reflect": {
            "promoted": result.reflect.promoted,
            "archived": result.reflect.archived,
            "blockedConflict": result.reflect.blocked_conflict,
            "blockedVolatility": result.reflect.blocked_volatility,
            "blockedIdentityThreshold": result.reflect.blocked_identity_threshold
        },
        "removedIds": result.removed_ids
    })
}
