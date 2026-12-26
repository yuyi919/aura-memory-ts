// Run with signals/mod.rs, belief-rerank.rs and layer-feedback.rs in the archive.
// Only the evidence is synthetic. The same indexed corpus serves every stage.
#[allow(dead_code)]
mod signals;

#[allow(dead_code)]
mod feedback {
    include!("layer-feedback.rs");

    pub(super) fn causal() -> CausalPattern {
        let mut p = pattern("orbit", CausalState::Stable, 0.85, 2, 0, None, None);
        p.namespace = "lab".into();
        p.key = "lab:causal:orbit".into();
        p.cause_record_ids = vec!["r00".into(), "r01".into()];
        p.effect_record_ids = vec!["r02".into(), "r03".into()];
        p
    }

    pub(super) fn policy() -> PolicyHint {
        let mut h = hint("track", Prefer, Stable, 0.9, &[]);
        h.namespace = "lab".into();
        h.key = "lab:policy:track".into();
        h.last_updated = 500.;
        h.cause_record_ids = vec!["r02".into()];
        h.supporting_record_ids = vec!["r02".into(), "r03".into()];
        h
    }
}

#[allow(dead_code)]
mod oracle {
    include!("belief-rerank.rs");
    use aura::{
        causal::CausalEngine,
        concept::{ConceptCandidate, ConceptEngine, ConceptState},
        policy::PolicyEngine,
        recall::{
            apply_causal_rerank, apply_concept_rerank, apply_policy_rerank, recall_pipeline,
            suppress_resolved_losing_hypotheses,
        },
        trust::TrustConfig,
    };
    use std::collections::HashMap;

    const ALL: [&str; 4] = ["belief", "concept", "causal", "policy"];

    fn snapshot(page: &[(f32, Record)]) -> Vec<Value> {
        page.iter()
            .map(|(s, r)| json!({"id":r.id, "score":bits(*s)}))
            .collect()
    }

    fn replay(
        name: &str,
        query: &str,
        k: usize,
        structured: bool,
        layers: &[&str],
        rows: &[(&str, Role)],
        with_signals: bool,
    ) -> Value {
        assert!((1..=100).contains(&k));
        assert_eq!(
            layers,
            ALL.into_iter()
                .filter(|l| layers.contains(l))
                .collect::<Vec<_>>()
        );
        let mut documents = vec![];
        for (i, &(text, role)) in rows.iter().enumerate() {
            let id = format!("r{i:02}");
            documents.push(json!({"id":id,"content":text,"role":role}));
            // bind creates one rival for each contested claim. Index the same
            // text on both sides, but never bind a second claim for the rival.
            if matches!(role, Winner | Loser | Unresolved) {
                documents.push(json!({"id":format!("other-{id}"),"content":"Competing observation","role":Unowned}));
            }
        }
        let mut input = json!({
            "topK":k, "query":query, "structured":structured, "layers":layers,
            "documents":documents, "concepts":[], "patterns":[], "hints":[]
        });
        let mut corpus = super::signals::index(&input);
        let mut beliefs = BeliefEngine::new();
        // signals::index zeros created_at. Hypothesis::from_records needs
        // fresh evidence on both sides of each claim (src/belief.rs:L252-L289).
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_secs_f64();
        for r in corpus.records.values_mut() {
            r.created_at = now;
            r.strength = 1.0;
            r.source_type = "recorded".into();
            r.metadata
                .insert("source".into(), "agent-interactive".into());
            r.metadata.insert("trust_score".into(), "1".into());
        }
        for (i, &(_, role)) in rows.iter().enumerate() {
            let r = corpus.records.get_mut(&format!("r{i:02}")).unwrap();
            r.confidence = if role == Loser { 0.2 } else { 0.9 };
            bind(&mut beliefs, r, role);
            if matches!(role, Winner | Loser | Unresolved) {
                let other = corpus.records.get_mut(&format!("other-r{i:02}")).unwrap();
                other.confidence = if role == Winner { 0.2 } else { 0.9 };
            }
        }

        let mut concepts = ConceptEngine::new();
        let mut causal = CausalEngine::new();
        let mut policy = PolicyEngine::new();
        if with_signals {
            assert!(rows.len() >= 4);
            let c = ConceptCandidate {
                id: "cluster".into(),
                key: "lab:fact:cluster".into(),
                namespace: "lab".into(),
                semantic_type: "fact".into(),
                belief_ids: vec!["cluster-a".into(), "cluster-b".into()],
                record_ids: vec!["r02".into(), "r03".into()],
                core_terms: vec![],
                shell_terms: vec![],
                tags: vec![],
                support_mass: 0.8,
                confidence: 0.8,
                stability: 2.0,
                cohesion: 0.8,
                abstraction_score: 0.88,
                last_updated: 500.,
                state: ConceptState::Stable,
            };
            let p = super::feedback::causal();
            let h = super::feedback::policy();
            input["concepts"] = json!([{
                "id":c.id, "state":"stable", "strength":bits(c.abstraction_score), "recordIds":c.record_ids
            }]);
            input["patterns"] = json!([{
                "id":p.id, "state":p.state, "strength":bits(p.causal_strength),
                "causeRecordIds":p.cause_record_ids, "effectRecordIds":p.effect_record_ids
            }]);
            input["hints"] = json!([{
                "id":h.id, "state":h.state, "actionKind":h.action_kind, "strength":bits(h.policy_strength),
                "causeRecordIds":h.cause_record_ids, "supportingRecordIds":h.supporting_record_ids
            }]);
            concepts.concepts.insert(c.id.clone(), c);
            causal.patterns.insert(p.id.clone(), p);
            policy.hints.insert(h.id.clone(), h);
        }

        // Plain Phase 2 uses the requested limit. The structured or enabled
        // path widens before signal collection (src/aura.rs:L3733-L3745).
        let candidate_top = if structured || !layers.is_empty() {
            (2 * k).min(100)
        } else {
            k
        };
        let config = TrustConfig {
            recency_boost_max: 0.0,
            fusion_mode: "equal".into(),
            ..TrustConfig::default()
        };
        let mut page = recall_pipeline(
            query,
            candidate_top,
            0.0,
            false,
            &corpus.encoder,
            &corpus.postings,
            &corpus.storage,
            &corpus.lsh,
            &corpus.lexical,
            &corpus.tags,
            &HashMap::new(),
            &corpus.records,
            None,
            Some(&config),
            Some(&["lab"]),
        );
        assert!(
            page.iter().all(|(_, r)| !r.id.starts_with("other-")),
            "{name}: rival matched"
        );
        let raw = snapshot(&page);
        // src/recall_service.rs:L179-L199. Check actual positions after each
        // call so UP-135 cannot enter the ordinary parity cases.
        for layer in layers {
            let before: Vec<_> = page.iter().map(|(_, r)| r.id.clone()).collect();
            match *layer {
                "belief" => {
                    apply_belief_rerank(&mut page, &beliefs, k);
                }
                "concept" => {
                    apply_concept_rerank(&mut page, &concepts, k);
                }
                "causal" => {
                    apply_causal_rerank(&mut page, &causal, k);
                }
                "policy" => {
                    apply_policy_rerank(&mut page, &policy, k);
                }
                _ => unreachable!(),
            }
            assert_eq!(page.len(), before.len());
            for (i, (_, r)) in page.iter().enumerate() {
                let j = before.iter().position(|id| *id == r.id).unwrap();
                assert!(
                    i.abs_diff(j) <= 2,
                    "{name} {layer}: {} moved {j} -> {i}",
                    r.id
                );
            }
        }
        let reranked = snapshot(&page);
        // src/aura.rs:L3781-L3784. Admission still runs when the layer skipped.
        let removed = if layers.contains(&"belief") {
            suppress_resolved_losing_hypotheses(&mut page, &beliefs)
        } else {
            0
        };
        page.truncate(k);
        json!({"name":name,"input":input,"expected":{
            "raw":raw,"reranked":reranked,"removed":removed,"hits":snapshot(&page)
        }})
    }

    pub fn emit() {
        let mut cases = vec![];
        // Different RRF winners with the very same records and no evidence.
        let split = [
            ("radar", Unowned),
            ("radar pulse", Unowned),
            ("radar pulse night relay", Unowned),
        ];
        for (name, structured, layers) in [
            ("plain-original-page", false, &[][..]),
            ("structured-wide-page", true, &[][..]),
            ("enabled-wide-page", false, &ALL[..]),
        ] {
            cases.push(replay(
                name,
                "radar night",
                1,
                structured,
                layers,
                &split,
                false,
            ));
        }

        let mixed = [
            ("lunar", Loser),
            ("lunar orbit", Singleton),
            ("lunar orbit station", Winner),
            ("lunar orbit station log", Unresolved),
        ];
        for mask in 0..16 {
            let layers: Vec<_> = ALL
                .into_iter()
                .enumerate()
                .filter_map(|(i, l)| (mask & (1 << i) != 0).then_some(l))
                .collect();
            cases.push(replay(
                &format!("layers-{mask:04b}"),
                "lunar",
                2,
                false,
                &layers,
                &mixed,
                true,
            ));
        }
        cases.push(replay(
            "structured-all-off",
            "lunar",
            2,
            true,
            &[],
            &mixed,
            true,
        ));
        cases.push(replay(
            "structured-all-on",
            "lunar",
            2,
            true,
            &ALL,
            &mixed,
            true,
        ));
        cases.push(replay("no-match", "🪐", 2, false, &ALL, &mixed, true));

        for (name, first, second) in [
            ("short-loser-winner", Loser, Winner),
            ("short-winner-loser", Winner, Loser),
            ("short-loser-unresolved", Loser, Unresolved),
            ("short-loser-unowned", Loser, Unowned),
            ("short-no-refill", Loser, Loser),
        ] {
            let mut rows = mixed;
            rows[0].1 = first;
            rows[1].1 = second;
            cases.push(replay(name, "lunar", 1, false, &["belief"], &rows, false));
        }
        cases.push(replay(
            "three-before-admission",
            "lunar",
            2,
            false,
            &["belief"],
            &mixed[..3],
            false,
        ));
        cases.push(replay(
            "no-evidence",
            "lunar",
            2,
            false,
            &ALL,
            &mixed.map(|(s, _)| (s, Unowned)),
            false,
        ));
        let chinese = [
            ("星图", Unresolved),
            ("星图 丙", Winner),
            ("星图 极光", Loser),
            ("星图 海洋 湖泊", Singleton),
        ];
        cases.push(replay(
            "unicode-before-cut",
            "星图",
            3,
            false,
            &ALL,
            &chinese,
            true,
        ));

        // K=2 leaves a valid fifth record outside the candidate window.
        let partial = [
            ("lunar", Loser),
            ("lunar orbit", Loser),
            ("lunar orbit station", Loser),
            ("lunar orbit station log", Winner),
            ("lunar orbit station log entry", Unowned),
        ];
        cases.push(replay(
            "partial-no-refill",
            "lunar",
            2,
            false,
            &["belief"],
            &partial,
            false,
        ));

        // Double K crosses the guard at K=11. Only K=21 and above should skip.
        let extra: Vec<_> = (4..101)
            .map(|i| format!("lunar orbit station log entry {i:03}"))
            .collect();
        let mut wide = mixed.to_vec();
        wide.extend(extra.iter().map(|s| (s.as_str(), Unowned)));
        for k in [11, 20, 21, 51, 100] {
            let n = match k {
                51 => 101,
                100 => 4,
                _ => 42,
            };
            cases.push(replay(
                &format!("wide-k-{k}"),
                "lunar",
                k,
                false,
                &ALL,
                &wide[..n],
                true,
            ));
        }
        let mut names = HashSet::new();
        assert!(cases
            .iter()
            .all(|c| names.insert(c["name"].as_str().unwrap())));
        println!(
            "{}",
            serde_json::to_string_pretty(&json!({
                "schemaVersion":1,"upstreamCommit":COMMIT,
                "sourceAnchor":"src/aura.rs:L3733-L3784","cases":cases
            }))
            .unwrap()
        );
    }
}

fn main() {
    oracle::emit()
}
