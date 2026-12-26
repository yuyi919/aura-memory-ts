import { equal } from "node:assert/strict"
import { performance } from "node:perf_hooks"
import { groupMaintenanceClaims } from "../../packages/service-memory/dist/index.mjs"

function run(count, kind) {
  const records = Array.from({ length: count }, (_, i) => {
    const content =
      kind !== "mixed" || i % 2 === 0
        ? "The observatory stores photometry logs in a green cabinet in the first corridor. Entry number " +
          (kind === "duplicate" ? 0 : i)
        : "季度财务报销票据的审批已被取消，请退还全部款项。" + i
    return {
      row: {
        pinned: false,
        supersededAt: null,
        archiveProtected: false,
        graph: {
          record: { namespace: "ops", id: String(i), content, tags: ["topic"] },
          strength: 0.8,
          level: 1,
          sourceType: "recorded",
          activationCount: 0,
          connections: [],
          connectionTypes: [],
        },
      },
      semanticType: "fact",
      confidence: 1,
      supportMass: 0,
      conflictMass: 0,
      volatility: 0,
    }
  })
  const start = performance.now()
  const groups = groupMaintenanceClaims({ namespace: "ops", at: 100, records })
  const elapsed = performance.now() - start
  equal(groups.length, kind === "mixed" ? 2 : 1)
  equal(new Set(groups.flatMap((group) => group.recordIds)).size, count)
  if (kind === "mixed")
    for (const [i, group] of groups.entries())
      for (const id of group.recordIds) equal(Number(id) % 2, i)
  console.log(count, kind, Math.round(elapsed) + "ms", groups.length)
}

for (const count of [64, 512, 1024, 2048])
  for (const kind of ["duplicate", "near", "mixed"]) run(count, kind)
