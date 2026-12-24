// The Rust string helpers are queried directly, including their substring matches.
use aura::relation::{
    detect_family_relation, is_family_relation_type, is_structural_relation_type,
    normalize_relation_text, PROJECT_MEMBERSHIP_RELATION, STRUCTURAL_FAMILY_WEIGHT,
    STRUCTURAL_PROJECT_WEIGHT,
};
use serde_json::{json, Value};

fn main() {
    let cases: Vec<Value> = [
        "",
        "👪",
        "文 字",
        "  ",
        "9.A_B//C",
        "٤ fOo 2 ０ 3",
        "ÄÉİſK ΑΣ",
        "my brother",
        "my sister",
        "my mother",
        "my father",
        "my mom",
        "my dad",
        "my wife",
        "my husband",
        "my son",
        "my daughter",
        "my grandmother",
        "my grandfather",
        "MY-BROTHER",
        "my…Mom",
        "my__DaD",
        "My\nWife",
        "text: MY \tSISTER!",
        "my👪daughter",
        "My dad and my sister",
        "my mom, my father",
        "my mother / my brother",
        "my sister and my brother",
        "my grandfather then my grandmother",
        "my dad then my mom",
        "my son, my wife",
        "my daughter followed by my son",
        "my song",
        "dummy sisterhood",
        "enemy brotherhood",
        "My mommy",
        "my fatherland",
        "myself",
        "myfather",
        "my 3 son",
        "my grandma",
        "my step brother",
        "my şister",
        "MY SİSTER",
        "my sIster",
        "my ſon",
        "a\u{0300}b",
        "James is my sibling",
        "我的妹妹",
        "amy-son",
        "my2brother",
        "KELVİN",
        "foo\0MY\u{85}husband",
        "\u{feff}MY\x0bDAUGHTER",
    ]
    .into_iter()
    .map(|input| {
        json!({"input":input,"expected":{
            "normalized":normalize_relation_text(input),"family":detect_family_relation(input)
        }})
    })
    .collect();
    let types: Vec<Value> = [
        "",
        "family",
        "family.",
        "family.sister",
        "family.sister.more",
        "family.家人",
        "family. ",
        "Family.son",
        "familyX",
        " family.son",
        "family..",
        "unrelated",
        "associative",
        "belongs_to_project",
        "belongs_to_project.",
        "belongs_to_project ",
        "BELONGS_TO_PROJECT",
        "project",
        "project.member",
        "__proto__",
        "constructor",
    ]
    .into_iter()
    .map(|input| {
        json!({"input":input,"expected":{
            "family":is_family_relation_type(input),"structural":is_structural_relation_type(input)
        }})
    })
    .collect();
    println!(
        "{}",
        json!({
            "schemaVersion":1,
            "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/relation.rs:L9-L262",
            "weights":{"family":STRUCTURAL_FAMILY_WEIGHT,"project":STRUCTURAL_PROJECT_WEIGHT},
            "projectType":PROJECT_MEMBERSHIP_RELATION,"cases":cases,"types":types,
        })
    );
}
