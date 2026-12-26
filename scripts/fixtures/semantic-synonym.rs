use aura::semantic::SynonymExpander;
use serde_json::{json, Value};

fn case(
    name: &str,
    defaults: bool,
    groups: &[&[&str]],
    pairs: &[(&str, &str)],
    text: &str,
    limit: usize,
    (left, right): (&str, &str),
) -> Value {
    let mut lexicon = if defaults {
        SynonymExpander::new()
    } else {
        SynonymExpander::empty()
    };
    for group in groups {
        lexicon.add_group(group);
    }
    for (a, b) in pairs {
        lexicon.add_pair(a, b);
    }
    json!({
        "name": name,
        "input": {
            "defaults": defaults, "groups": groups, "pairs": pairs,
            "text": text, "limit": limit, "left": left, "right": right
        },
        "expected": {
            "expanded": lexicon.expand_text(text, limit),
            "synonyms": lexicon.get_synonyms(left),
            "related": lexicon.are_synonyms(left, right),
            "size": lexicon.len(),
            "empty": lexicon.is_empty()
        }
    })
}

fn main() {
    let lexicon = SynonymExpander::new();
    // Only words() iterates a HashMap. Preserve the insertion order of each neighbor list.
    let mut words = lexicon.words();
    words.sort_unstable();
    assert_eq!(words.len(), 316);
    let entries: Vec<_> = words
        .iter()
        .map(|word| json!({"word": word, "synonyms": lexicon.get_synonyms(word)}))
        .collect();

    let cases = [
        case(
            "per-word-limit",
            true,
            &[],
            &[],
            "Car FAST happy",
            2,
            ("CAR", "vehicle"),
        ),
        case(
            "repeat-original-and-neighbor",
            true,
            &[],
            &[],
            "Car AUTO car",
            1,
            ("Auto", "CAR"),
        ),
        case(
            "zero-limit",
            true,
            &[],
            &[],
            "\tGood   morning\ncar ",
            0,
            ("good", "CAR"),
        ),
        case(
            "overlapping-defaults",
            true,
            &[],
            &[],
            "PROGRAM work client poor",
            10,
            ("Program", "SCRIPT"),
        ),
        case(
            "no-transitive-defaults",
            true,
            &[],
            &[],
            "code software",
            8,
            ("code", "software"),
        ),
        case(
            "multiword-key",
            true,
            &[],
            &[],
            "NEVER not ever",
            1,
            ("Not Ever", "never"),
        ),
        case(
            "punctuation-and-names",
            true,
            &[],
            &[],
            "Ada car, (car) Car! car",
            1,
            ("car,", "auto"),
        ),
        case(
            "unicode-whitespace",
            true,
            &[],
            &[],
            "\u{85}Car\u{a0}car\u{2003}DB\u{2028}fast\u{3000}good\r\n",
            1,
            ("db", "DATABASE"),
        ),
        case(
            "bom-is-not-whitespace",
            true,
            &[],
            &[],
            "\u{feff}car fast\u{feff}",
            2,
            ("\u{feff}car", "auto"),
        ),
        case(
            "whitespace-only",
            true,
            &[],
            &[],
            " \t\n\u{85}\u{3000}",
            2,
            ("Unknown", "Other"),
        ),
        case(
            "empty-identity",
            false,
            &[],
            &[],
            "  CAR   auto\tCar ",
            4,
            ("Ada", "ADA"),
        ),
        case(
            "singleton-group",
            false,
            &[&[], &["Solo"]],
            &[],
            "SOLO solo",
            2,
            ("Solo", "other"),
        ),
        case(
            "bidirectional-pair",
            false,
            &[],
            &[("Ada", "Augusta")],
            "ADA Augusta",
            2,
            ("augusta", "ADA"),
        ),
        case(
            "overlapping-groups-and-pairs",
            false,
            &[&["Z", "A", "B"], &["c", "a", "D"]],
            &[("E", "a"), ("A", "F")],
            "A z C E f",
            5,
            ("a", "F"),
        ),
        case(
            "no-transitive-pairs",
            false,
            &[],
            &[("A", "B"), ("B", "C")],
            "A C",
            5,
            ("A", "C"),
        ),
        case(
            "extend-defaults",
            true,
            &[&["Auto", "Sedan", "Coupe"]],
            &[("AUTO", "EV")],
            "Auto Coupe EV",
            6,
            ("auto", "ev"),
        ),
        case(
            "unicode-lowercase",
            false,
            &[&["CAFÉ", "Kaffee", "咖啡"]],
            &[("ΟΣ", "End"), ("İ", "Dotted")],
            "cafe Café 咖啡 ΟΣ οσ ς İ i\u{307} i",
            2,
            ("i\u{307}", "DOTTED"),
        ),
        case(
            "literal-property-names",
            false,
            &[&["__proto__", "constructor", "toString"]],
            &[],
            "__proto__ Constructor toString",
            2,
            ("__proto__", "CONSTRUCTOR"),
        ),
    ];
    println!(
        "{}",
        json!({
            "schemaVersion": 1,
            "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor": "src/semantic/synonym.rs:L16-L244",
            "entries": entries,
            "cases": cases
        })
    );
}
