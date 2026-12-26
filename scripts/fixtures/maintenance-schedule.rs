// Extract from 739081e6d9c5ed3b1411f97ac27ea663be36e29f as in README.md.
// Replace only Utc::now() in the original rules. The timeline extract takes a
// single record already selected for the project, and returns its two flags.
use aura::{background_brain, epistemic_runtime, record, Level, Record};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap};

// src/maintenance_service.rs:L69-L71,L74,L774-L981
include!("schedule/reflection.rs");
// src/background_brain.rs:L1101-L1162
include!("schedule/reminders.rs");
// src/aura.rs:L8159-L8180,L9235-L9236,L9268-L9281
include!("schedule/timeline.rs");

const AT: &str = "2026-02-28T12:00:00Z";
const NAMESPACE: &str = "lab";
const TAG: &str = "scheduled-task";
const YESTERDAY: &str = "2026-02-27T23:59:59Z";
const TOMORROW: &str = "2026-03-01T00:00:00Z";

fn fixed_now() -> chrono::DateTime<chrono::Utc> {
    chrono::DateTime::parse_from_rfc3339(AT).unwrap().to_utc()
}

fn bits(value: f32) -> String {
    format!("{:08x}", value.to_bits())
}

fn task(id: &str, due: &str, salience: f32, strength: f32) -> Record {
    let mut rec = Record::new(format!("Check {id}"), Level::Working);
    rec.id = id.into();
    rec.namespace = NAMESPACE.into();
    rec.tags = vec![TAG.into()];
    rec.metadata.insert("status".into(), "active".into());
    rec.metadata.insert("due_date".into(), due.into());
    rec.salience = salience;
    rec.strength = strength;
    rec
}

fn input(tag: &str, tasks: &[Record]) -> Value {
    let tasks: Vec<_> = tasks
        .iter()
        .map(|r| {
            json!({
                "id": r.id,
                "namespace": r.namespace,
                "content": r.content,
                "tags": r.tags,
                "status": r.metadata.get("status"),
                "dueDate": r.metadata.get("due_date"),
                "description": r.metadata.get("description"),
                "completed": r.metadata.get("completed"),
                "salience": bits(r.salience),
                "strength": bits(r.strength),
            })
        })
        .collect();
    json!({"namespace": NAMESPACE, "at": AT, "taskTag": tag, "tasks": tasks})
}

fn view(tag: &str, tasks: &[Record], diagnostic: bool) -> Value {
    let records: HashMap<_, _> = tasks.iter().map(|r| (r.id.clone(), r.clone())).collect();
    assert_eq!(records.len(), tasks.len());
    let reminders = check_scheduled_tasks(&records, tag);
    let summary = MaintenanceService::build_reflection_summary(
        fixed_now().to_rfc3339(),
        &records,
        tag,
        &[],
        &Default::default(),
        &Default::default(),
    );
    let blockers: Vec<_> = summary
        .findings
        .iter()
        .map(|f| {
            json!({
                "kind": f.kind,
                "namespace": f.namespace,
                "title": f.title,
                "detail": f.detail,
                "relatedIds": f.related_ids,
                "score": bits(f.score),
                "severity": f.severity,
            })
        })
        .collect();
    assert_eq!(summary.report.blocker_findings, blockers.len());
    let mut output = json!({"reminders": reminders, "blockers": blockers});
    if diagnostic {
        let mut ordered: Vec<_> = records.values().collect();
        ordered.sort_by(|a, b| a.id.cmp(&b.id));
        output["timeline"] = Value::Array(
            ordered
                .into_iter()
                .map(|r| {
                    let (overdue, upcoming) = MaintenanceService::timeline(r);
                    json!({"id": r.id, "overdue": overdue, "upcoming": upcoming})
                })
                .collect(),
        );
        output["capped"] = json!(summary.report.capped);
        output["totalFindings"] = json!(summary.report.total_findings);
    }
    output
}

// Rebuild the randomized map each time. Sort only the distinct views, never
// the emitted reminders or findings, even across the two-blocker boundary.
fn sample(name: &str, tag: &str, tasks: &[Record], issue: Option<&str>) -> Value {
    let mut views = BTreeMap::new();
    for _ in 0..256 {
        let output = view(tag, tasks, issue.is_some());
        views.insert(output.to_string(), output);
    }
    let mut data = json!({"name": name, "input": input(tag, tasks)});
    if issue == Some("UP-082") {
        assert_eq!(views.len(), 6, "{name}");
        for output in views.values() {
            assert_eq!(output["capped"], false);
            assert_eq!(output["totalFindings"], 2);
        }
    } else {
        assert_eq!(views.len(), 1, "{name}");
    }
    if let Some(issue) = issue {
        data["issue"] = json!(issue);
        data["expected"] = Value::Array(views.into_values().collect());
    } else {
        data["expected"] = views.into_values().next().unwrap();
    }
    data
}

fn cases() -> Vec<Value> {
    let mut cases = vec![sample("empty", TAG, &[], None)];
    let mut custom = task("custom", YESTERDAY, 0.8, 0.4);
    custom.tags = vec!["work".into(), "follow-up".into()];
    let standard = task("standard", YESTERDAY, 0.9, 0.1);
    cases.push(sample("custom-tag", "follow-up", &[standard, custom], None));

    let mut single = |name: &str, record| cases.push(sample(name, TAG, &[record], None));
    for (name, tags) in [
        ("untagged", vec![]),
        ("wrong-tag", vec!["Scheduled-task".into()]),
    ] {
        let mut r = task(name, YESTERDAY, 0.8, 0.5);
        r.tags = tags;
        single(name, r);
    }
    for (name, field) in [("no-status", "status"), ("no-date", "due_date")] {
        let mut r = task(name, YESTERDAY, 0.8, 0.5);
        r.metadata.remove(field);
        single(name, r);
    }
    for status in ["pending", "Active", "done", "closed", "completed"] {
        let mut r = task("state", YESTERDAY, 0.8, 0.5);
        r.metadata.insert("status".into(), status.into());
        single(&format!("status-{status}"), r);
    }

    for (name, due) in [
        ("non-date", "next Friday"),
        ("invalid-day", "2026-02-29"),
        ("invalid-leap-year", "1900-02-29T12:00:00Z"),
        ("leap-year", "2024-02-29T12:00:00Z"),
        ("invalid-hour", "2026-02-27T24:00:00Z"),
        ("missing-zone", "2026-02-27T12:00:00"),
        ("tomorrow-start", TOMORROW),
        ("tomorrow-end", "2026-03-01T23:59:59.999999999Z"),
        ("day-after-tomorrow", "2026-03-02T00:00:00Z"),
        ("date-today", "2026-02-28"),
        ("date-tomorrow", "2026-03-01"),
        ("date-after-tomorrow", "2026-03-02"),
        ("offset-same-day", "2026-02-27T11:45:00+05:30"),
        ("unicode-minus", "2026-02-27T11:45:00−04:00"),
        ("lowercase", "2026-02-27t10:00:00.1234567891z"),
        ("space-and-leap-second", "2026-02-27 23:59:60Z"),
        ("one-day", YESTERDAY),
        ("two-days", "2026-02-26T00:00:00Z"),
        ("three-days", "2026-02-25T23:59:59Z"),
    ] {
        single(name, task(name, due, 0.35, 0.4));
    }
    let threshold = 0.7_f32.to_bits();
    for (name, salience, strength) in [
        ("below-high", f32::from_bits(threshold - 1), 0.55),
        ("at-high", 0.7, 0.55),
        ("above-high", f32::from_bits(threshold + 1), 0.55),
        ("round-to-even", 0.625, 0.875),
        ("zero-strength", 0.0, 0.0),
        ("full-strength", 1.0, 1.0),
    ] {
        single(name, task(name, YESTERDAY, salience, strength));
    }
    for (name, suffix) in [("preview-56", ""), ("preview-57", "尾")] {
        let mut r = task(name, YESTERDAY, 0.61, 0.2);
        r.content = format!("{}🧪{suffix}", "测".repeat(55));
        single(name, r);
    }
    for (name, description) in [("description", "Review notes"), ("empty-description", "")] {
        let mut r = task(name, YESTERDAY, 0.61, 0.2);
        r.metadata.insert("description".into(), description.into());
        single(name, r);
    }

    cases.push(sample(
        "distinct-scores-over-budget",
        TAG,
        &[
            task("recent", YESTERDAY, 0.5, 0.75),
            task("oldest", "2026-02-24T18:00:00Z", 0.1, 0.75),
            task("weak", YESTERDAY, 0.65, 0.0),
            task("strong", "2026-02-26T14:00:00Z", 0.4, 1.0),
        ],
        None,
    ));
    cases.push(sample(
        "mixed-priorities",
        TAG,
        &[
            task("later", TOMORROW, 1.0, 0.1),
            task("low", YESTERDAY, 0.1, 0.3),
            task("today", "2026-02-28", 0.6, 0.4),
            task("outside", "2026-03-02", 0.85, 0.0),
            task("boosted", YESTERDAY, 0.5, 0.9),
            task("another", "2026-03-01", 0.7, 0.8),
        ],
        None,
    ));
    cases
}

fn observations() -> Vec<Value> {
    let mut observations = Vec::new();
    let mut observe =
        |issue, name: &str, r| observations.push(sample(name, TAG, &[r], Some(issue)));
    for (name, due, salience) in [
        ("today-midnight", "2026-02-28T00:00:00Z", 0.25),
        ("today-future-high", "2026-02-28T19:00:00Z", 0.85),
    ] {
        observe("UP-078", name, task(name, due, salience, 0.5));
    }
    for (name, due) in [
        ("past-date", "2026-02-27"),
        ("past-short-date", " 2026-2-7"),
        ("past-negative-year", "-0001-01-01"),
    ] {
        observe("UP-079", name, task(name, due, 0.5, 0.5));
    }
    for (name, due) in [
        ("tomorrow-in-offset", "2026-03-01T01:00:00+05:00"),
        ("yesterday-in-offset", "2026-02-27T23:00:00-04:00"),
        ("different-overdue-days", "2026-02-26T23:00:00-04:00"),
    ] {
        observe("UP-080", name, task(name, due, 0.5, 0.5));
    }
    for flag in ["true", "1", "yes"] {
        let mut r = task("finished", YESTERDAY, 0.8, 0.25);
        r.metadata.insert("completed".into(), flag.into());
        observe("UP-081", &format!("active-completed-{flag}"), r);
    }
    let tied: Vec<_> = [
        ("\u{10000}", "Supplementary"),
        ("z", "Latin"),
        ("\u{e000}", "Private use"),
    ]
    .into_iter()
    .map(|(id, content)| {
        let mut r = task(id, YESTERDAY, 0.5, 0.25);
        r.content = content.into();
        r
    })
    .collect();
    observations.push(sample("tied-over-budget", TAG, &tied, Some("UP-082")));
    observations
}

fn main() {
    let data = json!({
        "schemaVersion": 1,
        "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
        "sourceAnchor": "src/maintenance_service.rs:L774-L839",
        "cases": cases(),
        "observations": observations(),
    });
    println!("{}", serde_json::to_string_pretty(&data).unwrap());
}
