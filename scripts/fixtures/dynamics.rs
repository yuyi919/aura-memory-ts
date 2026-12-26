use aura::{
    consequence::{
        CONSEQUENCE_INCONCLUSIVE_TAG as DEBT, CONSEQUENCE_REFUTE_TAG as REFUTE,
        CONSEQUENCE_SUPPORT_TAG as SUPPORT,
    },
    record::PromotionBlockReason,
    Level::{self, Decisions, Domain, Identity, Working},
    Record,
};
use serde_json::{json, Value};

fn record(level: Level, strength: f32, activation_count: u32) -> Record {
    Record {
        strength,
        activation_count,
        ..Record::new("sample".into(), level)
    }
}

fn trace(mut record: Record, decay: fn(&mut Record), rounds: usize) -> Vec<f32> {
    (0..rounds)
        .map(|_| {
            decay(&mut record);
            record.strength
        })
        .collect()
}

fn case(name: &str, r: &Record, rounds: usize) -> Value {
    // Record::promote mutates without consulting the eligibility gates.
    let mut promoted = r.clone();
    let next = r.level.promote();
    assert_eq!(promoted.promote(), next.is_some());
    assert_eq!(promoted.level, next.unwrap_or(r.level));

    json!({
        "name": name,
        "input": {
            "level": r.level.value(),
            "pinned": r.pinned,
            "strength": r.strength,
            "activationCount": r.activation_count,
            "connectionCount": u32::try_from(r.connections.len()).unwrap(),
            "tags": r.tags,
            "salience": r.salience,
            "semanticType": r.semantic_type,
            "conflictMass": r.conflict_mass,
            "volatility": r.volatility
        },
        "expected": {
            "importance": r.importance(),
            "routeState": r.route_state_class(),
            "alive": r.is_alive(),
            "canPromote": r.can_promote(),
            "epistemicBlock": r.epistemic_promotion_block_reason().map(PromotionBlockReason::as_str),
            "autoPromotionBlock": r.auto_promotion_block_reason().map(PromotionBlockReason::as_str),
            "canAutoPromote": r.can_auto_promote(),
            "legacy": trace(r.clone(), Record::apply_decay, rounds),
            "route": trace(r.clone(), Record::apply_route_state_decay, rounds)
        }
    })
}

fn main() {
    let mut cases = vec![];
    for (name, level, strength, count) in [
        ("zero", Working, 0.0, 0),
        ("below-alive", Working, 0.05_f32.next_down(), 0),
        ("at-alive", Working, 0.05, 0),
        ("below-activation", Decisions, 0.7, 4),
        ("below-strength", Decisions, 0.7_f32.next_down(), 5),
        ("at-activation-and-strength", Decisions, 0.7, 5),
        ("below-identity-activation", Domain, 0.9, 19),
        ("below-identity-strength", Domain, 0.9_f32.next_down(), 20),
        ("at-identity-thresholds", Domain, 0.9, 20),
        ("below-legacy-ceiling", Working, 1.0, 9),
        ("at-legacy-ceiling", Working, 1.0, 10),
        ("max-activation", Working, 1.0, u32::MAX),
        ("working-unpinned", Working, 1.0, 0),
        ("decisions-unpinned", Decisions, 1.0, 0),
        ("domain-unpinned", Domain, 1.0, 0),
        ("identity-unpinned", Identity, 1.0, 0),
    ] {
        cases.push(case(name, &record(level, strength, count), 3));
    }

    // Isolate the order of the activation, strength and epistemic gates.
    for (name, level, strength, count, semantic, conflict, volatility) in [
        ("identity-first", Identity, 0.0, 0, "contradiction", 1, 1.0),
        (
            "activation-before-strength",
            Decisions,
            0.6,
            4,
            "contradiction",
            1,
            1.0,
        ),
        (
            "strength-before-contradiction",
            Decisions,
            0.6,
            5,
            "contradiction",
            1,
            1.0,
        ),
        ("working-with-conflict", Working, 0.7, 5, "fact", 1, 0.0),
        (
            "working-with-all-blockers",
            Working,
            0.7,
            5,
            "contradiction",
            u32::MAX,
            1.0,
        ),
        (
            "contradiction-before-conflict",
            Decisions,
            0.7,
            5,
            "contradiction",
            u32::MAX,
            1.0,
        ),
        (
            "contradiction-only",
            Domain,
            0.9,
            20,
            "contradiction",
            0,
            0.0,
        ),
        ("conflict-before-volatility", Domain, 0.7, 5, "fact", 1, 1.0),
        ("conflict-only", Decisions, 0.7, 5, "fact", 1, 0.0),
        ("volatility-before-tenure", Domain, 0.7, 5, "fact", 0, 0.20),
        (
            "below-volatility",
            Decisions,
            0.7,
            5,
            "fact",
            0,
            0.20_f32.next_down(),
        ),
        ("at-volatility", Decisions, 0.7, 5, "fact", 0, 0.20),
        (
            "semantic-case-sensitive",
            Decisions,
            0.7,
            5,
            "Contradiction",
            0,
            0.0,
        ),
    ] {
        let r = Record {
            semantic_type: semantic.into(),
            conflict_mass: conflict,
            volatility,
            ..record(level, strength, count)
        };
        cases.push(case(name, &r, 2));
    }

    // Hold all other inputs fixed while varying tag precedence.
    for (name, tags) in [
        ("candidate", vec![]),
        ("evidence-debt", vec![DEBT]),
        ("confirmed", vec![SUPPORT]),
        ("refuted", vec![REFUTE]),
        ("support-after-debt", vec![DEBT, SUPPORT, SUPPORT]),
        ("support-before-debt", vec![SUPPORT, DEBT]),
        ("refute-last", vec![DEBT, SUPPORT, REFUTE]),
        ("refute-first", vec![REFUTE, DEBT, SUPPORT]),
        (
            "unknown-and-duplicates",
            vec!["CONSEQUENCE-REFUTE", "consequence-support ", "?", "?"],
        ),
    ] {
        let mut r = record(Domain, 0.83, 7);
        r.tags = tags.into_iter().map(String::from).collect();
        cases.push(case(name, &r, 3));
    }

    let mut pinned = record(Working, 0.04, 0);
    pinned.pinned = true;
    cases.push(case("pinned-below-alive", &pinned, 2));
    pinned.strength = 0.8;
    pinned.activation_count = 5;
    cases.push(case("pinned-eligible", &pinned, 2));

    for (name, salience) in [
        ("negative-salience", -0.5),
        ("zero-salience", 0.0),
        ("fractional-salience", 0.37),
        ("unit-salience", 1.0),
        ("excess-salience", 1.5),
    ] {
        let mut r = record(Decisions, 0.73, 6);
        r.salience = salience;
        r.add_connection("single", 0.5);
        cases.push(case(name, &r, 3));
    }

    let mut long = record(Working, 0.79, 3);
    long.salience = 0.41;
    cases.push(case("twenty-ticks", &long, 20));

    for count in [49, 50, 51] {
        let mut r = record(Identity, 1.0, u32::MAX);
        r.salience = 1.0;
        for i in 0..count {
            r.add_connection(&format!("edge-{i}"), 0.5);
        }
        cases.push(case(&format!("connections-{count}"), &r, 2));
    }

    let fixture = json!({
        "schemaVersion": 1,
        "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
        "sourceAnchor": "src/record.rs:L266-L503",
        "cases": cases
    });
    println!("{}", serde_json::to_string_pretty(&fixture).unwrap());
}
