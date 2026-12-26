use aura::guards;

mod archival {
    #![allow(dead_code)]
    include!("maintenance-archival.rs");
    pub fn scan() {
        let dates = [
            "1969-12-31T23:59:60.123456789Z",
            "2026-02-28T12:00:00Z",
            "0000-01-01T00:00:00+06:00",
            "9999-12-31T23:59:60.987654321-12:00",
            "2024-03-01T05:30:00.000000001+05:30",
            "2000-02-29 13:40:00+01:45",
            "2021-01-01t01:29:59.9999999999−00:30",
        ];
        let labels = ["a", "b", "c", "d", "作业", "x"];
        let mut seed = 1337u32;
        let mut next = |n: usize| {
            seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
            ((seed as usize) >> 5) % n
        };
        for trial in 0..512 {
            let at = dates[next(dates.len())];
            let event = instant(at);
            let mut age = vec![];
            for _ in 0..next(16) + 1 {
                age.push((labels[next(6)], next(31) as u32, next(10)));
            }
            let mut completed = vec![];
            for _ in 0..next(9) {
                completed.push((labels[next(6)], next(31) as u32));
            }
            let mut rows = vec![];
            for i in 0..48 {
                let tags: Vec<_> = (0..next(6)).map(|_| labels[next(6)]).collect();
                let id = format!("{}-{i}", ["p", "\u{e000}", "🪸", "字"][next(4)]);
                let delta = chrono::Duration::days(next(33) as i64)
                    + chrono::Duration::nanoseconds(next(3) as i64 - 1);
                let stamp = (event - delta).to_rfc3339();
                let valid = if DateTime::parse_from_rfc3339(&stamp).is_ok() {
                    stamp.as_str()
                } else {
                    at
                };
                let mut r = node(&id, &tags);
                r.pinned = next(11) == 0;
                r.salience = [0.6999999, 0.7, 0.1, 0.5, 0.6][next(5)];
                r.strength = [0., 0.05, 0.9, 0.049, 0.8][next(5)];
                r.created_at =
                    (event.timestamp() - (next(33) * 86400) as i64) as f64 + next(5) as f64 * 0.125;
                let mut data = vec![
                    (
                        "status",
                        [
                            "active",
                            "archived",
                            "done",
                            "completed",
                            "Done",
                            "cancelled",
                        ][next(6)],
                    ),
                    ("completed_at", valid),
                ];
                if next(4) == 0 {
                    data.push(("timestamp", valid))
                } else if next(3) == 0 {
                    data.push(("timestamp", "bad"));
                    data.push(("created_at", valid))
                }
                rows.push(meta(r, &data));
            }
            println!(
                "{}",
                Replay {
                    at,
                    rules: Some(&age),
                    completed: Some(&completed),
                    ..DEFAULT
                }
                .run(&format!("{trial}"), rows)
            );
        }
    }
}

fn main() {
    archival::scan()
}
