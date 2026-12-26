// @aura-source src/aura.rs:L4975-L5000
// @aura-source src/background_brain.rs:L1231-L1260
// @aura-issue UP-092 (docs/references/upstream-issues.md#up-092)
use aura::{cognitive_store::CognitiveStore, Aura, Level, Record};
use std::collections::HashMap;

fn main() {
    let current = chrono::Utc::now().to_rfc3339();
    for (field, stamp) in [
        ("missing", None),
        ("invalid", Some("recent")),
        ("current", Some(current.as_str())),
    ] {
        let dir = tempfile::tempdir().unwrap();
        let mut r = Record::new("task notes".into(), Level::Working);
        r.id = "r".into();
        r.tags = vec!["todo-item".into()];
        r.strength = 0.8;
        r.salience = 0.2;
        r.created_at = 1577836800.0;
        let original = "2020-01-01T00:00:00Z";
        r.metadata.insert("timestamp".into(), original.into());
        r.metadata.insert("status".into(), "active".into());
        {
            let store = CognitiveStore::new(dir.path()).unwrap();
            store.append_atomic_upserts(&[r]).unwrap();
            store.close().unwrap();
        }
        let a = Aura::open(dir.path().to_str().unwrap()).unwrap();
        let pre = a.run_maintenance();
        assert_eq!(pre.records_archived, 0);
        assert!(a.get("r").is_some());
        let mut m = HashMap::from([("status".to_string(), "completed".to_string())]);
        if let Some(v) = stamp {
            m.insert("completed_at".into(), v.into());
        }
        let after = a
            .update("r", None, None, None, None, Some(m), None)
            .unwrap()
            .unwrap();
        assert_eq!(
            after.metadata.get("timestamp").map(String::as_str),
            Some(original)
        );
        assert_eq!(
            after.metadata.get("status").map(String::as_str),
            Some("completed")
        );
        assert_eq!(
            after.metadata.get("completed_at").map(String::as_str),
            stamp
        );
        let post = a.run_maintenance();
        let retained = a.get("r").is_some();
        assert_eq!(retained, field == "current");
        assert_eq!(post.records_archived, usize::from(!retained));
        println!(
            "{field} active=0 completed={} retained={retained}",
            post.records_archived
        )
    }
}
