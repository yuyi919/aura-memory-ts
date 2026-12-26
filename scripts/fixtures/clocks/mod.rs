// Only in the archived Rust crate. Each example is a single writer.
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, UNIX_EPOCH};

static MILLIS: AtomicU64 = AtomicU64::new(0);

pub fn set(millis: u64) {
    MILLIS.store(millis, Ordering::SeqCst);
}

pub struct SystemTime;

impl SystemTime {
    pub fn now() -> std::time::SystemTime {
        UNIX_EPOCH + Duration::from_millis(MILLIS.load(Ordering::SeqCst))
    }
}
