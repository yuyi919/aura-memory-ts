// The upstream tracker reads SystemTime directly. Run this example outside CI.
// Do not replace the wall-clock interval with an edited timeout or seeded output.
use aura::{graph::SessionTracker, Level, Record};
use serde_json::json;
use std::{
    collections::HashMap,
    time::{Duration, SystemTime},
};

pub mod sessions;
use sessions::{counts, snapshot};

fn main() {
    let ids = ["a", "b", "c"].map(String::from);
    let mut records: HashMap<_, _> = ids
        .iter()
        .map(|id| {
            (
                id.clone(),
                Record {
                    id: id.clone(),
                    namespace: "lab".into(),
                    ..Record::new(id.clone(), Level::Working)
                },
            )
        })
        .collect();
    let mut sessions = SessionTracker::new();
    sessions.track_activation("stale", &ids[..2]);
    sessions.track_activation("refreshed", &ids[1..]);
    sessions.cleanup_stale_sessions(&mut records);
    let before = snapshot(&records);
    let start = SystemTime::now();
    let wait = Duration::from_secs(1801);
    std::thread::sleep(wait);
    assert!(start.elapsed().unwrap().as_secs() > 1800);

    sessions.track_activation("refreshed", &[]);
    sessions.track_activation("new", &ids[..1]);
    sessions.cleanup_stale_sessions(&mut records);
    let after = snapshot(&records);
    let stale = sessions.end_session("stale", &mut records);
    let refreshed = sessions.end_session("refreshed", &mut records);
    let fresh = sessions.end_session("new", &mut records);
    assert_ne!(before, after);
    assert!(stale.is_empty());
    assert_eq!(refreshed["pairs_strengthened"], 1);
    assert_eq!(fresh["session_records"], 1);
    println!(
        "{}",
        json!({
            "schemaVersion":1,
            "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/graph.rs:L144-L158",
            "cases":[{
                "name":"only-inactive-sessions-expire",
                "input":{"ids":ids,"namespace":"lab","waitSeconds":u32::try_from(wait.as_secs()).unwrap()},
                "expected":{
                    "before":before,"after":after,
                    "stale":counts(stale),"refreshed":counts(refreshed),"fresh":counts(fresh),
                    "final":snapshot(&records),
                }
            }]
        })
    );
}
