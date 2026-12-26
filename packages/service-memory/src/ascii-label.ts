// @aura-source src/outcome.rs:L37-L43
// @aura-source src/certainty.rs:L24-L33
// @aura-source src/consequence.rs:L37-L82
export function asciiLabel(value: string) {
  return /^\p{White_Space}*([A-Za-z]+)\p{White_Space}*$/u.exec(value)?.[1]?.toLowerCase()
}
