// Only the archived clock uses microseconds. JSON inputs use milliseconds.
use aura::{clocks, trust::TrustConfig, Aura, Level, Record};
use serde_json::{json, Value};
use std::time::Duration;

fn snapshot(aura: &Aura, id: &str) -> Value {
    let row = aura.get(id).unwrap();
    let (positive, negative, net) = aura.feedback_stats(id).unwrap();
    json!({
        "activity": {
            "createdAt": row.created_at,
            "lastActivated": row.last_activated,
            "strength": row.strength,
            "activationVelocity": row.activation_velocity,
            "activationCount": row.activation_count
        },
        "feedback": {
            "positive": positive, "negative": negative, "net": net,
            "last": row.metadata.get("feedback_last")
        }
    })
}

fn sample(name: &str, strength: f32, steps: &[(u64, &str)]) -> Value {
    clocks::set(0);
    let dir = tempfile::tempdir().unwrap();
    let aura = Aura::open(dir.path().to_str().unwrap()).unwrap();
    aura.set_trust_config(TrustConfig {
        recency_boost_max: 0.0,
        ..Default::default()
    });
    let namespace = "lab";
    let namespaces = [namespace];
    let scope = Some(namespaces.as_slice());
    let content = "quartz";
    let id = aura
        .store_temporal(
            content,
            None,
            None,
            Some(Level::Working),
            None,
            Some(namespace),
        )
        .unwrap()
        .id;
    aura.update(&id, None, None, None, Some(strength), None, None)
        .unwrap()
        .unwrap();
    let initial = snapshot(&aura, &id);
    assert!(!aura.feedback("missing", true).unwrap());
    assert!(!aura.feedback("missing", false).unwrap());
    assert_eq!(aura.feedback_stats("missing"), None);
    assert_eq!(snapshot(&aura, &id), initial);

    let scores = |page: Vec<(f32, Record)>| {
        json!(page
            .into_iter()
            .map(|(score, row)| {
                assert_eq!(row.id, id);
                score
            })
            .collect::<Vec<_>>())
    };
    let mut inputs = Vec::new();
    let mut outputs = Vec::new();
    for &(micros, action) in steps {
        clocks::set(micros);
        let at = Duration::from_micros(micros).as_secs_f64();
        inputs.push(json!({"ms": micros as f64 / 1000.0, "action": action}));
        let result = match action {
            "positive" | "negative" => json!(aura.feedback(&id, action == "positive").unwrap()),
            "at" => scores(
                aura.recall_at(content, at, Some(1), None, Some(false), None, scope)
                    .unwrap(),
            ),
            "asOf" => {
                let before = snapshot(&aura, &id);
                let page = aura
                    .recall_as_of(content, at, Some(1), None, Some(false), scope)
                    .unwrap();
                assert_eq!(snapshot(&aura, &id), before);
                scores(page)
            }
            _ => unreachable!(),
        };
        let mut after = snapshot(&aura, &id);
        after["result"] = result;
        outputs.push(after);
    }
    aura.close().unwrap();
    json!({
        "name": name,
        "input": {"namespace": namespace, "content": content, "strength": strength, "steps": inputs},
        "expected": {"initial": initial, "steps": outputs}
    })
}

fn main() {
    let threshold = [
        (0, "asOf"),
        (62_500, "negative"),
        (63_000, "asOf"),
        (64_000, "at"),
        (187_500, "positive"),
        (188_000, "at"),
    ];
    let cases = [
        sample("negative just below minimum", 0.25, &threshold),
        sample(
            "negative just above minimum",
            0.25_f32.next_up(),
            &threshold,
        ),
        sample(
            "suppressed activations and recovery at a tie",
            0.5,
            &[
                (1_118_000, "negative"),
                (1_128_000, "asOf"),
                (1_347_000, "at"),
                (86_401_347_000, "at"),
                (86_401_348_000, "positive"),
                (86_401_349_000, "asOf"),
                (172_801_347_000, "at"),
            ],
        ),
        sample(
            "lower clamp and return at the minimum",
            0.125,
            &[
                (0, "negative"),
                (1_000, "negative"),
                (2_000, "at"),
                (3_000, "positive"),
                (4_000, "at"),
                (5_000, "positive"),
                (6_000, "at"),
            ],
        ),
        sample(
            "upper clamp and negative vote with positive balance",
            0.875,
            &[
                (999_500, "positive"),
                (1_000_000, "positive"),
                (1_000_000, "positive"),
                (1_001_000, "negative"),
                (1_002_000, "at"),
            ],
        ),
        sample(
            "clock reversal after activation",
            0.5,
            &[
                (1_700_000_000_118_000, "at"),
                (1_700_000_000_119_000, "negative"),
                (1_910_000, "at"),
                (1_118_000, "positive"),
                (1_118_000, "at"),
            ],
        ),
    ];
    println!(
        "{}",
        serde_json::to_string_pretty(&json!({
            "schemaVersion": 1,
            "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor": "src/aura.rs:L11081-L11153",
            "cases": cases
        }))
        .unwrap()
    );
}
