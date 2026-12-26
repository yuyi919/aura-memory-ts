// In a disposable copy of 739081e6, copy this file to examples/cortex.rs and run
// cargo run --frozen --locked --no-default-features --example cortex
#[path = "../src/cortex.rs"]
mod cortex;

use aura::sdr::SDRInterpreter;
use cortex::{ActiveCortex, ReflexPayload};
use serde_json::{json, Value};

fn bits(value: f32) -> String {
    format!("{:08x}", value.to_bits())
}

fn payload(value: &ReflexPayload) -> Value {
    json!({
        "text": value.text,
        "docId": value.doc_id.to_string(),
        "intensity": bits(value.intensity),
        "coords": value.coords.map(|(x,y,z)| [x,y,z].map(bits))
    })
}

fn signature(indices: &[u32]) -> String {
    format!("0x{:016x}", ActiveCortex::sdr_to_signature(indices))
}

fn raw(name: &str, indices: &[u32]) -> Value {
    json!({
        "name": name,
        "input": {"indices":indices, "text":null, "identity":false, "docId":"0",
                  "intensity":bits(0.0), "coords":null, "hits":0, "misses":0},
        "expected": {"signature":signature(indices), "states":[]}
    })
}

fn sample(
    name: &str,
    text: &str,
    identity: bool,
    id: u64,
    intensity: f32,
    coords: Option<(f32, f32, f32)>,
    (hits, misses): (u32, u32),
) -> Value {
    let sdr = SDRInterpreter::default();
    let encode = |key: &str| -> Vec<u32> {
        sdr.text_to_sdr(key, identity)
            .into_iter()
            .map(u32::from)
            .collect()
    };
    let indices = encode(text);
    let absent = encode("absent key sentinel");
    let original = ReflexPayload::new(text.into(), intensity, coords, id);
    let mut input = payload(&original);
    input["indices"] = json!(indices);
    input["identity"] = json!(identity);
    input["hits"] = json!(hits);
    input["misses"] = json!(misses);

    let cache = ActiveCortex::new();
    let state = |name: &str, result: Option<ReflexPayload>| {
        json!({
            "name": name,
            "contains": cache.contains(&indices),
            "empty": cache.is_empty(),
            "len": cache.len(),
            "stats": cache.stats(),
            "rate": format!("{:016x}",cache.hit_rate().to_bits()),
            "payload": result.as_ref().map(payload)
        })
    };

    let mut states = vec![state("cold", None)];
    cache.insert(&indices, original.clone());
    states.push(state("inserted", None));
    let mut last = None;
    for _ in 0..hits {
        last = cache.get_reflex(&indices);
        assert!(last.is_some());
    }
    for _ in 0..misses {
        assert!(cache.get_reflex(&absent).is_none());
    }
    states.push(state("lookup", last));

    cache.insert(&indices, ReflexPayload::new(text.into(), 0.25, None, 0));
    states.push(state("replacement", cache.get_reflex(&indices)));
    states.push(state("removed", cache.remove(&indices)));
    cache.insert(&indices, original);
    cache.clear();
    states.push(state("cleared", None));
    json!({
        "name": name, "input": input,
        "expected": {"signature":signature(&indices), "states":states}
    })
}

fn main() {
    let tiny = f32::from_bits(1);
    let mut cases = vec![
        raw("empty", &[]),
        raw("single zero", &[0]),
        raw("two zeros", &[0, 0]),
        raw("single max", &[u32::MAX]),
        raw("ascending", &[1, 5, 23, 100, 512]),
        raw("descending", &[512, 100, 23, 5, 1]),
        raw("duplicate", &[1, 5, 23, 23, 100, 512]),
        raw("trailing zero", &[1, 5, 23, 100, 512, 0]),
        raw(
            "word boundaries",
            &[65535, 65536, 0x7fff_ffff, 0x8000_0000, u32::MAX],
        ),
        raw("byte order", &[0x0102_0304, 0x0506_0708]),
        raw("tail bytes", &[0x0102_0304, 0x0506_0708, 0x090a_0b0c]),
    ];
    // An eight-byte length prefix and 62 u32 items occupy exactly 256 bytes.
    for len in [61, 62, 63, 64, 65, 255, 256, 257] {
        cases.push(raw(&format!("range-{len}"), &(0..len).collect::<Vec<_>>()));
    }
    cases.extend([
        sample("no reads", "start", false, 42, 0.95, None, (0, 0)),
        sample("only misses", "hold", true, 99, 1.0, None, (0, 2)),
        sample(
            "single hit",
            "grip",
            false,
            42,
            0.95,
            Some((10.0, 20.0, 30.0)),
            (1, 0),
        ),
        sample("identity zone", "grip", true, 43, 0.9, None, (1, 1)),
        sample(
            "negative zero",
            "7",
            false,
            0,
            -0.0,
            Some((-0.0, 0.0, -1.0)),
            (2, 0),
        ),
        sample(
            "subnormal",
            "记",
            true,
            u64::MAX,
            tiny,
            Some((-tiny, tiny, f32::MIN_POSITIVE)),
            (1, 2),
        ),
        sample(
            "maximum",
            "向左",
            false,
            1 << 63,
            f32::MAX,
            Some((f32::MAX, f32::MIN, tiny)),
            (2, 1),
        ),
        sample("minimum", "停", true, (1 << 63) - 1, f32::MIN, None, (1, 3)),
        sample("tie down", "go", true, (1 << 53) + 1, 0.3, None, (1, 15)),
        sample(
            "tie up",
            "返回",
            false,
            (1 << 53) - 1,
            0.7,
            Some((0.1, 0.2, 0.3)),
            (3, 13),
        ),
        sample(
            "preserve whitespace",
            "\t GO 42 \n",
            true,
            1 << 53,
            0.0,
            None,
            (5, 2),
        ),
        sample("combining", "Cafe\u{301}", false, 1, -tiny, None, (1, 6)),
        sample(
            "astral",
            "测试🚦A1",
            true,
            2,
            0.1,
            Some((1.0, -2.5, 3.75)),
            (11, 5),
        ),
        sample(
            "lowercase expansion",
            "İzmir",
            false,
            3,
            f32::MIN_POSITIVE,
            None,
            (7, 10),
        ),
        sample("repeated grams", "zzzzzzzz", false, 4, -0.5, None, (15, 1)),
        sample(
            "sampled identity",
            "Switch to the quiet workspace after 18:30",
            true,
            5,
            0.8,
            None,
            (9, 2),
        ),
    ]);
    println!(
        "{}",
        json!({
            "schemaVersion":1,
            "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/cortex.rs:L47-L216",
            "cases":cases
        })
    );
}
