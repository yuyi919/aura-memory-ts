// Raw public observations from aura-memory@739081e6. No product expectations.
use aura::{
    belief::{Belief, BeliefEngine, Hypothesis},
    causal::{CausalEngine, CausalReport, TemporalEdgeBudgetMode},
    Level, Record,
};
use serde_json::{json, Value};
use std::collections::{BTreeSet, HashMap};

type Corpus = HashMap<String, Record>;

fn corpus(ns: &str, pairs: usize) -> Corpus {
    let mut rows = HashMap::new();
    for i in 0..10 {
        let (id, time, parent) = if i < 2 * pairs {
            let n = i / 2;
            if i % 2 == 0 {
                (format!("c{n}"), 0., None)
            } else {
                (format!("e{n}"), 800000., Some(format!("c{n}")))
            }
        } else {
            (format!("blank{}", i - 2 * pairs), 1600000., None)
        };
        let mut r = Record::new(id.clone(), Level::Domain);
        r.id = id.clone();
        r.namespace = ns.into();
        r.created_at = time;
        r.strength = 0.5;
        r.caused_by_id = parent;
        r.tags = vec!["same".into()];
        r.metadata.insert("outcome".into(), "positive".into());
        rows.insert(id, r);
    }
    rows
}

fn bind(b: &mut BeliefEngine, rows: &Corpus, id: &str, parts: &[&[&str]]) {
    let mut belief = Belief::new(id.into());
    belief.id = id.into();
    let mut hyps = vec![];
    for part in parts {
        let mut h =
            Hypothesis::from_records(id, &part.iter().map(|&r| &rows[r]).collect::<Vec<_>>());
        h.score = if hyps.is_empty() { 1.0 } else { 0.1 };
        for &rid in *part {
            b.record_index.insert(rid.into(), h.id.clone());
        }
        belief.hypothesis_ids.push(h.id.clone());
        hyps.push(h);
    }
    belief.resolve(&hyps.iter().collect::<Vec<_>>());
    for h in hyps {
        b.hypotheses.insert(h.id.clone(), h);
    }
    b.beliefs.insert(id.into(), belief);
}

fn bindings(rows: &Corpus, split: &str) -> BeliefEngine {
    let mut b = BeliefEngine::default();
    for (id, left, right) in [("C", "c0", "c1"), ("E", "e0", "e1")] {
        if split == id {
            bind(&mut b, rows, id, &[&[left], &[right]])
        } else {
            bind(&mut b, rows, id, &[&[left, right]])
        }
    }
    b
}

fn discover(e: &mut CausalEngine, b: &BeliefEngine, r: &Corpus) -> CausalReport {
    e.temporal_budget_mode = TemporalEdgeBudgetMode::NearbySuccessors;
    e.discover(b, r, &HashMap::new())
}

fn summary(e: &mut CausalEngine, b: &BeliefEngine, r: &Corpus) -> Value {
    let report = discover(e, b, r);
    let keys = e.patterns.values().map(|p| &p.key).collect::<BTreeSet<_>>();
    json!({"edges":report.edges_found,"candidates":report.candidates_found,
 "stable":report.stable_count,"skipped":report.skipped,"kept":e.patterns.len(),"keys":keys,
 "positive":e.patterns.values().map(|p|p.positive_effect_signals).sum::<usize>(),
 "negative":e.patterns.values().map(|p|p.negative_effect_signals).sum::<usize>()})
}
fn fresh(b: &BeliefEngine, r: &Corpus) -> Value {
    summary(&mut CausalEngine::new(), b, r)
}

fn main() {
    let r = corpus("one", 2);
    let mut cases = vec![];
    for split in ["C", "E"] {
        let b = bindings(&r, split);
        let winner = &b.hypotheses[b.beliefs[split].winner_id.as_ref().unwrap()];
        let mut result = fresh(&b, &r);
        result["winningRecords"] = json!(winner.prototype_record_ids);
        cases.push(json!({"issue":"UP-049","name":format!("opposed-{split}"),
       "input":{"pairs":2,"split":split},"expected":result}));
    }
    let mut b = BeliefEngine::default();
    let arrows = [("A", "c0"), ("A→B", "c1"), ("B→C", "e0"), ("C", "e1")];
    for (id, rid) in arrows {
        bind(&mut b, &r, id, &[&[rid]]);
    }
    cases.push(json!({"issue":"UP-050","name":"arrow","input":{"pairs":2,"bindings":arrows},"expected":fresh(&b,&r)}));
    let mut b = BeliefEngine::default();
    bind(&mut b, &r, "orphan:c0", &[&["e0"]]);
    cases.push(json!({"issue":"UP-050","name":"reserved","input":{"pairs":2,"bindings":[["orphan:c0","e0"]]},"expected":fresh(&b,&r)}));
    for (ns, cause) in [("one:A", "B"), ("one", "A:B")] {
        let rows = corpus(ns, 1);
        let mut b = BeliefEngine::default();
        bind(&mut b, &rows, cause, &[&["c0"]]);
        bind(&mut b, &rows, "C", &[&["e0"]]);
        cases.push(json!({"issue":"UP-050","name":format!("namespace-{ns}"),"input":{"pairs":1,"namespace":ns,"bindings":[[cause,"c0"],["C","e0"]]},"expected":fresh(&b,&rows)}));
    }
    for change in ["outcome", "groups", "strength"] {
        let mut rows = corpus("one", 2);
        let mut b = bindings(&rows, "");
        let mut engine = CausalEngine::new();
        let before = summary(&mut engine, &b, &rows);
        match change {
            "outcome" => {
                for id in ["e0", "e1"] {
                    rows.get_mut(id)
                        .unwrap()
                        .metadata
                        .insert("outcome".into(), "negative".into());
                }
            }
            "groups" => b = BeliefEngine::default(),
            _ => rows.get_mut("e0").unwrap().strength = 0.0,
        }
        let cached = summary(&mut engine, &b, &rows);
        cases.push(json!({"issue":"UP-051","name":change,"input":{"pairs":2,"change":change},"expected":{"before":before,"cached":cached,"fresh":fresh(&b,&rows)}}));
    }
    let rows = corpus("one", 5);
    let b = bindings(&rows, "");
    let averages: BTreeSet<_> = (0..256)
        .map(|_| {
            let report = discover(&mut CausalEngine::new(), &b, &rows);
            assert_eq!(report.candidates_found, 4);
            format!("{:08x}", report.avg_causal_strength.to_bits())
        })
        .collect();
    cases.push(json!({"issue":"UP-052","name":"unordered-mean","input":{"pairs":5,"trials":256},"expected":{"averages":averages}}));
    println!(
        "{}",
        json!({"schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f","sourceAnchor":"src/causal.rs:L607-L787","cases":cases})
    );
}
