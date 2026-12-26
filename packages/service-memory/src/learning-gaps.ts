import { encodeUtf8 } from "@aura-memory/shared"
import type {
  CandidatePreview,
  LearningCandidate,
  LearningConflict,
  LearningGap,
  LearningWindow,
} from "./generated/memory.ts"
import { validId } from "./belief-input.ts"
import { idfLog } from "./idf-log.ts"
import { learnedWords } from "./learned-map.ts"
import { learningGaps } from "./learning-window.ts"
import { compareUtf8, lowercase } from "./lexical.ts"
import { ownField } from "./list-input.ts"

// @aura-source src/learner.rs:L304-L359
const stop = new Set([
  "the",
  "and",
  "for",
  "are",
  "but",
  "not",
  "you",
  "all",
  "can",
  "had",
  "her",
  "was",
  "one",
  "our",
  "out",
  "has",
  "have",
  "been",
  "were",
  "they",
  "this",
  "that",
  "with",
  "from",
  "will",
  "what",
  "when",
  "make",
  "like",
  "just",
  "into",
  "than",
  "them",
  "then",
  "also",
  "some",
  "these",
  "його",
  "яка",
  "які",
  "або",
  "для",
  "при",
  "між",
  "але",
  "також",
  "інші",
  "цей",
  "вона",
  "вони",
])

// @aura-source src/learner.rs:L294-L302
// @aura-source src/learner.rs:L361-L370
function unique(text: string, limit: number, minimum: number) {
  const words = new Set<string>()
  let kept = 0
  for (const [raw] of learnedWords(text)) {
    const token = lowercase(raw)
    if (!validId(token) || stop.has(token) || encodeUtf8(token).length < minimum) continue
    words.add(token)
    if (++kept === limit) break
  }
  return words
}

// @aura-source src/learner.rs:L120-L131
// @aura-source src/learner.rs:L754-L757
// @aura-issue UP-127 (docs/references/upstream-issues.md#up-127)
function provenance(gap: LearningGap) {
  if (gap.support > 1) return "multi_source"
  if (gap.dnaLayer) return "dna_layer"
  return gap.timeWindow ? "time_window" : "temporal"
}

const f = Math.fround
type Word = { text: string; frequency: number; idf: number }

// @aura-source src/learner.rs:L719-L766
function score(a: Word, b: Word, evidence: LearningGap): LearningCandidate | null {
  const greater = Math.max(a.idf, b.idf)
  if (!greater) return null
  const ratio = f(Math.min(a.idf, b.idf) / greater)
  if (ratio < f(0.3)) return null
  const confidence = f(Math.min(f(evidence.support / 10), 1) * ratio)
  if (confidence < f(0.1)) return null
  const preferA = a.frequency >= b.frequency
  return Object.freeze({
    token: preferA ? b.text : a.text,
    canonical: preferA ? a.text : b.text,
    source: provenance(evidence),
    confidence,
    evidence,
  })
}

type Selection = { confidence: number; alternatives: Map<string, LearningCandidate> }

// @aura-source src/learner.rs:L769-L782
// @aura-issue UP-130 (docs/references/upstream-issues.md#up-130)
function select(best: Map<string, Selection>, candidate: LearningCandidate) {
  const { token, canonical, confidence } = candidate
  const previous = best.get(token)
  if (!previous || confidence > previous.confidence) {
    best.set(token, { confidence, alternatives: new Map([[canonical, candidate]]) })
  } else if (previous.confidence === confidence && !previous.alternatives.has(canonical)) {
    previous.alternatives.set(canonical, candidate)
  }
}

// @aura-source src/learner.rs:L498-L525
// @aura-source src/learner.rs:L673-L719
export function previewLearningCandidates(input: LearningWindow): CandidatePreview {
  const { fields, rows, cooccurrencePairs, gapsFound, inspected } = learningGaps(input)
  const budget = ownField(fields, "maxTokensPerRecord") ?? 500
  const minimum = ownField(fields, "minTokenLength") ?? 3
  const best = new Map<string, Selection>()
  if (inspected.length) {
    const counts = new Map<string, number>()
    const tokens = new Map<string, Set<string>>()
    const wanted = new Set(inspected.flatMap((gap) => [gap.leftId, gap.rightId]))
    for (const row of rows) {
      const words = unique(row.text, budget, minimum)
      if (wanted.has(row.id)) tokens.set(row.id, words)
      for (const token of words) counts.set(token, (counts.get(token) ?? 0) + 1)
    }
    const describe = (text: string): Word => {
      const frequency = counts.get(text)
      if (!frequency) throw new Error("Missing term frequency")
      return { text, frequency, idf: idfLog(f(f(rows.length) / f(frequency))) }
    }
    for (const gap of inspected) {
      const left = tokens.get(gap.leftId),
        right = tokens.get(gap.rightId)
      if (!left || !right) throw new Error("Missing gap terms")
      const a = [...left].filter((word) => !right.has(word))
      const b = [...right].filter((word) => !left.has(word))
      if (!a.length || !b.length || a.length > 10 || b.length > 10) continue
      const second = b.map(describe)
      for (const first of a.map(describe))
        for (const other of second) {
          const candidate = score(first, other, gap)
          if (candidate) select(best, candidate)
        }
    }
  }
  const ambiguous: LearningConflict[] = [],
    candidates: LearningCandidate[] = []
  for (const token of [...best.keys()].sort(compareUtf8)) {
    const match = best.get(token)
    if (!match) continue
    const alternatives = [...match.alternatives.values()].sort((a, b) =>
      compareUtf8(a.canonical, b.canonical),
    )
    const first = alternatives[0]
    if (first && alternatives.length === 1) candidates.push(first)
    else ambiguous.push(Object.freeze({ token, alternatives: Object.freeze(alternatives) }))
  }
  return Object.freeze({
    namespace: fields.namespace,
    at: fields.at,
    cooccurrencePairs,
    gapsFound,
    inspected: Object.freeze(inspected),
    ambiguous: Object.freeze(ambiguous),
    candidates: Object.freeze(candidates),
  })
}
