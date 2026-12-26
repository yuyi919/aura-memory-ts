// @aura-source src/salience.rs:L17-L110
import { salienceDigit, salienceFold, salienceWords } from "./generated/salience-unicode.ts"
import { log2f, powf } from "./salience-float.ts"

const f32 = Math.fround
export type SalienceWeights = {
  readonly alpha: number
  readonly beta: number
  readonly gamma: number
}

// @aura-source src/salience.rs:L282-L293
export type SalienceResult = {
  readonly total: number
  readonly intensity: number
  readonly entropy: number
  readonly resonance: number
}

// @aura-source src/salience.rs:L36-L99
const identity = ["я", "мене", "мені", "моє", "мій", "моя", "мої", "i", "me", "my", "mine", "am"]
const factual = ["рік", "року", "років", "year", "years", "народив", "born"]
const intensifiers = [
  ["завжди", "ніколи", "обожнюю", "ненавиджу", "важливо", "критично"],
  ["always", "never", "love", "hate", "important", "critical"],
  ["дуже", "very"],
]
const emotions = [
  [2, ["love", "adore", "cherish", "treasure"]],
  [1.5, ["happy", "joy", "excited", "thrilled"]],
  [2, ["кохаю", "люблю", "щасливий", "радий"]],
  [2, ["hate", "despise", "fear", "terrified"]],
  [1.8, ["angry", "furious", "devastated"]],
  [2, ["ненавиджу", "боюся", "злий", "сумний"]],
  [3, ["danger", "emergency", "urgent", "critical"]],
  [3, ["небезпека", "терміново", "критично"]],
  [2.5, ["secret", "confidential", "password", "key"]],
  [2.5, ["таємниця", "пароль", "ключ"]],
] as const

function countWords(text: string) {
  if (typeof text !== "string" || /[\ud800-\udfff]/u.test(text))
    throw new RangeError("Expected Unicode text")
  const counts = new Map<string, number>()
  for (const [word] of text.matchAll(salienceWords)) {
    let key = ""
    for (const ch of word) {
      const cp = ch.codePointAt(0)
      key += cp === undefined ? ch : (salienceFold[cp] ?? ch)
    }
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return (group: readonly string[]) => group.reduce((sum, key) => sum + (counts.get(key) ?? 0), 0)
}

// @aura-source src/salience.rs:L171-L205
function intensityOf(text: string) {
  const count = countWords(text)
  let intensity =
    Number(count(identity) > 0) + Number(salienceDigit.test(text) || count(factual) > 0)
  for (const [weight, group] of emotions) {
    const points = f32(f32(count(group)) * f32(weight))
    intensity = f32(intensity + points)
  }
  const boosts = intensifiers.reduce((sum, group) => sum + count(group), 0)
  return f32(intensity + Math.min(2, boosts * 0.5))
}

// @aura-source src/salience.rs:L214-L244
// @aura-issue UP-008 (docs/references/upstream-issues.md#up-008)
function entropyOf(text: string) {
  const frequencies = new Map<string, number>()
  let count = 0
  for (const [word] of text.matchAll(/\P{White_Space}+/gu)) {
    frequencies.set(word, (frequencies.get(word) ?? 0) + 1)
    count++
  }
  if (frequencies.size < 2) return 0
  const total = f32(count)
  let entropy = 0
  for (const n of frequencies.values()) {
    const p = f32(f32(n) / total)
    entropy = f32(entropy - f32(p * log2f(p)))
  }
  return f32(entropy / log2f(f32(frequencies.size)))
}

// @aura-source src/salience.rs:L246-L267
// @aura-issue UP-009 (docs/references/upstream-issues.md#up-009)
function resonanceOf(similarities: readonly number[]) {
  if (!Array.isArray(similarities)) throw new RangeError("Expected a list of similarities")
  const n = similarities.length
  if (!n) return 1
  let product = 1
  for (let i = 0; i < n; i++) {
    const value: unknown = similarities[i]
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1)
      throw new RangeError("Expected similarities in [0, 1]")
    product = f32(product * f32(value))
  }
  return product === 0 ? 0 : powf(product, f32(1 / f32(n)))
}

function weight(value: number) {
  if (!Number.isFinite(value) || !Number.isFinite(f32(value)))
    throw new RangeError("Expected finite f32 weights")
  return f32(value)
}

// @aura-source src/salience.rs:L30-L36
// @aura-source src/salience.rs:L95-L110
export class SalienceScorer {
  readonly #weights: SalienceWeights
  constructor(weights: SalienceWeights = { alpha: 0.5, beta: 0.3, gamma: 0.2 }) {
    this.#weights = {
      alpha: weight(weights.alpha),
      beta: weight(weights.beta),
      gamma: weight(weights.gamma),
    }
  }

  // @aura-source src/salience.rs:L111-L139
  scoreText(text: string): number {
    const count = countWords(text)
    const groups = intensifiers.filter((group) => count(group) > 0).length
    return (
      0.5 +
      Number(count(identity) > 0) +
      (salienceDigit.test(text) ? 1.5 : 0) +
      Math.min(1, groups * 0.5)
    )
  }

  // @aura-source src/salience.rs:L141-L164
  // @aura-issue UP-009 (docs/references/upstream-issues.md#up-009)
  computeSalience(text: string, similarities: readonly number[] = []): SalienceResult {
    const intensity = intensityOf(text)
    const entropy = entropyOf(text)
    const resonance = resonanceOf(similarities)
    const { alpha, beta, gamma } = this.#weights
    const local = f32(f32(alpha * intensity) + f32(beta * entropy))
    const psi = f32(local + f32(gamma * resonance))
    if (Number.isNaN(psi)) throw new RangeError("Indeterminate salience")
    const scaled = f32(psi * 2.5)
    const normalized = scaled < 0 ? 0 : Math.min(10, scaled)
    const total = f32(Math.round(f32(normalized * 100)) / 100)
    return { total, intensity, entropy, resonance }
  }

  // @aura-source src/salience.rs:L269-L280
  isSafetyCritical(text: string): boolean {
    const count = countWords(text)
    return emotions.some(([weight, words]) => weight >= 2.5 && count(words) > 0)
  }
}
