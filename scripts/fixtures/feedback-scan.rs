#[allow(dead_code)]
mod scan {
    include!("layer-feedback.rs");

    pub fn sample() {
        let mut state = 429u32;
        let mut next = || {
            state = state.wrapping_mul(1664525).wrapping_add(1013904223);
            (state >> 8) as f32 / 16777216.0
        };
        for i in 0..4096 {
            let c = 0.25 + 0.5 * next();
            let b = belief("b", c, next() * 2., next(), 3.);
            let action = [Avoid, VerifyFirst, Warn, Prefer, Recommend][i % 5];
            let hint_state = if i % 2 == 0 { Stable } else { Candidate };
            let p = hint("p", action, hint_state, next(), &["b"]);
            let kind = [
                CausalState::Candidate,
                CausalState::Rejected,
                CausalState::Stable,
            ][i % 3];
            let q = pattern(
                "q",
                kind,
                next(),
                (next() * 1024.) as usize,
                (next() * 1024.) as usize,
                Some("b"),
                None,
            );
            let row = replay(&i.to_string(), vec![b], vec![p], vec![q]);
            println!("{row}");
        }
    }
}

fn main() {
    scan::sample()
}
