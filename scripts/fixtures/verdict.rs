use aura::belief::{Belief, WorldVerdict};
use aura::consequence::ConsequencePolarity;
use serde_json::{json, Value};

const NS: &str = "lab";

fn snapshot(belief: &Belief) -> Value {
    json!({"namespace": NS, "beliefId": belief.id, "worldVerdict": belief.world_verdict})
}

enum Event {
    Outcome(&'static str, i32),
    ClearRefutation,
}

fn case(name: &str, initial: WorldVerdict, event: Event) -> Value {
    let mut belief = Belief::new(format!("{NS}:orchard:fact"));
    belief.id = "orchard".into();
    assert_eq!(belief.world_verdict, WorldVerdict::default());
    match initial {
        WorldVerdict::EvidenceDebt => (),
        WorldVerdict::Confirmed => assert!(belief.confirm_by_world()),
        WorldVerdict::Refuted => assert!(belief.refute_by_world()),
    }
    assert_eq!(belief.world_verdict, initial);
    let current = snapshot(&belief);
    let mut input = json!({"namespace": NS, "beliefId": belief.id});
    let (changed, polarity) = match event {
        Event::Outcome(consequence, trust) => {
            input["consequence"] = json!(consequence);
            input["trust"] = json!(trust);
            // src/aura.rs:L2185-L2235, for one already identified belief.
            let polarity = ConsequencePolarity::from_consequence(consequence, trust);
            let changed = match polarity {
                ConsequencePolarity::Supports => belief.confirm_by_world(),
                ConsequencePolarity::Refutes => belief.refute_by_world(),
                ConsequencePolarity::Inconclusive => false,
            };
            (changed, Some(polarity))
        }
        Event::ClearRefutation => {
            input["reason"] = json!("The earlier test used a faulty sensor.");
            (belief.clear_refutation(), None)
        }
    };
    assert_eq!(changed, initial != belief.world_verdict);
    let mut expected = json!({
        "next": snapshot(&belief), "changed": changed, "needsVerification": belief.should_abstain()
    });
    if let Some(polarity) = polarity {
        expected["polarity"] = json!(polarity.as_str());
    }
    json!({"name": name, "input": {"current": current, "event": input}, "expected": expected})
}

fn main() {
    use Event::{ClearRefutation, Outcome};
    use WorldVerdict::{Confirmed, EvidenceDebt, Refuted};

    let mut cases = Vec::new();
    for (label, state) in [
        ("open", EvidenceDebt),
        ("confirmed", Confirmed),
        ("refuted", Refuted),
    ] {
        for (action, event) in [
            ("support", Outcome("support", 0)),
            ("refute", Outcome("refute", 0)),
            ("unknown", Outcome("unknown", 0)),
            ("clear", ClearRefutation),
        ] {
            cases.push(case(&format!("{label}-{action}"), state, event));
        }
    }

    // Keep trust zero so a missing keyword cannot be masked by its sign.
    for word in [
        "supports",
        "supported",
        "success",
        "pass",
        "passed",
        "ok",
        "refutes",
        "refuted",
        "failure",
        "fail",
        "failed",
        "panic",
    ] {
        cases.push(case(
            &format!("keyword-{word}"),
            EvidenceDebt,
            Outcome(word, 0),
        ));
    }
    for (name, state, text, trust) in [
        ("positive-trust", EvidenceDebt, "unknown", 1),
        ("negative-trust", EvidenceDebt, "unknown", -1),
        (
            "maximum-trust-after-refutation",
            Refuted,
            "unknown",
            i32::MAX,
        ),
        (
            "minimum-trust-after-confirmation",
            Confirmed,
            "unknown",
            i32::MIN,
        ),
        ("support-with-positive-trust", EvidenceDebt, "ok", 1),
        ("refute-with-negative-trust", Confirmed, "failed", -1),
        ("ascii-case-and-space", EvidenceDebt, " \tSuCcEsS\r\n", 0),
        ("unicode-next-line", Confirmed, "\u{85}PaNiC\u{85}", 0),
        ("unicode-space", EvidenceDebt, "\u{2003}PASSED\u{3000}", 0),
        ("bom-is-not-space", EvidenceDebt, "\u{feff}ok", 0),
        ("kelvin-sign-is-not-k", EvidenceDebt, "O\u{212a}", 0),
        ("whole-word-only", Confirmed, "failure!", 0),
    ] {
        cases.push(case(name, state, Outcome(text, trust)));
    }
    println!(
        "{}",
        serde_json::to_string_pretty(&json!({
            "schemaVersion": 1,
            "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor": "src/belief.rs:L394-L451",
            "cases": cases
        }))
        .unwrap()
    );
}
