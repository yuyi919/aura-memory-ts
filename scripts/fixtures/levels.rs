use aura::Level;
use serde_json::{json, Value};

fn case(name: &str, value: u8) -> Value {
    let expected = Level::from_value(value).map(|level| {
        assert_eq!(level.to_string(), level.name());
        let next = level.promote();
        if let Some(higher) = next {
            assert!(level < higher);
        }
        json!({
            "value": level.value(),
            "name": level.name(),
            "decayRate": level.decay_rate(),
            "dna": level.to_dna(),
            "identitySdr": level.is_identity_sdr(),
            "next": next.map(|higher| higher.value()),
            "tier": level.tier(),
            "cognitive": level.is_cognitive(),
            "core": level.is_core()
        })
    });
    json!({ "name": name, "input": { "value": value }, "expected": expected })
}

fn main() {
    assert_eq!(Level::default(), Level::Working);
    let fixture = json!({
        "schemaVersion": 1,
        "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
        "sourceAnchor": "src/levels.rs:L18-L120",
        "cases": [
            case("zero", 0),
            case("default-working", Level::default().value()),
            case("decisions", 2),
            case("domain", 3),
            case("identity", 4),
            case("above-identity", 5),
            case("max-u8", u8::MAX)
        ]
    });
    println!("{}", serde_json::to_string_pretty(&fixture).unwrap());
}
