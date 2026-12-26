mod signals {
    #![allow(dead_code)]
    include!("epistemic-signals.rs");
    pub fn scan() {
        use rand::{Rng, SeedableRng};
        for seed in 0..96u64 {
            let mut rng = rand::rngs::StdRng::seed_from_u64(seed + 254);
            let size = rng.gen_range(33..159);
            let mut rows: Vec<_> = (0..size)
                .map(|i| {
                    let id = format!("i{i:04}");
                    let mut r = fact(&id);
                    r.semantic_type = ["fact", "decision", "contradiction", "preference", "ζ"]
                        [rng.gen_range(0..5)]
                    .into();
                    r.level = [
                        Level::Working,
                        Level::Decisions,
                        Level::Domain,
                        Level::Identity,
                    ][rng.gen_range(0..4)];
                    r.strength = if rng.gen_bool(0.94) { 0.8 } else { 0.01 };
                    r.confidence = rng.gen();
                    r.volatility = rng.gen();
                    r.conflict_mass = rng.gen_range(0..100);
                    r.support_mass = if rng.gen_bool(0.5) {
                        rng.gen()
                    } else {
                        rng.gen_range(0..100)
                    };
                    r.tags = (0..rng.gen_range(1..9))
                        .map(|_| {
                            if rng.gen_bool(0.7) {
                                format!("freq-{}", rng.gen_range(0..4))
                            } else {
                                format!("rare-{}", rng.gen_range(0..35))
                            }
                        })
                        .collect();
                    r
                })
                .collect();
            for i in 0..size {
                for _ in 0..rng.gen_range(0..6) {
                    let j = rng.gen_range(0..size);
                    if i == j {
                        continue;
                    }
                    let id = format!("i{j:04}");
                    if rng.gen_bool(0.75) {
                        rows[i].connections.insert(id.clone(), rng.gen());
                    }
                    if rng.gen_bool(0.65) {
                        rows[i].connection_types.insert(
                            id.clone(),
                            [
                                "associative",
                                "causal",
                                "related",
                                "coactivation",
                                "Conflict",
                            ][rng.gen_range(0..5)]
                            .into(),
                        );
                    }
                }
            }
            for _ in 0..size / 5 {
                let i = rng.gen_range(0..size);
                let j = rng.gen_range(0..size);
                if i != j {
                    rows[i].add_typed_connection(&format!("i{j:04}"), 0.7, "conflict");
                    rows[j].add_typed_connection(&format!("i{i:04}"), 0.7, "conflict");
                }
            }
            println!("{}", replay(&format!("graph-{seed}"), &mut graph(rows), 2));
        }
    }
}
fn main() {
    signals::scan()
}
