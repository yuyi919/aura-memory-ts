// For sub-second boundaries only. Include the upstream functions verbatim and
// supply the SystemTime input. session-expiry.rs independently uses the real clock.
pub use aura::record;
use std::{collections::HashMap, time::Duration};

pub mod tracker {
    mod std {
        pub use ::std::collections;
        pub mod time {
            pub use ::std::time::UNIX_EPOCH;
            use ::std::{cell::Cell, time::Duration};
            thread_local! {static NOW:Cell<Duration>=const {Cell::new(Duration::ZERO)};}
            pub fn set(time: Duration) {
                NOW.set(time);
            }
            pub struct SystemTime;
            impl SystemTime {
                pub fn now() -> ::std::time::SystemTime {
                    UNIX_EPOCH + NOW.get()
                }
            }
        }
    }
    pub use self::std::time::set;
    include!("sessions/tracker.rs");
    pub fn last_activity(sessions: &SessionTracker) -> f64 {
        sessions.sessions["visit"].last_activity
    }
}

fn main() {
    let mut cases = Vec::new();
    for start in [
        0u64,
        1,
        995,
        1_118,
        1_128,
        1_000_000,
        1_000_001,
        1_700_000_000_001,
        2_147_483_000_004,
    ] {
        for elapsed in [1_799_999u32, 1_800_000, 1_800_001] {
            let mut sessions = tracker::SessionTracker::new();
            let mut records = HashMap::new();
            tracker::set(Duration::from_millis(start));
            sessions.track_activation("visit", &[]);
            let last = tracker::last_activity(&sessions);
            tracker::set(Duration::from_millis(start + u64::from(elapsed)));
            let now = tracker::SessionBuffer::new().last_activity;
            sessions.cleanup_stale_sessions(&mut records);
            let expired = sessions.end_session("visit", &mut records).is_empty();
            cases.push(serde_json::json!({
                "name":format!("start-{start}-elapsed-{elapsed}"),
                "input":{"startMillis":start.to_string(),"elapsedMillis":elapsed},
                "expected":{"last":last,"now":now,"expired":expired}
            }));
        }
    }
    println!(
        "{}",
        serde_json::json!({
            "schemaVersion":1,
            "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/graph.rs:L144-L158",
            "clockAnchor":"src/graph.rs:L407-L412",
            "cases":cases
        })
    );
}
