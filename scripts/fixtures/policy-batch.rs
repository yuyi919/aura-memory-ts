mod retractions {
    #![allow(dead_code)]
    include!("policy-retraction.rs");

    fn batch(count: usize, kind: &str, stride: usize) -> Value {
        let mut engine = discover(count, kind);
        let ids: Vec<_> = sorted_hints(&engine)
            .into_iter()
            .map(|h| h.id.clone())
            .collect();
        let mut ops: Vec<_> = (0..count).step_by(stride).collect();
        if stride % 2 == 0 {
            ops.reverse()
        }
        let mut removed = Vec::new();
        for &i in &ops {
            assert!(engine.retract_hint(&ids[i]));
            removed.push(&ids[i]);
        }
        let after = view(&engine);
        let dir = tempfile::tempdir().unwrap();
        let store = PolicyStore::new(dir.path());
        store.save(&engine).unwrap();
        assert_eq!(view(&store.load().unwrap()), after);
        json!({"input":{"count":count,"kind":kind,"ops":ops},
              "expected":{"removed":removed,"after":after}})
    }
    pub fn emit() {
        let mut cases = Vec::new();
        for kind in ["positive", "negative", "neutral", "moderate", "untrusted"] {
            for (count, stride) in [(4, 1), (9, 2), (16, 3), (24, 2)] {
                cases.push(batch(count, kind, stride))
            }
        }
        println!(
            "{}",
            json!({"schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/policy.rs:L254-L261","cases":cases})
        );
    }
}

fn main() {
    retractions::emit()
}
