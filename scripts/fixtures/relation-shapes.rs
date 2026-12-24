// Serialization only. The nested structs are synthetic, not computed by Aura graph methods.
use aura::relation::*;
use serde_json::{json, to_value, Value};
use std::collections::HashMap;

fn camel_case(key: &str) -> String {
    let mut result = String::new();
    let mut upper = false;
    for ch in key.chars() {
        if ch == '_' {
            upper = true;
        } else {
            result.push(if upper { ch.to_ascii_uppercase() } else { ch });
            upper = false;
        }
    }
    result
}

fn dto(value: Value) -> Value {
    match value {
        Value::Object(fields) => {
            // Only HashMap<String, usize> has exclusively integral values in these structs.
            let counts = fields.values().all(Value::is_u64);
            Value::Object(
                fields
                    .into_iter()
                    // Serde encodes None as null. Forma uses an absent optional key.
                    .filter(|(name, value)| name != "due_date" || !value.is_null())
                    .map(|(name, value)| {
                        (if counts { name } else { camel_case(&name) }, dto(value))
                    })
                    .collect(),
            )
        }
        Value::Array(values) => Value::Array(values.into_iter().map(dto).collect()),
        Value::Number(number) if !number.is_f64() => {
            // Bound every usize sample to u32 before exposing JSON numbers.
            let count = u32::try_from(number.as_u64().unwrap()).unwrap();
            json!(count)
        }
        other => other,
    }
}

fn main() {
    let scope = "demo";
    let family = "family.sister";
    let kind = PROJECT_MEMBERSHIP_RELATION;
    let weight = STRUCTURAL_FAMILY_WEIGHT;
    let tags: Vec<String> = vec!["family_member".into(), "家人".into()];
    let counts = HashMap::from([(kind.into(), 1)]);
    let relation = StructuralRelation {
        source_record_id: "self".into(),
        target_record_id: "sister".into(),
        relation_type: family.into(),
        weight,
        namespace: scope.into(),
        evidence_record_ids: vec!["sister".into(), "self".into()],
    };
    let digest = RelationDigest {
        anchor_record_id: "self".into(),
        namespace: scope.into(),
        anchor_tags: vec!["profile".into()],
        anchor_content: "My profile".into(),
        relation_count: 1,
        structural_relations: 1,
        non_structural_relations: 0,
        relation_types: HashMap::from([(family.into(), 1)]),
        linked_record_ids: vec!["sister".into()],
        edges: vec![RelationEdge {
            source_record_id: "self".into(),
            target_record_id: "sister".into(),
            relation_type: family.into(),
            weight,
            namespace: scope.into(),
            structural: true,
        }],
    };
    let entities = EntityGraphDigest {
        entity: EntityDigest {
            entity_id: "item".into(),
            namespace: scope.into(),
            record_ids: vec!["task".into(), "note".into()],
            relation_count: 1,
            tags: HashMap::from([("open_task".into(), 1), ("constructor".into(), 2)]),
            levels: HashMap::from([("Working".into(), 2)]),
        },
        anchor_record_id: "task".into(),
        neighbor_count: 1,
        relation_types: counts.clone(),
        neighbors: vec![EntityGraphNeighbor {
            entity_id: "team".into(),
            anchor_record_id: "project".into(),
            record_count: 1,
            relation_count: 1,
            relation_types: counts,
            strongest_weight: STRUCTURAL_PROJECT_WEIGHT,
        }],
        edges: vec![EntityRelationEdge {
            source_entity_id: "item".into(),
            target_entity_id: "team".into(),
            relation_type: kind.into(),
            weight: STRUCTURAL_PROJECT_WEIGHT,
            namespace: scope.into(),
            source_record_id: "task".into(),
            target_record_id: "project".into(),
        }],
    };
    let members = FamilyGraphSnapshot {
        namespace: scope.into(),
        profile_record_id: "self".into(),
        relation_count: 1,
        relation_types: HashMap::from([(family.into(), 1)]),
        members: vec![FamilyRelationMember {
            record_id: "sister".into(),
            relation_type: family.into(),
            weight,
            tags: tags.clone(),
            content: "My sister".into(),
        }],
    };
    let person = PersonDigest {
        namespace: scope.into(),
        profile_record_id: "self".into(),
        person_record_id: "sister".into(),
        relation_type: family.into(),
        weight,
        person_tags: tags,
        person_content: "My sister".into(),
    };
    let project = ProjectDigest {
        graph: ProjectGraphSnapshot {
            project_id: "p".into(),
            project_record_id: "project".into(),
            project_topic: "Garden".into(),
            namespace: scope.into(),
            member_record_ids: vec!["task".into(), "note".into()],
            member_tags: HashMap::from([("open_task".into(), 1), ("due_date".into(), 1)]),
            relation_count: 2,
        },
        status: ProjectStatusSnapshot {
            project_id: "p".into(),
            project_record_id: "project".into(),
            project_topic: "Garden".into(),
            namespace: scope.into(),
            project_status: "active".into(),
            total_members: 2,
            reports: 0,
            scheduled_tasks: 1,
            open_tasks: 1,
            completed_tasks: 0,
            todos: 0,
            open_todos: 0,
            completed_todos: 0,
            notes: 1,
            due_tasks: 1,
            high_priority_todos: 0,
        },
        timeline: ProjectTimelineSnapshot {
            project_id: "p".into(),
            project_record_id: "project".into(),
            project_topic: "Garden".into(),
            namespace: scope.into(),
            total_entries: 2,
            overdue_entries: 1,
            upcoming_entries: 0,
            open_entries: 1,
            entries: vec![
                ProjectTimelineEntry {
                    record_id: "task".into(),
                    content: "Water plants".into(),
                    kind: "task".into(),
                    status: "open".into(),
                    created_at: 123.125,
                    due_date: Some("2025-01-01".into()),
                    overdue: true,
                    tags: vec!["open_task".into()],
                },
                ProjectTimelineEntry {
                    record_id: "note".into(),
                    content: "Seed list".into(),
                    kind: "note".into(),
                    status: "saved".into(),
                    created_at: -1.25,
                    due_date: None,
                    overdue: false,
                    tags: vec![],
                },
            ],
        },
    };
    let sample = to_value((relation, digest, entities, members, person, project)).unwrap();
    println!(
        "{}",
        json!({
            "schemaVersion":1,
            "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/relation.rs:L32-L224",
            "cases":[{
                "name":"nested-relation-structs",
                "input":sample,
                "expected":dto(sample.clone()),
            }],
        })
    );
}
