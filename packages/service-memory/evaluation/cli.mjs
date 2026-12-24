import { compare, compareMultiSignal } from "./compare.ts"
import corpus from "../../../fixtures/evaluation/lexical-quality.json" with { type: "json" }

const report = process.argv.includes("--multisignal") ? await compareMultiSignal() : await compare()
if (process.argv.includes("--json")) {
  console.log(JSON.stringify(report, null, 2))
} else {
  const { documents, queries, bm25, changed } = report
  const other =
    "multi" in report ? { "SDR + BM25 + MinHash (RRF)": report.multi } : { MiniSearch: report.mini }
  console.log(`多文档检索评测 · ${documents} 条记忆 · ${queries} 个查询`)
  console.log("\n| 实现 | 首位直接命中 | Recall@3 | nDCG@3 |")
  console.log("| --- | ---: | ---: | ---: |")
  for (const [name, result] of Object.entries({ "TS BM25": bm25, ...other })) {
    console.log(
      `| ${name} | ${result.direct}/${queries} | ${result.recall.toFixed(4)} | ${result.ndcg.toFixed(4)} |`,
    )
  }
  console.log("\n| 行为差异 | 题数 | 查询 |")
  console.log("| --- | ---: | --- |")
  for (const [name, ids] of Object.entries({
    首项变化: changed.first,
    前三条成员变化: changed.members,
    "成员相同，顺序变化": changed.orderOnly,
    "胶囊有序 ID 变化": changed.capsule,
  })) {
    console.log(`| ${name} | ${ids.length} | ${ids.join(", ") || "—"} |`)
  }
  if ("multi" in report) {
    console.log("\n| 查询 | BM25 前三 | 三路前三 | 三路胶囊 | nDCG@3 变化 |")
    console.log("| --- | --- | --- | --- | ---: |")
    for (const [i, row] of report.multi.rows.entries()) {
      const base = bm25.rows[i]
      const { id, query } = corpus.queries[i]
      if (row.ndcg === base.ndcg && !/\p{Script=Han}/u.test(query)) continue
      console.log(
        [
          "",
          id + " " + query,
          base.ids.join(", ") || "—",
          row.ids.join(", ") || "—",
          row.entries.join(", ") || "—",
          (row.ndcg - base.ndcg).toFixed(4),
          "",
        ]
          .join(" | ")
          .trim(),
      )
    }
  }
  console.log("\n倒序写入与隔离对照通过。追加 --json 可查看逐题 ID、分数与胶囊。")
}
