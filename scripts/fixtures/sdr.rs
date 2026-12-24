// Copy to examples/sdr.rs in the pinned Aura tree, then run
// cargo run --frozen --locked --no-default-features --example sdr
use aura::{
    index::InvertedIndex,
    sdr::{SDRInterpreter, SDR_ENCODING_VERSION},
};
use serde_json::{json, Value};

// Keep ordinary vectors readable. Pack large ones as a zone-relative bitmap
// (first hexadecimal digit = lowest four positions, least significant bit first).
fn positions(bits: &[u16], (start, end): (usize, usize)) -> Value {
    if bits.len() <= 128 {
        return json!(bits);
    }
    let mut packed = vec![0u32; (end - start) / 4];
    for &bit in bits {
        let offset = bit as usize - start;
        packed[offset / 4] |= 1 << (offset % 4);
    }
    json!(packed
        .into_iter()
        .map(|n| char::from_digit(n, 16).unwrap())
        .collect::<String>())
}

fn case(name: &str, lite: bool, text: &str, record: &str) -> Value {
    let sdr = if lite {
        SDRInterpreter::lite()
    } else {
        SDRInterpreter::default()
    };
    let query = sdr.query_sdr(text);
    let score = |protected| sdr.query_similarity(&query, &sdr.text_to_sdr(record, protected));
    json!({
        "name": name, "input": {"lite":lite, "text":text, "record":record},
        "expected":{
            "general":positions(&query.general, sdr.general_range),
            "protected":positions(&query.protected, sdr.protected_range),
            "generalScore":score(false), "protectedScore":score(true)
        }
    })
}

fn search(
    name: &str,
    length: u16,
    top_k: usize,
    min_overlap: u32,
    rows: &[(&str, u16, usize)],
) -> Value {
    let index = InvertedIndex::new("unused");
    let query: Vec<_> = (0..length).collect();
    let mut records = Vec::new();
    for &(id, start, step) in rows {
        index.add(id, &(start..length).step_by(step).collect::<Vec<_>>());
        records.push(json!({"id":id,"start":start,"step":step}));
    }
    let expected: Vec<_> = index
        .search(&query, top_k, min_overlap)
        .into_iter()
        .map(|(id, overlap)| json!({"id":id,"overlap":overlap}))
        .collect();
    json!({
        "name":name, "input":{"records":records,"length":length,"topK":top_k,"minOverlap":min_overlap},
        "expected":expected
    })
}

fn main() {
    let dense: String = (0..150).map(|n| format!("m{n:03}")).collect();
    let cases = [
        case("empty", false, "", ""),
        case("Unicode white space", true, "\u{85}\t\u{3000}", "nonempty"),
        case("single ASCII digit", false, " 7 ", "7"),
        case("two digits", true, "42", "4"),
        case("three scalars", false, "Ä9🌌", "Ä9"),
        case("ASCII mixed digit", false, " A9bC\n", "a9bd"),
        case("non-ASCII digit", true, "记７忆𐀀", "记7忆𐀀"),
        case("trim retains BOM", false, "\u{85}\u{feff}X\u{85}", "x"),
        case("expanded lower case", true, "İAΣ", "i\u{307}aς"),
        case("case-ignorable mark", false, "A\u{301}Σ", "a\u{301}ς"),
        case("four supplementary scalars", false, "🌌𐀀🌄𐀁", "🌌𐀀🌄"),
        case("repeated grams", true, &"z".repeat(400), "zzzz"),
        case("sampled full", false, &dense, &dense[..300]),
        case("sampled lite", true, &dense, &dense[..300]),
    ];
    let ties = [("a", 0, 3), ("b", 1, 3), ("c", 2, 3), ("d", 0, 3)];
    let mixed = [
        ("a", 0, 1),
        ("b", 1, 2),
        ("c", 2, 3),
        ("d", 3, 4),
        ("e", 2, 5),
        ("f", 0, 6),
        ("g", 5, 8),
        ("h", 7, 9),
    ];
    let index_cases = [
        search("count all 128", 128, 10, 1, &ties),
        search("unstable rarity ties", 270, 10, 1, &ties),
        search("minimum overlap", 270, 10, 64, &ties),
        search("256 after top ten", 270, 11, 1, &ties),
        search("256 at top fifty", 800, 50, 1, &ties),
        search("512 after top fifty", 800, 51, 1, &ties),
        search("deep cutoff", 3901, 51, 1, &mixed),
        search("network13", 130, 10, 1, &mixed),
        search(
            "network9",
            132,
            10,
            1,
            &[("base", 0, 1), ("a", 0, 19), ("b", 1, 19), ("c", 0, 20)],
        ),
        search("mixed postings", 174, 10, 1, &mixed),
        search(
            "insertion order and repeated ID",
            9,
            1,
            1,
            &[("z", 1, 2), ("a", 0, 1), ("z", 0, 2)],
        ),
    ];
    println!(
        "{}",
        json!({
            "schemaVersion":1, "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/sdr.rs:L14-L492", "encodingVersion":SDR_ENCODING_VERSION, "cases":cases,
            "indexAnchor":"src/index.rs:L55-L252", "indexCases":index_cases
        })
    );
}
