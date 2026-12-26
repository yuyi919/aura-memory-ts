// The archived module only substitutes super::today() for the four local clock reads.
#[path = "fixed/semantic-temporal.rs"]
mod temporal;

use chrono::NaiveDate;
use serde_json::{json, Value};
use std::cell::Cell;
use temporal::TemporalResolver;

thread_local! {
    static TODAY: Cell<Option<NaiveDate>> = const { Cell::new(None) };
}

fn today() -> NaiveDate {
    TODAY
        .get()
        .expect("set the reference date before resolving")
}

fn case(resolver: &TemporalResolver, name: &str, reference: &str, text: &str) -> Value {
    TODAY.set(Some(
        NaiveDate::parse_from_str(reference, "%Y-%m-%d").unwrap(),
    ));
    let resolved = resolver.resolve(text);
    let dates: Vec<_> = resolver
        .get_date_range(text)
        .iter()
        .map(NaiveDate::to_string)
        .collect();
    let date = resolver.extract_date(&resolved).map(|d| d.to_string());
    json!({
        "name": name,
        "input": {"today": reference, "text": text},
        "expected": {"resolved": resolved, "dates": dates, "date": date}
    })
}

fn main() {
    let resolver = TemporalResolver::default();
    // Keep the three "this <time>" forms and "last night" in the issue observations.
    // Each input has at most one distinct range, independent of HashMap traversal.
    let patterns = [
        "today",
        "now",
        "yesterday",
        "tomorrow",
        "day before yesterday",
        "day after tomorrow",
        "last week",
        "this week",
        "next week",
        "last month",
        "this month",
        "last year",
        "past week",
        "past month",
        "recently",
        "lately",
        "last monday",
        "last tuesday",
        "last wednesday",
        "last thursday",
        "last friday",
        "last saturday",
        "last sunday",
        "next monday",
        "next tuesday",
        "next wednesday",
        "next thursday",
        "next friday",
        "next saturday",
        "next sunday",
        "morning",
        "afternoon",
        "evening",
        "tonight",
    ];
    assert_eq!(patterns.len() + 4, resolver.len());
    let mut cases: Vec<_> = patterns
        .iter()
        .map(|pattern| case(&resolver, &pattern.replace(' ', "-"), "2024-02-29", pattern))
        .collect();
    for (name, reference, text) in [
        ("empty", "2024-01-01", ""),
        (
            "non-english",
            "2024-01-01",
            "昨天、明天、上周。Hier et demain.",
        ),
        (
            "unmatched",
            "2024-01-01",
            "Monday, next month, this year, last  week",
        ),
        (
            "same-weekday-new-year",
            "2024-01-01",
            "Last Monday or NEXT Monday?",
        ),
        (
            "weekdays-across-year",
            "2023-12-31",
            "last Saturday, next Monday, next Sunday",
        ),
        (
            "weekdays-across-leap-day",
            "2024-03-01",
            "LaSt ThUrSdAy, NEXT thursday",
        ),
        (
            "rolling-week-across-year",
            "2024-12-28",
            "Dates for NEXT WEEK?",
        ),
        (
            "rolling-year-after-leap-day",
            "2024-03-01",
            "Events LAST YEAR",
        ),
        (
            "leap-century",
            "2000-02-28",
            "Tomorrow and DAY AFTER TOMORROW",
        ),
        (
            "common-century",
            "1900-03-01",
            "YESTERDAY, day before yesterday",
        ),
        (
            "repeated-mixed-case",
            "2024-03-01",
            "TODAY, Today, ToDaY! Now? now.",
        ),
        (
            "longest-first",
            "2024-02-28",
            "Day After Tomorrow, tomorrow, DAY BEFORE YESTERDAY, yesterday",
        ),
        ("mixed-language", "2024-12-31", "安排 📆 (ToMoRrOw) — Café!"),
        (
            "mixed-time",
            "2024-12-31",
            "MORNING / Afternoon / eVeNiNg / ToNight",
        ),
        (
            "offset-before-range",
            "2024-03-03",
            "Yesterday and Last Week, LAST WEEK",
        ),
        ("iso-before-range", "2024-03-03", "2000-02-29 and this Week"),
        ("iso-after-offset", "2024-03-01", "yesterday or 2024-04-01"),
        ("iso-embedded", "2024-01-01", "refA2024-02-29T09:30Z"),
        ("iso-unpadded", "2024-01-01", "2024-2-9 or 2024-02-10"),
        (
            "iso-invalid-first",
            "2024-01-01",
            "2023-02-29 then 2024-02-29",
        ),
        (
            "iso-invalid-month",
            "2024-01-01",
            "2024-13-01 then tomorrow",
        ),
        (
            "iso-fullwidth",
            "2024-01-01",
            "２０２４-０２-２９ then 2024-02-29",
        ),
        ("iso-astral-digits", "2024-01-01", "𝟚𝟘𝟚𝟜-02-29 then today"),
    ] {
        cases.push(case(&resolver, name, reference, text));
    }
    println!(
        "{}",
        json!({
            "schemaVersion": 1,
            "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor": "src/semantic/temporal.rs:L20-L285",
            "patternCount": resolver.len(),
            "empty": resolver.is_empty(),
            "cases": cases
        })
    );
}
