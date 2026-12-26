// End-to-end observations via the pinned public CausalEngine. No private instrumentation.
use aura::{
    belief::BeliefEngine,
    causal::{CausalEngine, TemporalEdgeBudgetMode},
    Level, Record,
};
use serde_json::{json, Value};
use std::collections::HashMap;

fn record(id: &str, time: f64) -> Record {
    let mut row = Record::new(id.into(), Level::Domain);
    row.id = id.into();
    row.created_at = time;
    row.namespace = "one".into();
    row
}

fn observed(records: HashMap<String, Record>, mode: TemporalEdgeBudgetMode) -> Value {
    let mut engine = CausalEngine::new();
    engine.temporal_budget_mode = mode;
    let report = engine.discover(&BeliefEngine::default(), &records, &HashMap::new());
    json!({"total":report.edges_found,"explicitCount":report.explicit_edges_found,
      "temporalCount":report.temporal_edges_found,
      "omittedTemporalEdges":report.temporal_edges_capped,
      "namespacesAtCap":report.temporal_namespaces_hit_cap,
      "pairsConsidered":report.temporal_pairs_considered,
      "pairsSkippedByBudget":report.temporal_pairs_skipped_by_budget,
      "patterns":report.candidates_found})
}

fn budget(count: usize, explicit: usize, mode: TemporalEdgeBudgetMode) -> Value {
    let mut records = HashMap::new();
    let mut added = 0;
    for i in 0..count {
        let mut row = record(&format!("r{i}"), i as f64);
        for j in i + 1..count {
            if added == explicit {
                break;
            }
            row.connection_types
                .insert(format!("r{j}"), "causal".into());
            added += 1;
        }
        records.insert(row.id.clone(), row);
    }
    assert_eq!(added, explicit);
    json!({"issue":"UP-045","name":format!("{mode:?}-{count}-{explicit}"),"input":{"count":count,"explicit":explicit,"mode":mode},
        "expected":observed(records,mode)})
}

fn delimiter() -> Value {
    let mut records = HashMap::new();
    let pairs = [("a→b", "c"), ("a", "b→c")];
    for (c, e) in pairs {
        let mut effect = record(e, 1.0);
        effect.caused_by_id = Some(c.into());
        records.insert(c.into(), record(c, 1.0));
        records.insert(e.into(), effect);
    }
    json!({"issue":"UP-046","name":"arrow-in-id","input":{"pairs":pairs,"at":1},
      "expected":observed(records,TemporalEdgeBudgetMode::NearbySuccessors)})
}

fn directions(effect_time: f64, parent: bool, typed: bool) -> Value {
    let mut a = record("a", 1.);
    let mut b = record("b", effect_time);
    if parent {
        b.caused_by_id = Some("a".into());
    }
    if typed {
        a.connection_types.insert("b".into(), "causal".into());
        b.connection_types.insert("a".into(), "causal".into());
    }
    let records = HashMap::from([(a.id.clone(), a), (b.id.clone(), b)]);
    json!({"issue":"UP-047","name":format!("effect-{effect_time}-parent-{parent}-typed-{typed}"),
      "input":{"causeTime":1,"effectTime":effect_time,"parent":parent,"typed":typed},
      "expected":observed(records,TemporalEdgeBudgetMode::NearbySuccessors)})
}

fn main() {
    use TemporalEdgeBudgetMode::{ExhaustiveCapped, NearbySuccessors};
    let cases = [
        budget(101, 0, ExhaustiveCapped),
        budget(101, 1, ExhaustiveCapped),
        budget(101, 5050, NearbySuccessors),
        budget(321, 0, NearbySuccessors),
        budget(322, 0, NearbySuccessors),
        budget(322, 22, NearbySuccessors),
        delimiter(),
        directions(1., false, true),
        directions(1., true, true),
        directions(0., true, true),
        directions(0., true, false),
    ];
    let fixture = json!({"schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
      "sourceAnchor":"src/causal.rs:L794-L962","cases":cases});
    println!("{}", serde_json::to_string_pretty(&fixture).unwrap());
}
