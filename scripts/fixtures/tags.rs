mod signals;
use serde_json::json;

fn main() {
    let corpus = json!({
        "documents":[
          {"id":"a","content":"sunrise","tags":["OPS","blue","blue"]},
          {"id":"b","content":"ops plan","tags":["ops","FOO"]},
          {"id":"c","content":"blue ops","tags":["ops","blue","ops"]},
          {"id":"d","content":"other","tags":["blue","foo","red"]},
          {"id":"e","content":"项目","tags":["北京","a-b","foo!","blue red",""]},
          {"id":"f","content":"signal","tags":["ος","i\u{307}","ſ","cat\u{feff}dog"]},
          {"id":"g","content":"foo!","tags":[]},
          {"id":"h","content":"ops"},
          {"id":"\u{10000}","content":"twins","tags":["route"]},
          {"id":"\u{e000}","content":"twins","tags":["route"]},
          {"id":"i","content":"north","tags":["route"]},
          {"id":"j","content":"south","tags":["route"]},
          {"id":"k","content":"east","tags":["route"]},
          {"id":"l","content":"west","tags":["route"]},
          {"id":"m","content":"other","tags":["\u{1c8a}","a\u{0}b"]},
          {"id":"n","content":"x","tags":["!"]}
        ],
        "queries":[
          {"id":"raw-index","query":"OPS"},
          {"id":"asymmetric-union","query":"ops foo"},
          {"id":"duplicate-terms","query":"BLUE Blue blue"},
          {"id":"four-signals","query":"blue ops"},
          {"id":"tag-tie-cutoff","query":"route"},
          {"id":"punctuation","query":"foo!"},
          {"id":"hyphen","query":"A-B"},
          {"id":"whitespace","query":"blue\u{85}RED"},
          {"id":"bom","query":"CAT\u{feff}DOG"},
          {"id":"mixed","query":"  北京\u{3000}A-B  foo! "},
          {"id":"scalar-case","query":"ΟΣ İ"},
          {"id":"unicode","query":"\u{1c89}"},
          {"id":"nul","query":"A\u{0}B"},
          {"id":"empty-tokenization","query":"!"},
          {"id":"only-content","query":"twins"},
          {"id":"no-signal","query":"🪐"},
          {"id":"tag-and-unmatched","query":"blue absent absent"},
          {"id":"single-hop","query":"route ops"}
        ]
    });
    let limit = 4;
    let cases = signals::collect(&corpus, limit);
    println!(
        "{}",
        serde_json::to_string_pretty(&json!({
            "schemaVersion":1, "upstreamCommit":"739081e6d9c5ed3b1411f97ac27ea663be36e29f",
            "sourceAnchor":"src/recall.rs:L215-L269", "namespace":"lab", "limit":limit,
            "documents":corpus["documents"], "cases":cases
        }))
        .unwrap()
    );
}
