// One store for all namespaces. Read after every insertion has finished, since
// Aura::store returns its local record from before the structural refresh.
use aura::{relation::is_structural_relation_type, Aura, Level};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap};

type Seed<'a> = (
    &'a str,
    &'a str,
    &'a [&'a str],
    Option<&'a str>,
    Option<&'a str>,
);

// Alias, content, tags, family_relation, project_id. Preserve insertion order.
const CASES: &[(&str, &[Seed])] = &[
    (
        "no-anchor",
        &[
            (
                "orphan",
                "My father repairs radios.",
                &["note"],
                None,
                Some("atlas"),
            ),
            (
                "unlinked",
                "Rae builds kites.",
                &["note"],
                Some("family.cousin"),
                None,
            ),
        ],
    ),
    (
        "late-profile",
        &[
            (
                "override",
                "My dad repairs clocks.",
                &["custom", "kin"],
                Some("family.uncle"),
                None,
            ),
            (
                "fallback",
                "I visit MY-MOM and my sister.",
                &["visit"],
                Some("Family.parent"),
                None,
            ),
            ("substring", "My song won a prize.", &[], None, None),
            ("plain", "Tide tables for May.", &[], Some("friend"), None),
            (
                "self",
                "My daughter drew this portrait.",
                &["user-profile"],
                None,
                None,
            ),
            (
                "after",
                "Aunt Jo keeps bees.",
                &["kin"],
                Some("family.aunt"),
                None,
            ),
        ],
    ),
    (
        "research",
        &[
            (
                "report",
                "Solar spectrum analysis.",
                &["report"],
                None,
                Some("atlas"),
            ),
            (
                "atlas",
                "Sky survey.",
                &["science", "research-project"],
                None,
                Some("atlas"),
            ),
            (
                "note",
                "Review the telescope logs.",
                &[],
                None,
                Some("atlas"),
            ),
            (
                "other",
                "Microscope maintenance.",
                &["report"],
                None,
                Some("Atlas"),
            ),
            (
                "missing",
                "Unassigned work.",
                &["research-project"],
                None,
                None,
            ),
        ],
    ),
    (
        "overlap",
        &[
            (
                "owner",
                "Field journal.",
                &["user-profile"],
                None,
                Some("atlas"),
            ),
            // The project anchor is also a family target. Project refresh replaces
            // both family connections and reverses the logical inspection edge.
            (
                "survey",
                "My brother maps coastlines.",
                &["research-project"],
                None,
                Some("atlas"),
            ),
            (
                "both",
                "My mother charts tides.",
                &["report"],
                None,
                Some("atlas"),
            ),
        ],
    ),
    (
        "dual-anchor",
        &[
            (
                "lead",
                "Pollen survey.",
                &["user-profile", "research-project"],
                None,
                Some("atlas"),
            ),
            (
                "member",
                "My wife samples pollen.",
                &["note"],
                Some("family.partner"),
                Some("atlas"),
            ),
        ],
    ),
];

fn main() {
    let dir = tempfile::tempdir().unwrap();
    let aura = Aura::open(dir.path().to_str().unwrap()).unwrap();
    let mut aliases = HashMap::new();
    let mut ids = HashMap::new();
    for &(namespace, rows) in CASES {
        for &(alias, content, tags, family, project) in rows {
            let mut metadata = HashMap::new();
            if let Some(value) = family {
                metadata.insert("family_relation".to_owned(), value.to_owned());
            }
            if let Some(value) = project {
                metadata.insert("project_id".to_owned(), value.to_owned());
            }
            let stored = aura
                .store(
                    content,
                    Some(Level::Working),
                    Some(tags.iter().map(|s| s.to_string()).collect()),
                    None,
                    None,
                    None,
                    Some(metadata),
                    Some(false),
                    None,
                    Some(namespace),
                    None,
                )
                .unwrap();
            assert!(aliases.insert(stored.id.clone(), alias).is_none());
            assert!(ids.insert(alias, stored.id).is_none());
        }
    }

    // Logical edges are an unordered set. Keep their actual orientation.
    let mut edges = aura.get_structural_relations(Some(usize::MAX));
    edges.sort_by_key(|e| {
        (
            aliases[&e.source_record_id],
            aliases[&e.target_record_id],
            e.relation_type.clone(),
        )
    });
    let mut cases = Vec::new();
    for &(namespace, rows) in CASES {
        let mut records = Vec::new();
        let mut nodes = BTreeMap::new();
        let mut persons = BTreeMap::new();
        for &(alias, ..) in rows {
            let rec = aura.get(&ids[alias]).unwrap();
            assert_eq!(rec.namespace, namespace);
            let mut input = json!({"record": {
                "namespace":rec.namespace, "id":aliases[&rec.id], "content":rec.content, "tags":rec.tags
            }});
            for (raw, name) in [
                ("family_relation", "familyRelation"),
                ("project_id", "projectId"),
            ] {
                if let Some(value) = rec.metadata.get(raw) {
                    input[name] = json!(value);
                }
            }
            records.push(input);

            // Exclude associative tag links. Fetch both directions independently.
            let mut connections = BTreeMap::new();
            for (id, kind) in &rec.connection_types {
                if !is_structural_relation_type(kind) {
                    continue;
                }
                let other = aura.get(id).unwrap();
                assert_eq!(other.namespace, namespace);
                assert_eq!(other.connection_types[&rec.id], *kind);
                assert_eq!(other.connections[&rec.id], rec.connections[id]);
                connections.insert(
                    aliases[id],
                    json!({"id":aliases[id],"weight":rec.connections[id]}),
                );
            }
            nodes.insert(alias, json!({"namespace":rec.namespace, "id":alias, "connections":connections.into_values().collect::<Vec<_>>()}));
            if let Some(p) = aura.get_person_digest(&rec.id) {
                persons.insert(aliases[&p.person_record_id], json!({
                    "namespace":p.namespace, "profileRecordId":aliases[&p.profile_record_id],
                    "personRecordId":aliases[&p.person_record_id], "relationType":p.relation_type,
                    "weight":p.weight, "personTags":p.person_tags, "personContent":p.person_content,
                }));
            }
        }

        let relations: Vec<_> = edges.iter().filter(|e| e.namespace == namespace).map(|e| json!({
            "namespace":e.namespace, "sourceRecordId":aliases[&e.source_record_id],
            "targetRecordId":aliases[&e.target_record_id], "relationType":e.relation_type,
            "weight":e.weight, "evidenceRecordIds":e.evidence_record_ids.iter().map(|id| aliases[id]).collect::<Vec<_>>(),
        })).collect();

        let family = aura.get_family_graph(Some(namespace)).map(|graph| {
            let types: BTreeMap<_,_> = graph.relation_types.into_iter()
                .map(|(name,n)| (name, u32::try_from(n).unwrap())).collect();
            // Keep the upstream order. Unique types avoid random UUID tie breaks.
            assert!(types.values().all(|&n| n == 1));
            let members: Vec<_> = graph.members.iter().map(|m| json!({
                "recordId":aliases[&m.record_id], "relationType":m.relation_type,
                "weight":m.weight, "tags":m.tags, "content":m.content,
            })).collect();
            json!({
                "namespace":graph.namespace, "profileRecordId":aliases[&graph.profile_record_id],
                "relationCount":u32::try_from(graph.relation_count).unwrap(), "relationTypes":types, "members":members
            })
        });
        cases.push(json!({
            "name":namespace, "input":{"namespace":namespace,"records":records},
            "expected":{"relations":relations,"family":family,
                "persons":persons.into_values().collect::<Vec<_>>(),
                "nodes":nodes.into_values().collect::<Vec<_>>()}
        }));
    }
    aura.close().unwrap();
    let result: Value = json!({
        "schemaVersion":1u32, "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
        "sourceAnchor":"src/aura.rs:L7801-L7999", "cases":cases
    });
    println!("{}", serde_json::to_string_pretty(&result).unwrap());
}
