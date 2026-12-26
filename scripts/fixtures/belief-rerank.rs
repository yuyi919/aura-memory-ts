// Run as an example in the unmodified archive of COMMIT. Only synthetic evidence
// is supplied here. Resolution and the entire ranking/report come from Aura.
use aura::{
    belief::{Belief, BeliefEngine, BeliefState, Hypothesis},
    recall::apply_belief_rerank,
    Level, Record,
};
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::HashSet;

const COMMIT: &str = "739081e6d9c5ed3b1411f97ac27ea663be36e29f";

#[derive(Clone, Copy, Serialize, PartialEq)]
#[serde(rename_all = "lowercase")]
enum Role {
    Winner,
    Loser,
    Singleton,
    Unresolved,
    None,
}
use Role::{Loser, None as Unowned, Singleton, Unresolved, Winner};

fn bits(value: f32) -> String {
    assert!(value.is_finite() && value >= 0.0);
    format!("{:08x}", value.to_bits())
}

fn record(id: &str, content: &str, confidence: f32) -> Record {
    Record {
        id: id.into(),
        confidence,
        ..Record::new(content.into(), Level::Working)
    }
}

// Each competitor belongs to the same claim as its hit, but is never ranked.
fn bind(engine: &mut BeliefEngine, hit: &Record, role: Role) {
    if role == Unowned {
        return;
    }
    let mut belief = Belief::new(format!("claim-{}", hit.id));
    belief.id = format!("belief-{}", hit.id);
    let mut hypotheses = vec![Hypothesis::from_records(&belief.id, &[hit])];
    if role != Singleton {
        let mut competitor = record(
            &format!("other-{}", hit.id),
            "Competing observation",
            if role == Winner { 0.2 } else { 0.9 },
        );
        competitor.namespace.clone_from(&hit.namespace);
        hypotheses.push(Hypothesis::from_records(&belief.id, &[&competitor]));
    }
    belief.resolve(&hypotheses.iter().collect::<Vec<_>>());
    for h in hypotheses {
        belief.hypothesis_ids.push(h.id.clone());
        assert!(engine
            .record_index
            .insert(h.prototype_record_ids[0].clone(), h.id.clone())
            .is_none());
        assert!(engine.hypotheses.insert(h.id.clone(), h).is_none());
    }
    engine
        .key_index
        .insert(belief.key.clone(), belief.id.clone());
    assert!(engine.beliefs.insert(belief.id.clone(), belief).is_none());

    let (b, h) = engine.resolution_for_record(&hit.id).unwrap();
    let (state, expected_winner) = match role {
        Winner => (BeliefState::Resolved, Some(&h.id)),
        Loser => (BeliefState::Resolved, Some(&b.hypothesis_ids[1])),
        Singleton => (BeliefState::Singleton, Some(&h.id)),
        Unresolved => (BeliefState::Unresolved, None),
        Unowned => unreachable!(),
    };
    assert_eq!(b.state, state);
    assert_eq!(b.winner_id.as_ref(), expected_winner);
}

type Hit = (Role, f32, Record);

fn rows(pairs: &[(Role, f32)]) -> Vec<Hit> {
    pairs
        .iter()
        .enumerate()
        .map(|(i, &(role, score))| {
            let r = record(
                &format!("r{i:02}"),
                &format!("Observation {i}"),
                if role == Loser { 0.2 } else { 0.9 },
            );
            (role, score, r)
        })
        .collect()
}

fn close_scores(n: usize, role: impl Fn(usize) -> Role) -> Vec<Hit> {
    rows(
        &(0..n)
            .map(|i| (role(i), 1.0 - i as f32 * 0.001))
            .collect::<Vec<_>>(),
    )
}

fn sample(name: &str, top_k: usize, hits: Vec<Hit>) -> Value {
    assert!((1..=100).contains(&top_k) && hits.len() <= 40);
    let mut engine = BeliefEngine::new();
    let mut ids = HashSet::new();
    let mut inputs = Vec::new();
    let mut matched = Vec::new();
    for (role, score, rec) in hits {
        assert!(!rec.id.is_empty() && !rec.content.is_empty() && ids.insert(rec.id.clone()));
        bind(&mut engine, &rec, role);
        inputs.push(json!({"role":role,"id":rec.id,"content":rec.content,"score":bits(score)}));
        matched.push((score, rec));
    }
    let r = apply_belief_rerank(&mut matched, &engine, top_k);
    let outputs: Vec<_> = matched
        .iter()
        .map(|(score, rec)| json!({"id":rec.id,"score":bits(*score)}))
        .collect();
    let mut result = json!({
        "name":name, "input":{"topK":top_k,"hits":inputs},
        "expected":{"hits":outputs, "report":{
            "wasApplied":r.was_applied, "skipReason":r.skip_reason,
            "recordsMoved":r.records_moved, "maxUpShift":r.max_up_shift,
            "maxDownShift":r.max_down_shift, "averageMultiplier":bits(r.avg_belief_multiplier),
            "coverage":bits(r.belief_coverage), "topKOverlap":bits(r.top_k_overlap)
        }}
    });
    if r.max_up_shift > 2 || r.max_down_shift > 2 {
        result["issue"] = json!("UP-135");
    }
    result
}

fn main() {
    let mut cases = Vec::new();
    for n in 0..=4 {
        cases.push(sample(
            &format!("minimum-results-{n}"),
            1,
            close_scores(n, |_| Winner),
        ));
    }
    for k in [20, 21, 100] {
        cases.push(sample(
            &format!("top-k-{k}"),
            k,
            close_scores(4, |_| Singleton),
        ));
    }
    cases.push(sample(
        "too-few-before-top-k",
        21,
        close_scores(3, |_| Unowned),
    ));
    cases.push(sample(
        "top-k-before-coverage",
        21,
        close_scores(4, |_| Unowned),
    ));
    cases.push(sample(
        "no-coverage-retains-unsorted-order",
        3,
        rows(&[
            (Unowned, 0.2),
            (Unowned, 0.5),
            (Unowned, 0.1),
            (Unowned, 0.4),
        ]),
    ));

    for (role, label) in [
        (Winner, "winner"),
        (Loser, "loser"),
        (Singleton, "singleton"),
        (Unresolved, "unresolved"),
    ] {
        cases.push(sample(
            &format!("one-{label}"),
            2,
            close_scores(5, |i| if i == 2 { role } else { Unowned }),
        ));
        cases.push(sample(
            &format!("all-{label}"),
            4,
            close_scores(7, |_| role),
        ));
    }
    cases.push(sample(
        "five-roles-separated",
        3,
        rows(&[
            (Winner, 1.0),
            (Loser, 0.8),
            (Singleton, 0.6),
            (Unresolved, 0.4),
            (Unowned, 0.2),
        ]),
    ));
    cases.push(sample(
        "coverage-one-third",
        4,
        rows(&[
            (Unowned, 0.9),
            (Loser, 0.8),
            (Unowned, 0.7),
            (Unowned, 0.6),
            (Winner, 0.59),
            (Unowned, 0.4),
        ]),
    ));
    cases.push(sample(
        "unsorted-partial-coverage",
        1,
        rows(&[
            (Unowned, 0.5),
            (Singleton, 0.9),
            (Loser, 0.7),
            (Unowned, 0.1),
        ]),
    ));
    for k in [1, 2, 3, 4, 5] {
        cases.push(sample(
            &format!("swap-two-pairs-k-{k}"),
            k,
            close_scores(4, |i| if i < 2 { Loser } else { Winner }),
        ));
    }
    for n in [4, 5, 8] {
        cases.push(sample(
            &format!("repair-last-winner-{n}"),
            3,
            close_scores(n, |i| if i == n - 1 { Winner } else { Unowned }),
        ));
        cases.push(sample(
            &format!("repair-first-loser-{n}"),
            3,
            close_scores(n, |i| if i == 0 { Loser } else { Unowned }),
        ));
    }

    // U+E000 sorts before U+10000 in UTF-8 and after it in UTF-16.
    let mut same = rows(&[(Singleton, 0.8); 4]);
    for ((_, _, r), id) in same.iter_mut().zip(["中", "a", "𐀀", "\u{e000}"]) {
        r.id = id.into();
        r.content = "Identical evidence".into();
    }
    cases.push(sample("tie-by-utf8-id", 3, same));
    let mut tied = rows(&[(Winner, 1.0), (Unowned, 0.5), (Unowned, 0.5), (Loser, 0.2)]);
    tied[1].2.content = "星图".into();
    tied[2].2.content = "Telescope".into();
    cases.push(sample("tie-by-content-key", 2, tied));
    cases.push(sample(
        "tie-after-scaling",
        1,
        rows(&[
            (Loser, 1.05),
            (Winner, 0.95),
            (Unowned, 0.4),
            (Unresolved, 0.2),
        ]),
    ));
    cases.push(sample(
        "zero-scores",
        2,
        rows(&[
            (Winner, 0.0),
            (Loser, 0.0),
            (Unresolved, 0.0),
            (Singleton, 0.0),
        ]),
    ));
    // At 0.30 the lower clamp bound is one binary32 step above the product.
    cases.push(sample(
        "lower-clamp-rounding",
        2,
        rows(&[(Loser, 0.91), (Loser, 0.55), (Loser, 0.30), (Loser, 0.03)]),
    ));
    cases.push(sample(
        "decimal-products",
        3,
        rows(&[
            (Singleton, 0.91),
            (Winner, 0.73),
            (Unresolved, 0.39),
            (Loser, 0.13),
        ]),
    ));
    cases.push(sample(
        "normal-and-subnormal",
        3,
        rows(&[
            (Loser, f32::MIN_POSITIVE),
            (Winner, f32::from_bits(0x007fffff)),
            (Singleton, f32::from_bits(31)),
            (Unresolved, f32::from_bits(1)),
        ]),
    ));
    cases.push(sample(
        "subnormal-half-steps",
        1,
        rows(&[
            (Winner, f32::from_bits(30)),
            (Loser, f32::from_bits(30)),
            (Winner, f32::from_bits(10)),
            (Loser, f32::from_bits(10)),
        ]),
    ));
    cases.push(sample(
        "large-finite-products",
        3,
        rows(&[
            (Loser, f32::MAX / 2.0),
            (Winner, 1e30),
            (Singleton, 1e20),
            (Unresolved, 1e10),
        ]),
    ));
    cases.push(sample(
        "forty-hits-boundary-crossing",
        20,
        close_scores(40, |i| if i == 20 { Winner } else { Unowned }),
    ));

    let diagnostics: Vec<_> = [6, 7, 8, 10, 20, 40]
        .into_iter()
        .map(|n| {
            sample(
                &format!("two-blocks-{n}"),
                n / 2,
                close_scores(n, |i| if i < n / 2 { Loser } else { Winner }),
            )
        })
        .collect();
    for case in &cases {
        assert!(
            case.get("issue").is_none(),
            "unexpected shift in {}",
            case["name"]
        );
    }
    for case in &diagnostics {
        assert_eq!(
            case["issue"], "UP-135",
            "missing overflow in {}",
            case["name"]
        );
    }
    println!(
        "{}",
        serde_json::to_string_pretty(&json!({
            "schemaVersion":1, "upstreamCommit":COMMIT, "sourceAnchor":"src/recall.rs:L1958-L2113",
            "cases":cases, "diagnostics":diagnostics
        }))
        .unwrap()
    );
}
