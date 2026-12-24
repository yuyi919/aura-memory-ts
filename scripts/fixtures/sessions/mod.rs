// The tracker returns usize counts. Keep only JSON numbers checked to fit u32.
use aura::Record;
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap};

pub fn counts(raw: HashMap<String, usize>) -> BTreeMap<String, u32> {
    raw.into_iter()
        .map(|(key, count)| (key, u32::try_from(count).unwrap()))
        .collect()
}

pub fn snapshot(records: &HashMap<String, Record>) -> Value {
    let rows: BTreeMap<_, _> = records
        .iter()
        .map(|(id, r)| {
            let weights: BTreeMap<_, _> = r
                .connections
                .iter()
                .map(|(key, value)| (key, value.to_bits()))
                .collect();
            (
                id,
                json!({"connections":weights,"types":r.connection_types}),
            )
        })
        .collect();
    json!(rows)
}
