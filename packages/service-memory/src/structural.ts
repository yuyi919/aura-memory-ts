// @aura-source src/relation.rs:L32-L224
import type { RecallNode } from "./expansion.ts"
import type {
  FamilyGraphSnapshot,
  FamilyRelationMember,
  MemoryRecord,
  PersonDigest,
  StructuralRelation,
} from "./generated/memory.ts"
import { compareUtf8 } from "./lexical.ts"
import { decodeStructuralRecords, hasText, type StructuralRecord } from "./model.ts"
import {
  detectFamilyRelation,
  familyWeight,
  isFamilyRelationType,
  projectType,
  projectWeight,
} from "./relation.ts"

export type StructuralGraph = {
  readonly nodes: readonly RecallNode[]
  readonly relations: readonly StructuralRelation[]
  readonly family: FamilyGraphSnapshot | null
  readonly persons: readonly PersonDigest[]
}

type Node = {
  readonly record: MemoryRecord
  readonly edges: Map<string, StructuralRelation>
}

// @aura-source src/aura.rs:L7665-L7676
// @aura-source src/aura.rs:L8183-L8196
// @aura-source src/record.rs:L511-L517
function link(source: Node, target: Node, relationType: string, weight: number) {
  const edge = {
    namespace: source.record.namespace,
    sourceRecordId: source.record.id,
    targetRecordId: target.record.id,
    relationType,
    weight,
    evidenceRecordIds: [],
  }
  // Both directions point at one logical edge, even when a later type reverses it.
  source.edges.set(target.record.id, edge)
  target.edges.set(source.record.id, edge)
}

// @aura-source src/aura.rs:L8976-L9050
function describeFamily(profile: Node | undefined, all: ReadonlyMap<string, Node>) {
  if (!profile) return { family: null, persons: [] }
  const { namespace, id: profileRecordId } = profile.record
  const counts = new Map<string, number>()
  const members: FamilyRelationMember[] = []
  const persons: PersonDigest[] = []
  for (const [id, { relationType, weight }] of profile.edges) {
    if (!isFamilyRelationType(relationType)) continue
    const other = all.get(id)
    if (!other) continue
    const { tags = [], content } = other.record
    counts.set(relationType, (counts.get(relationType) ?? 0) + 1)
    members.push({ recordId: id, relationType, weight, tags, content })
    persons.push({
      namespace,
      profileRecordId,
      personRecordId: id,
      relationType,
      weight,
      personTags: tags,
      personContent: content,
    })
  }
  members.sort(
    (a, b) => compareUtf8(a.relationType, b.relationType) || compareUtf8(a.recordId, b.recordId),
  )
  persons.sort((a, b) => compareUtf8(a.personRecordId, b.personRecordId))
  return {
    family: {
      namespace,
      profileRecordId,
      relationCount: members.length,
      relationTypes: Object.fromEntries(counts),
      members,
    },
    persons,
  }
}

// @aura-source src/aura.rs:L7801-L7869
// @aura-source src/aura.rs:L7919-L7999
// @aura-source src/identity.rs:L169-L169
/** Project one complete, authorized namespace. The host controls the IDs and metadata. */
export function makeStructuralGraph(
  namespace: string,
  records: readonly StructuralRecord[],
): StructuralGraph {
  if (typeof namespace !== "string" || !hasText(namespace))
    throw new RangeError("invalid namespace")
  const all = new Map<string, Node>()
  const projects = new Map<string, Node>()
  const entries = decodeStructuralRecords(records)
  let profile: Node | undefined
  const targets = entries.map(({ record, projectId, familyRelation }) => {
    if (record.namespace !== namespace) throw new RangeError("mixed structural namespaces")
    if (all.has(record.id)) throw new RangeError("duplicate structural record")
    const node: Node = { record, edges: new Map() }
    all.set(record.id, node)
    if (record.tags?.includes("user-profile")) {
      if (profile) throw new RangeError("ambiguous profile")
      profile = node
    }
    const anchor = record.tags?.includes("research-project")
    if (anchor && projectId !== undefined) {
      if (projects.has(projectId)) throw new RangeError("ambiguous project anchor")
      projects.set(projectId, node)
    }
    return { node, familyRelation, projectId, anchor }
  })
  // Materialize family edges first. Explicit family metadata takes priority.
  if (profile) {
    for (const { node, familyRelation } of targets) {
      if (node === profile) continue
      const type =
        familyRelation !== undefined && isFamilyRelationType(familyRelation)
          ? familyRelation
          : detectFamilyRelation(node.record.content)
      if (type !== undefined) link(profile, node, type, familyWeight)
    }
  }
  for (const { node, projectId, anchor } of targets) {
    if (anchor || projectId === undefined) continue
    const project = projects.get(projectId)
    if (project) link(project, node, projectType, projectWeight)
  }

  // @aura-source src/aura.rs:L7678-L7798
  // The upstream global inspection iterates hash maps. Present the full set in UTF-8 order.
  const relations: StructuralRelation[] = []
  const nodes = Array.from(all, ([id, { edges }]) => {
    const connections = Array.from(edges, ([other, edge]) => {
      if (id === edge.sourceRecordId) relations.push(edge)
      return { id: other, weight: edge.weight }
    }).sort((a, b) => compareUtf8(a.id, b.id))
    return { namespace, id, connections }
  }).sort((a, b) => compareUtf8(a.id, b.id))
  relations.sort(
    (a, b) =>
      compareUtf8(a.sourceRecordId, b.sourceRecordId) ||
      compareUtf8(a.targetRecordId, b.targetRecordId),
  )
  return { nodes, relations, ...describeFamily(profile, all) }
}
