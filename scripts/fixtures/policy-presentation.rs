// Observe unmodified public engines from memory rows through the bounded advisory view.
use aura::{
    belief::{Belief, BeliefEngine, Hypothesis},
    causal::{CausalEngine, TemporalEdgeBudgetMode},
    concept::ConceptEngine,
    policy::{surface_policy_hints_filtered, PolicyEngine},
    Level, Record,
};
use serde_json::{json, Value};
use std::collections::HashMap;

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

fn run(name: &str, count: usize, limit: Option<usize>, layout: &str) -> Value {
    let mut rows = HashMap::new();
    let mut b = BeliefEngine::default();
    for i in 0..count {
        let domain = match layout {
            "single" | "identical" => "deploy".to_string(),
            "long" => format!("{}{}", "🔧".repeat(220), i),
            "full" if i < 4 => "part' in domain [d".to_string(),
            "full" => "d".to_string(),
            "distinct" => format!("d{i:02}"),
            _ => format!("d{}", i / 4),
        };
        let text = if layout == "full" && i == 4 {
            "inspect 03' in domain [part".to_string()
        } else if matches!(layout, "long" | "identical") {
            "inspect".into()
        } else {
            format!("inspect {i:02}")
        };
        let cause = format!("c{i:02}");
        let effects = [format!("e{i:02}-0"), format!("e{i:02}-1")];
        for id in [&cause, &effects[0], &effects[1]] {
            let is_effect = id != &cause;
            let mut r = Record::new(
                if is_effect {
                    "observed".into()
                } else {
                    text.clone()
                },
                Level::Domain,
            );
            r.id = id.clone();
            r.namespace = "one".into();
            r.semantic_type = "event".into();
            r.created_at = if is_effect { 800000. } else { 0. };
            r.confidence = 1.;
            r.strength = 0.5;
            r.tags = vec![if is_effect {
                "outcome".to_owned()
            } else {
                domain.clone()
            }];
            r.source_type = if !is_effect && layout == "long" {
                "generated"
            } else {
                "recorded"
            }
            .into();
            if is_effect {
                r.caused_by_id = Some(cause.clone());
                r.metadata.insert(
                    "outcome".into(),
                    if layout == "long" {
                        "negative"
                    } else {
                        "positive"
                    }
                    .into(),
                );
            }
            rows.insert(id.clone(), r);
        }
        bind(&mut b, &format!("C{i:02}"), &[&rows[&cause]]);
        bind(
            &mut b,
            &format!("E{i:02}"),
            &[&rows[&effects[0]], &rows[&effects[1]]],
        );
    }
    let mut c = CausalEngine::new();
    c.temporal_budget_mode = TemporalEdgeBudgetMode::NearbySuccessors;
    c.discover(&b, &rows, &HashMap::new());
    let mut p = PolicyEngine::new();
    let report = p.discover(&c, &ConceptEngine::new(), &b, &rows);
    assert_eq!(report.hints_found, count);
    let unique: std::collections::HashSet<_> =
        p.hints.values().map(|h| &h.recommendation).collect();
    let surfaced = surface_policy_hints_filtered(&p, limit, Some("one"));
    let shown:Vec<_>=surfaced.iter().map(|h| {
        let mut records=h.supporting_record_ids.clone();records.sort();
        json!({"id":h.id,"domain":h.domain,"recommendation":h.recommendation,"actionKind":h.action_kind,
          "state":h.state,"floor":h.evidence_source_floor,"untrusted":h.untrusted_evidence,
          "supporting":records,"causal":h.trigger_causal_ids,"beliefs":h.trigger_belief_ids,
          "confidenceHex":hex(h.confidence),"riskHex":hex(h.risk_score),"policyHex":hex(h.policy_strength)})
    }).collect();
    json!({"name":name,"input":{"layout":layout,"count":count,"limit":limit},"expected":{"unique":unique.len(),"hints":shown}})
}
fn main() {
    let cases = [
        run("no-rows", 0, None, "single"),
        run("no-budget", 1, Some(0), "single"),
        run("one", 1, None, "single"),
        run("duplicate", 6, None, "identical"),
        run("domain-ceiling", 6, None, "single"),
        run("first-two", 6, Some(2), "single"),
        run("total-ceiling", 12, None, "distinct"),
        run("two-ceilings", 16, Some(99), "batches"),
        run("stop-in-next-domain", 12, Some(5), "batches"),
    ];
    let mut ambiguous = run("long-domains", 2, None, "long");
    ambiguous["issue"] = json!("UP-062");
    let mut after_cap = run("over-cap-text", 5, None, "full");
    after_cap["issue"] = json!("UP-063");
    println!(
        "{}",
        json!({"schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f","sourceAnchor":"src/policy.rs:L953-L1072","cases":cases,"observations":[ambiguous,after_cap]})
    );
}
