#[allow(dead_code)]
mod scan {
    include!("belief-round.rs");

    fn configurations(mask: usize, at: u64) -> Step {
        let all = [
            ("a", "b"),
            ("a", "c"),
            ("a", "d"),
            ("b", "c"),
            ("b", "d"),
            ("c", "d"),
        ];
        let edges: Vec<_> = all
            .into_iter()
            .enumerate()
            .filter_map(|(i, pair)| (mask & (1 << i) != 0).then_some(pair))
            .collect();
        let rows = vec![
            evidence("a", 0.125),
            evidence("b", 0.25),
            evidence("c", 0.5),
            evidence("d", 1.),
        ];
        step(at, rows, &edges)
    }

    pub fn sample() {
        for before in 0..64 {
            for after in 0..64 {
                let steps = [configurations(before, 0), configurations(after, 1)];
                let result = replay(&steps);
                let summaries:Vec<_>=result.iter().map(|r|{
                    let b=&r["beliefs"][0];
                    json!({"report":r["report"],"winnerIds":b["winnerIds"],"state":b["state"],"stability":b["stability"],"score":b["score"]})
                }).collect();
                println!(
                    "{}",
                    json!({"before":before,"after":after,"content":LOGS,"expected":summaries})
                );
            }
        }
    }
}

fn main() {
    scan::sample()
}
