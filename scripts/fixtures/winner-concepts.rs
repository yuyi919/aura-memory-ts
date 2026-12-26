// In the pinned archive, only belief.rs uses the fixture clock.
// Exercise the same two engine calls as src/maintenance_service.rs:L351-L400.
use aura::{
    belief::{BeliefEngine, BeliefState, WorldVerdict},
    clocks,
    concept::{ConceptCandidate, ConceptEngine, ConceptState},
    sdr::SDRInterpreter,
    Level, Record,
};
use serde_json::{json, Value};
use std::collections::HashMap;

const COMMIT: &str = "739081e6d9c5ed3b1411f97ac27ea663be36e29f";
const LOG: &str = "The observatory stores photometry logs in a green cabinet.";
const REFUND: &str = "Quarterly travel refunds require receipts and signed approval.";

fn row(id: &str, content: &str, tags: &[&str]) -> Record {
    Record {
        id: id.into(),
        namespace: "ops".into(),
        tags: tags.iter().map(|s| s.to_string()).collect(),
        semantic_type: "fact".into(),
        strength: 0.75,
        confidence: 0.75,
        support_mass: 1,
        conflict_mass: 0,
        created_at: 90.0,
        last_activated: 90.0,
        ..Record::new(content.into(), Level::Working)
    }
}

fn pair(prefix: &str, content: &str, tags: &[&str]) -> Vec<Record> {
    [1, 2]
        .map(|n| row(&format!("{prefix}{n}"), content, tags))
        .into()
}

fn related(left: &str, right: &str) -> Vec<Record> {
    [
        pair("a", left, &["east", "lab"]),
        pair("b", right, &["lab", "west"]),
    ]
    .concat()
}

fn bits(value: f32) -> String {
    format!("{:08x}", value.to_bits())
}

// Replace UUIDs with the records reached via the actual winner, after discovery.
fn candidate(c: &ConceptCandidate, beliefs: &BeliefEngine) -> Value {
    let mut groups = Vec::new();
    for id in &c.belief_ids {
        let b = &beliefs.beliefs[id];
        let h = &beliefs.hypotheses[b.winner_id.as_ref().unwrap()];
        assert_eq!(h.belief_id, b.id);
        let mut members = h.prototype_record_ids.clone();
        members.sort_unstable();
        groups.push(members);
    }
    groups.sort_unstable();
    let mut sources: Vec<_> = groups.iter().flatten().collect();
    sources.sort_unstable();
    assert_eq!(sources, c.record_ids.iter().collect::<Vec<_>>());
    let state = match c.state {
        ConceptState::Stable => "stable",
        ConceptState::Candidate => "candidate",
        ConceptState::Rejected => "rejected",
    };
    json!({
        "id": c.id, "key": c.key, "namespace": c.namespace,
        "semanticType": c.semantic_type, "groups": groups, "recordIds": c.record_ids,
        "coreTerms": c.core_terms, "shellTerms": c.shell_terms, "tags": c.tags,
        "supportMass": bits(c.support_mass), "confidence": bits(c.confidence),
        "stability": bits(c.stability), "cohesion": bits(c.cohesion),
        "abstractionScore": bits(c.abstraction_score), "state": state
    })
}

fn replay(rows: &[Record], cycles: usize) -> Value {
    let records: HashMap<_, _> = rows.iter().map(|r| (r.id.clone(), r.clone())).collect();
    assert_eq!(rows.len(), records.len());
    assert!(rows
        .iter()
        .all(|r| r.is_valid_at(100.0) && r.connection_types.is_empty()));
    let interpreter = SDRInterpreter::default();
    let lookup = records
        .iter()
        .map(|(id, r)| (id.clone(), interpreter.text_to_sdr(&r.content, false)))
        .collect();
    let mut beliefs = BeliefEngine::new();
    let mut concepts = ConceptEngine::new();
    let mut last = None;
    for _ in 0..cycles {
        beliefs.update_with_sdr(&records, &lookup);
        for b in beliefs.beliefs.values() {
            assert_eq!(b.state, BeliefState::Singleton);
            assert_eq!(b.world_verdict, WorldVerdict::EvidenceDebt);
            assert_eq!(b.hypothesis_ids.len(), 1);
            assert_eq!(b.winner_id.as_ref(), b.hypothesis_ids.first());
        }
        let report = concepts.discover(&beliefs, &records, &lookup);
        assert!(report.seeds_found <= 80);
        assert_eq!(report.seeds_capped, 0);
        assert_eq!(
            report.clusters_with_multiple_beliefs,
            concepts.concepts.len()
        );
        last = Some(report);
    }
    let report = last.unwrap();
    let mut entries: Vec<_> = concepts.concepts.values().collect();
    entries.sort_unstable_by(|a, b| a.key.cmp(&b.key));
    let candidates: Vec<_> = entries.iter().map(|c| candidate(c, &beliefs)).collect();
    json!({
        "seedsFound": report.seeds_found, "seedsCapped": report.seeds_capped,
        "pairwiseComparisons": report.pairwise_comparisons,
        "pairwiseAboveThreshold": report.pairwise_above_threshold, "candidates": candidates
    })
}

fn case(name: &str, cycles: usize, rows: Vec<Record>) -> Value {
    assert!(cycles > 0);
    let records: Vec<_> = rows
        .iter()
        .map(|r| {
            json!({
                "id": r.id, "content": r.content, "tags": r.tags, "semanticType": r.semantic_type,
                "confidence": bits(r.confidence), "supportMass": r.support_mass
            })
        })
        .collect();
    let expected = replay(&rows, cycles);
    for _ in 1..8 {
        assert_eq!(
            replay(&rows, cycles),
            expected,
            "{name}: unstable projection"
        );
    }
    json!({"name": name, "input": {"cycles": cycles, "records": records}, "expected": expected})
}

fn selection(cases: &mut Vec<Value>) {
    let mut split = related(LOG, LOG);
    for r in &mut split[2..] {
        r.semantic_type = "decision".into();
    }
    cases.extend([
        case("empty", 2, vec![]),
        case("single-record", 2, vec![row("a", LOG, &["lab"])]),
        case("single-belief", 2, pair("a", LOG, &["lab"])),
        case("below-ten-bytes", 2, related("123456789", LOG)),
        case("at-ten-bytes", 2, related("1234567890", "1234567890")),
        case(
            "untagged",
            2,
            [pair("a", LOG, &[]), pair("b", LOG, &["lab"])].concat(),
        ),
        case("first-win", 1, related(LOG, LOG)),
        case("second-win", 2, related(LOG, LOG)),
        case("ninth-win", 9, related(LOG, LOG)),
        case("semantic-partitions", 2, split),
        case(
            "disjoint-tags",
            2,
            [pair("a", LOG, &["east"]), pair("b", LOG, &["west"])].concat(),
        ),
        case(
            "tag-case-barrier",
            2,
            [pair("a", LOG, &["OPS"]), pair("b", LOG, &["ops"])].concat(),
        ),
        case("below-similarity", 2, related(LOG, REFUND)),
    ]);
    for (name, confidence) in [
        ("low-confidence", 0.25),
        ("below-confidence", 0.55_f32.next_down()),
        ("at-confidence", 0.55),
        ("above-confidence", 0.55_f32.next_up()),
    ] {
        let mut rows = related(LOG, LOG);
        for r in &mut rows[..2] {
            r.confidence = confidence;
        }
        cases.push(case(name, 2, rows));
    }
}

fn scoring(cases: &mut Vec<Value>) {
    for (name, cycles, support) in [
        ("no-support", 2, 0),
        ("one-support", 2, 1),
        ("two-support", 2, 2),
        ("older-without-support", 5, 0),
    ] {
        let mut rows = related(LOG, LOG);
        for r in &mut rows {
            r.support_mass = 0;
        }
        rows[0].support_mass = support;
        cases.push(case(name, cycles, rows));
    }
    let mut unequal = related(LOG, LOG);
    unequal[0].confidence = 0.25;
    unequal[1].confidence = 1.0;
    unequal.push(row("a3", LOG, &["lab", "east"]));
    unequal.push(row("a4", LOG, &["east", "lab"]));
    unequal[3].support_mass = 17;
    cases.push(case("unequal-group-sizes", 3, unequal));
}

fn provenance(cases: &mut Vec<Value>) {
    let mut chain = pair("a", LOG, &["east"]);
    chain.extend(pair("b", LOG, &["east", "west"]));
    chain.extend(pair("c", LOG, &["west"]));
    let mut two = related(LOG, LOG);
    two.extend(pair("c", REFUND, &["pay", "north"]));
    two.extend(pair("d", REFUND, &["pay", "south"]));
    cases.push(case("two-components", 2, two.clone()));
    for r in &mut two[4..] {
        r.semantic_type = "decision".into();
    }
    let mut mixed = related(LOG, LOG);
    mixed.extend(pair("c", LOG, &["lab", "north"]));
    mixed[4].confidence = 0.125;
    cases.extend([
        case("two-semantic-components", 2, two),
        case("one-filtered-source", 2, mixed),
        case("transitive-tag-chain", 3, chain),
        case("tags-only-overlap", 2, related("Observatory", "Greenhouse")),
        case(
            "two-shared-tags",
            3,
            [
                pair("a", "Observatory", &["lab", "field", "east"]),
                pair("b", "Greenhouse", &["field", "west", "lab"]),
            ]
            .concat(),
        ),
        case(
            "canonical-equivalents",
            3,
            related("PostgreSQL deploys monitored", "MySQL deployment monitors"),
        ),
        case(
            "distinct-shell-terms",
            3,
            related(
                "Observatory stores solar charts",
                "Observatory stores lunar charts",
            ),
        ),
        case(
            "fourth-tag-bridge",
            2,
            [
                pair("a", LOG, &["zoo", "alpha", "beta", "gamma"]),
                pair("b", LOG, &["zoo", "lima", "echo", "foxtrot"]),
            ]
            .concat(),
        ),
        case(
            "chinese",
            2,
            [
                pair("甲", "报销 需要 纸质 收据", &["财务", "东区"]),
                pair("乙", "报销 需要 电子 收据", &["西区", "财务"]),
            ]
            .concat(),
        ),
        case(
            "utf8-order",
            2,
            [
                pair("𐐀", "正 文 﨑 𐐀 Café İΣΟΣ ΛΑΒΑ", &["𐐀", "共用"]),
                pair("﨑", "正 文 﨑 𐐀 Café İΣΟΣ ΛΑΒΑ", &["共用", "﨑"]),
            ]
            .concat(),
        ),
    ]);
}

fn main() {
    clocks::set(100_000);
    let mut cases = vec![];
    selection(&mut cases);
    scoring(&mut cases);
    provenance(&mut cases);
    println!(
        "{}",
        json!({
            "schemaVersion": 1, "upstreamCommit": COMMIT, "sourceAnchor": "src/concept.rs:L357-L731",
            "cases": cases
        })
    );
}
