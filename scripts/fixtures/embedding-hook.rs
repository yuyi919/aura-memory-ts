// Exercise the real native callback on successful stores and business-time reads.
// Keep the callback trace and returned contents, not the time-dependent trust scores.
use aura::{
    embedding::{EmbedKind, Embedder},
    Aura, Level,
};
use serde_json::{json, Value};
use std::sync::{Arc, Mutex};

struct Probe {
    docs: [Option<Vec<f32>>; 2],
    query: Option<Vec<f32>>,
    calls: Mutex<Vec<(&'static str, String)>>,
}
impl Embedder for Probe {
    fn embed(&self, text: &str, kind: EmbedKind) -> Option<Vec<f32>> {
        let (name, vector) = match kind {
            EmbedKind::Document => ("document", &self.docs[usize::from(text == "harbor")]),
            EmbedKind::Query => ("query", &self.query),
        };
        self.calls.lock().unwrap().push((name, text.into()));
        vector.clone()
    }
}

fn sample(
    name: &str,
    enabled: bool,
    docs: [Option<Vec<f32>>; 2],
    query: Option<Vec<f32>>,
) -> Value {
    let dir = tempfile::tempdir().unwrap();
    let aura = Aura::open(dir.path().to_str().unwrap()).unwrap();
    let probe = Arc::new(Probe {
        docs,
        query,
        calls: Mutex::default(),
    });
    if enabled {
        aura.set_embedder(Some(probe.clone()));
    }
    let mut documents = Vec::new();
    let mut saved = Vec::new();
    for (i, text) in ["quartz", "harbor"].into_iter().enumerate() {
        documents.push(json!({"content":text,"vector":probe.docs[i]}));
        let record = aura
            .store_temporal(text, None, None, Some(Level::Working), None, Some("lab"))
            .unwrap();
        saved.push(record.content);
    }
    let text = "🪐";
    let hits = aura
        .recall_as_of(text, 100.0, Some(2), Some(0.0), Some(false), Some(&["lab"]))
        .unwrap();
    let contents: Vec<_> = hits.into_iter().map(|(_, r)| r.content).collect();
    let calls = probe.calls.lock().unwrap().clone();
    json!({"name":name,"input":{"enabled":enabled,"documents":documents,"query":text,"vector":probe.query},"expected":{"saved":saved,"calls":calls,"contents":contents}})
}

fn main() {
    let x = || Some(vec![1.0, 0.0]);
    let y = || Some(vec![0.0, 1.0]);
    let cases = [
        sample("no provider", false, [x(), y()], y()),
        sample("no documents embedded", true, [None, None], x()),
        sample("document then query", true, [x(), y()], y()),
        sample("second document unavailable", true, [x(), None], x()),
        sample("query unavailable", true, [x(), y()], None),
        sample(
            "missing vector and empty vector",
            true,
            [None, Some(vec![])],
            x(),
        ),
        sample(
            "wrong dimension still stored",
            true,
            [x(), Some(vec![1.0])],
            x(),
        ),
        sample(
            "query dimension mismatch",
            true,
            [x(), y()],
            Some(vec![1.0]),
        ),
    ];
    println!(
        "{}",
        serde_json::to_string_pretty(&json!({
            "schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/embedding.rs:L15-L27","cases":cases
        }))
        .unwrap()
    );
}
