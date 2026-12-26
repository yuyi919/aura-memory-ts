import { globSync, readFileSync } from "node:fs"
import { resolve } from "node:path"
import { expect, test } from "vite-plus/test"
import salience from "../fixtures/golden/phase-3/salience.json" with { type: "json" }
import conceptIssues from "../fixtures/golden/phase-4/concept-issues.json" with { type: "json" }
import conceptWindow from "../fixtures/golden/phase-4/concept-window.json" with { type: "json" }
import causalOrder from "../fixtures/golden/phase-4/causal-order.json" with { type: "json" }
import policyGates from "../fixtures/golden/phase-4/policy-gates.json" with { type: "json" }
import causalGap from "../fixtures/golden/phase-4/causal-gap.json" with { type: "json" }
import causalIdentity from "../fixtures/golden/phase-4/causal-identity.json" with { type: "json" }
import causalWindow from "../fixtures/golden/phase-4/causal-window.json" with { type: "json" }
import policyAmbiguity from "../fixtures/golden/phase-4/policy-ambiguity.json" with { type: "json" }
import relationshipIssues from "../fixtures/golden/phase-4/insight-relationship-issues.json" with { type: "json" }
import crossIssues from "../fixtures/golden/phase-4/insight-cross-issues.json" with { type: "json" }
import gapOverflow from "../fixtures/golden/phase-4/insight-gap-overflow.json" with { type: "json" }
import schedule from "../fixtures/golden/phase-4/maintenance-schedule.json" with { type: "json" }
import claimCases from "../fixtures/golden/phase-4/claim-diagnostics.json" with { type: "json" }
import winnerIssues from "../fixtures/golden/phase-4/winner-issues.json" with { type: "json" }
import policyVerdictIssues from "../fixtures/golden/phase-4/policy-verdict-issues.json" with { type: "json" }
import rankOracle from "../fixtures/golden/phase-4/belief-rerank.json" with { type: "json" }
import cycleSeedEvidence from "../fixtures/golden/phase-4/learning-cycle.json" with { type: "json" }
import admissionIssues from "../fixtures/golden/phase-4/admission-verdicts.json" with { type: "json" }
import rerankProblems from "../fixtures/golden/phase-4/rerank-issues.json" with { type: "json" }
import learningCycleIssues from "../fixtures/golden/phase-4/learning-cycle-issues.json" with { type: "json" }
import gapIdfDiagnostics from "../fixtures/golden/phase-4/learning-gap-idf.json" with { type: "json" }
import gapLearningIssues from "../fixtures/golden/phase-4/learning-gap-issues.json" with { type: "json" }
import learnedMapIssues from "../fixtures/golden/phase-4/learned-map-issues.json" with { type: "json" }
import learningIssues from "../fixtures/golden/phase-4/semantic-learning-issues.json" with { type: "json" }
import cortexIssues from "../fixtures/golden/phase-4/cortex-issues.json" with { type: "json" }
import cycleIssues from "../fixtures/golden/phase-4/maintenance-cycle-issues.json" with { type: "json" }
import retiredIssues from "../fixtures/golden/phase-4/post-discovery-issues.json" with { type: "json" }
import volatilityIssues from "../fixtures/golden/phase-4/discovery-volatility.json" with { type: "json" }
import beliefVersion from "../fixtures/golden/phase-4/belief-version.json" with { type: "json" }
import feedbackOrder from "../fixtures/golden/phase-4/feedback-order.json" with { type: "json" }
import feedback from "../fixtures/golden/phase-4/layer-feedback.json" with { type: "json" }
import archivalPressure from "../fixtures/golden/phase-4/archival-pressure.json" with { type: "json" }
import claimPressure from "../fixtures/golden/phase-4/claim-pressure.json" with { type: "json" }
import pairOverhead from "../fixtures/golden/phase-4/maintenance-pairs.json" with { type: "json" }
import claimGroups from "../fixtures/golden/phase-4/claim-groups.json" with { type: "json" }
import connections from "../fixtures/golden/phase-4/maintenance-connections.json" with { type: "json" }
import archival from "../fixtures/golden/phase-4/maintenance-archival.json" with { type: "json" }
import lifecycle from "../fixtures/golden/phase-4/maintenance-lifecycle.json" with { type: "json" }
import epistemic from "../fixtures/golden/phase-4/epistemic-signals.json" with { type: "json" }
import reflection from "../fixtures/golden/phase-4/maintenance-reflection.json" with { type: "json" }
import maintenanceHistory from "../fixtures/golden/phase-4/maintenance-history.json" with { type: "json" }
import insightHealth from "../fixtures/golden/phase-4/insight-health.json" with { type: "json" }
import policyPresentation from "../fixtures/golden/phase-4/policy-presentation.json" with { type: "json" }
import policyRebuild from "../fixtures/golden/phase-4/policy-rebuild.json" with { type: "json" }
import causalEdges from "../fixtures/golden/phase-4/causal-edges.json" with { type: "json" }
import causalScore from "../fixtures/golden/phase-4/causal-score.json" with { type: "json" }
import causalEvidence from "../fixtures/golden/phase-4/causal-evidence.json" with { type: "json" }
import overlap from "../fixtures/golden/phase-4/topology-order.json" with { type: "json" }
import queries from "../fixtures/golden/phase-4/semantic-query.json" with { type: "json" }
import paths from "../fixtures/golden/phase-4/semantic-paths.json" with { type: "json" }
import duplicates from "../fixtures/golden/phase-4/semantic-duplicates.json" with { type: "json" }
import recency from "../fixtures/golden/phase-4/semantic-recency.json" with { type: "json" }
import observations from "../fixtures/golden/phase-3/upstream-issues.json" with { type: "json" }

const root = resolve(import.meta.dirname, "..")
const read = (path: string) => readFileSync(resolve(root, path), "utf8")
const ledger = read("docs/references/upstream-issues.md")
const ids = Array.from(ledger.matchAll(/^## (UP-\d{3})$/gm), (match) => match[1])
const path = "docs/references/upstream-issues.md#"

test("upstream observations and one-line source references point to unique, stable headings", () => {
  expect(ids.length).toBeGreaterThanOrEqual(142)
  expect(new Set(ids).size).toBe(ids.length)
  for (const { issue } of [
    ...observations.cases,
    ...salience.observations,
    ...conceptIssues.cases,
    ...conceptWindow.cases,
    ...recency.observations,
    ...duplicates.cases,
    ...paths.cases,
    ...queries.observations,
    ...overlap.observations,
    ...causalEvidence.observations,
    ...causalScore.observations,
    ...causalEdges.observations,
    ...policyRebuild.cases,
    ...policyPresentation.observations,
    ...insightHealth.observations,
    ...maintenanceHistory.observations,
    ...reflection.observations,
    ...epistemic.observations,
    ...lifecycle.observations,
    ...archival.observations,
    ...connections.observations,
    ...claimGroups.observations,
    ...pairOverhead.observations,
    ...claimPressure.observations,
    ...archivalPressure.observations,
    ...feedback.observations,
    ...feedbackOrder.observations,
    ...beliefVersion.observations,
    ...volatilityIssues.cases,
    ...retiredIssues.cases,
    ...cycleIssues.cases,
    ...cortexIssues.cases,
    ...learningIssues.cases,
    ...learnedMapIssues.cases,
    ...gapLearningIssues.cases,
    ...gapIdfDiagnostics.cases,
    ...learningCycleIssues.cases,
    ...rerankProblems.cases,
    ...admissionIssues.cases,
    ...rerankProblems.overlap,
    ...rerankProblems.refuted,
    ...rerankProblems.shifts,
    ...cycleSeedEvidence.diagnostics,
    ...rankOracle.diagnostics,
    ...policyVerdictIssues.cases,
    ...winnerIssues.cases,
    ...claimCases.observations,
    ...schedule.observations,
    ...gapOverflow.cases,
    ...crossIssues.cases,
    ...relationshipIssues.cases,
    ...relationshipIssues.branches,
    ...policyAmbiguity.cases,
    ...policyGates.cases,
    ...causalGap.cases,
    ...causalIdentity.cases,
    ...causalWindow.cases,
    ...causalOrder.cases,
  ])
    expect(ids).toContain(issue)
  const counts = new Map<string, number>()
  for (const file of globSync("packages/*/src/**/*.{ts,mts}", { cwd: root })) {
    const lines = read(file).split(/\r?\n/u)
    for (const line of lines) {
      if (!line.includes("@aura-issue")) continue
      const ref = line.trim().match(/^\/\/ @aura-issue (UP-\d{3}) /u)?.[1]
      if (!ref) throw new Error(file + " invalid issue reference " + line)
      expect(ids, file).toContain(ref)
      expect(line.trim(), file).toBe(
        "// @aura-issue " + ref + " (" + path + ref.toLowerCase() + ")",
      )
      counts.set(ref, (counts.get(ref) ?? 0) + 1)
    }
  }
  expect(counts.get("UP-001")).toBeGreaterThanOrEqual(2)
  for (const id of [
    "UP-002",
    "UP-003",
    "UP-004",
    "UP-005",
    "UP-006",
    "UP-007",
    "UP-008",
    "UP-009",
    "UP-010",
    "UP-011",
    "UP-012",
    "UP-013",
    "UP-014",
    "UP-015",
    "UP-016",
    "UP-017",
    "UP-018",
    "UP-019",
    "UP-020",
    "UP-021",
    "UP-022",
    "UP-023",
    "UP-024",
    "UP-025",
    "UP-026",
    "UP-027",
    "UP-028",
    "UP-029",
    "UP-030",
    "UP-031",
    "UP-032",
    "UP-033",
    "UP-034",
    "UP-035",
    "UP-036",
    "UP-037",
    "UP-038",
    "UP-039",
    "UP-040",
    "UP-041",
    "UP-042",
    "UP-043",
    "UP-044",
    "UP-045",
    "UP-046",
    "UP-047",
    "UP-048",
    "UP-049",
    "UP-050",
    "UP-051",
    "UP-052",
    "UP-053",
    "UP-054",
    "UP-055",
    "UP-056",
    "UP-057",
    "UP-058",
    "UP-059",
    "UP-060",
    "UP-061",
    "UP-062",
    "UP-063",
    "UP-064",
    "UP-065",
    "UP-066",
    "UP-067",
    "UP-068",
    "UP-069",
    "UP-070",
    "UP-071",
    "UP-072",
    "UP-073",
    "UP-074",
    "UP-075",
    "UP-076",
    "UP-077",
    "UP-078",
    "UP-079",
    "UP-080",
    "UP-081",
    "UP-082",
    "UP-083",
    "UP-084",
    "UP-085",
    "UP-086",
    "UP-087",
    "UP-088",
    "UP-089",
    "UP-090",
    "UP-091",
    "UP-092",
    "UP-093",
    "UP-094",
    "UP-095",
    "UP-096",
    "UP-097",
    "UP-098",
    "UP-099",
    "UP-100",
    "UP-101",
    "UP-102",
    "UP-103",
    "UP-104",
    "UP-105",
    "UP-106",
    "UP-107",
    "UP-108",
    "UP-109",
    "UP-110",
    "UP-111",
    "UP-112",
    "UP-113",
    "UP-114",
    "UP-115",
    "UP-116",
    "UP-117",
    "UP-118",
    "UP-119",
    "UP-120",
    "UP-121",
    "UP-122",
    "UP-123",
    "UP-124",
    "UP-125",
    "UP-126",
    "UP-127",
    "UP-128",
    "UP-129",
    "UP-130",
    "UP-131",
    "UP-132",
    "UP-133",
    "UP-134",
    "UP-135",
    "UP-136",
    "UP-137",
    "UP-138",
    "UP-139",
    "UP-140",
    "UP-141",
    "UP-142",
  ])
    expect(counts.has(id), id).toBe(true)
})
