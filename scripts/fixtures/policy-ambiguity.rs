// Observe template and tie behavior through unmodified public engines.
use aura::{
    belief::{Belief, BeliefEngine, Hypothesis},
    causal::{CausalEngine, CausalEvidenceMode, TemporalEdgeBudgetMode},
    concept::ConceptEngine,
    policy::PolicyEngine,
    Level, Record,
};
use serde_json::{json, Value};
use std::collections::{BTreeSet, HashMap};

fn bind(b: &mut BeliefEngine, id: &str, rows: &[&Record]) {
    let mut item = Belief::new(id.into());
    item.id = id.into();
    let h = Hypothesis::from_records(id, rows);
    item.hypothesis_ids.push(h.id.clone());
    item.resolve(&[&h]);
    for r in rows {
        b.record_index.insert(r.id.clone(), h.id.clone());
    }
    b.hypotheses.insert(h.id.clone(), h);
    b.beliefs.insert(item.id.clone(), item);
}
fn hex(x: f32) -> String {
    format!("{:08x}", x.to_bits())
}

fn observe(kind: &str) -> Value {
    let mut rows = HashMap::new();
    let mut beliefs = BeliefEngine::default();
    let conflict = kind == "conflict";
    for id in ["c", "p0", "p1", "n0", "n1"] {
        let negative = id.starts_with('n');
        if negative && !conflict {
            continue;
        }
        let cause = id == "c";
        let mut row = Record::new(id.into(), Level::Domain);
        row.id = id.into();
        row.namespace = "one".into();
        row.semantic_type = "event".into();
        row.created_at = if cause {
            0.
        } else if negative {
            1600000.
        } else {
            800000.
        };
        row.confidence = 1.;
        row.strength = 0.5;
        row.source_type = if id == "p1" && kind == "trust" {
            "generated"
        } else {
            "recorded"
        }
        .into();
        row.tags = if cause && kind == "tags" {
            vec!["z".into(), "a".into()]
        } else {
            vec!["daily".into()]
        };
        if !cause {
            row.caused_by_id = Some("c".into());
            row.metadata.insert(
                "outcome".into(),
                if negative { "negative" } else { "positive" }.into(),
            );
        }
        rows.insert(id.to_string(), row);
    }
    if kind == "member" {
        let mut extra = rows["c"].clone();
        extra.id = "extra".into();
        extra.source_type = "generated".into();
        extra.created_at = 2400000.;
        rows.get_mut("c").unwrap().confidence = 0.25;
        rows.insert("extra".into(), extra);
        bind(&mut beliefs, "C", &[&rows["c"], &rows["extra"]]);
    } else {
        bind(&mut beliefs, "C", &[&rows["c"]]);
    }
    bind(&mut beliefs, "P", &[&rows["p0"], &rows["p1"]]);
    if conflict {
        bind(&mut beliefs, "N", &[&rows["n0"], &rows["n1"]]);
    }
    let mut engine = CausalEngine::new();
    engine.temporal_budget_mode = TemporalEdgeBudgetMode::NearbySuccessors;
    if conflict {
        engine.evidence_mode = CausalEvidenceMode::ExplicitTrusted;
    }
    engine.discover(&beliefs, &rows, &HashMap::new());
    let mut policies = PolicyEngine::new();
    let report = policies.discover(&engine, &ConceptEngine::new(), &beliefs, &rows);
    assert_eq!(report.hints_found, if conflict { 2 } else { 1 });
    let hints = policies.hints.values();
    if kind == "member" {
        let h = hints.into_iter().next().unwrap();
        let mut ids = h.supporting_record_ids.clone();
        ids.sort();
        return json!({"causeHex":hex(beliefs.beliefs["C"].confidence),"floor":h.evidence_source_floor,"confidenceHex":hex(h.confidence),"recordIds":ids,"action":h.action_kind});
    }
    if conflict {
        let scores: BTreeSet<_> = hints.clone().map(|h| hex(h.policy_strength)).collect();
        assert_eq!(scores.len(), 1);
        assert_eq!(report.suppressed_hints, 1);
        let winner = hints
            .into_iter()
            .find(|h| matches!(h.state, aura::policy::PolicyState::Stable))
            .unwrap();
        return json!({"strengthHex":hex(winner.policy_strength),"remaining":winner.action_kind});
    }
    let hint = hints.into_iter().next().unwrap();
    let pat = engine.patterns.values().next().unwrap();
    json!({"domain":hint.domain,"action":hint.action_kind,"text":hint.recommendation,"positive":pat.positive_effect_signals,"negative":pat.negative_effect_signals,"floor":hint.evidence_source_floor,"riskHex":hex(hint.risk_score)})
}
fn main() {
    let trace = std::env::args().any(|v| v == "trace");
    let observations = [
        ("trust", "UP-057"),
        ("tags", "UP-058"),
        ("conflict", "UP-059"),
        ("member", "UP-060"),
    ]
    .map(|(name, issue)| {
        let attempts = if name == "trust" || name == "member" {
            1
        } else {
            64
        };
        let mut outcomes = BTreeSet::new();
        for _ in 0..attempts {
            let out = observe(name);
            if trace {
                eprintln!("{name} {out}");
            }
            outcomes.insert(out.to_string());
        }
        let outcomes: Vec<Value> = outcomes
            .into_iter()
            .map(|v| serde_json::from_str(&v).unwrap())
            .collect();
        json!({"name":name,"issue":issue,"input":{"kind":name,"attempts":attempts},"expected":outcomes})
    });
    println!(
        "{}",
        json!({"schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f","sourceAnchor":"src/policy.rs:L501-L793","cases":observations})
    );
}
