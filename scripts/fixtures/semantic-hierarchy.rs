use aura::semantic::ConceptGraph;
use serde_json::{json, Value};
use std::collections::BTreeSet;

fn default_entries() -> Vec<Value> {
    // ConceptGraph has no key iterator. Read only the vocabulary from the pinned
    // add_chain calls. Keep both neighbor lists in the order returned by Rust.
    let mut words = BTreeSet::new();
    let mut chains = 0;
    for line in include_str!("../src/semantic/concepts.rs").lines() {
        if let Some(args) = line.trim().strip_prefix("self.add_chain(&") {
            let chain: Vec<&str> = serde_json::from_str(args.strip_suffix(");").unwrap()).unwrap();
            words.extend(chain);
            chains += 1;
        }
    }
    let graph = ConceptGraph::new();
    assert_eq!(chains, 74);
    assert_eq!(words.len(), 120);
    assert_eq!(graph.len(), words.len());

    let mut entries = Vec::new();
    let mut edges = 0;
    for word in words {
        let parents = graph.get_parents(word);
        let children = graph.get_children(word);
        assert!(!parents.is_empty() || !children.is_empty());
        edges += parents.len();
        entries.push(json!({"word": word, "parents": parents, "children": children}));
    }
    assert_eq!(edges, 116);
    entries
}

fn case(
    name: &str,
    defaults: bool,
    chains: &[&[&str]],
    pairs: &[(&str, &str)],
    (word, other): (&str, &str),
    text: &str,
    depth: usize,
) -> Value {
    let mut graph = if defaults {
        ConceptGraph::new()
    } else {
        ConceptGraph::empty()
    };
    for chain in chains {
        graph.add_chain(chain);
    }
    for (child, parent) in pairs {
        graph.add_relation(child, parent);
    }
    json!({
        "name": name,
        "input": {
            "defaults": defaults, "chains": chains, "pairs": pairs,
            "word": word, "other": other, "text": text, "depth": depth
        },
        "expected": {
            "parents": graph.get_parents(word),
            "children": graph.get_children(word),
            "ancestors": graph.get_ancestors(word, depth),
            "descendants": graph.get_descendants(word, depth),
            "upward": graph.expand_upward(text, depth),
            "downward": graph.expand_downward(text, depth),
            "related": graph.is_a(word, other, depth),
            "size": graph.len(),
            "empty": graph.is_empty()
        }
    })
}

fn main() {
    let cases = [
        case(
            "zero-depth",
            true,
            &[],
            &[],
            ("Mammal", "animal"),
            "\tDOG   mammal\n",
            0,
        ),
        case(
            "direct-neighbor-order",
            true,
            &[],
            &[],
            ("VEHICLE", "Object"),
            "Vehicle vehicle, car",
            1,
        ),
        case(
            "depth-first-branches",
            true,
            &[],
            &[],
            ("Animal", "ENTITY"),
            "Animal dog CAT dog",
            2,
        ),
        case(
            "one-hop-short",
            true,
            &[],
            &[],
            ("person", "entity"),
            "Person LIVING_THING",
            4,
        ),
        case(
            "exact-depth",
            true,
            &[],
            &[],
            ("person", "entity"),
            "Person ENTITY",
            5,
        ),
        case(
            "extend-defaults",
            true,
            &[&["Beagle", "Dog", "MAMMAL"]],
            &[("Husky", "DOG")],
            ("dog", "animal"),
            "DOG Beagle",
            2,
        ),
        case(
            "empty-identity",
            false,
            &[],
            &[],
            ("Dog", "DOG"),
            " Dog  Animal ",
            0,
        ),
        case(
            "short-chains",
            false,
            &[&[], &["Solo"]],
            &[],
            ("Solo", "other"),
            " \t\n\u{85}\u{3000}",
            3,
        ),
        case(
            "multiple-parents-and-repeated-edges",
            false,
            &[&["Z", "Mid", "Right", "X"], &["A", "mid", "Left", "Y"]],
            &[("MID", "RIGHT"), ("z", "MID"), ("Mid", "Center")],
            ("MID", "y"),
            "MID Z",
            3,
        ),
        case(
            "cycle",
            false,
            &[&["red", "green", "blue"]],
            &[("Blue", "Red")],
            ("RED", "blue"),
            "Red blue",
            8,
        ),
        case(
            "self-loop",
            false,
            &[],
            &[("Alias", "ALIAS")],
            ("ALIAS", "alias"),
            "Alias",
            2,
        ),
        case(
            "unicode-case-and-whitespace",
            false,
            &[&["CAFÉ", "İ", "ΟΣ", "咖啡"]],
            &[],
            ("i\u{307}", "ος"),
            "\u{85}Café\u{a0}İ\u{2003}i\u{307}\u{2028}ΟΣ\u{3000}οσ 咖啡 \u{feff}Café\r\n",
            3,
        ),
        case(
            "literal-keys",
            false,
            &[&["__proto__", "constructor", "Two Words"]],
            &[],
            ("Two Words", "__proto__"),
            "__proto__ Constructor Two Words",
            2,
        ),
    ];
    println!(
        "{}",
        json!({
            "schemaVersion": 1,
            "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor": "src/semantic/concepts.rs:L24-L327",
            "entries": default_entries(),
            "cases": cases
        })
    );
}
