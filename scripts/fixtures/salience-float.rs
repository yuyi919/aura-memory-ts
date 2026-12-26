// Optional libm differential checks. The regular suite uses the small upstream fixture.
use std::hint::black_box;
use std::io::{BufWriter, Write};
const ONE: u32 = 0x3f800000;
fn main() {
    let mut out = BufWriter::with_capacity(1 << 16, std::io::stdout().lock());
    let mode = std::env::args().nth(1).unwrap();
    if mode == "log" {
        for bits in 1u32..0x7f800000 {
            let val = black_box(f32::from_bits(bits)).log2();
            out.write_all(&val.to_le_bytes()).unwrap();
        }
        out.flush().unwrap();
        return;
    }
    let mut test = |bits: u32, exponent: f32| {
        if bits == 0 || bits >= 0x7f800000 {
            return;
        }
        let x = black_box(f32::from_bits(bits));
        let y = black_box(exponent);
        for f in [x, y, x.log2(), if x <= 1. { x.powf(y) } else { 0. }] {
            out.write_all(&f.to_le_bytes()).unwrap();
        }
    };
    let mut state = 0x739081e6u32;
    let mut rand = || {
        state ^= state << 13;
        state ^= state >> 17;
        state ^= state << 5;
        state
    };
    let recip = |n: u32| 1. / (n as f32);
    match mode.as_str() {
        "random" => {
            for _ in 0..4_000_000 {
                test(rand() % 0x7f7fffff + 1, recip(rand() % 512 + 1));
                test(rand() % ONE + 1, f32::from_bits(rand() % ONE + 1));
                let n = rand() % 1_000_000 + 1;
                test(
                    (((rand() % n + 1) as f32) / (n as f32)).to_bits(),
                    recip(rand() % 64 + 1),
                );
            }
        }
        "subnormals" => {
            for bits in 1..0x800000 {
                test(bits, recip(rand() % 128 + 1));
            }
        }
        "fusion" => {
            for bits in 0x1fc17ed9 - 128..=0x1fc17ed9 + 128 {
                for n in 2..=512 {
                    test(bits, recip(n));
                }
            }
        }
        "thresholds" => {
            let mut near = |boundary: u32| {
                for offset in -3i32..=3 {
                    let bits = boundary.wrapping_add_signed(offset);
                    if bits > ONE {
                        test(bits, 1.);
                        continue;
                    }
                    for n in [
                        1,
                        2,
                        3,
                        4,
                        5,
                        7,
                        8,
                        16,
                        31,
                        32,
                        33,
                        63,
                        64,
                        65,
                        128,
                        512,
                        65535,
                        16777215,
                        16777216,
                        16777217,
                        16777219,
                        u32::MAX,
                    ] {
                        test(bits, recip(n));
                    }
                    for exp in [
                        1,
                        0x7fffff,
                        0x800000,
                        0x800001,
                        0x3effffff,
                        0x3f000001,
                        ONE - 1,
                    ] {
                        test(bits, f32::from_bits(exp));
                    }
                }
            };
            for b in [
                1,
                0x7fffff,
                0x800000,
                ONE,
                0x7f7fffff,
                0.0957f32.to_bits(),
                (2f32 / 3.).to_bits(),
                (1f32 / 3.).to_bits(),
            ] {
                near(b);
            }
            for e in 1..255 {
                near(e << 23);
                for i in 0..16 {
                    near((e << 23) + (i << 19) + 0x30000);
                }
            }
            for n in [1, 2, 3, 5, 7, 11, 16, 32, 64, 128] {
                for i in 1..=(149 * 64 / n) {
                    let bits = (2f64.powf(-(i as f64) / (64. * recip(n) as f64)) as f32).to_bits();
                    near(bits);
                }
            }
        }
        _ => panic!("expected log, fusion, thresholds, subnormals or random"),
    }
    out.flush().unwrap();
}
