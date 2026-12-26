use aura::{belief::BeliefEngine, Level, Record};
use rand::{rngs::StdRng, Rng, SeedableRng};
use std::collections::{BTreeSet, HashMap};

fn run(vectors: Vec<Vec<u16>>) {
    let mut records = HashMap::new();
    let mut lookup = HashMap::new();
    for (i, vector) in vectors.iter().enumerate() {
        let mut r = Record::new("a valid synthetic claim".into(), Level::Working);
        r.id = i.to_string();
        r.tags = vec!["scan".into()];
        r.namespace = "ops".into();
        r.semantic_type = "fact".into();
        r.strength = 1.;
        records.insert(r.id.clone(), r);
        lookup.insert(i.to_string(), vector.clone());
    }
    let mut engine = BeliefEngine::new();
    let report = engine.update_with_sdr(&records, &lookup);
    let mut groups: HashMap<_, Vec<_>> = HashMap::new();
    for i in 0..vectors.len() {
        if let Some(group) = engine.belief_for_record(&i.to_string()) {
            groups.entry(&group.id).or_default().push(i);
        }
    }
    let mut members: Vec<_> = groups.into_values().collect();
    members.sort();
    assert_eq!(members.len(), report.total_beliefs);
    println!("{}", serde_json::to_string(&(vectors, members)).unwrap())
}

fn main() {
    let mut rng = StdRng::seed_from_u64(427);
    for i in 0..128 {
        let count = rng.gen_range(2..96);
        let range = [40, 108, 1200, 65536][i % 4];
        let vectors = (0..count)
            .map(|_| {
                let n = rng.gen_range(0..40);
                let mut bits: BTreeSet<_> =
                    (0..n).map(|_| rng.gen_range(0..range) as u16).collect();
                if rng.gen_bool(0.25) {
                    bits.insert(65535);
                }
                bits.into_iter().collect()
            })
            .collect();
        run(vectors);
    }
    let mut large: Vec<_> = (0u16..=8300).map(|i| vec![i]).collect();
    large[4096] = vec![0, 4096];
    large[8192] = vec![4096, 8192];
    large[8300] = vec![8192, 8299];
    run(large);
}
