use aura::{
    belief::{BeliefEngine, BeliefState, SdrLookup, WorldVerdict},
    concept::{surface_concepts, ConceptEngine},
    sdr::SDRInterpreter,
    Level, Record,
};
use serde_json::json;
use std::collections::HashMap;

fn collision() -> serde_json::Value {
    let mut engine = BeliefEngine::new();
    let mut records = HashMap::new();
    let mut bits = SdrLookup::new();
    let sdr = SDRInterpreter::default();
    for side in ["east", "west"] {
        for i in 0..5 {
            for j in 0..2 {
                let mut r = Record::new(
                    "Orchard gates open at nine every Monday".into(),
                    Level::Domain,
                );
                r.id = format!("{side}-{i}-{j}");
                r.namespace = "lab".into();
                r.semantic_type = "fact".into();
                r.tags = vec![format!("{side}-{i}"), format!("{side}-{}", i + 1)];
                r.confidence = 1.0;
                r.support_mass = 2;
                bits.insert(r.id.clone(), sdr.text_to_sdr(&r.content, false));
                records.insert(r.id.clone(), r);
            }
        }
    }
    for _ in 0..6 {
        engine.update_with_sdr(&records, &bits);
    }
    let mut concepts = ConceptEngine::new();
    let report = concepts.discover(&engine, &records, &bits);
    let rows:Vec<_>=concepts.concepts.values().map(|c| json!({"id":c.id,"key":c.key,"state":c.state,"sourceCount":c.record_ids.len(),"tags":c.tags,"first":c.record_ids.first()})).collect();
    json!({"seeds":report.seeds_found,"clusters":report.clusters_with_multiple_beliefs,"stable":report.stable_count,"candidates":report.candidates_found,"retained":rows})
}
fn main() {
    if std::env::args().nth(1).as_deref() == Some("--collision") {
        println!("{}", collision());
        return;
    }
    let sdr = SDRInterpreter::default();
    let mut records = HashMap::new();
    let mut bits = SdrLookup::new();
    let mut rows = vec![];
    for (i, term) in ["north", "south"].into_iter().enumerate() {
        for (j, day) in ["Monday", "Tuesday"].into_iter().enumerate() {
            let mut r = Record::new(
                format!("The {term} orchard gate opens every {day} at nine o'clock"),
                Level::Domain,
            );
            r.id = format!("r{i}{j}");
            r.namespace = "lab".into();
            r.semantic_type = "fact".into();
            r.tags = vec!["orchard".into(), term.into()];
            r.confidence = 1.0;
            r.support_mass = 2;
            rows.push(json!({"namespace":r.namespace,"id":r.id,"content":r.content,"tags":r.tags}));
            bits.insert(r.id.clone(), sdr.text_to_sdr(&r.content, false));
            records.insert(r.id.clone(), r);
        }
    }
    let mut engine = BeliefEngine::new();
    for _ in 0..6 {
        engine.update_with_sdr(&records, &bits);
    }
    assert_eq!(engine.beliefs.len(), 2);
    let mut cases = Vec::new();
    for (stage, name) in ["unchecked", "confirmed", "north-refuted", "both-refuted"]
        .into_iter()
        .enumerate()
    {
        for belief in engine.beliefs.values_mut() {
            if stage == 1 {
                assert!(belief.confirm_by_world());
            }
            if (stage == 2 && belief.key.contains("north"))
                || (stage == 3 && belief.key.contains("south"))
            {
                assert!(belief.refute_by_world());
            }
        }
        let mut concepts = ConceptEngine::new();
        let report = concepts.discover(&engine, &records, &bits);
        let surfaced = surface_concepts(&concepts, None);
        // Source IDs are assigned at runtime. Only use their stable keys in the portable input.
        let mut sorted: Vec<_> = engine.beliefs.values().collect();
        sorted.sort_by_key(|b| &b.key);
        let mut inputs = Vec::new();
        for b in sorted {
            assert!(matches!(b.state, BeliefState::Singleton));
            assert_eq!(b.hypothesis_ids.len(), 1);
            let mut ids = engine.hypotheses[&b.hypothesis_ids[0]]
                .prototype_record_ids
                .clone();
            ids.sort();
            let tags: Vec<_> = b.key.split(':').nth(1).unwrap().split(',').collect();
            inputs.push(json!({
                "namespace":"lab","beliefId":b.key,"semanticType":"fact","tags":tags,
                "worldVerdict":b.world_verdict,"state":"singleton","recordIds":ids,
                "stability":f64::from(b.stability),"confidence":f64::from(b.confidence),
                "supportMass":f64::from(b.support_mass)
            }));
        }
        let list:Vec<_>=surfaced.into_iter().map(|c|{
            let refuted=c.belief_ids.iter().filter(|id|engine.beliefs[*id].world_verdict==WorldVerdict::Refuted).count();
            json!({"id":c.id,"key":c.key,"state":c.state,"score":f64::from(c.abstraction_score),"recordIds":c.record_ids,"refutedSources":refuted})
        }).collect();
        cases.push(json!({"name":name,"issue":"UP-026",
          "input":{"namespace":"lab","at":100,"records":rows,"beliefs":inputs},
          "expected":{"seedsFound":report.seeds_found,"stableCount":report.stable_count,"surfaced":list}
        }));
    }
    println!(
        "{}",
        serde_json::to_string_pretty(&json!({"schemaVersion":1,
      "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
      "sourceAnchor":"src/concept.rs:L759-L776","cases":cases}))
        .unwrap()
    );
}
