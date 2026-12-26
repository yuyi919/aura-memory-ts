// Only substitute the local date read in src/semantic/temporal.rs.
use chrono::{Duration, NaiveDate};
use serde_json::{json, Value};

#[allow(unused_imports, dead_code)]
#[path = "fixed/semantic-temporal.rs"]
mod temporal;
use temporal::TemporalResolver;

fn today() -> NaiveDate {
    NaiveDate::from_ymd_opt(2024, 2, 29).unwrap()
}

fn case(r: &TemporalResolver, name: &str, days: i64, half: f64) -> Value {
    let date = today() - Duration::days(days);
    let weight = r.recency_weight(date, half);
    json!({"name":name,"input":{"today":today().to_string(),"date":date.to_string(),"halfLifeDays":half},
        "expected":{"weight":weight,"bits":format!("{:016x}",weight.to_bits())}})
}

fn observe(r: &TemporalResolver, issue: &str, text: &str) -> Value {
    let resolved = r.resolve(text);
    let dates: Vec<String> = r
        .get_date_range(text)
        .iter()
        .map(ToString::to_string)
        .collect();
    json!({"issue":issue,"input":{"today":today().to_string(),"text":text},
        "expected":{"resolved":resolved,"dates":dates,"date":r.extract_date(&resolved).map(|d|d.to_string())}})
}

fn main() {
    let r = TemporalResolver::new();
    if std::env::args().nth(1).as_deref() == Some("--range") {
        let text = "last week and next week";
        let days = r.get_date_range(text);
        println!("{}..{}", days[0], days[days.len() - 1]);
        return;
    }
    let mut cases = Vec::new();
    for (name, days, half) in [
        ("future-tomorrow", -1, 7.0),
        ("future-century", -36525, 0.1),
        ("today", 0, 7.0),
        ("yesterday", 1, 7.0),
        ("half-life", 7, 7.0),
        ("two-half-lives", 14, 7.0),
        ("third", 1, 3.0),
        ("eight-thirds", 8, 3.0),
        ("eleven-thirds", 11, 3.0),
        ("fractional", 3, 12.5),
        ("tenth", 3, 0.1),
        ("leap", 365, 365.25),
        (
            "past-year-zero",
            (today() - NaiveDate::from_ymd_opt(0, 1, 1).unwrap()).num_days(),
            3000.0,
        ),
        ("largest-half-life", 1, f64::MAX),
        ("minimum-half-life", 1, f64::from_bits(1)),
        ("large-exp", 269700, 365.0),
        ("subnormal-rounding", 3073, 3.0),
        ("below-zero", 1500, 1.0),
    ] {
        cases.push(case(&r, name, days, half));
    }
    for i in [1, 512, 738, 739, 1021, 1022, 1023, 1073, 1074, 1075, 1076] {
        for (suffix, half) in [
            ("below", 1.0f64.next_down()),
            ("exact", 1.0),
            ("above", 1.0f64.next_up()),
        ] {
            cases.push(case(&r, &format!("binary-{i}-{suffix}"), i, half));
        }
    }
    let mut observations = Vec::new();
    for text in [
        "Snow in knowledge",
        "Yesterdayland and tomorrowland",
        "last weekend",
        "now_now",
        "tomorrow2",
    ] {
        observations.push(observe(&r, "UP-029", text));
    }
    for text in [
        "this morning",
        "THIS AFTERNOON",
        "this evening",
        "last night",
        "yesterday morning",
        "last Friday afternoon",
        "2024-02-28 evening",
    ] {
        observations.push(observe(&r, "UP-030", text));
    }
    for (days, half) in [(0, 0.0), (7, -7.0)] {
        let date = today() - Duration::days(days);
        observations.push(json!({"issue":"UP-032","input":{"date":date.to_string(),"today":today().to_string(),"halfLifeDays":half},
          "expected":{"printedWeight":r.recency_weight(date,half).to_string()}}));
    }
    println!("{}",serde_json::to_string_pretty(&json!({
        "schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
        "sourceAnchor":"src/semantic/temporal.rs:L254-L268","cases":cases,"observations":observations
    })).unwrap());
}
