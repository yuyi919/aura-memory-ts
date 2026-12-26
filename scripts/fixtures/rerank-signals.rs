// Run with belief-rerank.rs and layer-feedback.rs alongside this example.
// Only the input evidence is synthetic. Aura computes every score and report.
#[allow(dead_code)]
mod feedback {
    include!("layer-feedback.rs");

    pub(super) fn causal(id: &str, state: CausalState, strength: f32) -> CausalPattern {
        pattern(id, state, strength, 2, 0, None, None)
    }

    pub(super) fn policy(
        id: &str,
        action: PolicyActionKind,
        state: PolicyState,
        strength: f32,
    ) -> PolicyHint {
        hint(id, action, state, strength, &[])
    }
}

#[allow(dead_code)]
mod oracle {
    include!("belief-rerank.rs");
    use aura::{
        causal::{CausalEngine, CausalState},
        concept::{ConceptCandidate, ConceptEngine, ConceptState},
        policy::{PolicyActionKind, PolicyEngine, PolicyState},
        recall::{apply_causal_rerank, apply_concept_rerank, apply_policy_rerank},
    };
    use PolicyActionKind::{Avoid, Prefer, Recommend, VerifyFirst, Warn};
    use PolicyState::{Candidate, Rejected, Stable, Suppressed};

    #[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
    #[serde(rename_all = "lowercase")]
    enum Layer {
        Belief,
        Concept,
        Causal,
        Policy,
    }
    use Layer::{Belief as BeliefLayer, Causal, Concept, Policy};

    // Indices refer to the original r00, r01, ... identifiers, even after a sort.
    type Ids = &'static [usize];
    #[derive(Clone)]
    enum Signal {
        Cluster(ConceptState, f32, Ids),
        Pattern(CausalState, f32, Ids, Ids),
        Hint(PolicyActionKind, PolicyState, f32, Ids),
    }
    use Signal::{Cluster, Hint, Pattern};

    fn check_strength(state: &str, strength: f32) {
        assert!((0.0..=1.0).contains(&strength));
        match state {
            "stable" => assert!(strength >= 0.75),
            "candidate" => assert!((0.5..0.75).contains(&strength)),
            "rejected" => assert!(strength < 0.5),
            "suppressed" => (),
            _ => panic!("unexpected state {state}"),
        }
    }

    fn replay(name: &str, layers: &[Layer], k: usize, hits: Vec<Hit>, signals: &[Signal]) -> Value {
        assert!(layers.windows(2).all(|w| w[0] < w[1]));
        assert!((1..=100).contains(&k) && hits.len() <= 20);
        let mut beliefs = BeliefEngine::new();
        let mut concepts = ConceptEngine::new();
        let mut causal = CausalEngine::new();
        let mut policy = PolicyEngine::new();
        let mut inputs = vec![];
        let mut matched = vec![];
        let mut ids = HashSet::new();
        for (role, score, mut rec) in hits {
            rec.namespace = "ops".into();
            assert!(ids.insert(rec.id.clone()) && !rec.content.is_empty());
            bind(&mut beliefs, &rec, role);
            inputs.push(
                json!({"id":rec.id, "content":rec.content, "score":bits(score), "role":role}),
            );
            matched.push((score, rec));
        }
        let record_ids = |indices: Ids| {
            let refs: Vec<_> = indices.iter().map(|i| format!("r{i:02}")).collect();
            assert!(!refs.is_empty() && refs.iter().all(|id| ids.contains(id)));
            assert_eq!(refs.iter().collect::<HashSet<_>>().len(), refs.len());
            refs
        };
        let (mut clusters, mut patterns, mut hints) = (vec![], vec![], vec![]);
        let (mut negative, mut positive) = (HashSet::new(), HashSet::new());
        for (i, signal) in signals.iter().cloned().enumerate() {
            let id = format!("s{i}");
            match signal {
                Cluster(state, strength, records) => {
                    let label = format!("{state:?}").to_ascii_lowercase();
                    check_strength(&label, strength);
                    let c = ConceptCandidate {
                        id: id.clone(),
                        key: format!("ops:fact:{id}"),
                        namespace: "ops".into(),
                        semantic_type: "fact".into(),
                        belief_ids: vec!["a".into(), "b".into()],
                        record_ids: record_ids(records),
                        core_terms: vec![],
                        shell_terms: vec![],
                        tags: vec![],
                        support_mass: 0.8,
                        confidence: 0.8,
                        stability: 2.0,
                        cohesion: 0.8,
                        abstraction_score: strength,
                        last_updated: 0.0,
                        state,
                    };
                    clusters.push(json!({"id":c.id, "state":label, "strength":bits(c.abstraction_score), "recordIds":c.record_ids}));
                    assert!(concepts.concepts.insert(id, c).is_none());
                }
                Pattern(state, strength, causes, effects) => {
                    check_strength(&format!("{state:?}").to_ascii_lowercase(), strength);
                    assert!(state != CausalState::Candidate || strength < 0.65);
                    assert!(causes.iter().all(|r| !effects.contains(r)));
                    let mut p = super::feedback::causal(&id, state, strength);
                    p.cause_record_ids = record_ids(causes);
                    p.effect_record_ids = record_ids(effects);
                    patterns.push(json!({
                        "id":p.id, "state":p.state, "strength":bits(p.causal_strength),
                        "causeRecordIds":p.cause_record_ids, "effectRecordIds":p.effect_record_ids
                    }));
                    assert!(causal.patterns.insert(id, p).is_none());
                }
                Hint(action, state, strength, supporting) => {
                    check_strength(&format!("{state:?}").to_ascii_lowercase(), strength);
                    let mut h = super::feedback::policy(&id, action, state, strength);
                    h.last_updated = 500.;
                    h.supporting_record_ids = record_ids(supporting);
                    h.cause_record_ids = h.supporting_record_ids[..1].to_vec();
                    match action {
                        Avoid => negative.extend(supporting.iter().copied()),
                        Prefer | Recommend => positive.extend(supporting.iter().copied()),
                        _ => (),
                    }
                    assert!(negative.is_disjoint(&positive));
                    hints.push(json!({
                        "id":h.id, "state":h.state, "strength":bits(h.policy_strength), "actionKind":h.action_kind,
                        "causeRecordIds":h.cause_record_ids, "supportingRecordIds":h.supporting_record_ids
                    }));
                    assert!(policy.hints.insert(id, h).is_none());
                }
            }
        }

        // src/recall_service.rs:L179-L199. Each enabled layer receives the last
        // layer's order and scores. Exclude the nondeterministic timing field.
        let mut reports = vec![];
        for layer in layers {
            macro_rules! report {
                ($run:expr, $avg:ident, $coverage:ident) => {{
                    let r = $run;
                    assert!(r.max_up_shift <= 2 && r.max_down_shift <= 2, "{name}: {r:?}");
                    json!({
                        "layer":layer, "wasApplied":r.was_applied, "skipReason":r.skip_reason,
                        "recordsMoved":r.records_moved, "maxUpShift":r.max_up_shift,
                        "maxDownShift":r.max_down_shift, "averageMultiplier":bits(r.$avg),
                        "coverage":bits(r.$coverage), "topKOverlap":bits(r.top_k_overlap)
                    })
                }};
            }
            reports.push(match layer {
                BeliefLayer => report!(
                    apply_belief_rerank(&mut matched, &beliefs, k),
                    avg_belief_multiplier,
                    belief_coverage
                ),
                Concept => report!(
                    apply_concept_rerank(&mut matched, &concepts, k),
                    avg_concept_multiplier,
                    concept_coverage
                ),
                Causal => report!(
                    apply_causal_rerank(&mut matched, &causal, k),
                    avg_causal_multiplier,
                    causal_coverage
                ),
                Policy => report!(
                    apply_policy_rerank(&mut matched, &policy, k),
                    avg_policy_multiplier,
                    policy_coverage
                ),
            });
            assert_eq!(matched.len(), ids.len());
            assert_eq!(
                matched
                    .iter()
                    .map(|(_, r)| r.id.clone())
                    .collect::<HashSet<_>>(),
                ids
            );
        }
        let outputs: Vec<_> = matched
            .iter()
            .map(|(s, r)| json!({"id":r.id,"score":bits(*s)}))
            .collect();
        json!({
            "name":name,
            "input":{"topK":k,"layers":layers,"hits":inputs,"concepts":clusters,"patterns":patterns,"hints":hints},
            "expected":{"hits":outputs,"reports":reports}
        })
    }

    fn close(n: usize) -> Vec<Hit> {
        close_scores(n, |_| Unowned)
    }

    const FIRST: Ids = &[0, 1];
    const LAST: Ids = &[2, 3];
    const STABLE_PATTERN: Signal = Pattern(CausalState::Stable, 0.75, FIRST, LAST);

    fn guards_and_ties(cases: &mut Vec<Value>) {
        for (layer, label, signal, tied) in [
            (
                Concept,
                "concept",
                Cluster(ConceptState::Stable, 0.75, LAST),
                Cluster(ConceptState::Stable, 1.0, FIRST),
            ),
            (Causal, "causal", STABLE_PATTERN, STABLE_PATTERN),
            (
                Policy,
                "policy",
                Hint(Prefer, Stable, 0.75, LAST),
                Hint(Recommend, Stable, 1.0, FIRST),
            ),
        ] {
            for (name, n, k, covered) in [
                ("empty", 0, 1, false),
                ("too-few", 3, 2, false),
                ("too-few-before-top-k", 3, 21, false),
                ("top-k-before-coverage", 4, 100, false),
                ("no-coverage", 4, 1, false),
                ("top-k-21", 4, 21, true),
                ("top-k-20", 4, 20, true),
                ("boundary-crossing", 4, 2, true),
                ("partial-overlap", 4, 3, true),
                ("twenty-hits", 20, 3, true),
            ] {
                let mut page = close(n);
                if name == "no-coverage" {
                    page.swap(0, 3);
                }
                cases.push(replay(
                    &format!("{label}-{name}"),
                    &[layer],
                    k,
                    page,
                    if covered {
                        std::slice::from_ref(&signal)
                    } else {
                        &[]
                    },
                ));
            }
            let mut hits = rows(&[
                (Unowned, 1.0),
                (Unowned, 1.0),
                (Unowned, 0.5),
                (Unowned, 0.5),
            ]);
            for (_, _, r) in &mut hits[..2] {
                r.content = "Same observation".into();
            }
            hits.swap(0, 1);
            hits[2..].sort_by_key(|(_, _, r)| std::cmp::Reverse(Record::tie_key(&r.content)));
            cases.push(replay(
                &format!("{label}-tie-by-id-and-content"),
                &[layer],
                1,
                hits,
                &[tied],
            ));
        }
    }

    fn memberships(cases: &mut Vec<Value>) {
        let below = |v: f32| f32::from_bits(v.to_bits() - 1);
        for (label, score) in [("below", below(0.7)), ("at", 0.7), ("above", below(0.75))] {
            cases.push(replay(
                &format!("concept-candidate-{label}"),
                &[Concept],
                2,
                close(4),
                &[Cluster(ConceptState::Candidate, score, LAST)],
            ));
            for action in [Prefer, Recommend] {
                cases.push(replay(
                    &format!("policy-{action:?}-candidate-{label}").to_lowercase(),
                    &[Policy],
                    2,
                    close(4),
                    &[Hint(action, Candidate, score, LAST)],
                ));
            }
        }
        let mut add = |name, layer, signals: &[Signal]| {
            cases.push(replay(name, &[layer], 2, close(5), signals))
        };
        add(
            "concept-rejected",
            Concept,
            &[Cluster(ConceptState::Rejected, below(0.5), LAST)],
        );
        add(
            "concept-weak",
            Concept,
            &[Cluster(ConceptState::Candidate, 0.5, FIRST)],
        );
        add(
            "concept-overlap",
            Concept,
            &[
                Cluster(ConceptState::Candidate, 0.71, &[0, 2]),
                Cluster(ConceptState::Stable, 0.8, LAST),
                Cluster(ConceptState::Rejected, 0.1, FIRST),
            ],
        );
        add(
            "concept-repair-promotion",
            Concept,
            &[Cluster(ConceptState::Stable, 1.0, &[4])],
        );
        add(
            "causal-rejected",
            Causal,
            &[Pattern(CausalState::Rejected, 0.25, FIRST, LAST)],
        );
        add(
            "causal-weak",
            Causal,
            &[Pattern(CausalState::Candidate, 0.5, FIRST, LAST)],
        );
        add(
            "causal-candidate-below",
            Causal,
            &[Pattern(CausalState::Candidate, below(0.65), FIRST, LAST)],
        );
        add(
            "causal-effect-precedence",
            Causal,
            &[
                STABLE_PATTERN,
                Pattern(CausalState::Stable, 0.91, &[2, 4], &[0, 3]),
            ],
        );
        add(
            "causal-weak-overlap",
            Causal,
            &[
                STABLE_PATTERN,
                Pattern(CausalState::Candidate, 0.61, &[2, 4], &[0, 3]),
            ],
        );
        add(
            "causal-repair-promotion",
            Causal,
            &[Pattern(CausalState::Stable, 1.0, &[0, 1], &[2, 4])],
        );
        add(
            "policy-stable-avoid",
            Policy,
            &[Hint(Avoid, Stable, 0.9, FIRST)],
        );
        add(
            "policy-candidate-avoid",
            Policy,
            &[Hint(Avoid, Candidate, 0.72, FIRST)],
        );
        add(
            "policy-neutral-warn",
            Policy,
            &[Hint(Warn, Stable, 0.95, LAST)],
        );
        add(
            "policy-neutral-verify",
            Policy,
            &[Hint(VerifyFirst, Stable, 0.85, FIRST)],
        );
        add(
            "policy-suppressed",
            Policy,
            &[Hint(Recommend, Suppressed, 0.9, LAST)],
        );
        add(
            "policy-rejected",
            Policy,
            &[Hint(Prefer, Rejected, 0.2, LAST)],
        );
        add(
            "policy-overlap",
            Policy,
            &[
                Hint(Recommend, Candidate, 0.7, &[0, 2]),
                Hint(Prefer, Stable, 0.8, LAST),
            ],
        );
        add(
            "policy-avoid-overlap",
            Policy,
            &[
                Hint(Avoid, Stable, 0.75, FIRST),
                Hint(Avoid, Stable, 0.88, &[1]),
            ],
        );
        add(
            "policy-repair-demotion",
            Policy,
            &[Hint(Avoid, Stable, 1.0, &[0])],
        );
        cases.push(replay(
            "policy-disjoint-actions",
            &[Policy],
            2,
            close(4),
            &[
                Hint(Avoid, Stable, 0.8, FIRST),
                Hint(Recommend, Stable, 0.8, LAST),
            ],
        ));
    }

    fn combinations(cases: &mut Vec<Value>) {
        let all = [BeliefLayer, Concept, Causal, Policy];
        let signals = [
            Cluster(ConceptState::Stable, 0.88, &[2, 4]),
            Pattern(CausalState::Stable, 0.85, &[1, 2], &[0, 3]),
            Hint(Prefer, Stable, 0.9, &[2, 4]),
        ];
        // Same evidence for all mode combinations, including the all-off baseline.
        for mask in 0..16 {
            let layers: Vec<_> = all
                .into_iter()
                .enumerate()
                .filter_map(|(i, l)| (mask & (1 << i) != 0).then_some(l))
                .collect();
            let hits = rows(&[
                (Unresolved, 1.0),
                (Winner, 0.999),
                (Loser, 0.997),
                (Singleton, 0.93),
                (Unowned, 0.925),
            ]);
            cases.push(replay(
                &format!("layers-{mask:04b}"),
                &layers,
                2,
                hits,
                &signals,
            ));
        }
        cases.push(replay("all-skip-coverage", &all, 2, close(5), &[]));
        cases.push(replay(
            "skip-intermediate-layers",
            &all,
            2,
            close(5),
            &[signals[0].clone(), signals[2].clone()],
        ));
        cases.push(replay(
            "decimal-and-zero",
            &all,
            3,
            rows(&[
                (Winner, 0.91),
                (Unowned, 0.73),
                (Loser, 0.3),
                (Singleton, 0.11),
                (Unresolved, 0.0),
            ]),
            &signals,
        ));
    }

    pub fn emit() {
        let mut cases = vec![];
        guards_and_ties(&mut cases);
        memberships(&mut cases);
        combinations(&mut cases);
        let mut names = HashSet::new();
        assert!(cases
            .iter()
            .all(|c| names.insert(c["name"].as_str().unwrap())));
        println!("{}", serde_json::to_string_pretty(&json!({
            "schemaVersion":1, "upstreamCommit":COMMIT, "sourceAnchor":"src/recall.rs:L2325-L3055", "cases":cases
        })).unwrap());
    }
}

fn main() {
    oracle::emit()
}
