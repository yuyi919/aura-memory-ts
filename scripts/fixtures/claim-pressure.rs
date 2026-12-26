use aura::{belief::BeliefEngine, sdr::SDRInterpreter, Level, Record};
use serde_json::{json, Value};
use std::collections::HashMap;

fn batch(n: usize, prefix: usize, alternate: bool) -> Value {
    let encoder = SDRInterpreter::default();
    let mut records = HashMap::new();
    let mut sdr = HashMap::new();
    let mut degrees = vec![0u64; 65536];
    let mut intersections = 0u64;
    for i in 0..n {
        let id = format!("{i:06}");
        let content = if i < prefix {
            char::from(b'A' + u8::try_from(i).unwrap())
                .to_string()
                .repeat(12)
        } else if alternate && i % 2 == 1 {
            format!("航海仪器观测记录 {id}")
        } else {
            format!("Pilot records {id}")
        };
        let bits = encoder.text_to_sdr(&content, false);
        assert!(!bits.is_empty() && bits.windows(2).all(|w| w[0] < w[1]));
        // For each bit, src/belief.rs:L999-L1036 visits each unordered pair carrying it once.
        for &bit in &bits {
            let d = &mut degrees[usize::from(bit)];
            intersections += *d;
            *d += 1;
        }
        sdr.insert(id.clone(), bits);
        records.insert(id.clone(), record(id, content));
    }
    let groups = components(records, sdr);
    json!({"input":{"n":n,"prefix":prefix,"alternate":alternate},"expected":{"groups":groups,"sharedBitPairs":intersections}})
}

fn record(id: String, content: String) -> Record {
    Record {
        id,
        namespace: "ops".into(),
        tags: vec!["topic".into()],
        semantic_type: "fact".into(),
        created_at: 10.,
        last_activated: 10.,
        strength: 0.75,
        ..Record::new(content, Level::Working)
    }
}

fn components(records: HashMap<String, Record>, sdr: HashMap<String, Vec<u16>>) -> Vec<Vec<usize>> {
    let n = records.len();
    let mut engine = BeliefEngine::new();
    let report = engine.update_with_sdr(&records, &sdr);
    let mut members = HashMap::<_, Vec<usize>>::new();
    for i in 0..n {
        if let Some(b) = engine.belief_for_record(&format!("{i:06}")) {
            members.entry(&b.id).or_default().push(i);
        }
    }
    let mut groups: Vec<_> = members.into_values().collect();
    groups.sort_unstable();
    assert_eq!(groups.len(), report.total_beliefs);
    groups
}

fn bridge(extra: bool) -> Value {
    let before: Vec<Vec<u16>> = vec![
        (0..=9).collect(),
        vec![0, 1, 2, 3, 4, 10, 11, 12, 13, 14],
        vec![10, 15, 16, 17, 18, 19, 20, 21, 22, 23],
        vec![11, 24, 25, 26, 27, 28, 29, 30, 31, 32],
    ];
    let mut middle = vec![10, 11, 12, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42];
    if extra {
        middle.push(49);
    }
    let after = vec![middle, vec![33, 34, 35, 36, 43, 44, 45, 46, 47, 48]];
    let mut records = HashMap::new();
    let mut sdr = HashMap::new();
    let gap = 4096u16;
    for (i, bits) in before
        .iter()
        .cloned()
        .chain((0..gap).map(|j| vec![64 + j]))
        .chain(after.iter().cloned())
        .enumerate()
    {
        let id = format!("{i:06}");
        records.insert(id.clone(), record(id.clone(), format!("Bridge member {i}")));
        sdr.insert(id, bits);
    }
    let groups = components(records, sdr);
    json!({"input":{"before":before,"after":after,"gap":gap},"expected":{"groups":groups}})
}

fn main() {
    let mut cases = Vec::new();
    for n in [16, 32, 64, 128] {
        for prefix in [0, 8, 11] {
            for alternate in [true, false] {
                cases.push(batch(n, prefix, alternate));
            }
        }
    }
    let observations: Vec<_> = [256, 512, 1024]
        .into_iter()
        .map(|n| {
            let mut batch = batch(n, 8, false);
            batch["issue"] = json!("UP-141");
            batch
        })
        .collect();
    println!(
        "{}",
        json!({"schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
    "sourceAnchor":"src/belief.rs:L954-L1056","cases":cases,"bridges":[bridge(false),bridge(true)],"observations":observations})
    );
}
