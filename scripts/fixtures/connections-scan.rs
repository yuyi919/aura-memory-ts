use aura::{background_brain::discover_cross_connections, Level, Record};
use std::collections::HashMap;
fn main() {
    let mut records = HashMap::new();
    for id in 0..4 {
        let mut r = Record::new(id.to_string(), Level::Working);
        r.id = id.to_string();
        r.strength = 1.0;
        r.namespace = "ops".into();
        records.insert(r.id.clone(), r);
    }
    for mask in 0..=u16::MAX {
        for source in 0..4 {
            let r = records.get_mut(&source.to_string()).unwrap();
            r.connections.clear();
            for target in 0..4 {
                if mask & (1 << (source * 4 + target)) != 0 {
                    r.add_connection(&target.to_string(), 1.);
                }
            }
        }
        let mut actual = discover_cross_connections(&records, usize::MAX);
        actual.sort();
        println!("{}", serde_json::to_string(&(mask, actual)).unwrap())
    }
}
