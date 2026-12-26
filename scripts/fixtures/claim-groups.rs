// Run as an example in a clean archive of COMMIT. No clock or hash seed overrides.
use aura::{belief::BeliefEngine, sdr::SDRInterpreter, Level, Record};
use serde_json::{json, Value};
use std::collections::{BTreeSet, HashMap};

const COMMIT: &str = "739081e6d9c5ed3b1411f97ac27ea663be36e29f";
const NS: &str = "ops";
const LOGS: &str = "The observatory stores photometry logs in a green cabinet.";
const REFUND: &str = "季度财务报销票据的审批已被取消，请退还全部款项。";

fn row(id: &str, content: &str, tags: &[&str]) -> Record {
    Record {
        id: id.into(),
        namespace: NS.into(),
        semantic_type: "fact".into(),
        tags: tags.iter().map(|s| s.to_string()).collect(),
        strength: 0.8,
        created_at: -10.0,
        last_activated: -9.0,
        valid_from: None,
        valid_until: None,
        ..Record::new(content.into(), Level::Working)
    }
}

fn topic(id: &str, content: &str) -> Record {
    row(id, content, &["topic"])
}

fn pair(first: &str, second: &str) -> Vec<Record> {
    vec![topic("a", first), topic("b", second)]
}

fn snapshot(r: &Record) -> Value {
    let mut value = json!({
        "id":r.id, "content":r.content, "tags":r.tags, "semanticType":r.semantic_type,
        "strength":format!("{:08x}",r.strength.to_bits()), "level":r.level.value()
    });
    if let Some(start) = r.valid_from {
        value["validFrom"] = json!(start);
    }
    if let Some(end) = r.valid_until {
        value["validUntil"] = json!(end);
    }
    value
}

// Group by actual belief identity, then discard the generated IDs.
fn members(engine: &BeliefEngine, rows: &[Record]) -> Vec<Vec<String>> {
    let mut groups = HashMap::<_, Vec<String>>::new();
    for row in rows {
        if let Some(belief) = engine.belief_for_record(&row.id) {
            groups.entry(&belief.id).or_default().push(row.id.clone());
        }
    }
    let mut groups: Vec<_> = groups.into_values().collect();
    assert_eq!(
        groups.iter().map(Vec::len).sum::<usize>(),
        engine.record_index.len()
    );
    assert!(groups.iter().all(|g| g.len() >= 2));
    groups.sort_unstable();
    groups
}

fn replay(name: &str, mut rows: Vec<Record>, at: f64, count: usize, issue: Option<&str>) -> Value {
    rows.sort_unstable_by(|a, b| a.id.cmp(&b.id));
    assert!(rows.windows(2).all(|pair| pair[0].id < pair[1].id));
    let input =
        json!({"namespace":NS, "at":at,"records":rows.iter().map(snapshot).collect::<Vec<_>>()});
    // src/aura.rs:L6451-L6478 and src/maintenance_service.rs:L204-L242 (cold lookup).
    let records: HashMap<_, _> = rows
        .iter()
        .filter(|r| r.is_valid_at(at))
        .map(|r| (r.id.clone(), r.clone()))
        .collect();
    let interpreter = SDRInterpreter::default();
    let sdr = records
        .iter()
        .map(|(id, r)| (id.clone(), interpreter.text_to_sdr(&r.content, false)))
        .collect();

    let mut engine = BeliefEngine::new();
    let mut outcomes = BTreeSet::new();
    let mut first_keys = BTreeSet::new();
    let mut first_ids = BTreeSet::new();
    let cycles = if issue == Some("UP-098") { 128 } else { 1 };
    for _ in 0..cycles {
        let report = engine.update_with_sdr(&records, &sdr);
        let groups = members(&engine, &rows);
        assert_eq!(groups.len(), report.total_beliefs, "{name}");
        assert_eq!(groups.len(), count, "{name}");
        outcomes.insert(groups);
        if let Some(b) = rows.first().and_then(|r| engine.belief_for_record(&r.id)) {
            first_keys.insert(b.key.clone());
            first_ids.insert(b.id.clone());
        }
    }
    assert_eq!(outcomes.len(), 1, "{name}: unstable members");
    if cycles > 1 {
        assert_eq!(
            first_keys.iter().map(String::as_str).collect::<Vec<_>>(),
            ["ops:topic:fact#0", "ops:topic:fact#1"]
        );
        assert!(
            first_ids.len() > 1,
            "{name}: expected a different belief ID"
        );
    }
    let mut result =
        json!({"name":name,"input":input,"expected":{"groups":outcomes.pop_first().unwrap()}});
    if let Some(issue) = issue {
        result["issue"] = json!(issue);
        result["expected"]["firstKeys"] = json!(first_keys);
    }
    result
}

fn case(name: &str, rows: Vec<Record>, count: usize) -> Value {
    replay(name, rows, 0.0, count, None)
}

fn eligibility(cases: &mut Vec<Value>) {
    cases.extend([
        case("empty", vec![], 0),
        case("single", vec![topic("a", LOGS)], 0),
        case("no-tags", vec![row("a", LOGS, &[]), row("b", LOGS, &[])], 0),
        case(
            "one-untagged",
            vec![row("a", LOGS, &[]), topic("b", LOGS), topic("c", LOGS)],
            1,
        ),
    ]);
    for (name, content, bytes, count) in [
        ("ascii-nine", "123456789", 9, 0),
        ("ascii-ten", "1234567890", 10, 1),
        ("han-nine", "观测站", 9, 0),
        ("han-ten", "观测站A", 10, 1),
        ("emoji-nine", "🦋🦋A", 9, 0),
        ("emoji-ten", "🦋🦋AB", 10, 1),
        ("combining-nine", "Cafe\u{301}ABC", 9, 0),
        ("combining-ten", "Cafe\u{301}ABCD", 10, 1),
        ("padded-before-encoding", "  Beacon  ", 10, 1),
    ] {
        assert_eq!(content.len(), bytes);
        cases.push(case(name, pair(content, content), count));
    }
    for (name, strength, count) in [
        ("strength-zero", 0.0, 0),
        ("strength-below", 0.05_f32.next_down(), 0),
        ("strength-at", 0.05, 1),
        ("strength-above", 0.05_f32.next_up(), 1),
        ("strength-full", 1.0, 1),
    ] {
        let mut rows = pair(LOGS, LOGS);
        rows[0].strength = strength;
        cases.push(case(name, rows, count));
    }
}

fn validity(cases: &mut Vec<Value>) {
    for (name, at, start, end, count) in [
        ("before-start", -1.5, Some(-1.25), None, 0),
        ("at-start", -1.25, Some(-1.25), Some(0.0), 1),
        ("before-end", -0.25, None, Some(0.0), 1),
        ("at-end", 0.0, Some(-1.25), Some(0.0), 0),
        ("after-end", 0.0, None, Some(-0.5), 0),
        ("zero-start", 0.0, Some(0.0), None, 1),
        ("future-zero-start", -0.125, Some(0.0), None, 0),
        (
            "subsecond-boundary",
            1700000000.125,
            Some(1700000000.0),
            Some(1700000000.25),
            1,
        ),
    ] {
        let mut rows = pair(LOGS, LOGS);
        rows[1].valid_from = start;
        rows[1].valid_until = end;
        cases.push(replay(name, rows, at, count, None));
    }
}

fn coarse_keys(cases: &mut Vec<Value>) {
    for (name, left, right, count) in [
        ("tag-order", &["c", "b", "a"][..], &["a", "b", "c"][..], 1),
        (
            "sort-before-truncation",
            &["x", "a", "b", "c"],
            &["y", "c", "b", "a"],
            1,
        ),
        ("third-tag-differs", &["a", "b", "c"], &["a", "b", "d"], 0),
        (
            "early-fourth-tag",
            &["b", "c", "d", "a"],
            &["b", "c", "d"],
            0,
        ),
        ("tag-case", &["Topic"], &["topic"], 0),
        (
            "utf8-tag-order",
            &["a", "b", "\u{10000}", "\u{e000}"],
            &["a", "b", "\u{e000}"],
            1,
        ),
    ] {
        cases.push(case(
            name,
            vec![row("a", LOGS, left), row("b", LOGS, right)],
            count,
        ));
    }
    for (name, kind) in [("different-type", "event"), ("semantic-case", "Fact")] {
        let mut rows = pair(LOGS, LOGS);
        rows[1].semantic_type = kind.into();
        cases.push(case(name, rows, 0));
    }
    let mut rows = vec![];
    for (id, level) in [
        ("a", Level::Working),
        ("b", Level::Decisions),
        ("c", Level::Domain),
        ("d", Level::Identity),
    ] {
        rows.push(Record {
            level,
            ..topic(id, LOGS)
        });
    }
    cases.push(case("mixed-levels", rows, 1));
    let mut buckets = vec![];
    for tag in 'a'..='p' {
        for suffix in ["1", "2"] {
            buckets.push(row(
                &format!("{tag}{suffix}"),
                "signal 124",
                &[&tag.to_string()],
            ));
        }
    }
    cases.push(case("short-tag-buckets", buckets, 16));
    cases.push(case(
        "utf8-prefixes",
        vec![
            row("z", LOGS, &["x"]),
            row("z1", LOGS, &["y"]),
            row("z10", LOGS, &["x"]),
            row("z2", LOGS, &["y"]),
            row("z\u{e000}", LOGS, &["z"]),
            row("z\u{10000}", LOGS, &["z"]),
            row("z\u{10001}", LOGS, &["w"]),
            row("z\u{10002}", LOGS, &["w"]),
        ],
        4,
    ));
}

fn similarity(left: &str, right: &str) -> f32 {
    let s = SDRInterpreter::default();
    s.tanimoto_sparse(&s.text_to_sdr(left, false), &s.text_to_sdr(right, false))
}

fn content(cases: &mut Vec<Value>) {
    for (name, left, right, score, count) in [
        ("similarity-below", 1180, 1545, 181.0_f32 / 1207.0, 0),
        ("similarity-at", 1106, 1931, 0.15, 1),
        ("similarity-above", 1215, 1473, 181.0_f32 / 1206.0, 1),
    ] {
        let a = format!("Station #{left} reports low tides");
        let b = format!("Station #{right} detected broken cables");
        assert_eq!(similarity(&a, &b), score, "{name}");
        cases.push(case(name, pair(&a, &b), count));
    }

    let similar = "The observatory stores digital copies on a local drive.";
    let bridge = format!("{LOGS} {REFUND}");
    assert!((0.15..0.60).contains(&similarity(LOGS, similar)));
    assert!(similarity(LOGS, REFUND) < 0.15);
    assert!(similarity(LOGS, &bridge) >= 0.15);
    assert!(similarity(&bridge, REFUND) >= 0.15);
    let chain = vec![topic("a", LOGS), topic("b", &bridge), topic("c", REFUND)];
    cases.extend([
        case("identical", pair(LOGS, LOGS), 1),
        case("similar", pair(LOGS, similar), 1),
        case("different-languages", pair(LOGS, REFUND), 0),
        case("ascii-case-trim", pair("  BEACON 713  ", "beacon 713"), 1),
        case(
            "unicode-case-trim",
            pair("\u{2003}ПРОВЕРКА\u{2003}", "проверка"),
            1,
        ),
        case("single-link-bridge", chain.clone(), 1),
        case(
            "last-link-bridge",
            vec![topic("a", LOGS), topic("b", REFUND), topic("c", &bridge)],
            1,
        ),
        case(
            "two-clusters-and-outlier",
            vec![
                topic("a", LOGS),
                topic("b", REFUND),
                topic("c", similar),
                topic("d", REFUND),
                topic("e", "Облачность ожидается до конца недели."),
            ],
            2,
        ),
    ]);
    let mut expired = chain.clone();
    expired[1].valid_until = Some(0.0);
    cases.push(case("expired-bridge", expired, 0));
    let mut weak = chain;
    weak[1].strength = 0.05_f32.next_down();
    cases.push(case("weak-bridge", weak, 0));
}

fn observations() -> Vec<Value> {
    let mut boundary = vec![row("a", LOGS, &["a:b"]), row("b", LOGS, &["a"])];
    boundary[1].semantic_type = "b:fact".into();
    vec![
        replay(
            "comma-collision",
            vec![row("a", LOGS, &["a", "b"]), row("b", LOGS, &["a,b"])],
            0.0,
            1,
            Some("UP-097"),
        ),
        replay(
            "double-colon-skip",
            vec![row("a", LOGS, &["a::b"]), row("b", LOGS, &["a::b"])],
            0.0,
            0,
            Some("UP-097"),
        ),
        replay(
            "semantic-boundary-collision",
            boundary,
            0.0,
            1,
            Some("UP-097"),
        ),
        replay(
            "cluster-key-order",
            vec![
                topic("a", LOGS),
                topic("b", LOGS),
                topic("c", REFUND),
                topic("d", REFUND),
            ],
            0.0,
            2,
            Some("UP-098"),
        ),
        replay(
            "blank-only",
            vec![row("a", LOGS, &[" "]), row("b", LOGS, &[" "])],
            0.0,
            1,
            Some("UP-067"),
        ),
        replay(
            "duplicate-drop",
            vec![
                row("a", LOGS, &["a", "a", "c", "x"]),
                row("b", LOGS, &["x", "a", "c"]),
            ],
            0.0,
            0,
            Some("UP-067"),
        ),
        replay(
            "duplicate-join",
            vec![
                row("a", LOGS, &["a", "b", "b", "c"]),
                row("b", LOGS, &["a", "b", "b", "d"]),
            ],
            0.0,
            1,
            Some("UP-067"),
        ),
    ]
}

fn main() {
    let mut cases = vec![];
    eligibility(&mut cases);
    validity(&mut cases);
    coarse_keys(&mut cases);
    content(&mut cases);
    println!(
        "{}",
        json!({
            "schemaVersion":1, "upstreamCommit":COMMIT, "sourceAnchor":"src/belief.rs:L1363-L1544",
            "cases":cases, "observations":observations()
        })
    );
}
