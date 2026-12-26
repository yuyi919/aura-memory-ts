use aura::{Level, Record};
struct MaintenanceService;
use std::collections::HashMap;
include!("schedule/reminders.rs");
include!("schedule/timeline.rs");
fn fixed_now() -> chrono::DateTime<chrono::Utc> {
    chrono::DateTime::parse_from_rfc3339("2026-02-28T12:00:00Z")
        .unwrap()
        .to_utc()
}
fn main() {
    let mut dates = std::collections::BTreeSet::new();
    for y in [
        "-262144",
        "-262143",
        "-400",
        "-1",
        "-0001",
        "0000",
        "0001",
        "0099",
        "0400",
        "1582",
        "1600",
        "1900",
        "2000",
        "2019",
        "2024",
        "2026",
        "9999",
        "+002026",
        " 2026",
        "+00000000002026",
        "00000000002026",
        "\u{feff}2026",
        "\u{2007}2026",
        "2026 ",
        "+262142",
        "+262143",
    ] {
        for m in ["00", "1", "02", " 2", "\t02", "03", "04", "10", "12", "13"] {
            for d in [
                "00", "1", "01", "02", " 1", "15", "26", "27", "28", "29", "30", "31", "32", "27 ",
                "28\n",
            ] {
                let v = format!("{y}-{m}-{d}");
                dates.insert(v.clone());
                for end in [
                    "T18:00:00+20:00",
                    "T00:00:00Z",
                    "t23:59:60.4z",
                    " 00:00:00−03:00",
                ] {
                    dates.insert(v.clone() + end);
                }
            }
        }
    }
    for d in ["2026-02-27", "2026-02-28", "2026-03-01"] {
        for t in [
            "00:00:00",
            "23:59:59",
            "00:00:60",
            "24:00:00",
            "12:10:29.12345678900",
            "00:00:00.",
        ] {
            for z in [
                "", "Z", "z", " +02:00", "+08:00", "-19:51", "-00:00", "+23:59", "+24:00", "Z\n",
                "Z ",
            ] {
                dates.insert(format!("{d}T{t}{z}"));
            }
        }
    }
    for due in dates {
        let mut r = Record::new("test".into(), Level::Working);
        r.namespace = "lab".into();
        r.tags = vec!["t".into()];
        r.id = "a".into();
        r.salience = 0.625;
        r.metadata.insert("status".into(), "active".into());
        r.metadata.insert("due_date".into(), due.clone());
        let flags = MaintenanceService::timeline(&r);
        let records = HashMap::from([("a".into(), r)]);
        let reminders = check_scheduled_tasks(&records, "t");
        println!("{}", serde_json::json!([due, reminders, flags.0]));
    }
}
