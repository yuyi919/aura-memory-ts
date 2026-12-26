// @aura-source src/lexical.rs:L134-L141
// @aura-source src/lexical.rs:L239-L244
import type { MemoryRecord, RecallQuery } from "./generated/memory.ts"
import { caseIgnorable, cased, lower, termPattern } from "./generated/lexical-unicode.ts"

// @aura-source src/lexical.rs:L239-L244
function adjacentCased(scalars: readonly string[], i: number, step: 1 | -1): boolean {
  for (let at = i + step; at >= 0 && at < scalars.length; at += step) {
    const character = scalars[at]
    if (character !== undefined && !caseIgnorable.test(character)) return cased.test(character)
  }
  return false
}

// @aura-source src/ngram.rs:L58-L66
// @aura-source src/sdr.rs:L406-L414
// Lexical tokens and whole strings need the same context-dependent Greek sigma mapping.
export function lowercase(token: string): string {
  return Array.from(token)
    .map((character, i, scalars) => {
      if (character === "Σ" && adjacentCased(scalars, i, -1) && !adjacentCased(scalars, i, 1)) {
        return "ς"
      }
      const scalar = character.codePointAt(0)
      return scalar === undefined ? character : (lower[scalar] ?? character)
    })
    .join("")
}

export function tokenize(text: string): string[] {
  return Array.from(text.match(termPattern) ?? [], lowercase)
}

// UTF-8 preserves scalar order. JS string comparison instead orders UTF-16 code units.
// @aura-source src/lexical.rs:L134-L141
// @aura-source src/lexical.rs:L218-L229
export function compareUtf8(left: string, right: string): number {
  let offset = 0
  while (offset < left.length && offset < right.length) {
    const a = left.codePointAt(offset)
    const b = right.codePointAt(offset)
    if (a === undefined || b === undefined) break
    if (a !== b) return a - b
    offset += a > 0xffff ? 2 : 1
  }
  return left.length - right.length
}

// @aura-source src/lexical.rs:L134-L141
export function queryTerms(text: string): string[] {
  return [...new Set(tokenize(text))].sort(compareUtf8)
}

// @aura-source src/lexical.rs:L143-L150
// @aura-source src/record.rs:L286-L303
export function isVisible(
  record: Pick<MemoryRecord, "namespace" | "validFrom" | "validUntil">,
  request: Pick<RecallQuery, "namespace" | "at">,
): boolean {
  const { validFrom, validUntil } = record
  const { at, namespace } = request
  return (
    record.namespace === namespace &&
    Number.isFinite(at) &&
    (validFrom === undefined || (Number.isFinite(validFrom) && validFrom <= at)) &&
    (validUntil === undefined || (Number.isFinite(validUntil) && at < validUntil))
  )
}
