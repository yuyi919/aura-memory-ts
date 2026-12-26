// Run as an example in an unmodified archive of COMMIT. No clock or ordering shim.
use aura::{background_brain::discover_cross_connections, Level, Record};
use serde_json::{json, Value};
use std::collections::{BTreeSet, HashMap};

const COMMIT: &str = "739081e6d9c5ed3b1411f97ac27ea663be36e29f";
const NS: &str = "ops";

fn node(id: &str, targets: &[&str]) -> Record {
    let mut r = Record {
        id: id.into(),
        namespace: NS.into(),
        ..Record::new(id.into(), Level::Working)
    };
    for target in targets {
        r.add_connection(target, 1.0);
    }
    r
}

fn chain() -> Vec<Record> {
    vec![node("A", &["B"]), node("B", &["A", "C"]), node("C", &[])]
}

fn symmetric() -> Vec<Record> {
    let mut rows = chain();
    rows[2].add_connection("B", 1.0);
    rows
}

fn branches() -> Vec<Record> {
    vec![
        node("A", &["B"]),
        node("B", &["A", "C", "D"]),
        node("C", &[]),
        node("D", &[]),
    ]
}

fn diamond() -> Vec<Record> {
    vec![
        node("A", &["B", "C"]),
        Record {
            strength: 0.0,
            ..node("B", &["A", "D"])
        },
        Record {
            strength: 0.0,
            ..node("C", &["A", "D"])
        },
        node("D", &[]),
    ]
}

fn bits(n: f32) -> String {
    format!("{:08x}", n.to_bits())
}

fn ordered<T>(map: &HashMap<String, T>, project: impl Fn(&str, &T) -> Value) -> Vec<Value> {
    let mut keys: Vec<_> = map.keys().collect();
    keys.sort_unstable();
    keys.into_iter().map(|id| project(id, &map[id])).collect()
}

fn snapshot(r: &Record) -> Value {
    json!({
        "record": {"id":r.id,"namespace":r.namespace,"content":r.content},
        "level":r.level.value(),"sourceType":r.source_type,
        "strength":bits(r.strength),"activationCount":r.activation_count,
        "connections":ordered(&r.connections, |id, weight| json!({"id":id,"weight":bits(*weight)})),
        "connectionTypes":ordered(&r.connection_types, |id, kind| json!({"id":id,"kind":kind}))
    })
}

fn input(rows: &[Record], limit: usize) -> Value {
    let mut sorted: Vec<_> = rows.iter().collect();
    sorted.sort_unstable_by(|a, b| a.id.cmp(&b.id));
    json!({"namespace":NS,"limit":limit,"records":sorted.into_iter().map(snapshot).collect::<Vec<_>>()})
}

fn replay(rows: &[Record], limit: usize, multiset: bool) -> BTreeSet<Vec<String>> {
    let mut results = BTreeSet::new();
    for _ in 0..512 {
        let mut records = HashMap::new();
        for row in rows {
            // A clone alone would retain the inner maps' original hash seeds.
            let mut r = row.clone();
            r.connections = row
                .connections
                .iter()
                .map(|(k, v)| (k.clone(), *v))
                .collect();
            r.connection_types = row
                .connection_types
                .iter()
                .map(|(k, v)| (k.clone(), v.clone()))
                .collect();
            assert!(records.insert(r.id.clone(), r).is_none());
        }
        let mut messages = discover_cross_connections(&records, limit);
        if multiset {
            messages.sort_unstable();
        }
        results.insert(messages);
    }
    results
}

fn case(name: &str, rows: Vec<Record>, limit: usize, count: usize) -> Value {
    let starts = rows
        .iter()
        .filter(|r| r.is_alive() && !r.connections.is_empty())
        .count();
    assert!(starts <= 10, "{name}");
    let mut results = replay(&rows, limit, true);
    assert_eq!(results.len(), 1, "{name}: unstable multiset");
    let messages = results.pop_first().unwrap();
    assert_eq!(messages.len(), count, "{name}");
    json!({"name":name, "input":input(&rows, limit),"expected":{"messages":messages}})
}

fn exclusions(cases: &mut Vec<Value>) {
    cases.extend([
        case("empty", vec![], 3, 0),
        case("isolated", vec![node("A", &[])], 3, 0),
        case("zero-limit", symmetric(), 0, 0),
        case("self-only", vec![node("A", &["A"])], 3, 0),
        case(
            "return-to-start",
            vec![node("A", &["B"]), node("B", &["A"])],
            3,
            0,
        ),
        case("missing-via", vec![node("A", &["B"]), node("C", &[])], 3, 0),
        case(
            "missing-target",
            vec![node("A", &["B"]), node("B", &["A", "C"])],
            3,
            0,
        ),
        case(
            "triangle",
            vec![
                node("A", &["B", "C"]),
                node("B", &["A", "C"]),
                node("C", &["A", "B"]),
            ],
            3,
            0,
        ),
    ]);
    let mut rows = chain();
    rows[0].add_connection("C", 0.0);
    cases.push(case("zero-weight-direct", rows, 3, 0));
    let mut rows = symmetric();
    rows[2].add_connection("A", 1.0);
    cases.push(case("reverse-direct-only", rows, 3, 1));
    let mut rows = chain();
    rows[0].add_connection("A", 1.0);
    rows[1].add_connection("B", 1.0);
    cases.push(case("self-loops-with-valid-path", rows, 3, 1));
    let mut rows = chain();
    rows[0].add_connection("absent", 1.0);
    rows[1].add_connection("missing", 1.0);
    cases.push(case("dangling-with-valid-path", rows, 3, 1));
    for (name, index, id, count) in [
        ("type-only-first", 0, "B", 0),
        ("type-only-second", 1, "C", 0),
        ("type-only-direct", 0, "C", 1),
    ] {
        let mut rows = chain();
        rows[index].connections.remove(id);
        rows[index]
            .connection_types
            .insert(id.into(), "associative".into());
        cases.push(case(name, rows, 3, count));
    }
}

fn eligibility(cases: &mut Vec<Value>) {
    for (name, index, strength, count) in [
        ("start-below", 0, 0.05_f32.next_down(), 0),
        ("start-at", 0, 0.05, 1),
        ("start-above", 0, 0.05_f32.next_up(), 1),
        ("dead-via", 1, 0.0, 1),
        ("dead-target", 2, 0.0, 1),
    ] {
        let mut rows = chain();
        rows[index].strength = strength;
        cases.push(case(name, rows, 3, count));
    }
    let mut rows = symmetric();
    rows[0].level = Level::Identity;
    rows[0].strength = 0.0;
    rows[1].level = Level::Decisions;
    rows[1].strength = 0.0;
    rows[2].level = Level::Domain;
    cases.push(case("only-last-alive", rows, 3, 1));
    let mut rows = chain();
    rows[0].add_typed_connection("B", 0.0, "coactivation");
    rows[1].add_typed_connection("A", 0.0, "associative");
    rows[1].add_typed_connection("C", 0.0, "causal");
    cases.push(case("zero-weight-typed-path", rows, 3, 1));
    let mut rows = branches();
    rows[0].add_connection("B", f32::from_bits(1));
    rows[1].add_connection("C", 0.0);
    cases.push(case("mixed-weights", rows, 3, 2));
    let mut rows = vec![
        node("z", &["bridge"]),
        Record {
            strength: 0.0,
            ..node("bridge", &["z", "leaf"])
        },
        node("leaf", &[]),
        node("free", &[]),
    ];
    for id in ["a", "b", "c", "d", "e", "f", "g", "h", "i"] {
        rows.push(node(id, &[id]));
    }
    cases.push(case("ten-connected-alive", rows, 3, 1));
}

fn multiplicity(cases: &mut Vec<Value>) {
    cases.extend([
        case("single", chain(), 1, 1),
        case("symmetric", symmetric(), 2, 2),
        case("two-targets", branches(), 3, 2),
        case("two-routes", diamond(), 3, 2),
        case(
            "utf8-id-and-message-order",
            vec![
                node("A", &["B"]),
                node("B", &["A", "\u{10000}", "\u{e000}"]),
                node("\u{10000}", &[]),
                node("\u{e000}", &[]),
            ],
            3,
            2,
        ),
    ]);
    let mut rows = diamond();
    rows[1].content = "bridge".into();
    rows[2].content = "bridge".into();
    cases.push(case("same-via-text", rows, 3, 2));
    let mut rows = symmetric();
    rows[0].content = "endpoint".into();
    rows[2].content = "endpoint".into();
    cases.push(case("same-endpoint-text", rows.clone(), 3, 2));
    cases.push(case("same-endpoint-text-capped", rows, 1, 1));
    let mut rows = branches();
    rows[1].add_connection("E", 1.0);
    rows.push(node("E", &[]));
    cases.push(case("three-targets", rows, 3, 3));
    let mut rows = branches();
    rows[2].add_connection("B", 1.0);
    rows[3].add_connection("B", 1.0);
    cases.push(case("symmetric-star", rows, 6, 6));
}

fn truncation(cases: &mut Vec<Value>) {
    // src/background_brain.rs:L2048-L2084 with stable IDs and the same four edges.
    let mut rows = symmetric();
    for (r, text) in rows.iter_mut().zip([
        "Обговорено та заплановано триденне SEO-дослідження для проєкту. До пам'яті збережено графік завдань.",
        "Зв'язаний запис із кириличним текстом номер два",
        "Третій запис — ще один кириличний текст для тесту",
    ]) {
        r.level = Level::Domain;
        r.content = text.into();
    }
    cases.push(case("upstream-cyrillic", rows, 5, 2));
    for (name, prefix, suffix) in [
        ("ascii-exact", 0, ""),
        ("ascii-over", 0, "!"),
        ("emoji-exact", 4, "🦋"),
        ("emoji-split", 3, "🦋"),
        ("han-split", 2, "界"),
        ("combining-split", 2, "e\u{301}"),
        ("zwj-split", 7, "👩\u{200d}💻"),
    ] {
        let mut rows = chain();
        for (r, width) in rows.iter_mut().zip([50, 30, 50]) {
            r.content = r.id.repeat(width - prefix) + suffix;
        }
        cases.push(case(name, rows, 3, 1));
    }
}

// Keep every observed output vector intact, including ordering and empty results.
fn observation(name: &str, issue: &str, rows: Vec<Record>, lengths: &[usize]) -> Value {
    let outcomes = replay(&rows, 1, false);
    assert_eq!(
        outcomes.iter().map(Vec::len).collect::<Vec<_>>(),
        lengths,
        "{name}"
    );
    json!({"name":name, "issue":issue, "input":input(&rows,1),"expected":{"outcomes":outcomes}})
}

fn observations() -> Vec<Value> {
    let mut eleven = chain();
    eleven[1].strength = 0.0;
    for id in ["D", "E", "F", "G", "H", "I", "J", "K", "L", "M"] {
        eleven.push(node(id, &[id]));
    }
    let mut typed = vec![node("A", &[]), node("B", &[]), node("C", &[])];
    typed[0].add_typed_connection("B", 1.0, "causal");
    typed[1].add_typed_connection("C", 1.0, "causal");
    let untyped = vec![node("A", &["B"]), node("B", &["C"]), node("C", &[])];
    for rows in [&typed, &untyped] {
        assert!(!rows[1].connections.contains_key("A"));
        assert!(!rows[2].connections.contains_key("B"));
    }
    vec![
        observation("eleven-starts", "UP-094", eleven, &[0, 1]),
        observation("limited-start", "UP-094", symmetric(), &[1, 1]),
        observation("limited-target", "UP-094", branches(), &[1, 1]),
        observation("limited-via", "UP-094", diamond(), &[1, 1]),
        observation("typed-one-way", "UP-095", typed, &[1]),
        observation("untyped-one-way", "UP-095", untyped, &[1]),
    ]
}

fn main() {
    let mut cases = vec![];
    exclusions(&mut cases);
    eligibility(&mut cases);
    multiplicity(&mut cases);
    truncation(&mut cases);
    println!(
        "{}",
        json!({
            "schemaVersion":1,"upstreamCommit":COMMIT,
            "sourceAnchor":"src/background_brain.rs:L1036-L1099",
            "cases":cases,"observations":observations()
        })
    );
}
