// Retain the original output, including over-limit orders. Each digit is a
// zero-based input position. One output for each lexicographic permutation.
#[allow(dead_code)]
mod pages {
    include!("belief-rerank.rs");

    fn enumerate(
        page: &[(f32, Record)],
        engine: &BeliefEngine,
        order: &mut Vec<usize>,
        outputs: &mut Vec<String>,
    ) {
        let n = page.len();
        if order.len() < n {
            for i in 0..n {
                if !order.contains(&i) {
                    order.push(i);
                    enumerate(page, engine, order, outputs);
                    order.pop();
                }
            }
            return;
        }
        let mut scored = page.to_vec();
        for (rank, &original) in order.iter().enumerate() {
            scored[original].0 = (n - rank) as f32;
        }
        let report = apply_belief_rerank(&mut scored, engine, n);
        assert!(report.was_applied);
        let raw: String = scored.iter().map(|(_, row)| row.id.as_str()).collect();
        assert_eq!(raw.len(), n);
        outputs.push(raw);
    }

    pub fn emit() {
        let mut cases = vec![];
        for n in 4..=8 {
            let mut engine = BeliefEngine::new();
            let mut page = vec![];
            for i in 0..n {
                let row = record(&i.to_string(), "same text", 0.9);
                bind(&mut engine, &row, Singleton);
                page.push((0.0, row));
            }
            let mut orders = vec![];
            enumerate(&page, &engine, &mut Vec::new(), &mut orders);
            assert_eq!(orders.len(), (1..=n).product::<usize>());
            let blocks: Vec<_> = orders.chunks(12).map(|chunk| chunk.join(" ")).collect();
            cases.push(json!({"input":{"size":n},"expected":{"orders":blocks}}));
        }
        println!(
            "{}",
            json!({"schemaVersion":1,"upstreamCommit":COMMIT,"sourceAnchor":"src/recall.rs:L2027-L2055","cases":cases})
        );
    }
}

fn main() {
    pages::emit()
}
