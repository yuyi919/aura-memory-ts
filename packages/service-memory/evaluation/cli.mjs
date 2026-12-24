import { compare } from "./compare.ts"

const report = await compare()
if (process.argv.includes("--json")) {
  console.log(JSON.stringify(report, null, 2))
} else {
  const { documents, queries, bm25, mini, changed } = report
  console.log(`多文档词法评测 · ${documents} 条记忆 · ${queries} 个查询`)
  console.log("\n| 实现 | 首位直接命中 | Recall@3 | nDCG@3 |")
  console.log("| --- | ---: | ---: | ---: |")
  for (const [name, result] of Object.entries({ "TS BM25": bm25, MiniSearch: mini })) {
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
  console.log("\n倒序写入与隔离对照通过。追加 --json 可查看逐题 ID、分数与胶囊。")
}
