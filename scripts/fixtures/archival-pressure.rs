use aura::guards;

mod archival {
    #![allow(dead_code)]
    include!("maintenance-archival.rs");

    fn ordered(keep: usize, first: bool, pinned: usize) -> Value {
        let mut rows = vec![
            node("old", &["a"]),
            node("repeat", &["a", "a"]),
            node("\u{e000}", &["a", "b"]),
            node("🪸", &["a"]),
            node("new", &["a", "b"]),
        ];
        for (i, r) in rows.iter_mut().enumerate() {
            r.created_at = [1., 2., 3., 3., 4.][i];
            r.pinned = i == pinned;
        }
        let a = ("a", 1, keep);
        let b = ("b", 1, 0);
        let rules = if first { [a, b, a] } else { [b, a, a] };
        Replay {
            rules: Some(&rules),
            completed: Some(&[]),
            ..DEFAULT
        }
        .run(
            &format!("rank-{keep}-a-first-{first}-pinned-{pinned}"),
            rows,
        )
    }

    fn repeated_deadlines(reverse: bool, days: u32) -> Value {
        let mut both = done("both", "a", "2026-02-27T11:59:59.999999999Z");
        both.tags.push("b".into());
        let mut completed = [("a", 30), ("b", 2), ("a", days), ("a", 7)];
        if reverse {
            completed.reverse()
        }
        Replay {
            rules: Some(&[]),
            completed: Some(&completed),
            ..DEFAULT
        }
        .run(
            &format!("completed-{days}-reverse-{reverse}"),
            vec![
                both,
                done("exact", "a", "2026-02-27T13:00:00+01:00"),
                done("past", "a", "2026-02-20T13:00:00Z"),
                done("now", "a", NOW),
            ],
        )
    }

    fn pressure(n: usize) -> Value {
        let rules: Vec<_> = (0..n).map(|i| ("topic", 100000 + i as u32, 0)).collect();
        let completed: Vec<_> = rules.iter().map(|&(tag, days, _)| (tag, days)).collect();
        let rows = (0..n)
            .map(|i| done(&format!("stress-{i}"), "topic", NOW))
            .collect();
        let sample = Replay {
            rules: Some(&rules),
            completed: Some(&completed),
            ..DEFAULT
        }
        .run(&format!("repeat-{n}"), rows);
        assert_eq!(sample["expected"]["archived"], 0);
        let retained = sample["expected"]["retainedIds"].as_array().unwrap().len();
        assert_eq!(retained, n);
        json!({"issue":"UP-142","input":{"n":n},"expected":{"archived":0,"retained":retained,"recordVisits":n*(rules.len()+completed.len())}})
    }

    pub fn emit() {
        let mut cases = Vec::new();
        for reverse in [false, true] {
            for keep in 1..=3 {
                for pinned in [0, 2, 4] {
                    cases.push(ordered(keep, reverse, pinned));
                }
            }
            for days in [0, 1, 14] {
                cases.push(repeated_deadlines(reverse, days))
            }
        }
        let observations: Vec<_> = [128, 256, 512].into_iter().map(pressure).collect();
        println!(
            "{}",
            json!({"schemaVersion":1,"upstreamCommit":COMMIT,
           "sourceAnchor":"src/background_brain.rs:L1191-L1258","cases":cases,"observations":observations})
        );
    }
}

fn main() {
    archival::emit()
}
