use aura::{
    belief::BeliefEngine,
    clocks,
    concept::{ConceptEngine, ConceptState},
    sdr::SDRInterpreter,
    Level, Record,
};
use serde_json::{json, Value};
use std::collections::HashMap;

const SKY: &str = "Astronomers observed a bright comet moving through northern skies.";
const TAX: &str = "Accountants submitted quarterly invoices for regional employee benefits.";
const APPEND: &str =
    " renewable banking tariffs mobility electricity provider inspections approved";
fn hex(n: f32) -> String {
    format!("{:08x}", n.to_bits())
}

fn issue(code: &str, changed: bool) -> Value {
    let mut engine = BeliefEngine::new();
    let sdr = SDRInterpreter::default();
    let mut concepts = ConceptEngine::new();
    let mut records: HashMap<String, Record> = HashMap::new();
    let mut inputs = vec![];
    let mut contradictions = vec![];
    for (id, tag, p) in [
        ("a", "stars", "b"),
        ("b", "stars", "a"),
        ("c", "taxes", "d"),
        ("d", "taxes", "c"),
    ] {
        let winner = id < p;
        let text = if code == "UP-106" && tag == "taxes" {
            TAX
        } else {
            SKY
        };
        let body = if code == "UP-106" && changed && !winner {
            format!("{text}{APPEND}")
        } else {
            text.to_string()
        };
        let mut row = Record::new(body, Level::Working);
        row.id = id.into();
        row.namespace = "ops".into();
        row.tags = vec!["common".into(), tag.into()];
        row.semantic_type = "fact".into();
        row.strength = 0.75;
        row.created_at = 90.;
        row.last_activated = 90.;
        row.confidence = if code == "UP-108" {
            0.9
        } else if winner {
            0.99
        } else {
            0.01
        };
        row.support_mass = if code == "UP-107" {
            u32::from(!winner && changed)
        } else if winner {
            4
        } else {
            0
        };
        if code == "UP-108" {
            if changed && tag == "stars" {
                row.tags.push("consequence-refute".into());
            }
        } else if winner {
            row.connection_types.insert(p.into(), "contradicts".into());
            contradictions.push(json!({"left":id,"right":p}));
        }
        inputs.push(json!({"id":id,"content":row.content,"tags":row.tags,"confidence":hex(row.confidence),"supportMass":row.support_mass}));
        records.insert(id.into(), row);
    }
    let vectors = records
        .iter()
        .map(|(id, r)| (id.clone(), sdr.text_to_sdr(&r.content, false)))
        .collect();
    clocks::set(100000);
    for _ in 0..2 {
        engine.update_with_sdr(&records, &vectors);
        concepts.discover(&engine, &records, &vectors);
    }
    let mut winners = vec![];
    for b in engine.beliefs.values() {
        let mut ids = engine.hypotheses[b.winner_id.as_ref().unwrap()]
            .prototype_record_ids
            .clone();
        ids.sort();
        winners.push(ids);
    }
    winners.sort();
    assert_eq!(winners.len(), 2);
    let items:Vec<_>=concepts.concepts.values().map(|c|{
  let mut ids=c.record_ids.clone();ids.sort();
  let state=match c.state{ConceptState::Stable=>"stable",ConceptState::Candidate=>"candidate",ConceptState::Rejected=>"rejected"};
  json!({"state":state,"recordIds":ids,"supportMass":hex(c.support_mass),"score":hex(c.abstraction_score),"shellTerms":c.shell_terms})
 }).collect();
    assert!(items.len() <= 1);
    json!({"issue":code,"name":if changed{"modified"}else{"control"},"input":{"records":inputs,"contradictions":contradictions},"expected":{"winners":winners,"candidates":items}})
}

fn main() {
    let mut cases = vec![];
    for code in ["UP-106", "UP-107", "UP-108"] {
        for changed in [false, true] {
            let row = issue(code, changed);
            for _ in 1..16 {
                assert_eq!(row, issue(code, changed));
            }
            cases.push(row)
        }
    }
    println!(
        "{}",
        json!({"schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f","sourceAnchor":"src/concept.rs:L573-L672","cases":cases})
    );
}
