import { Schema } from "effect"
import { asciiLabel } from "./ascii-label.ts"
import { captureFields } from "./belief-input.ts"
import { OutcomeEvidence, type Outcome, type OutcomeSignals } from "./generated/memory.ts"
import { dataList } from "./list-input.ts"
import { textOf } from "./semantic-words.ts"

// @aura-source src/outcome.rs:L19-L48
export const outcomeMetadataKey = "outcome"
export type OutcomeClassifier = (text: string) => Outcome | undefined

export function parseOutcome(value: string): Outcome | undefined {
  const label = asciiLabel(textOf(value))
  return label === "positive" || label === "negative" ? label : undefined
}

const decode = Schema.decodeUnknownSync(OutcomeEvidence, { onExcessProperty: "error" })

// @aura-source src/outcome.rs:L50-L74
// @aura-source src/consequence.rs:L23-L24
function signals(value: unknown): OutcomeSignals {
  const row = decode(captureFields(value, { optional: ["metadataOutcome"], lists: ["tags"] }))
  let positive = 0
  let negative = 0
  for (const tag of row.tags) {
    const text = textOf(tag)
    if (text === "consequence-support") positive++
    if (text === "consequence-refute") negative++
  }
  const outcome = Object.hasOwn(row, "metadataOutcome") ? row.metadataOutcome : undefined
  if (outcome !== undefined) {
    const polarity = parseOutcome(outcome)
    if (polarity === "positive") positive++
    if (polarity === "negative") negative++
  }
  if (textOf(row.semanticType) === "contradiction") negative += 2
  return { positive, negative }
}

export function recordOutcomeSignals(record: OutcomeEvidence): OutcomeSignals {
  return signals(record)
}

// @aura-source src/outcome.rs:L76-L82
export function countOutcomeSignals(records: readonly OutcomeEvidence[]): OutcomeSignals {
  let positive = 0
  let negative = 0
  for (const row of dataList(records)) {
    const counts = signals(row)
    positive += counts.positive
    negative += counts.negative
    if (!Number.isSafeInteger(positive) || !Number.isSafeInteger(negative))
      throw new RangeError("Outcome signal count overflow")
  }
  return { positive, negative }
}
