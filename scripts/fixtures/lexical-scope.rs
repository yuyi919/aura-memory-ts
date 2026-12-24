// Exercise the upstream mutable index and its distinct index/record views.
use aura::{lexical::LexicalIndex, Level, Record};
use serde_json::json;
use std::collections::HashMap;

type Row = (&'static str, &'static str, &'static str);

fn record((id, ns, text): Row) -> Record {
    Record {
        id: id.into(),
        namespace: ns.into(),
        created_at: 0.,
        last_activated: 0.,
        ..Record::new(text.into(), Level::Working)
    }
}

fn main() {
    let documents = [
        ("a", "lab", "alpha"),
        ("b", "lab", "beta amber beta beta"),
        ("c", "lab", "alpha beta"),
        ("d", "private", "alpha alpha alpha"),
        ("e", "lab", "!!!"),
        ("f", "lab", "alpha alpha amber"),
        ("a", "lab", "new_id new_id"),
        ("a", "private", "alpha"),
        ("a", "lab", "…"),
        ("g", "lab", "not indexed"),
        ("b", "private", "alpha"),
        ("c", "private", "beta"),
        ("\u{10000}", "lab", "tie"),
        ("\u{e000}", "lab", "tie"),
        ("h", "lab", "amber alpha beta 𐀀 星"),
        ("i", "lab", "amber beta alpha 𐀀 星"),
    ];
    let view = |rows: &[usize]| -> HashMap<String, Record> {
        rows.iter()
            .map(|&i| (documents[i].0.into(), record(documents[i])))
            .collect()
    };
    let mut cases = Vec::new();
    let mut case = |name: &str,
                    initial: &[usize],
                    remove: &[&str],
                    add: &[usize],
                    visible: &[usize],
                    ns: &[&str],
                    local: bool,
                    query: &str,
                    limit: usize| {
        let mut index = LexicalIndex::from_records(&view(initial));
        let before = index.document_count();
        let removed: Vec<_> = remove.iter().map(|id| index.remove(id)).collect();
        for &i in add {
            let (id, namespace, content) = documents[i];
            index.add(id, content, namespace);
        }
        let records = view(visible);
        let ranked = index.search_with(query, limit, &records, ns, local);
        if !local {
            assert_eq!(ranked, index.search(query, limit, &records, ns));
        }
        let hits: Vec<_> = ranked
            .into_iter()
            .map(|(id, score)| json!({"id":id,"score":score}))
            .collect();
        cases.push(json!({"name":name,"input":{"initial":initial,"remove":remove,"add":add,"visible":visible,
            "namespaces":ns,"localStats":local,"query":query,"limit":limit},
            "expected":{"before":before,"removed":removed,"count":index.document_count(),"hits":hits}}));
    };
    let all = &[0, 1, 2, 3, 4, 5];
    let lab = &["lab"];
    for local in [false, true] {
        case(
            "singleton view",
            &[0, 1],
            &[],
            &[],
            &[0],
            lab,
            local,
            "alpha",
            3,
        );
        case(
            "different df and average",
            all,
            &[],
            &[],
            &[0, 2, 4, 9],
            lab,
            local,
            "BETA alpha ALPHA",
            3,
        );
        case(
            "two namespaces",
            all,
            &[],
            &[],
            &[0, 1, 3, 4],
            &["lab", "private"],
            local,
            "alpha beta",
            2,
        );
        case(
            "namespace repeated",
            all,
            &[],
            &[],
            all,
            &["lab", "lab"],
            local,
            "amber",
            3,
        );
        case(
            "delete and reinsert",
            all,
            &["f", "f", "missing", "e", "a"],
            &[6],
            &[6, 1, 2, 3, 4],
            lab,
            local,
            "new_id alpha amber",
            3,
        );
        case(
            "replace namespace",
            all,
            &[],
            &[7],
            &[7, 1, 2, 3, 4, 5],
            lab,
            local,
            "alpha",
            3,
        );
        case(
            "replace by punctuation",
            all,
            &[],
            &[8],
            all,
            lab,
            local,
            "alpha",
            3,
        );
        case(
            "missing index rows",
            all,
            &[],
            &[],
            &[4, 9],
            lab,
            local,
            "alpha beta",
            3,
        );
        case(
            "float order and content ties",
            &[0, 1, 2, 14, 15],
            &[],
            &[],
            &[0, 1, 2, 14, 15],
            lab,
            local,
            "星 alpha 𐀀 amber beta amber",
            3,
        );
    }
    case(
        "last document removed",
        &[0],
        &["a"],
        &[],
        &[0],
        lab,
        false,
        "alpha",
        5,
    );
    case(
        "new term replaces old",
        &[],
        &[],
        &[0, 6],
        &[6],
        lab,
        false,
        "alpha",
        5,
    );
    case(
        "transferred stats",
        all,
        &[],
        &[7, 10],
        &[7, 10, 2, 3, 4, 5],
        &["private"],
        false,
        "alpha",
        3,
    );
    case("no namespace", all, &[], &[], all, &[], false, "alpha", 3);
    case("empty query terms", all, &[], &[], all, lab, true, "…", 3);
    case("zero limit", all, &[], &[], all, lab, false, "alpha", 0);
    case(
        "equal content by UTF-8 ID",
        &[12, 13],
        &[],
        &[],
        &[12, 13],
        lab,
        true,
        "tie",
        2,
    );
    // A stale identity view can make df > N. This is a low-level index probe only.
    case(
        "stale namespace metadata",
        &[0, 2],
        &[],
        &[],
        &[0, 11],
        lab,
        true,
        "alpha",
        3,
    );
    let rows: Vec<_> = documents
        .iter()
        .map(|(id, ns, content)| json!({"id":id,"namespace":ns,"content":content}))
        .collect();
    println!(
        "{}",
        json!({
            "schemaVersion":1,
            "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/lexical.rs:L10-L244",
            "documents":rows,"cases":cases
        })
    );
}
