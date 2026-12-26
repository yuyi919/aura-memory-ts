// Public relationship diagnostics, separate from the equivalence samples.
mod insight_common;
use aura::{graph::auto_connect, Level, Record};
use insight_common::{init, input, relationships, row, sample};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap, HashSet};

fn obs(issue: &str, name: &str, rows: &[Record]) -> Value {
    let mut value = sample(name, rows);
    value["issue"] = json!(issue);
    value
}

fn tagged(id: &str, tags: &[&str]) -> Record {
    let mut r = row(id);
    r.tags = tags.iter().map(|s| s.to_string()).collect();
    r
}
fn connected(a: &str, b: &str, w: f32) -> Record {
    let mut r = row(a);
    r.add_typed_connection(b, w, "coactivation");
    r
}

fn branch() -> Value {
    let mut left = row("𐀀");
    let mut right = row("\u{e000}");
    left.caused_by_id = Some("root".into());
    right.caused_by_id = Some("root".into());
    let rows = [row("root"), left, right];
    let mut views = BTreeMap::new();
    for _ in 0..256 {
        let view = relationships(&rows);
        assert_eq!(view.len(), 1);
        let next = view[0]["recordIds"][1].as_str().unwrap().to_owned();
        views.insert(next, view);
    }
    assert_eq!(views.len(), 2);
    json!({"issue":"UP-071","name":"fork","input":input(&rows),"alternatives":views.into_values().collect::<Vec<_>>()})
}

fn main() {
    init();
    let mut cases = vec![
        obs("UP-067", "one-member", &[tagged("a", &["x", "x", "x"])]),
        obs(
            "UP-067",
            "blank-domain",
            &[
                tagged("a", &[" "]),
                tagged("b", &[" "]),
                tagged("c", &[" "]),
            ],
        ),
    ];
    let mut identity = tagged("identity", &["tag"]);
    identity.level = Level::Identity;
    cases.push(obs(
        "UP-067",
        "duplicate-conflict",
        &[tagged("first", &["tag", "tag"]), identity],
    ));
    let mut foreign = tagged("remote", &["shared"]);
    foreign.namespace = "other".into();
    cases.push(obs(
        "UP-068",
        "foreign",
        &[tagged("a", &["shared"]), tagged("b", &["shared"]), foreign],
    ));
    cases.push(obs(
        "UP-068",
        "dangling",
        &[connected("a", "secret", 0.625)],
    ));
    let mut hub = row("hub");
    hub.add_connection("hub", 0.1);
    for i in 0..9 {
        hub.add_connection(&format!("missing-{i}"), 0.2);
    }
    cases.push(obs("UP-068", "missing-hub", &[hub]));
    let mut a = tagged("a", &["red", "new"]);
    let mut b = tagged("b", &["red", "new"]);
    let mut pool = HashMap::from([(a.id.clone(), a.clone())]);
    let index = HashMap::from([
        ("red".into(), HashSet::from(["a".into()])),
        ("new".into(), HashSet::from(["a".into()])),
    ]);
    assert_eq!(auto_connect(&mut b, &index, &mut pool), 1);
    a = pool.remove("a").unwrap();
    assert!(
        a.activation_count == 0
            && b.activation_count == 0
            && b.connection_type("a") == Some("associative")
    );
    cases.push(obs("UP-069", "auto-association", &[a, b]));
    let mut untyped = row("a");
    untyped.add_connection("b", 0.75);
    cases.push(obs("UP-069", "untyped", &[untyped, row("b")]));
    let mut causal = row("a");
    causal.add_typed_connection("b", 0.8, "causal");
    cases.push(obs("UP-069", "causal", &[causal, row("b")]));
    cases.push(obs(
        "UP-070",
        "reverse-only",
        &[connected("b", "a", 0.625), row("a")],
    ));
    cases.push(obs(
        "UP-070",
        "weaker-first",
        &[connected("a", "b", 0.25), connected("b", "a", 0.75)],
    ));
    let fork = branch();
    println!(
        "{}",
        json!({"schemaVersion":1,"sourceAnchor":"src/insights.rs:L68-L78","upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f","cases":cases,"branches":[fork]})
    );
}
