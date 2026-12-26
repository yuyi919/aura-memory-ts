// Run as examples/epistemic-signals.rs in the unmodified archive of COMMIT:
// cargo run --frozen --locked --no-default-features --example epistemic-signals
// Only the input and output projections are local. All rounds run on the same Rust records.
use aura::background_brain::{guarded_reflect, update_epistemic_state};
use aura::{Level, Record};
use serde_json::{json, Value};
use std::collections::HashMap;

const COMMIT: &str = "739081e6d9c5ed3b1411f97ac27ea663be36e29f";
const NS: &str = "ops";
type Records = HashMap<String, Record>;

fn bits(n: f32) -> String {
    format!("{:08x}", n.to_bits())
}

fn record(id: &str, semantic: &str, tags: &[&str]) -> Record {
    Record {
        id: id.into(),
        namespace: NS.into(),
        semantic_type: semantic.into(),
        tags: tags.iter().map(|s| s.to_string()).collect(),
        strength: 0.8,
        activation_count: 10,
        ..Record::new(id.into(), Level::Decisions)
    }
}

fn fact(id: &str) -> Record {
    record(id, "fact", &[])
}

// Set the two maps independently, including type-only and weight-only entries.
fn edge(r: &mut Record, target: &str, weight: Option<f32>, kind: Option<&str>) {
    if let Some(w) = weight {
        assert!(r.connections.insert(target.into(), w).is_none());
    }
    if let Some(k) = kind {
        assert!(r.connection_types.insert(target.into(), k.into()).is_none());
    }
}

fn ordered<T>(map: &HashMap<String, T>, project: impl Fn(&str, &T) -> Value) -> Vec<Value> {
    let mut keys: Vec<_> = map.keys().collect();
    keys.sort_unstable();
    keys.into_iter().map(|id| project(id, &map[id])).collect()
}

fn input_record(_: &str, r: &Record) -> Value {
    json!({
        "id": r.id, "level": r.level.value(), "activationCount": r.activation_count,
        "strength": bits(r.strength), "tags": r.tags, "semanticType": r.semantic_type,
        "confidence": bits(r.confidence), "supportMass": r.support_mass,
        "conflictMass": r.conflict_mass, "volatility": bits(r.volatility),
        "connections": ordered(&r.connections, |id, w| json!({"id":id,"weight":bits(*w)})),
        "connectionTypes": ordered(&r.connection_types, |id, kind| json!({"id":id,"kind":kind}))
    })
}

// src/background_brain.rs:L727-L951, src/record.rs:L596-L634
fn update(records: &mut Records) -> Value {
    let report = update_epistemic_state(records);
    json!({
        "report": {
            "updatedRecords": report.updated_records, "volatileRecords": report.volatile_records,
            "totalSupportLinks": report.total_support_links, "totalConflictLinks": report.total_conflict_links
        },
        "records": ordered(records, |id, r| json!({
            "id": id, "supportMass": r.support_mass, "conflictMass": r.conflict_mass,
            "volatility": bits(r.volatility), "health": bits(r.epistemic_health())
        }))
    })
}

fn graph(rows: Vec<Record>) -> Records {
    let count = rows.len();
    let records: Records = rows.into_iter().map(|r| (r.id.clone(), r)).collect();
    assert_eq!(records.len(), count);
    records
}

fn replay(name: &str, records: &mut Records, rounds: usize) -> Value {
    let input = json!({"namespace":NS, "records":ordered(records, input_record), "rounds":rounds});
    let expected: Vec<_> = (0..rounds).map(|_| update(records)).collect();
    json!({"name":name, "input":input, "expected":expected})
}

fn case(name: &str, rows: Vec<Record>) -> Value {
    replay(name, &mut graph(rows), 1)
}

fn tag_cases(cases: &mut Vec<Value>) {
    for (name, semantic, tags_a, tags_b) in [
        ("same-one", "fact", vec!["x"], vec!["x"]),
        ("different-one", "decision", vec!["x"], vec!["x"]),
        ("different-two", "decision", vec!["x", "y"], vec!["y", "x"]),
        (
            "duplicate-is-one",
            "preference",
            vec!["x", "x"],
            vec!["x", "x"],
        ),
        (
            "duplicate-neighbor",
            "fact",
            vec!["x", "x", "y"],
            vec!["x", "y", "y"],
        ),
        ("contradiction-one", "contradiction", vec!["x"], vec!["x"]),
        (
            "contradiction-two",
            "contradiction",
            vec!["x", "y"],
            vec!["y", "x"],
        ),
        (
            "contradiction-case",
            "Contradiction",
            vec!["x", "y"],
            vec!["x", "y"],
        ),
        ("exact-tags", "fact", vec!["X", "é"], vec!["x", "e\u{301}"]),
    ] {
        cases.push(case(
            name,
            vec![record("a", "fact", &tags_a), record("b", semantic, &tags_b)],
        ));
    }
    let mut a = record("a", "fact", &["x"]);
    let mut b = record("b", "fact", &["x"]);
    a.level = Level::Working;
    b.level = Level::Identity;
    cases.push(case("working-identity", vec![a.clone(), b.clone()]));
    edge(&mut a, "b", Some(1.0), Some("causal"));
    edge(&mut b, "a", Some(1.0), Some("causal"));
    cases.push(case("levels-override-causal", vec![a.clone(), b.clone()]));
    b.tags.clear();
    cases.push(case("levels-without-overlap", vec![a, b]));

    let mut a = record("a", "fact", &["x", "y"]);
    let b = record("b", "contradiction", &["x", "y"]);
    edge(&mut a, "b", Some(0.7), Some("associative"));
    cases.push(case("contradiction-overrides-support", vec![a, b]));

    // U+E000 and U+10000 reverse order under UTF-16 code-unit sorting.
    let mut hub = record("图", "fact", &["🛰"]);
    edge(&mut hub, "\u{10000}", Some(0.2), Some("causal"));
    edge(&mut hub, "\u{e000}", Some(0.8), Some("reflective"));
    cases.push(case(
        "utf8-order",
        vec![hub, record("\u{10000}", "fact", &["🛰"]), fact("\u{e000}")],
    ));
}

fn relation_cases(cases: &mut Vec<Value>) {
    for (name, weight, kind) in [
        ("one-way-causal", Some(0.7), Some("causal")),
        ("weak-associative", Some(0.001), Some("associative")),
        ("zero-coactivation", Some(0.0), Some("coactivation")),
        ("tiny-causal", Some(f32::from_bits(1)), Some("causal")),
        ("reflective", Some(1.0), Some("reflective")),
        ("capitalized-causal", Some(1.0), Some("Causal")),
        ("capitalized-conflict", Some(1.0), Some("Conflict")),
        ("untyped", Some(1.0), None),
        ("weak-untyped", Some(0.05), None),
        ("type-only-no-tags", None, Some("causal")),
    ] {
        let mut a = fact("a");
        edge(&mut a, "b", weight, kind);
        cases.push(case(name, vec![a, fact("b")]));
    }

    let mut a = record("a", "fact", &["x"]);
    let b = record("b", "decision", &["x"]);
    edge(&mut a, "b", None, Some("causal"));
    cases.push(case("type-only-shared-tag", vec![a, b]));

    for (name, out, back) in [
        ("two-conflicts", Some("conflict"), Some("conflict")),
        (
            "embedded-conflict",
            Some("pre-conflict-post"),
            Some("pre-conflict-post"),
        ),
        (
            "embedded-contradict",
            Some("not_contradictory"),
            Some("not_contradictory"),
        ),
        ("both-markers", Some("conflict"), Some("contradicts")),
        ("incoming-conflict-fallback", None, Some("conflict")),
        ("incoming-support-fallback", None, Some("associative")),
        ("prefer-outgoing", Some("reflective"), Some("causal")),
    ] {
        let mut a = fact("a");
        let mut b = fact("b");
        edge(&mut a, "b", Some(0.1), out);
        edge(&mut b, "a", Some(0.7), back);
        cases.push(case(name, vec![a, b]));
    }

    let mut a = record("a", "fact", &["x", "y"]);
    let mut b = record("b", "fact", &["x", "y"]);
    edge(&mut a, "b", Some(0.2), Some("conflict"));
    edge(&mut b, "a", Some(0.2), Some("conflict"));
    cases.push(case("conflict-overrides-shared-tags", vec![a, b]));

    let mut a = fact("a");
    edge(&mut a, "missing", Some(1.0), Some("causal"));
    edge(&mut a, "unknown", None, Some("associative"));
    cases.push(case("dangling", vec![a]));
}

fn numeric_cases(cases: &mut Vec<Value>) {
    for (name, strength) in [
        ("dead", 0.0),
        ("alive-below", 0.05_f32.next_down()),
        ("alive-equal", 0.05),
        ("alive-above", 0.05_f32.next_up()),
    ] {
        let mut a = record("a", "fact", &["x"]);
        let mut b = record("b", "fact", &["x"]);
        a.strength = strength;
        a.support_mass = 3;
        a.conflict_mass = 5;
        a.volatility = 0.6;
        edge(&mut b, "a", Some(1.0), Some("causal"));
        cases.push(case(name, vec![a, b]));
    }
    // Probe values chosen by running update_epistemic_state. Include both boundaries
    // of the plateau where the change equals exactly f32::EPSILON.
    for (name, raw) in [
        ("epsilon-below", 0x34d55553),
        ("epsilon-first-equal", 0x34d55554),
        ("epsilon-last-equal", 0x34d55556),
        ("epsilon-above", 0x34d55557),
    ] {
        let mut a = fact("a");
        a.volatility = f32::from_bits(raw);
        cases.push(case(name, vec![a]));
    }
    // A falling support count reaches all three consecutive output bit patterns
    // around 0.05f32. Simple decay skips the immediate successor.
    for (name, raw) in [
        ("volatile-below", 0x3cea0ea0),
        ("volatile-equal", 0x3cea0ea1),
        ("volatile-above", 0x3cea0ea2),
    ] {
        let mut a = record("a", "fact", &["x"]);
        let mut b = record("b", "fact", &["x"]);
        a.volatility = f32::from_bits(raw);
        a.support_mass = 2;
        b.support_mass = 1;
        cases.push(case(name, vec![a, b]));
    }
    let mut a = fact("a");
    a.volatility = -0.0;
    a.confidence = -0.0;
    let mut b = fact("b");
    b.volatility = f32::from_bits(1);
    b.confidence = f32::from_bits(1);
    cases.push(case("signed-zero-and-subnormal", vec![a, b]));

    let mut a = fact("a");
    a.support_mass = u32::MAX;
    a.conflict_mass = u32::MAX;
    a.volatility = 1.0;
    a.confidence = 1.0;
    cases.push(case("max-masses", vec![a]));
    let mut a = record("a", "fact", &["x"]);
    let mut b = record("b", "fact", &["x"]);
    a.support_mass = 1;
    b.support_mass = 1;
    cases.push(case("unchanged-support", vec![a, b]));
}

fn mixed() -> Value {
    // A single tagged component with overlapping evidence, asymmetric reinforcement,
    // a reciprocal explicit conflict, stale counts and a dead neighbor.
    let mut a = record("a", "decision", &["deploy", "safe"]);
    let mut b = record("b", "decision", &["safe", "deploy"]);
    let mut c = record("c", "contradiction", &["safe", "deploy"]);
    let mut d = record("d", "fact", &["safe"]);
    let mut e = record("e", "decision", &["deploy"]);
    let mut f = record("f", "decision", &["safe", "deploy"]);
    a.level = Level::Domain;
    a.support_mass = 7;
    a.conflict_mass = 3;
    a.volatility = 0.37;
    b.level = Level::Domain;
    b.confidence = 0.625;
    c.level = Level::Working;
    d.level = Level::Identity;
    e.confidence = 0.0;
    f.strength = 0.01;
    f.conflict_mass = 1;
    edge(&mut a, "b", Some(0.7), Some("coactivation"));
    edge(&mut b, "a", Some(0.7), Some("coactivation"));
    edge(&mut a, "d", Some(0.1), Some("causal"));
    edge(&mut b, "e", Some(0.4), Some("conflict"));
    edge(&mut e, "b", Some(0.4), Some("conflict"));
    edge(&mut d, "f", Some(0.9), Some("associative"));
    replay("mixed", &mut graph(vec![a, b, c, d, e, f]), 3)
}

// src/background_brain.rs:L970-L1033. Observations preserve upstream behavior,
// including cases that should not be used as compatibility expectations.
fn observe(issue: &str, name: &str, mut records: Records) -> Value {
    let mut result = replay(name, &mut records, 1);
    let report = guarded_reflect(&mut records, &Default::default());
    result["issue"] = json!(issue);
    result["reflected"] = json!({
        "promoted": report.promoted,
        "blockedConflict": report.blocked_conflict,
        "levels": ordered(&records, |id,r| json!({"id":id,"level":r.level.value()}))
    });
    result
}

fn observations() -> Vec<Value> {
    let mut rows = vec![];
    for (name, kind, tags) in [
        ("self-support", Some("causal"), vec![]),
        ("self-conflict", Some("conflict"), vec![]),
        ("self-untyped-tag", None, vec!["deploy"]),
    ] {
        let mut a = record("a", "fact", &tags);
        edge(&mut a, "a", Some(0.7), kind);
        rows.push(observe("UP-084", name, graph(vec![a])));
    }
    let mut a = record("a", "fact", &[" \t "]);
    let mut b = record("b", "fact", &[" \t "]);
    rows.push(observe(
        "UP-085",
        "blank-support",
        graph(vec![a.clone(), b.clone()]),
    ));
    a.level = Level::Working;
    b.level = Level::Identity;
    rows.push(observe("UP-085", "blank-levels", graph(vec![a, b])));
    for (name, out, back) in [
        ("asymmetric-conflict", Some("associative"), "conflict"),
        ("incoming-conflict", None, "conflict"),
        ("hidden-conflict", Some("reflective"), "contradicts"),
    ] {
        let mut a = fact("a");
        let mut b = fact("b");
        if let Some(kind) = out {
            edge(&mut a, "b", Some(0.7), Some(kind));
        }
        edge(&mut b, "a", Some(0.7), Some(back));
        rows.push(observe("UP-086", name, graph(vec![a, b])));
    }
    let mut a = fact("a");
    a.confidence = 0.0;
    let mut records = graph(vec![a]);
    update_epistemic_state(&mut records);
    let previous = records["a"].confidence;
    records.get_mut("a").unwrap().confidence = 1.0;
    let mut flip = observe("UP-087", "confidence-flip", records);
    flip["input"]["records"][0]["previousConfidence"] = json!(bits(previous));
    rows.push(flip);
    rows
}

fn main() {
    let mut cases = vec![case("empty", vec![]), case("isolated", vec![fact("a")])];
    tag_cases(&mut cases);
    relation_cases(&mut cases);
    numeric_cases(&mut cases);
    let mut stable = graph(vec![
        record("a", "fact", &["x"]),
        record("b", "fact", &["x"]),
    ]);
    cases.push(replay("stable-repeat", &mut stable, 6));
    cases.push(mixed());
    println!(
        "{}",
        json!({
            "schemaVersion":1, "upstreamCommit":COMMIT,
            "sourceAnchor":"src/background_brain.rs:L727-L951",
            "cases":cases, "observations":observations()
        })
    );
}
