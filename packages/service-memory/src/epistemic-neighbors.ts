// @aura-source src/background_brain.rs:L727-L915
type Identity = { level: number; semanticType: string }
export type Neighbor = Identity & {
  id: string
  tags: readonly string[]
  links: ReadonlySet<string>
  types: ReadonlyMap<string, string>
}
type Group = Identity & { tags: readonly string[]; members: Neighbor[] }
type Tally = { supportMass: number; conflictMass: number }
const small = 32

// @aura-source src/background_brain.rs:L811-L814
function disputes(kind: string | undefined) {
  return kind?.includes("conflict") || kind?.includes("contradict")
}

// @aura-source src/background_brain.rs:L882-L912
function vote(a: Identity, b: Identity, shared: number, kind?: string) {
  if (shared > 0 && ((a.level === 1 && b.level === 4) || (a.level === 4 && b.level === 1)))
    return "conflictMass"
  if (shared >= 2 && (a.semanticType === "contradiction" || b.semanticType === "contradiction"))
    return "conflictMass"
  if (
    shared >= 2 ||
    (a.semanticType === b.semanticType && shared > 0) ||
    kind === "causal" ||
    kind === "associative" ||
    kind === "coactivation"
  )
    return "supportMass"
}

// @aura-source src/background_brain.rs:L856-L890
// @aura-issue UP-086 (docs/references/upstream-issues.md#up-086)
function directed(a: Neighbor, b: Neighbor, shared: number) {
  const out = a.types.get(b.id),
    incoming = b.types.get(a.id)
  const eligible = shared > 0 || a.links.has(b.id)
  if ((eligible || b.links.has(a.id)) && (disputes(out) || disputes(incoming)))
    return "conflictMass"
  if (eligible) return vote(a, b, shared, out ?? incoming)
}

function add<T, K>(index: Map<K, T[]>, key: K, entry: T) {
  const prior = index.get(key)
  if (prior) prior.push(entry)
  else index.set(key, [entry])
}

// @aura-source src/background_brain.rs:L783-L833
function index(live: ReadonlyMap<string, Neighbor>) {
  const tagged = new Map<string, Neighbor[]>()
  const typed = new Map<Neighbor, Neighbor[]>()
  for (const a of live.values()) {
    for (const tag of a.tags) add(tagged, tag, a)
    for (const id of a.types.keys()) {
      const b = live.get(id)
      if (!b || a === b) continue
      add(typed, a, b)
      add(typed, b, a)
    }
  }
  const groups = new Map<string, Group>()
  const popular = new Map<string, Group[]>()
  const groupOf = new Map<Neighbor, Group>()
  let memberships = 0
  for (const a of live.values()) {
    const tags = a.tags.filter((t) => (tagged.get(t)?.length ?? 0) > small).sort()
    const { level, semanticType } = a
    const key = JSON.stringify([level, semanticType, tags])
    memberships += tags.length
    let group = groups.get(key)
    if (!group) {
      group = { level, semanticType, tags, members: [] }
      groups.set(key, group)
      for (const tag of tags) add(popular, tag, group)
    }
    group.members.push(a)
    groupOf.set(a, group)
  }
  let budget = Math.max(2 ** 22, small * memberships)
  for (const bucket of popular.values()) {
    budget -= bucket.length ** 2
    if (budget < 0) throw new RangeError("Too many distinct overlapping epistemic groups")
  }
  return { tagged, typed, groups, popular, groupOf }
}

// Common tags vote once per group. Only sparse tags and typed edges need per-peer corrections.
// @aura-source src/background_brain.rs:L843-L920
export function countNeighbors(live: ReadonlyMap<string, Neighbor>) {
  const { tagged, typed, groups, popular, groupOf } = index(live)
  const counts = new Map<string, Tally>()
  for (const group of groups.values()) {
    const common = new Map<Group, number>()
    for (const tag of group.tags)
      for (const other of popular.get(tag) ?? []) common.set(other, (common.get(other) ?? 0) + 1)
    const base = { supportMass: 0, conflictMass: 0 }
    for (const [other, n] of common) {
      const decision = vote(group, other, n)
      // @aura-issue UP-084 (docs/references/upstream-issues.md#up-084)
      if (decision) base[decision] += other.members.length - Number(group === other)
    }
    for (const a of group.members) {
      const tally = { ...base }
      const extra = new Map<Neighbor, number>()
      for (const b of typed.get(a) ?? []) extra.set(b, 0)
      for (const tag of a.tags) {
        if (popular.has(tag)) continue
        for (const b of tagged.get(tag) ?? []) if (b !== a) extra.set(b, (extra.get(b) ?? 0) + 1)
      }
      for (const [b, n] of extra) {
        const target = groupOf.get(b)
        if (!target) throw new Error("Missing epistemic group")
        const prior = common.get(target) ?? 0
        const from = vote(a, b, prior)
        const to = directed(a, b, prior + n)
        if (from) tally[from]--
        if (to) tally[to]++
      }
      counts.set(a.id, tally)
    }
  }
  return counts
}
