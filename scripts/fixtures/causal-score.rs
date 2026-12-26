// Run the private scorer extracted verbatim from the pinned commit per README.
#![allow(dead_code)]
include!("causal-metrics.rs");

use aura::belief::{Belief, BeliefEngine, BeliefState, Hypothesis};
use aura::causal::{CausalEngine, CausalState};
use aura::Level;
use serde_json::{json, Value};
use std::collections::BTreeSet;
use CausalEvidenceMode::{ExplicitTrusted, StrictRepeatedWindows, TemporalClusterRecovery};

fn hex(value: f32) -> String {
    format!("{:08x}", value.to_bits())
}

fn record(id: &str, time: f64) -> Record {
    let mut r = Record::new("OK".into(), Level::Domain);
    r.id = id.into();
    r.namespace = "one".into();
    r.created_at = time;
    r.strength = 0.5;
    r.semantic_type = "event".into();
    r
}

fn describe(r: &Record) -> Value {
    let mut input = json!({
        "namespace": r.namespace, "id": r.id, "createdAt": r.created_at,
        "strengthHex": hex(r.strength), "content": r.content, "tags": r.tags,
        "semanticType": r.semantic_type
    });
    if let Some(value) = r.metadata.get(outcome::META_OUTCOME) {
        input["metadataOutcome"] = json!(value);
    }
    input
}

fn metrics(p: &CausalPattern) -> Value {
    json!({
        "normalizedLiftHex": hex(p.transition_lift),
        "temporalConsistencyHex": hex(p.temporal_consistency),
        "outcomeStabilityHex": hex(p.outcome_stability),
        "strengthHex": hex(p.causal_strength),
        "effectSignatures": p.effect_record_signature_variants,
        "signals": {"positive": p.positive_effect_signals, "negative": p.negative_effect_signals}
    })
}

struct Sample {
    records: Vec<Record>,
    // (cause index, effect index, explicit)
    edges: Vec<(usize, usize, bool)>,
}

fn one_cause(strengths: &[f32]) -> Sample {
    let mut records = vec![record("c", 1.0)];
    let mut edges = vec![];
    for (i, &value) in strengths.iter().enumerate() {
        let mut effect = record(&format!("e{i:02}"), 2.0);
        effect.strength = value;
        effect.tags.push("flag".into());
        records.push(effect);
        edges.push((0, i + 1, true));
    }
    Sample { records, edges }
}

impl Sample {
    fn case(&self, name: &str, mode: CausalEvidenceMode) -> Value {
        self.score(name, mode, None)
    }

    fn score(&self, name: &str, mode: CausalEvidenceMode, issue: Option<&str>) -> Value {
        let mut map = HashMap::new();
        for r in &self.records {
            assert_eq!(r.namespace, "one");
            assert!(r.created_at.is_finite() && r.created_at >= 0.0);
            assert!((0.0..=1.0).contains(&r.strength));
            assert!(map.insert(r.id.clone(), r.clone()).is_none());
        }
        let mut causes = BTreeSet::new();
        let mut effects = BTreeSet::new();
        let mut seen = HashSet::new();
        let mut temporal_times = HashSet::new();
        let mut explicit_count = 0;
        let mut edges = vec![];
        for &(i, j, explicit) in &self.edges {
            assert!(seen.insert((i, j)));
            let c = &self.records[i];
            let e = &self.records[j];
            causes.insert(c.id.clone());
            effects.insert(e.id.clone());
            if explicit {
                explicit_count += 1;
            } else {
                let gap = e.created_at - c.created_at;
                assert!(gap > 0.0 && gap <= 604800.0);
                temporal_times.insert(e.created_at.to_bits());
            }
            edges.push(json!({"causeId":c.id, "effectId":e.id, "explicit":explicit}));
        }
        assert!(!edges.is_empty() && causes.is_disjoint(&effects));
        // Every temporal edge within a sample ends at the same instant.
        assert!(temporal_times.len() <= 1);
        let mut p = make_pattern_for_scoring(edges.len(), explicit_count, temporal_times.len());
        p.namespace = "one".into();
        p.cause_record_ids = causes.into_iter().collect();
        p.effect_record_ids = effects.into_iter().collect();
        Scorer {
            evidence_mode: mode,
        }
        .score_pattern(&mut p, &map);
        let mut row = json!({
            "name": name, "mode": mode,
            "input": {
                "namespace": p.namespace, "records": self.records.iter().map(describe).collect::<Vec<_>>(),
                "edges": edges, "competingSupport": 0, "competingOutcomes": 0
            },
            "expected": metrics(&p)
        });
        if let Some(issue) = issue {
            row["issue"] = json!(issue);
            row["observedState"] = json!(self.discover(mode, &p, map));
        }
        row
    }

    // All observations have exactly one explicit cause per effect. No extra
    // temporal edge may be discovered, even between two unrelated pairs.
    fn discover(
        &self,
        mode: CausalEvidenceMode,
        p: &CausalPattern,
        mut map: HashMap<String, Record>,
    ) -> CausalState {
        for &(i, j, explicit) in &self.edges {
            assert!(explicit);
            let r = map.get_mut(&self.records[j].id).unwrap();
            assert!(r.caused_by_id.replace(self.records[i].id.clone()).is_none());
        }
        let mut beliefs = BeliefEngine::default();
        for (id, ids) in [
            ("causes", &p.cause_record_ids),
            ("effects", &p.effect_record_ids),
        ] {
            let rows = ids.iter().map(|k| &map[k]).collect::<Vec<_>>();
            let mut belief = Belief::new(format!("one:{id}"));
            belief.id = id.into();
            belief.state = BeliefState::Singleton;
            let h = Hypothesis::from_records(&belief.id, &rows);
            belief.hypothesis_ids = vec![h.id.clone()];
            for r in rows {
                beliefs.record_index.insert(r.id.clone(), h.id.clone());
            }
            beliefs.hypotheses.insert(h.id.clone(), h);
            beliefs.beliefs.insert(belief.id.clone(), belief);
        }
        let mut engine = CausalEngine::new();
        engine.evidence_mode = mode;
        let report = engine.discover(&beliefs, &map, &HashMap::new());
        assert_eq!(report.edges_found, p.support_count);
        assert_eq!(report.explicit_edges_found, p.support_count);
        assert_eq!(engine.patterns.len(), 1);
        let observed = engine.patterns.into_values().next().unwrap();
        assert_eq!(observed.support_count, p.support_count);
        assert_eq!(observed.counterevidence, 0);
        assert_eq!(metrics(&observed), metrics(p));
        observed.state
    }
}

fn numeric_cases(cases: &mut Vec<Value>) {
    for n in [1, 2, 3, 19, 20, 21] {
        cases.push(one_cause(&vec![0.5; n]).case(&format!("support-{n}"), StrictRepeatedWindows));
    }
    let mut padded = one_cause(&[0.5; 2]);
    for n in [4, 5, 6] {
        padded
            .records
            .push(record(&format!("extra{n}"), n as f64 * 800000.0));
        cases.push(padded.case(&format!("namespace-{n}"), StrictRepeatedWindows));
    }
    // Four explicit edges from distant causes and six temporal ones from a
    // nearby cause. Rounding only after the divisions would hit the lift cap.
    let mut near_cap = Sample {
        records: vec![record("a", 1.0), record("b", 1.0), record("c", 800000.0)],
        edges: vec![(0, 3, true), (0, 4, true), (1, 5, true), (1, 6, true)],
    };
    for i in 0..6 {
        near_cap.records.push(record(&format!("e{i}"), 800001.0));
        near_cap.edges.push((2, 3 + i, false));
    }
    cases.push(near_cap.case("lift-rounding", StrictRepeatedWindows));
    let tiny = f32::from_bits(1);
    for (name, strengths) in [
        ("zero-mean", vec![0.0, 0.0]),
        ("rounded-zero-mean", vec![0.0, tiny]),
        ("subnormal-mean", vec![tiny, tiny * 3.0]),
        ("tiny-variance", vec![1e-21, 2e-21, 3e-21]),
        ("cv-one", vec![0.0, 1.0]),
        ("cv-over-one", vec![0.0, 0.0, 1.0]),
        (
            "adjacent-strengths",
            vec![0.5_f32.next_down(), 0.5, 0.5_f32.next_up()],
        ),
        (
            "mixed-strengths",
            vec![0.75, 0.33, 0.04, 0.14, 0.86, 0.22, 0.9],
        ),
    ] {
        cases.push(one_cause(&strengths).case(name, StrictRepeatedWindows));
    }

    let ordered = [0x3dcccccd, 0x3d4ccccd, 0x3e3a4a4d].map(f32::from_bits);
    let mut boundary = one_cause(&ordered);
    let row = boundary.case("order-boundary", StrictRepeatedWindows);
    assert_eq!(row["expected"]["strengthHex"], "3f400000");
    cases.push(row);
    // UTF-16 sorts both supplementary characters before the private-use BMP character.
    for (i, id) in ["\u{e000}", "\u{10000}", "\u{10001}"].iter().enumerate() {
        boundary.records[i + 1].id = id.to_string();
    }
    boundary.records.swap(1, 3);
    cases.push(boundary.case("utf8-order", StrictRepeatedWindows));
}

fn direction_cases(cases: &mut Vec<Value>) {
    let mut single = one_cause(&[0.5]);
    single.records[1].created_at = 0.0;
    cases.push(single.case("single-reversed", StrictRepeatedWindows));
    single.edges[0].2 = false;
    single.records[1].created_at = 604801.0;
    cases.push(single.case("single-temporal-week", ExplicitTrusted));

    let mut pair = one_cause(&[0.25, 0.75]);
    pair.records[1].created_at = 1.0;
    pair.records[2].created_at = 1.0;
    cases.push(pair.case("explicit-simultaneous", StrictRepeatedWindows));
    pair.records[1].created_at = 0.0;
    pair.records[2].created_at = 2.0;
    cases.push(pair.case("explicit-half-reversed", StrictRepeatedWindows));
    pair.edges[1].2 = false;
    for mode in [
        StrictRepeatedWindows,
        ExplicitTrusted,
        TemporalClusterRecovery,
    ] {
        cases.push(pair.case(&format!("mixed-{mode:?}"), mode));
    }
    pair.records[1].created_at = 2.0;
    pair.edges[0].2 = false;
    cases.push(pair.case("temporal-only", TemporalClusterRecovery));
    let mut three = one_cause(&[0.5; 3]);
    three.records[2].created_at = 0.0;
    cases.push(three.case("two-thirds-forward", StrictRepeatedWindows));

    let mut shared = Sample {
        records: vec![record("c1", 1.0), record("c2", 1.0), record("e", 2.0)],
        edges: vec![(0, 2, true), (1, 2, false)],
    };
    shared.records[0]
        .metadata
        .insert("outcome".into(), "negative".into());
    shared.records[2].tags = vec!["consequence-support".into(); 2];
    shared.records[2]
        .metadata
        .insert("outcome".into(), " Positive ".into());
    cases.push(shared.case("shared-effect", ExplicitTrusted));
    shared.records.push(record("e2", 2.0));
    shared.edges.extend([(0, 3, false), (1, 3, true)]);
    shared.records[3].semantic_type = "contradiction".into();
    shared.records[3].tags = vec!["consequence-refute".into()];
    cases.push(shared.case("complete-bipartite", StrictRepeatedWindows));
}

fn tagged(left: &[&str], right: &[&str]) -> Sample {
    let mut s = one_cause(&[0.5; 2]);
    s.records[1].tags = left.iter().map(|s| s.to_string()).collect();
    s.records[2].tags = right.iter().map(|s| s.to_string()).collect();
    s
}

fn signature_cases(cases: &mut Vec<Value>) {
    for (name, s) in [
        ("ascii-sort-dedup", tagged(&["Z", "a", "A"], &["A", "z"])),
        ("unicode-not-folded", tagged(&["É"], &["é"])),
        ("tag-whitespace", tagged(&[" A "], &["a"])),
        ("blank-tag", tagged(&[""], &[])),
    ] {
        cases.push(s.case(name, StrictRepeatedWindows));
    }
    let mut fallback = tagged(&[], &[]);
    fallback.records[2].content = "ok".into();
    cases.push(fallback.case("fallback-ascii", StrictRepeatedWindows));
    fallback.records[2].semantic_type = "Event".into();
    cases.push(fallback.case("fallback-semantic-case", StrictRepeatedWindows));
    let mut mixed = tagged(
        &["consequence-support", "consequence-refute"],
        &["CONSEQUENCE-SUPPORT", "consequence-refute"],
    );
    mixed.records[1].semantic_type = "contradiction".into();
    mixed.records[2]
        .metadata
        .insert("outcome".into(), "POSITIVE".into());
    cases.push(mixed.case("mixed-signals", StrictRepeatedWindows));
}

fn observations() -> Vec<Value> {
    let mut single = one_cause(&[0.5]);
    for i in 1..=3 {
        single
            .records
            .push(record(&format!("f{i}"), i as f64 * 800000.0));
    }
    let mut rows = vec![single.score("trusted-single", ExplicitTrusted, Some("UP-040"))];
    single.records[1].created_at = single.records[0].created_at;
    rows.push(single.score("trusted-simultaneous", ExplicitTrusted, Some("UP-040")));

    let mut pairs = Sample {
        records: vec![],
        edges: vec![],
    };
    for i in 0..3 {
        let t = i as f64 * 800000.0;
        pairs.records.push(record(&format!("c{i}"), t + 1.0));
        pairs.records.push(record(&format!("e{i}"), t + 2.0));
        pairs.edges.push((2 * i, 2 * i + 1, true));
        if i >= 1 {
            rows.push(pairs.score(
                &format!("interleaved-{}", i + 1),
                StrictRepeatedWindows,
                Some("UP-042"),
            ));
        }
    }
    for (name, s) in [
        ("tag-delimiter", tagged(&["a|b"], &["a", "b"])),
        ("tag-fallback", tagged(&["event:ok"], &[])),
    ] {
        rows.push(s.score(name, StrictRepeatedWindows, Some("UP-043")));
    }
    rows
}

fn main() {
    let mut cases = vec![];
    numeric_cases(&mut cases);
    direction_cases(&mut cases);
    signature_cases(&mut cases);
    println!(
        "{}",
        json!({
            "schemaVersion": 1,
            "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor": "src/causal.rs:L1155-L1277",
            "cases": cases,
            "observations": observations()
        })
    );
}
