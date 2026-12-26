// In a pinned archive, from the crate root:
// mkdir -p examples/fixed
// sed -n '29p;33p;1311,1350p;1453,1530p' src/concept.rs > examples/fixed/concept-terms.rs
use aura::concept::{canonical_tokens, jaccard};
use aura::{Level, Record};
use serde_json::{json, Value};
use std::collections::HashMap;

include!("fixed/concept-terms.rs");

fn case(name: &str, contents: &[&str]) -> Value {
    let records: Vec<_> = contents
        .iter()
        .map(|s| Record::new(s.to_string(), Level::Working))
        .collect();
    let (core, shell) = extract_terms(&records.iter().collect::<Vec<_>>());
    let sets: Vec<_> = contents.iter().map(|s| canonical_tokens(s)).collect();
    let scores: Vec<_> = sets
        .windows(2)
        .map(|pair| f64::from(jaccard(&pair[0], &pair[1])))
        .collect();
    let tokens: Vec<_> = sets
        .into_iter()
        .map(|set| {
            let mut terms: Vec<_> = set.into_iter().collect();
            terms.sort();
            terms
        })
        .collect();
    json!({
        "name": name, "input": {"contents": contents},
        "expected": {
            "tokens": tokens, "adjacentJaccard": scores,
            "coreTerms": core, "shellTerms": shell
        }
    })
}

fn main() {
    let cases = [
        case("no-documents", &[]),
        case("empty-sets", &["", "... ___ !!!", "the and", "deploy", ""]),
        case("byte-length-before-or-after-trim", &[
            "A AB db vi (X) db! _vi_ _é_ É 中 𐐀",
            "a-b _a__b_ _x_ 123 ½ ½a Ⅰ",
            "“__Blue-Green__” __roll-out__ __post-deploy__ ---left/right--- foo...bar"
        ]),
        case("whole-string-lowercase-and-scalar-order", &[
            "AΣ\u{301}B A.Σ AΣ ΙΣ İ İ.A ΣΣ",
            "甲\u{85}乙\u{a0}丙\u{2003}丁\u{feff}戊",
            "\u{558}a \u{a7dd}x \u{1df40} \u{ff21} 𐐀 中 \u{345}A"
        ]),
        case("stopwords", &[
            "the and for are but not you all can had her was one our out has his how its may new now old see way who did get let say she too use",
            "with this that have from they been will into when what which their than each make like just over such take also some could them only other very after most then more should would there about these where being does",
            "much every always using during before between through while since both still need set via per least already",
            "THE! USING! others closely"
        ]),
        case("deployment", &[
            "deploy rollout rollback release canary staging production blue-green downtime promote validate region environment smoke",
            "deploys rollouts rollbacks releases canaries staged prod promotes validates regions environments",
            "deployed roll-out released stage promoted validated regional env",
            "deploying rolling releasing promoting validating",
            "deployment promotion validation",
            "deployments",
            "post-deploy"
        ]),
        case("database", &[
            "database query index schema migration backup replica connection pool table partition",
            "databases queries indexes schemas migrations backups replicas connections pools tables partitions",
            "db querying indices migrating backed replication connecting pooling partitioning",
            "postgresql queried indexed migrate replicate connect partitioned",
            "postgres indexing",
            "mysql"
        ]),
        case("editor-and-general", &[
            "editor theme dark mode font keybinding vim extension feature flag container registry healthy automated",
            "editors themes darker modes fonts keybindings vi extensions features flags containers registries health automatic",
            "themed binding auto",
            "bindings"
        ]),
        case("workflow", &[
            "test monitor config review approval pipeline security scan strategy artifact version timeout credential error metric service log performance",
            "tests monitors configuration reviews approve pipelines secure scans strategies artifacts versions timeouts credentials errors metrics services logs perf",
            "testing monitoring configurations reviewing approved secured scanning versioned logging",
            "tested monitored configure reviewed approving securing scanned versioning logged",
            "configured reviewer scanner",
            "configuring"
        ]),
        case("suffix-order-and-minimum-bytes", &[
            "nations stations nation station aments abments augment fragment sadness goodness",
            "acting writing biking dancing cried copied flies babies gazed walked sadly calmly",
            "foxes boxes horses baker farmer keys autos apples glass across",
            "éations éation 中文ing 中ies 中文s dbation viations",
            "ROLLING rollingly post-deploys securely validationly checkinged"
        ]),
        case("jaccard-and-alias-deduplication", &[
            "DEPLOY deployments alpha", "deployment beta", "beta deployed deployed", "gamma"
        ]),
        case("document-frequency-boundaries", &[
            "core middle edge rare rare rare rare", "core middle edge",
            "core middle", "core middle", "core middle", "core middle",
            "core", "", "", ""
        ]),
    ];
    println!(
        "{}",
        json!({
            "schemaVersion": 1,
            "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor": "src/concept.rs:L1770-L1790",
            "cases": cases
        })
    );
}
