// @aura-source src/semantic/synonym.rs:L156-L213
// @aura-source src/semantic/concepts.rs:L139-L152
// @aura-source src/semantic/concepts.rs:L263-L303
import { lowercase } from "./lexical.ts"

export function textOf(value: unknown) {
  if (typeof value !== "string" || /[\ud800-\udfff]/u.test(value))
    throw new TypeError("Expected Unicode text")
  return value
}

export function member(value: unknown) {
  const word = textOf(value)
  if (!/\P{White_Space}/u.test(word)) throw new TypeError("Expected a nonblank semantic label")
  return lowercase(word)
}

export function expandWords(text: string, expand?: (key: string) => Iterable<string>) {
  const words = textOf(text).match(/\P{White_Space}+/gu) ?? []
  if (!expand) return words.join(" ")
  const out: string[] = []
  for (const word of words) {
    out.push(word)
    for (const peer of expand(lowercase(word))) out.push(peer)
  }
  return trimWords(out.join(" "))
}

export function trimWords(result: string) {
  let start = 0
  let end = result.length
  while (start < end && /\p{White_Space}/u.test(result.charAt(start))) start++
  while (end > start && /\p{White_Space}/u.test(result.charAt(end - 1))) end--
  return result.slice(start, end)
}

// @aura-source src/insights.rs:L778-L786
// @aura-source src/policy.rs:L826-L833
export function truncateScalars(text: string, max: number) {
  let result = "",
    i = 0
  for (const ch of text) {
    if (i++ === max) return result + "..."
    result += ch
  }
  return result
}
