// Numeric probes for src/belief.rs:L282-L284 and L318-L322.
use std::io::{stdout, BufWriter, Write};
fn main() {
    let mut writer = BufWriter::new(stdout().lock());
    let mode = std::env::args()
        .nth(1)
        .expect("expected log, midpoint or exp");
    if mode == "log" {
        let mut log = |x: f32| writer.write_all(&x.ln().to_le_bytes()).unwrap();
        for n in 1..16_777_216 {
            log(n as f32);
        }
        for bits in 16_777_216.0f32.to_bits()..=2.0f32.powi(56).to_bits() {
            log(f32::from_bits(bits));
        }
        writer.flush().unwrap();
        return;
    }
    if mode == "midpoint" {
        for base in [0x3f00_0000_u32, 0x3c00_0000, 0x3100_0000, 0x0f00_0000, 0] {
            for i in 0..65_536 {
                let v = base + i * 127;
                let middle =
                    (f64::from(f32::from_bits(v)) + f64::from(f32::from_bits(v + 1))) * 0.5;
                let seconds = -middle.ln() * 14.0 * 86400.0;
                for near in seconds.to_bits() - 1..=seconds.to_bits() + 1 {
                    let delta = f64::from_bits(near);
                    let recency = (-(delta / 86400.0) / 14.0).exp() as f32;
                    writer.write_all(&delta.to_le_bytes()).unwrap();
                    writer.write_all(&recency.to_le_bytes()).unwrap();
                }
            }
        }
        writer.flush().unwrap();
        return;
    }
    assert_eq!(mode, "exp");
    let mut test = |x: f64| {
        writer.write_all(&x.to_le_bytes()).unwrap();
        writer.write_all(&(x.exp() as f32).to_le_bytes()).unwrap();
    };
    for x in [
        0.,
        -0.,
        f64::NEG_INFINITY,
        -f64::MIN_POSITIVE,
        -f64::MAX,
        -f64::from_bits(1),
    ] {
        test(x);
    }
    let mut near = |x: f64| {
        for bits in x.to_bits() - 2..=x.to_bits() + 2 {
            test(f64::from_bits(bits))
        }
    };
    for x in [
        -104.,
        -2.0_f64.powi(-54),
        -150.0 * std::f64::consts::LN_2,
        -149.0 * std::f64::consts::LN_2,
    ] {
        near(x)
    }
    for k in 1..=19205 {
        for shift in [-0.5, 0.] {
            near(-(k as f64 + shift) * std::f64::consts::LN_2 / 128.)
        }
    }
    let mut seed = 0xabe18493u64;
    let mut next = || {
        seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1);
        seed
    };
    for _ in 0..200_000 {
        let f = (next() % (0x3f80_0000)) as u32;
        near(((f32::from_bits(f) as f64 + f32::from_bits(f + 1) as f64) * 0.5).ln());
    }
    for _ in 0..1_000_000 {
        test(-104.0 * (next() as f64 / u64::MAX as f64))
    }
    writer.flush().unwrap()
}
