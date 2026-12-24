// The default domains are inputs only. Every score and classification is produced by Aura.
use aura::{
    consequence::META_PROVENANCE,
    credibility::{effective_credibility, ProvenanceKind, SourceCredibility},
    Level, Record,
};
use serde_json::{json, Value};
use std::collections::BTreeMap;

fn domains(name: &str, overrides: &[(&str, Option<f32>)], urls: &[&str]) -> Value {
    let mut table = SourceCredibility::default();
    for (domain, score) in overrides {
        match score {
            Some(n) => table.set_override(domain, *n),
            None => table.remove_override(domain),
        }
    }
    let settings: BTreeMap<_, _> = table.get_overrides().iter().collect();
    let input: Vec<_> = overrides
        .iter()
        .map(|(domain, score)| json!({"domain":domain,"score":score}))
        .collect();
    let scores: Vec<_> = urls.iter().map(|url| table.get_score(url)).collect();
    json!({"name":name,"input":{"overrides":input,"urls":urls},"expected":{"scores":scores,"overrides":settings}})
}

fn tokens(values: &[&str]) -> Value {
    let entries: Vec<_> = values.iter().map(|v| v.to_string()).collect();
    let kind = ProvenanceKind::from_provenance(&entries);
    let bases = [
        -0.1_f32, 0.0, 0.05, 0.125, 0.55, 0.7, 0.769231, 0.85, 0.95, 1.0, 1.5,
    ];
    let adjusted: Vec<_> = bases
        .iter()
        .map(|s| effective_credibility(*s, kind))
        .collect();
    json!({"input":{"entries":entries,"scores":bases},"expected":{"kind":kind.as_str(),"multiplier":kind.trust_multiplier(),"scores":adjusted}})
}

fn record(tags: &[&str], source_type: &str, provenance: Option<&str>) -> Value {
    let mut doc = Record::new("test".into(), Level::Working);
    doc.tags = tags.iter().map(|s| s.to_string()).collect();
    doc.source_type = source_type.to_string();
    if let Some(value) = provenance {
        doc.metadata.insert(META_PROVENANCE.into(), value.into());
    }
    json!({
        "input":{"tags":tags,"sourceType":source_type,"cuProvenance":provenance},
        "expected":ProvenanceKind::from_record(&doc).as_str()
    })
}

fn main() {
    let cases = [
        domains(
            "default table",
            &[],
            &[
                "pubmed.ncbi.nlm.nih.gov",
                "ncbi.nlm.nih.gov",
                "who.int",
                "cdc.gov",
                "mayoclinic.org",
                "clevelandclinic.org",
                "hopkinsmedicine.org",
                "medlineplus.gov",
                "sciencedirect.com",
                "nature.com",
                "bmj.com",
                "thelancet.com",
                "webmd.com",
                "healthline.com",
                "medicalnewstoday.com",
                "arxiv.org",
                "scholar.google.com",
                "wikipedia.org",
                "britannica.com",
                "bbc.com",
                "reuters.com",
                "apnews.com",
                "npr.org",
                "nytimes.com",
                "wsj.com",
                "economist.com",
                "bloomberg.com",
                "stackoverflow.com",
                "github.com",
                "docs.rs",
                "docs.python.org",
                "developer.mozilla.org",
                "rust-lang.org",
                "reddit.com",
                "quora.com",
                "twitter.com",
                "x.com",
                "facebook.com",
                "instagram.com",
                "tiktok.com",
                "youtube.com",
                "medium.com",
                "linkedin.com",
            ],
        ),
        domains(
            "scheme, host and parent boundaries",
            &[],
            &[
                "",
                "example.test",
                "http://WWW.NATURE.COM:8080/path",
                "https://api.github.com/query",
                "HTTP://nature.com",
                "ftp://who.int",
                "//x.com",
                "WWW.WWW.X.COM",
                "www.X.COM.",
                "nature.com?query",
                " user@github.com",
                "pubmed.ncbi.nlm.nih.gov:80",
                "cache.pubmed.ncbi.nlm.nih.gov",
                "a.b.reddit.com/doc",
                "HTTPs://www.cdc.gov/docs",
                "github.com:443@not.example",
                "https://bbc.com://elsewhere",
                "https:///bbc.com",
                "https://[2001:db8::1]:80/index",
                "sub.reddit.com#fragment",
                " BBC.com ",
                "www.facebook.com/profile",
            ],
        ),
        domains(
            "overrides are exact, lowercase, clamped and removable",
            &[
                ("Github.COM", Some(0.1299)),
                ("NATURE.com", Some(8.0)),
                ("docs.rs", Some(-3.0)),
                ("X.com", Some(0.876543)),
                ("x.COM", None),
                ("www.bbc.com", Some(0.98)),
                ("WWW.GitHub.com", Some(0.23)),
                ("example.com", Some(0.17)),
                ("CONSTRUCTOR", Some(0.123)),
                ("__proto__", Some(0.91)),
            ],
            &[
                "github.com",
                "https://WWW.GITHUB.COM:443/org",
                "a.github.com",
                "nature.com",
                "docs.rs",
                "x.com",
                "www.bbc.com",
                "www.www.github.com",
                "example.com",
                "sub.example.com",
                "constructor",
                "__proto__",
            ],
        ),
        domains(
            "Unicode and unusual exact keys",
            &[
                ("ΠΑΣ.ΔΟΚΙΜΉ", Some(0.14)),
                ("Σ", Some(0.82)),
                ("İ.TEST", Some(0.611)),
                ("", Some(0.1234)),
                ("[2001", Some(0.33)),
                ("www.", Some(0.77)),
                ("Ä.test", Some(0.67)),
                ("ä.Test", None),
            ],
            &[
                "ΠΑΣ.ΔΟΚΙΜΉ",
                "πας.δοκιμή",
                "πασ.δοκιμή",
                "Σ",
                "www.İ.test",
                "i\u{307}.test",
                "",
                "/test",
                "https://[2001:db8::1]",
                "www.",
                "WWW.WWW.",
                "Ä.TEST",
            ],
        ),
    ];
    let entries = vec![
        tokens(&[]),
        tokens(&[""]),
        tokens(&["\t /:| \u{85} "]),
        tokens(&["llm"]),
        tokens(&["model|description"]),
        tokens(&["agent:GENERATED"]),
        tokens(&["inferred"]),
        tokens(&["LLM:external"]),
        tokens(&["LLM", "external"]),
        tokens(&["external", "LLM"]),
        tokens(&["model", "WORLD:result", "external"]),
        tokens(&["news about the world"]),
        tokens(&["unit test report"]),
        tokens(&["tools:response"]),
        tokens(&["mycargo:run"]),
        tokens(&["src:cArGo/unit"]),
        tokens(&["workflow|cycle_recorder"]),
        tokens(&["tag:capture_consequence"]),
        tokens(&["app/EXEC"]),
        tokens(&[" FETCH "]),
        tokens(&["Tool"]),
        tokens(&[" test : x"]),
        tokens(&["world/check"]),
        tokens(&["sdk|doc"]),
        tokens(&["sdk:doc"]),
        tokens(&["tool:test"]),
        tokens(&["toolbox:fetches"]),
        tokens(&["recent:latest"]),
        tokens(&["\u{85}test\u{2002}:doc"]),
        tokens(&["\u{feff}test:doc"]),
        tokens(&["public\u{85}model"]),
        tokens(&["public\u{feff}model"]),
        tokens(&["external:LLM,"]),
        tokens(&["MODEL/cargo"]),
        tokens(&["ſdk:doc"]),
        tokens(&["tool|other:result"]),
    ];
    let records = [
        record(&[], "recorded", None),
        record(&[], "retrieved", None),
        record(&[], "inferred", None),
        record(&[], "generated", None),
        record(&[], "GENERATED", None),
        record(&[], "other", None),
        record(&[], "", None),
        record(&["consequence-unit"], "generated", None),
        record(&["consequence-inconclusive"], "generated", None),
        record(&["consequence-support"], "generated", Some("model")),
        record(&["x", "consequence-refute"], "inferred", Some("outside")),
        record(&["CONSEQUENCE-REFUTE"], "inferred", Some("outside")),
        record(&[], "recorded", Some("llm:generated")),
        record(&[], "generated", Some("world:passed")),
        record(&[], "generated", Some("external\nLLM")),
        record(&[], "generated", Some("external\rLLM")),
        record(&[], "generated", Some("llm\r\n\r\n\ttool:exec ")),
        record(&[], "recorded", Some("\n\n\t\r\n\u{85}\n")),
        record(&[], "generated", Some(" \u{feff}\n")),
        record(&[], "recorded", Some(":| /")),
        record(&[], "generated", Some("assistant:description")),
        record(&[], "recorded", Some("GENERATED|pass")),
        record(&[], "generated", Some("latest world news")),
    ];
    println!("{}",serde_json::to_string_pretty(&json!({
        "schemaVersion":1,"upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
        "sourceAnchor":"src/credibility.rs:L11-L339","cases":cases,"entries":entries,"records":records
    })).unwrap());
}
