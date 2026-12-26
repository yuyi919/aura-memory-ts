// @aura-source src/recall.rs:L2027-L2055
// @aura-issue UP-135 (docs/references/upstream-issues.md#up-135)
const shift = 2

// When a deadline is due, that record must take this position.
// Otherwise prefer the highest ranked unplaced record in the window.
function schedule(requested: readonly number[]) {
  const priority = new Map(requested.map((origin, index) => [origin, index]))
  const result: number[] = []
  for (let i = 0; i < requested.length; i++) {
    const due = i - shift
    let choice = due
    if (!priority.has(due)) {
      let best = Infinity
      for (let origin = Math.max(0, due + 1); origin <= i + shift; origin++) {
        const rank = priority.get(origin)
        if (rank !== undefined && rank < best) {
          choice = origin
          best = rank
        }
      }
    }
    if (!priority.delete(choice)) throw new Error("Incomplete ranking permutation")
    result.push(choice)
  }
  return result
}

// @aura-source src/recall.rs:L2027-L2055
// A swap can only invalidate the adjacent pair. Revisit at most one earlier slot.
export function boundedOrder(requested: readonly number[]) {
  const arranged = requested.slice()
  let pos = 0,
    swaps = 0
  while (pos < arranged.length) {
    const origin = arranged[pos]
    if (origin === undefined) throw new Error("Incomplete ranking")
    if (Math.abs(pos - origin) <= shift) {
      pos++
      continue
    }
    if (swaps === arranged.length) return schedule(requested)
    const neighbor = pos + Math.sign(origin - pos)
    const other = arranged[neighbor]
    if (other === undefined) throw new Error("Invalid ranking")
    arranged[pos] = other
    arranged[neighbor] = origin
    swaps++
    pos = Math.min(pos, neighbor)
  }
  return arranged
}
