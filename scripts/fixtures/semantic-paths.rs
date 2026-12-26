// Public ConceptGraph queries. Optional --scan emits one row per root, direction and depth.
use aura::semantic::ConceptGraph;
use serde_json::{json, Value};
use std::collections::BTreeSet;

fn query(g: &ConceptGraph, root: &str, depth: usize, down: bool) -> Vec<String> {
    if down {
        g.get_descendants(root, depth)
    } else {
        g.get_ancestors(root, depth)
    }
}

fn scan() {
    let g = ConceptGraph::new();
    let mut words = BTreeSet::new();
    for line in include_str!("../src/semantic/concepts.rs")
        .lines()
        .take(137)
    {
        if let Some(raw) = line
            .trim()
            .strip_prefix("self.add_chain(&")
            .and_then(|s| s.strip_suffix(");"))
        {
            words.extend(serde_json::from_str::<Vec<String>>(raw).unwrap());
        }
    }
    assert_eq!(words.len(), g.len());
    for word in words {
        for depth in 0..=6 {
            for down in [false, true] {
                let result = query(&g, &word, depth, down);
                println!(
                    "{}",
                    json!({"root":word,"depth":depth,"down":down,"result":result})
                );
            }
        }
    }
}

fn observe(
    name: &str,
    issue: &str,
    root: &str,
    depth: usize,
    down: bool,
    edges: &[(&str, &str)],
) -> Value {
    let defaults = edges.is_empty();
    let mut g = if defaults {
        ConceptGraph::new()
    } else {
        ConceptGraph::empty()
    };
    for &(a, b) in edges {
        if down {
            g.add_relation(b, a);
        } else {
            g.add_relation(a, b);
        }
    }
    let found = query(&g, root, depth, down);
    let target = if defaults {
        if down {
            "car"
        } else {
            "object"
        }
    } else {
        "d"
    };
    let related = if down {
        g.is_a(target, root, depth)
    } else {
        g.is_a(root, target, depth)
    };
    json!({"name":name,"issue":issue,"input":{"defaults":defaults,"target":target,"root":root,"depth":depth,"down":down,"edges":edges},
        "expected":{"result":found,"related":related}})
}

fn main() {
    if std::env::args().nth(1).as_deref() == Some("--scan") {
        return scan();
    }
    let diamond = [("a", "b"), ("a", "c"), ("b", "d"), ("c", "d")];
    let shortcut = [("a", "x"), ("x", "b"), ("b", "c"), ("c", "d"), ("a", "b")];
    let cases = [
        observe("shared-parent", "UP-034", "a", 2, false, &diamond),
        observe("shared-child", "UP-034", "a", 2, true, &diamond),
        observe("default-device", "UP-034", "device", 2, false, &[]),
        observe("default-object", "UP-034", "object", 2, true, &[]),
        observe("shortcut-up", "UP-035", "a", 3, false, &shortcut),
        observe("shortcut-down", "UP-035", "a", 3, true, &shortcut),
        observe("default-missing", "UP-035", "object", 3, true, &[]),
    ];
    println!(
        "{}",
        serde_json::to_string_pretty(&json!({
          "schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
          "sourceAnchor":"src/semantic/concepts.rs:L189-L261","cases":cases
        }))
        .unwrap()
    );
}
