mod insight_common;

use aura::{Level, Record};
use insight_common::{init, row, sample, AT};
use serde_json::{json, Value};

const DAY: f64 = 86_400.0;
const FLOOR: f32 = 0.05;
// UTF-8 and UTF-16 sort these in opposite orders.
const BMP: &str = "\u{e000}";
const ASTRAL: &str = "🌌";

fn tagged(id: &str, level: Level, tags: &[&str]) -> Record {
    Record {
        level,
        tags: tags.iter().map(|s| s.to_string()).collect(),
        ..row(id)
    }
}

fn activated(id: &str, count: u32, at: f64, strength: f32) -> Record {
    Record {
        activation_count: count,
        last_activated: at,
        strength,
        ..row(id)
    }
}

fn contradiction(id: &str, strength: f32) -> Record {
    Record {
        semantic_type: "contradiction".into(),
        strength,
        ..row(id)
    }
}

fn link(a: &mut Record, b: &mut Record, weight: f32) {
    fn connect(r: &mut Record, peer: &str, weight: f32) {
        r.connections.insert(peer.into(), weight);
        r.connection_types
            .insert(peer.into(), "coactivation".into());
    }
    connect(a, &b.id, weight);
    connect(b, &a.id, weight);
}

fn star(degree: usize) -> Vec<Record> {
    let mut center = row("hub");
    let mut leaves: Vec<_> = (0..degree).map(|i| row(&format!("leaf-{i}"))).collect();
    for leaf in &mut leaves {
        link(&mut center, leaf, 0.125);
    }
    leaves.push(center);
    leaves
}

fn child(id: &str, parent: &str) -> Record {
    Record {
        caused_by_id: Some(parent.into()),
        ..row(id)
    }
}

fn groups(cases: &mut Vec<Value>) {
    use Level::{Decisions, Domain, Identity, Working};
    let a = tagged("a", Working, &["team"]);
    let b = tagged("b", Working, &["team"]);
    let c = tagged("c", Working, &["team"]);
    let d = tagged("d", Decisions, &["team"]);
    let e = tagged("e", Domain, &["team"]);
    let f = tagged("f", Identity, &["team"]);
    cases.extend([
        sample("cluster-two", &[a.clone(), b.clone()]),
        sample("cluster-three", &[c.clone(), a.clone(), b.clone()]),
        sample(
            "cluster-includes-dead",
            &[a.clone(), b, Record { strength: 0.0, ..c }],
        ),
        sample("working-identity", &[f.clone(), a.clone()]),
        sample("without-identity", &[a.clone(), d.clone(), e.clone()]),
        sample("without-working", &[f.clone(), d.clone(), e.clone()]),
        sample("conflict-includes-all-levels", &[f, e, d, a]),
        sample(
            "tag-case-sensitive",
            &[
                tagged("a", Working, &["Team"]),
                tagged("b", Working, &["team"]),
                tagged("c", Identity, &["TEAM"]),
            ],
        ),
        sample(
            "multi-tag-byte-order",
            &[
                tagged(ASTRAL, Working, &[ASTRAL, BMP]),
                tagged("a", Identity, &[BMP, ASTRAL]),
                tagged(BMP, Domain, &[ASTRAL, BMP]),
                tagged("d", Decisions, &[BMP]),
            ],
        ),
    ]);

    for (name, strength) in [
        ("contradiction-below-floor", FLOOR.next_down()),
        ("contradiction-at-floor", FLOOR),
        ("contradiction-above-floor", FLOOR.next_up()),
    ] {
        cases.push(sample(name, &[contradiction("a", strength)]));
    }
    cases.push(sample(
        "contradictions-live-only",
        &[
            contradiction(ASTRAL, FLOOR),
            contradiction("b", 0.0),
            contradiction(BMP, 0.5),
            Record {
                semantic_type: "Contradiction".into(),
                ..row("c")
            },
        ],
    ));
}

fn access(cases: &mut Vec<Value>) {
    let recent = AT - DAY;
    let old = AT - 14.0 * DAY;
    for (name, count, at, strength) in [
        ("hot-two", 2, AT, 0.5),
        ("hot-three", 3, AT, 0.5),
        ("hot-before-one-day", 3, recent.next_up(), 0.5),
        ("hot-exactly-one-day", 3, recent, 0.5),
        ("hot-after-one-day", 3, recent.next_down(), 0.5),
        ("hot-includes-dead", 3, AT, 0.0),
        ("stale-before-fortnight", 0, old.next_up(), 0.5),
        ("stale-exactly-fortnight", 0, old, 0.5),
        ("stale-after-fortnight", 0, old.next_down(), 0.5),
        ("stale-below-floor", 0, old, FLOOR.next_down()),
        ("stale-at-floor", 0, old, FLOOR),
    ] {
        cases.push(sample(name, &[activated("a", count, at, strength)]));
    }
    cases.push(sample(
        "hot-and-stale-groups",
        &[
            activated("z", 3, old, 0.5),
            activated(ASTRAL, 4, AT, 0.5),
            activated("a", 0, 0.0, FLOOR),
            activated(BMP, 3, AT, FLOOR.next_down()),
        ],
    ));
}

fn graph(cases: &mut Vec<Value>) {
    for (name, weight) in [
        ("pair-below-half", 0.5_f32.next_down()),
        ("pair-at-half", 0.5),
        ("pair-above-half", 0.5_f32.next_up()),
        ("pair-round-half-even-down", 0.625),
        ("pair-round-half-even-up", 0.875),
    ] {
        let mut a = row("a");
        let mut b = row("b");
        link(&mut b, &mut a, weight);
        cases.push(sample(name, &[b, a]));
    }
    let mut a = row("a");
    let mut b = row(BMP);
    let mut c = row(ASTRAL);
    link(&mut c, &mut a, 1.0);
    link(&mut c, &mut b, 0.75);
    link(&mut b, &mut a, 0.5);
    cases.push(sample("pairs-byte-order", &[c, b, a]));
    cases.push(sample("hub-nine", &star(9)));
    cases.push(sample("hub-ten", &star(10)));

    let mut rows = star(10);
    rows[0].tags = vec!["shared".into()];
    rows[0].level = Level::Identity;
    rows[0].activation_count = 3;
    rows[1].tags = rows[0].tags.clone();
    rows[1].semantic_type = "contradiction".into();
    rows[1].last_activated = AT - 14.0 * DAY;
    rows[1].caused_by_id = Some(rows[0].id.clone());
    rows[2].tags = rows[0].tags.clone();
    let (leaves, center) = rows.split_at_mut(10);
    link(&mut leaves[0], &mut center[0], 0.625);
    cases.push(sample("all-detectors-in-order", &rows));
}

fn main() {
    init();
    let mut cases = vec![sample("empty", &[]), sample("isolated", &[row("a")])];
    groups(&mut cases);
    access(&mut cases);
    graph(&mut cases);
    cases.extend([
        sample("chain-one-hop", &[child("a", "z"), row("z")]),
        sample(
            "chains-byte-order-roots",
            &[
                child("a", ASTRAL),
                child("c", "b"),
                row(ASTRAL),
                child("b", BMP),
                row(BMP),
            ],
        ),
        sample(
            "cycle-no-root",
            &[child("a", "b"), child("b", "c"), child("c", "a")],
        ),
    ]);
    let mut chain = vec![row("0")];
    for i in 1..=11 {
        chain.push(child(&i.to_string(), &(i - 1).to_string()));
    }
    cases.push(sample("chain-eleven-hops-truncated", &chain));
    println!(
        "{}",
        json!({
            "schemaVersion": 1,
            "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor": "src/insights.rs:L68-L78",
            "cases": cases,
        })
    );
}
