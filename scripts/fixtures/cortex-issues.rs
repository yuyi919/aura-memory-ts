#[path = "../src/cortex.rs"]
mod cortex;
use aura::sdr::SDRInterpreter;
use cortex::{ActiveCortex, ReflexPayload};
use serde_json::{json, Value};
use std::collections::HashSet;
fn payload(text: &str, i: u32) -> ReflexPayload {
    ReflexPayload::new(text.to_string(), 0.75, None, i as u64)
}
fn code(text: &str) -> Vec<u32> {
    SDRInterpreter::default()
        .text_to_sdr(text, false)
        .into_iter()
        .map(u32::from)
        .collect()
}
fn at_capacity(keys: &[Vec<u32>], replace: bool) -> Value {
    let c = ActiveCortex::new();
    for (i, k) in keys.iter().take(10000).enumerate() {
        c.insert(k, payload(&format!("{i:04}"), i as u32));
        assert_eq!(c.get_reflex(k).unwrap().doc_id, i as u64);
    }
    assert_eq!(c.len(), 10000);
    let target = if replace { 9999 } else { 10000 };
    c.insert(&keys[target], payload(&format!("{target:04}"), u32::MAX));
    let present = keys
        .iter()
        .enumerate()
        .filter_map(|(i, k)| c.contains(k).then_some(i))
        .collect::<Vec<_>>();
    assert!(present.windows(2).all(|p| p[1] == p[0] + 1));
    let first = present[0];
    let last = present.last().unwrap();
    let stats = c.stats();
    let doc = c.get_reflex(&keys[target]).unwrap().doc_id.to_string();
    json!({"issue":"UP-114","name":if replace{"replace"}else{"new"},"input":{"target":target},"expected":{"stats":stats,"first":first,"last":last,"docId":doc,"len":c.len()}})
}

fn tied() -> Value {
    let c = ActiveCortex::new();
    for i in 0..2 {
        c.insert(&[i], payload("anchor", i));
    }
    let first = c.get_reflex(&[0]).unwrap();
    let second = c.get_reflex(&[0]).unwrap();
    let never = c.remove(&[1]).unwrap();
    let debug = |p: ReflexPayload| format!("{p:?}");
    json!({"issue":"UP-115","name":"first-access","input":{"order":[0,0]},"expected":{"first":debug(first),"second":debug(second),"never":debug(never)}})
}

fn alias(left: &str, right: &str) -> Value {
    let a = code(left);
    let b = code(right);
    assert_eq!(a, b);
    let c = ActiveCortex::new();
    c.insert(&a, payload(left, 1));
    let before = c.get_reflex(&b).unwrap().text;
    c.insert(&b, payload(right, 2));
    let after = c.get_reflex(&a).unwrap().text;
    json!({"issue":"UP-116","name":left,"input":{"left":left,"right":right},"expected":{"signature":format!("0x{:016x}",ActiveCortex::sdr_to_signature(&a)),"bits":a.len(),"before":before,"after":after,"len":c.len()}})
}
fn experiment() {
    let mut lost = 0;
    let mut first = HashSet::new();
    for _ in 0..64 {
        let c = ActiveCortex::new();
        for i in 0..10000 {
            c.insert(&[i], payload("A", i));
        }
        c.get_reflex(&[0]);
        c.insert(&[10000], payload("B", 10000));
        if !c.contains(&[0]) {
            lost += 1;
        }
        first.insert((0..10000).find(|i| !c.contains(&[*i])).unwrap());
    }
    eprintln!(
        "64 trials: first hit evicted {lost} times, {} distinct lowest evicted IDs",
        first.len()
    );
}
fn main() {
    let keys = (0..=10000)
        .map(|n| code(&format!("{n:04}")))
        .collect::<Vec<_>>();
    let cases = vec![
        at_capacity(&keys, false),
        at_capacity(&keys, true),
        tied(),
        alias("PIN AbC123", "pin abc123"),
        alias(" USD vs USd ", "USD vs USd"),
        alias("Ω", "ω"),
    ];
    if std::env::var_os("CORTEX_DIAGNOSTICS").is_some() {
        experiment();
    }
    println!(
        "{}",
        json!({"schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f","sourceAnchor":"src/cortex.rs:L100-L172","cases":cases})
    );
}
