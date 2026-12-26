use aura::{belief::BeliefEngine, sdr::SDRInterpreter, Level, Record};
use serde_json::{json, Value};
use std::collections::HashMap;

const COMMIT: &str = "739081e6d9c5ed3b1411f97ac27ea663be36e29f";
const FIRST: &str = "The rating is positive 300 points.";

fn trace(name: &str, before: &str, after: &str) -> Value {
    let mut engine = BeliefEngine::new();
    let sdr = SDRInterpreter::default();
    let mut steps = vec![];
    let mut inputs = vec![];
    let mut previous = None;
    for i in 0..4 {
        let changed = i >= 2;
        let content = if changed { after } else { before };
        let source = if changed && name == "provenance" {
            "inferred"
        } else {
            "recorded"
        };
        let from = if changed && name == "interval" {
            90.0
        } else {
            50.0
        };
        let created = if changed && name == "created" {
            40.0
        } else {
            20.0
        };
        let records: HashMap<String, Record> = ["a", "b"]
            .into_iter()
            .map(|id| {
                let mut r = Record::new(content.to_string(), Level::Working);
                r.id = id.into();
                r.namespace = "ops".into();
                r.tags = vec!["topic".into()];
                r.semantic_type = "fact".into();
                r.created_at = created;
                r.last_activated = created;
                r.source_type = source.into();
                r.strength = 0.9;
                r.confidence = 0.8;
                r.valid_from = Some(from);
                assert!(r.is_valid_at(100.0));
                (id.into(), r)
            })
            .collect();
        let vectors = records
            .iter()
            .map(|(id, r)| (id.clone(), sdr.text_to_sdr(&r.content, false)))
            .collect();
        let report = engine.update_with_sdr(&records, &vectors);
        assert_eq!(report.total_beliefs, 1);
        let id = engine.belief_for_record("a").unwrap().id.clone();
        if i == 1 {
            assert!(engine.beliefs.get_mut(&id).unwrap().confirm_by_world())
        }
        let b = &engine.beliefs[&id];
        let winner = b.winner_id.clone().unwrap();
        inputs.push(
            json!({"content":content,"createdAt":created,"sourceType":source,"validFrom":from}),
        );
        steps.push(
            json!({"retained":previous.as_ref()==Some(&(id.clone(),winner.clone())),
            "stability":format!("{:08x}",b.stability.to_bits()),"revisions":report.revisions,
            "worldVerdict":format!("{:?}",b.world_verdict)}),
        );
        previous = Some((id, winner));
    }
    let mut result = json!({"name":name,"input":{"steps":inputs},"expected":{"steps":steps}});
    if name != "unchanged" {
        result["issue"] = json!("UP-105")
    }
    result
}
fn main() {
    let samples = [
        trace("sign", FIRST, "The rating is negative 300 points."),
        trace(
            "roles",
            "Alice supports Bob on this project.",
            "Bob supports Alice on this project.",
        ),
        trace("provenance", FIRST, FIRST),
        trace("interval", FIRST, FIRST),
        trace("created", FIRST, FIRST),
    ];
    println!(
        "{}",
        json!({"schemaVersion":1,"upstreamCommit":COMMIT,"sourceAnchor":"src/belief.rs:L1528-L1593",
        "cases":[trace("unchanged",FIRST,FIRST)],"observations":samples})
    );
}
