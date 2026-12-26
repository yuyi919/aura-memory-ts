// @aura-source src/certainty.rs:L24-L33
import { lower, termPattern } from "./generated/lexical-unicode.ts"
import type { ClaimAssessment, ClaimCertainty } from "./generated/memory.ts"

export function parseClaimCertainty(name: string): ClaimCertainty | undefined {
  if (typeof name !== "string") return
  const label = /^\p{White_Space}*([A-Za-z]+)\p{White_Space}*$/u.exec(name)?.[1]?.toLowerCase()
  switch (label) {
    case "asserted":
    case "hedged":
    case "speculative":
    case "hearsay":
      return label
    default:
      return undefined
  }
}

// @aura-source src/certainty.rs:L35-L191
const hearsay = [
  "чув",
  "чула",
  "чули",
  "кажуть",
  "говорять",
  "подейкують",
  "за словами",
  "згідно з",
  "як пишуть",
  "пишуть що",
  "із чуток",
  "з чуток",
  "ходять чутки",
  "нібито",
  "начебто",
  "мені казали",
  "мені сказали",
  "мені розповіли",
  "мені розповідали",
  "нам сказали",
  "нам казали",
  "стверджують",
  "повідомляють",
  "i heard",
  "we heard",
  "heard that",
  "they say",
  "people say",
  "everyone says",
  "according to",
  "apparently",
  "reportedly",
  "allegedly",
  "rumor",
  "rumour",
  "word is",
  "as per",
  "i was told",
  "we were told",
  "told me",
  "told us",
  "is said to",
]
const verbs = new Set([
  "сказав",
  "сказала",
  "сказали",
  "казав",
  "казала",
  "казали",
  "розповів",
  "розповіла",
  "розповідав",
  "розповідала",
  "розповіли",
  "говорив",
  "говорила",
  "пише",
  "писав",
  "писала",
  "повідомив",
  "повідомила",
  "повідомили",
  "стверджує",
  "стверджував",
  "said",
  "say",
  "says",
  "told",
  "mentioned",
  "wrote",
  "writes",
  "reported",
  "claims",
  "claimed",
])
const firstPerson = new Set(["я", "ми", "i", "we"])
const speculative = [
  "може бути",
  "можливо",
  "не виключено",
  "не знаю чи",
  "важко сказати",
  "може статися",
  "припускаю",
  "теоретично",
  "якщо пощастить",
  "maybe",
  "might",
  "could be",
  "possibly",
  "perhaps",
  "not sure",
  "may be",
  "there may",
  "i wonder",
  "hard to say",
  "who knows",
  "theoretically",
]
const hedges = [
  "мабуть",
  "здається",
  "схоже",
  "напевно",
  "ймовірно",
  "скоріш за все",
  "скоріше за все",
  "думаю",
  "вважаю",
  "видно",
  "вочевидь",
  "певно",
  "probably",
  "likely",
  "seems",
  "it seems",
  "looks",
  "appears",
  "i think",
  "i believe",
  "i guess",
  "i suppose",
  "presumably",
  "chances are",
  "arguably",
]
const identity = [
  "я народився",
  "я народилася",
  "мій день народження",
  "мене звати",
  "моє ім'я",
  "у мене алергія",
  "i was born",
  "my birthday",
  "my name is",
  "i am allergic",
  "i'm allergic",
]

// @aura-source src/certainty.rs:L193-L213
const term = new RegExp(termPattern.source, "u")
function tokenize(text: string) {
  const tokens: string[] = []
  let word = ""
  for (const ch of text) {
    const scalar = ch.codePointAt(0)
    const folded = scalar === undefined ? ch : (lower[scalar] ?? ch)
    for (const part of folded) {
      if (part === "’" || part === "'") word += "'"
      else if (part !== "_" && term.test(part)) word += part
      else if (word) {
        tokens.push(word)
        word = ""
      }
    }
  }
  if (word) tokens.push(word)
  return tokens
}

// @aura-source src/certainty.rs:L214-L237
function contains(normalized: string, phrases: readonly string[]) {
  return phrases.some((phrase) => normalized.includes(" " + phrase + " "))
}

function relaysSpeech(tokens: readonly string[]) {
  return tokens.some(
    (token, i) =>
      verbs.has(token) &&
      tokens[i - 1] !== "to" &&
      !firstPerson.has(tokens[i - 1] ?? "") &&
      !firstPerson.has(tokens[i - 2] ?? ""),
  )
}

// @aura-source src/certainty.rs:L239-L252
function classify(normalized: string, tokens: readonly string[]): ClaimCertainty {
  if (contains(normalized, hearsay) || relaysSpeech(tokens)) return "hearsay"
  if (tokens[0] === "може" || contains(normalized, speculative)) return "speculative"
  if (contains(normalized, hedges)) return "hedged"
  return "asserted"
}

// @aura-source src/certainty.rs:L260-L277
const factors: Readonly<Record<ClaimCertainty, number>> = {
  asserted: 1,
  hedged: Math.fround(0.85),
  speculative: Math.fround(0.7),
  hearsay: Math.fround(0.7),
}

// @aura-source src/certainty.rs:L254-L257
// @aura-issue UP-011 (docs/references/upstream-issues.md#up-011)
export function assess(text: string, override?: ClaimCertainty): ClaimAssessment {
  const tokens = tokenize(text)
  const normalized = " " + tokens.join(" ") + " "
  const certainty = override ?? classify(normalized, tokens)
  return {
    certainty,
    identityPhrase: contains(normalized, identity),
    confidenceFactor: factors[certainty],
  }
}
