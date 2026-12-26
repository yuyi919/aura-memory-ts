// Sweep the powf primitive from src/semantic/temporal.rs:L266.
// Keep the base opaque so the optimizer cannot replace libm pow with exp2.
use std::hint::black_box;
use std::io::{self, Write};

fn main() {
    let mut out = io::BufWriter::new(io::stdout().lock());
    let mut emit = |x: f64| {
        let y = black_box(2.0f64).powf(black_box(x));
        out.write_all(&x.to_le_bytes()).unwrap();
        out.write_all(&y.to_le_bytes()).unwrap();
    };
    for half in [1.0, 3.0, 7.0, 30.0, 45.0, 365.0, 12.5] {
        for i in 0..=(1076.0 * half) as usize {
            emit(-(i as f64) / half);
        }
    }
    let mut n = 0x89053e2c630d56cd_u64;
    for i in 0..1_500_000 {
        n ^= n << 13;
        n ^= n >> 7;
        n ^= n << 17;
        let x = ((n >> 11) as f64) / ((1u64 << 53) as f64);
        emit(-match i % 4 {
            0 => 1076.0 * x,
            1 => 1021.0 + 54.0 * x,
            2 => x,
            _ => x * 2f64.powi(-((i % 62) + 1)),
        });
    }
    for i in 0..=1076 * 128 * 2 {
        let x = -(i as f64) / 256.0;
        emit(x.next_down());
        emit(x);
        emit(x.next_up().min(-0.0));
    }
    for x in [
        -512.0 / 2.0f64.ln(),
        -2f64.powi(-54) / 2.0f64.ln(),
        -2f64.powi(-54),
        -2f64.powi(-65),
        -1022.0,
        -1023.0,
        -1074.0,
        -1075.0,
    ] {
        for d in -5000..=5000i64 {
            emit(f64::from_bits(x.to_bits().wrapping_add_signed(d)));
        }
    }
}
