use aura::{
    index::InvertedIndex,
    lexical::LexicalIndex,
    ngram::NGramIndex,
    recall::{collect_bm25, collect_ngram, collect_sdr, collect_tags, fusion_lists, rrf_fuse},
    sdr::SDRInterpreter,
    storage::{AuraStorage, StoredHeader, StoredRecord},
    Level, Record,
};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};

fn results(list: &[(String, f32)]) -> Vec<Value> {
    list.iter()
        .map(|(id, score)| json!({"id":id, "score":score}))
        .collect()
}

// Keep the store directory alive for both direct collectors and the complete recall pipeline.
pub struct Corpus {
    pub storage: AuraStorage,
    pub postings: InvertedIndex,
    pub encoder: SDRInterpreter,
    pub lsh: NGramIndex,
    pub records: HashMap<String, Record>,
    pub tags: HashMap<String, HashSet<String>>,
    pub lexical: LexicalIndex,
    _dir: tempfile::TempDir,
}

pub fn index(data: &Value) -> Corpus {
    let dir = tempfile::tempdir().unwrap();
    let storage = AuraStorage::new(dir.path()).unwrap();
    let postings = InvertedIndex::new(dir.path());
    let encoder = SDRInterpreter::default();
    let mut lsh = NGramIndex::new(None, None);
    let mut records = HashMap::new();
    let mut tags: HashMap<String, HashSet<String>> = HashMap::new();
    for row in data["documents"].as_array().unwrap() {
        let id = row["id"].as_str().unwrap();
        let text = row["content"].as_str().unwrap();
        let record = Record {
            id: id.into(),
            namespace: "lab".into(),
            tags: row
                .get("tags")
                .map(|t| serde_json::from_value(t.clone()).unwrap())
                .unwrap_or_default(),
            created_at: 0.0,
            last_activated: 0.0,
            ..Record::new(text.into(), Level::Working)
        };
        // aura.rs:1934–1943 uses original tag strings as keys, not lowercase aliases.
        for tag in &record.tags {
            tags.entry(tag.clone())
                .or_default()
                .insert(record.id.clone());
        }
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
    Corpus {
        storage,
        postings,
        encoder,
        lsh,
        records,
        tags,
        lexical,
        _dir: dir,
    }
}

pub fn collect(data: &Value, limit: usize) -> Vec<Value> {
    // Keep the struct intact. Its storage must close before _dir is removed.
    let corpus = index(data);
    let mut cases = vec![];
    let ns = &["lab"];
    for row in data["queries"].as_array().unwrap() {
        let query = row["query"].as_str().unwrap();
        let sdr = collect_sdr(
            &corpus.encoder,
            &corpus.postings,
            &corpus.storage,
            &HashMap::new(),
            &corpus.records,
            query,
            limit,
            ns,
        );
        let bm25 = collect_bm25(&corpus.lexical, &corpus.records, query, limit, ns);
        let ngram = collect_ngram(&corpus.lsh, &corpus.records, query, limit, ns);
        let tag_ranked = collect_tags(&corpus.tags, &corpus.records, query, limit, ns);
        let position = (!bm25.is_empty()).then_some(usize::from(!sdr.is_empty()));
        let lists = fusion_lists(
            &corpus.records,
            vec![sdr.clone(), bm25.clone(), ngram.clone(), tag_ranked.clone()],
            position,
            None,
            "equal",
        );
        let fused: Vec<_> = rrf_fuse(&corpus.records, &lists, 0., limit, ns)
            .into_iter()
            .map(|(score, record)| json!({"id":record.id,"score":score}))
            .collect();
        let mut expected = json!({"sdr":results(&sdr),"bm25":results(&bm25),"ngram":results(&ngram),"fused":fused});
        // Keep the original three-way baseline unchanged for corpora without tags.
        if !corpus.tags.is_empty() {
            expected["tags"] = json!(results(&tag_ranked));
        }
        cases.push(json!({"input":{"id":row["id"],"query":query}, "expected": expected}));
    }
    cases
}
