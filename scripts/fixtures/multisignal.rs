// Feed fixtures/evaluation/lexical-quality.json to the pinned upstream public functions.
// Labels never reach the collectors. We stop at direct RRF, before graph and trust.
use aura::{
    index::InvertedIndex,
    lexical::LexicalIndex,
    ngram::NGramIndex,
    recall::{collect_bm25, collect_ngram, collect_sdr, fusion_lists, rrf_fuse},
    sdr::SDRInterpreter,
    storage::{AuraStorage, StoredHeader, StoredRecord},
    Level, Record,
};
use serde_json::{json, Value};
use std::{collections::HashMap, io};

fn results(list: &[(String, f32)]) -> Vec<Value> {
    list.iter()
        .map(|(id, score)| json!({"id":id, "score":score}))
        .collect()
}

fn collect(data: &Value, limit: usize) -> Vec<Value> {
    let dir = tempfile::tempdir().unwrap();
    let storage = AuraStorage::new(dir.path()).unwrap();
    let postings = InvertedIndex::new(dir.path());
    let encoder = SDRInterpreter::default();
    let mut lsh = NGramIndex::new(None, None);
    let mut records = HashMap::new();
    for row in data["documents"].as_array().unwrap() {
        let id = row["id"].as_str().unwrap();
        let text = row["content"].as_str().unwrap();
        let record = Record {
            id: id.into(),
            namespace: "lab".into(),
            created_at: 0.0,
            last_activated: 0.0,
            ..Record::new(text.into(), Level::Working)
        };
        let bits = encoder.text_to_sdr(text, false);
        postings.add(id, &bits);
        storage.update_header(StoredHeader::from_record(&StoredRecord {
            id: id.into(),
            dna: String::new(),
            timestamp: 0.,
            intensity: 1.,
            stability: 1.,
            decay_velocity: 0.,
            entropy: 0.,
            sdr_indices: bits,
            text: text.into(),
            offset: 0,
        }));
        lsh.add(id, text);
        assert!(records.insert(record.id.clone(), record).is_none());
    }
    let lexical = LexicalIndex::from_records(&records);
    let mut cases = vec![];
    let ns = &["lab"];
    for row in data["queries"].as_array().unwrap() {
        let query = row["query"].as_str().unwrap();
        let sdr = collect_sdr(
            &encoder,
            &postings,
            &storage,
            &HashMap::new(),
            &records,
            query,
            limit,
            ns,
        );
        let bm25 = collect_bm25(&lexical, &records, query, limit, ns);
        let ngram = collect_ngram(&lsh, &records, query, limit, ns);
        let position = (!bm25.is_empty()).then_some(usize::from(!sdr.is_empty()));
        let lists = fusion_lists(
            &records,
            vec![sdr.clone(), bm25.clone(), ngram.clone(), vec![]],
            position,
            None,
            "equal",
        );
        let fused: Vec<_> = rrf_fuse(&records, &lists, 0., limit, ns)
            .into_iter()
            .map(|(score, record)| json!({"id":record.id,"score":score}))
            .collect();
        cases.push(json!({"input":{"id":row["id"],"query":query},
            "expected":{"sdr":results(&sdr),"bm25":results(&bm25),"ngram":results(&ngram),"fused":fused}}));
    }
    cases
}

fn main() {
    let data: Value = serde_json::from_reader(io::stdin()).unwrap();
    let edges = json!({
        "documents":[
            {"id":"\u{10000}","content":"duplicate"},
            {"id":"\u{e000}","content":"duplicate"},
            {"id":"a","content":"🌌!"},
            {"id":"b","content":"#"}
        ],
        "queries":[
            {"id":"empty","query":"🪐"},
            {"id":"SDR only","query":"🌌!"},
            {"id":"identical text","query":"DUPLICATE"},
            {"id":"partial","query":"duplica"}
        ]
    });
    // For limit=1 the SDR posting pool retains 20 rows before the text and ID tiebreaks.
    let documents: Vec<_> = ('f'..='z')
        .rev()
        .map(|id| json!({"id":id.to_string(),"content":"duplicate"}))
        .collect();
    let mut pool = json!({"documents":documents,"queries":[{"id":"cutoff","query":"duplicate"}]});
    let forward = collect(&pool, 1);
    pool["documents"].as_array_mut().unwrap().reverse();
    let reverse = collect(&pool, 1);
    let result = json!({
        "schemaVersion":1,
        "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
        "sourceAnchor":"src/recall.rs:L353-L398",
        "corpus":"fixtures/evaluation/lexical-quality.json",
        "namespace":"lab", "limit":3, "cases":collect(&data,3),
        "pool":{"documents":documents,"limit":1,"forward":forward[0],"reverse":reverse[0]},
        "edgeDocuments":edges["documents"],"edgeCases":collect(&edges,3)
    });
    println!("{}", serde_json::to_string_pretty(&result).unwrap());
}
