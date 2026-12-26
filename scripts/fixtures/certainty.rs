// Copy to examples/ in the pinned archive. Read the private lists only for
// inputs. All expected values come from the public certainty functions.
use aura::{certainty, Level, Record};
use serde_json::{json, Value};

fn sample(name: &str, text: &str, source_type: &str, relayed: bool) -> Value {
    let claim = certainty::classify(text);
    let label = certainty::as_str(&claim);
    let mut record = Record {
        source_type: source_type.to_owned(),
        ..Record::new(text.to_owned(), Level::Working)
    };
    record
        .metadata
        .insert(certainty::META_CLAIM_CERTAINTY.into(), label.into());
    record
        .metadata
        .insert(certainty::META_RELAYED_BY_MODEL.into(), relayed.to_string());
    json!({
        "name": name,
        "input": {"text": text, "sourceType": source_type, "relayedByModel": relayed},
        "expected": {
            "certainty": label,
            "identityFact": certainty::is_identity_fact(text),
            "confidenceFactor": f64::from(certainty::confidence_factor(&claim)),
            "effectiveSourceType": certainty::effective_source_type(&record)
        }
    })
}

// The six arrays in this revision use unescaped, double-quoted literals.
fn literals(name: &str, count: usize) -> Vec<&'static str> {
    let marker = format!("const {name}: &[&str] = &[");
    let (_, rest) = include_str!("../src/certainty.rs")
        .split_once(&marker)
        .unwrap();
    let (body, _) = rest.split_once("];").unwrap();
    let values: Vec<_> = body.split('"').skip(1).step_by(2).collect();
    assert_eq!(values.len(), count, "{name}");
    values
}

fn main() {
    let mut cases = Vec::new();
    for (group, count) in [
        ("HEARSAY_PHRASES", 42),
        ("SPEECH_VERBS", 31),
        ("SPECULATIVE_PHRASES", 21),
        ("HEDGE_PHRASES", 25),
        ("IDENTITY_PHRASES", 11),
    ] {
        for text in literals(group, count) {
            cases.push(sample(&format!("{group}-{text}"), text, "recorded", false));
        }
    }
    // Put a first-person pronoun before overlapping verbs so they cannot
    // conceal a missing hearsay phrase (e.g. "they say").
    let verbs = literals("SPEECH_VERBS", 31);
    for text in literals("HEARSAY_PHRASES", 42) {
        if text.split_whitespace().any(|word| verbs.contains(&word)) {
            cases.push(sample(
                &format!("phrase-before-verb-{text}"),
                &format!("I {text}"),
                "recorded",
                false,
            ));
        }
    }
    for subject in literals("FIRST_PERSON", 4) {
        for (distance, verb) in [(1, "said"), (2, "just said"), (3, "only just said")] {
            cases.push(sample(
                &format!("subject-{subject}-{distance}"),
                &format!("{subject} {verb}"),
                "recorded",
                false,
            ));
        }
    }

    for (name, text) in [
        ("empty", ""),
        ("punctuation", " … !\n—🪐 "),
        ("first-person-uk", "Я сказав, що не прийду."),
        ("third-person-uk", "Мама сказала, що прийде."),
        ("first-person-plural-uk", "МИ — вже — КАЗАЛИ!"),
        ("first-person-other-sentence", "I. She said no."),
        ("first-person-after-verb", "Said I"),
        ("infinitive", "nothing TO say"),
        ("infinitive-uk-verb", "to пише"),
        ("not-immediately-to", "to just say"),
        (
            "second-verb-reports",
            "I said no but she claimed otherwise.",
        ),
        ("after-infinitive", "Hard to say what they wrote."),
        ("infinitive-hearsay-phrase", "to say, according to Ada"),
        ("hearsay-beats-both", "Probably, maybe… I heard it."),
        ("verb-beats-both", "My doctor said it might, probably."),
        ("hearsay-beats-start", "Може, мабуть, кажуть."),
        ("speculative-beats-hedge", "I think it could be blue"),
        ("speculative-beats-hedge-uk", "Думаю, можливо."),
        ("speech-falls-through-to-hedge", "I said it seems right."),
        ("starts-with-mozhe", "… Може, завтра?"),
        ("only-mozhe", "МОЖЕ"),
        ("later-mozhe", "Вона може"),
        ("later-mozhe-phrase", "Це може бути"),
        ("later-mozhe-event", "Це може статися"),
        ("mozhe-prefix", "можемо"),
        ("may-is-not-maybe", "May the mayor agree"),
        ("word-prefix", "maybeish"),
        ("word-suffix", "unlikely"),
        ("speech-substring", "unsaid"),
        ("phrase-boundaries", "my name isn't"),
        ("identity-substring", "my birthdays"),
        ("identity-and-hearsay", "I heard my name is Alice"),
        (
            "identity-indirect-question",
            "My doctor asked if I was born today",
        ),
        ("identity-negated", "It is false that I was born in May"),
        ("identity-and-speculation", "Можливо, я народилася тут"),
        ("identity-and-hedge", "Probably, I was born here"),
        ("punctuation-mixed-case", "mY—NaMe, \n\tIS… Ada"),
        ("underscore-separates", "_i_was_born_"),
        ("emoji-separates", "🪐Maybe🪐"),
        ("non-bmp-letter", "\u{10400}maybe"),
        ("unicode-18-letter", "maybe\u{558}"),
        ("numeric-suffix", "maybe2"),
        ("numeric-nondecimal", "²probably"),
        ("alphabetic-mark", "maybe\u{345}"),
        ("accent-separates", "maybe\u{301}x"),
        ("accent-inside", "may\u{301}become"),
        ("dotted-i-expansion", "İthink"),
        ("apostrophe-curly", "I’M ALLERGIC"),
        ("apostrophe-curly-uk", "МОЄ ІМ’Я"),
        ("apostrophe-left", "I‘m allergic"),
        ("left-quote-separates", "‘probably"),
        ("apostrophe-modifier", "моє імʼя"),
        ("apostrophe-quoted", "'maybe'"),
        ("apostrophe-trailing", "maybe’"),
        ("double-quoted", "\"maybe\""),
    ] {
        cases.push(sample(name, text, "recorded", false));
    }

    for source in ["recorded", "retrieved", "inferred", "generated"] {
        for relayed in [false, true] {
            for text in ["blue", "probably blue", "maybe blue", "apparently blue"] {
                cases.push(sample(
                    &format!("source-{source}-{relayed}-{text}"),
                    text,
                    source,
                    relayed,
                ));
            }
        }
    }

    let parse: Vec<_> = [
        ("asserted", "asserted"),
        ("hedged", "hedged"),
        ("speculative", "speculative"),
        ("hearsay", "hearsay"),
        ("ascii-whitespace", "\t AsSeRtEd \r\n"),
        ("unicode-whitespace", "\u{a0}HEDGED\u{3000}"),
        ("next-line", "\u{85}Speculative\u{85}"),
        ("vertical-tab", "\u{b}HEARSAY\u{c}"),
        ("byte-order-mark", "\u{feff}asserted"),
        ("zero-width-space", "hedged\u{200b}"),
        ("interior-space", "hear say"),
        ("non-ascii", "speculatİve"),
        ("empty", ""),
        ("whitespace-only", "  \t"),
        ("unknown", "unknown"),
        ("prototype-key", "constructor"),
    ]
    .into_iter()
    .map(|(name, input)| {
        let expected = certainty::parse(input).as_ref().map(certainty::as_str);
        json!({"name": name, "input": input, "expected": expected})
    })
    .collect();

    let fixture = json!({
        "schemaVersion": 1,
        "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
        "sourceAnchor": "src/certainty.rs:L19-L307",
        "cases": cases,
        "parse": parse
    });
    println!("{}", serde_json::to_string_pretty(&fixture).unwrap());
}
