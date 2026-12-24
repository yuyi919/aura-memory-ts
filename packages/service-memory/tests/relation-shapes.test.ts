import { Schema } from "effect"
import { expect, test } from "vite-plus/test"
import corpus from "../../../fixtures/golden/phase-2/relation-shapes.json" with { type: "json" }
import * as Spec from "../src/generated/memory.ts"

// These are serialized Rust structs. No graph traversal or aggregation is inferred here.
const shapes = Schema.Tuple([
  Spec.StructuralRelation,
  Spec.RelationDigest,
  Spec.EntityGraphDigest,
  Spec.FamilyGraphSnapshot,
  Spec.PersonDigest,
  Spec.ProjectDigest,
])

function strict<S extends Schema.ConstraintDecoder<unknown>>(schema: S) {
  return Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
}

const sample = corpus.cases[0]
if (!sample) throw new Error("Missing Rust serialization fixture")
const decoded = strict(shapes)(sample.expected)
const [relation, digest, entities, family, person, project] = decoded

test("Rust nested inspect objects round-trip with camelCase fields and unchanged map keys", () => {
  expect(corpus.cases).toHaveLength(1)
  expect(decoded).toStrictEqual(sample.expected)
  expect(Schema.encodeSync(shapes)(decoded)).toStrictEqual(sample.expected)
  expect(() => strict(shapes)(sample.input)).toThrow()
  expect(relation.weight).toBe(Math.fround(0.95))
  expect(entities.neighbors[0]?.strongestWeight).toBe(Math.fround(0.92))
  expect(entities.relationTypes).toStrictEqual({ belongs_to_project: 1 })
  expect(project.graph.memberTags).toStrictEqual({ due_date: 1, open_task: 1 })
  expect(project.timeline.entries[0]?.dueDate).toBe("2025-01-01")
  expect(project.timeline.entries[1]).not.toHaveProperty("dueDate")
})

const invalidCounts = [-1, 1.5, Number.MAX_SAFE_INTEGER + 1, Infinity, NaN, "1"]

function checkFields(
  schema: Schema.ConstraintDecoder<unknown>,
  row: Readonly<Record<string, unknown>> | undefined,
) {
  if (!row) throw new Error("Missing nested struct")
  const decode = strict(schema)
  expect(decode(row)).toStrictEqual(row)
  expect(() => decode({ ...row, extra: 0 })).toThrow()
  const fields = Object.entries(row)
  for (const [key, value] of fields) {
    const missing = Object.fromEntries(fields.filter(([name]) => name !== key))
    if (key === "dueDate") expect(decode(missing)).toStrictEqual(missing)
    else expect(() => decode(missing), key).toThrow()
    const reject = (bad: unknown) => expect(() => decode({ ...row, [key]: bad }), key).toThrow()
    reject(null)
    reject(undefined)
    if (typeof value === "string") reject(1)
    else if (typeof value === "boolean") reject("true")
    else if (typeof value === "number") {
      const isFloat = ["weight", "strongestWeight", "createdAt"].includes(key)
      for (const bad of isFloat ? [NaN, Infinity, -Infinity, "1"] : invalidCounts) reject(bad)
    } else if (Array.isArray(value)) reject([null])
    else if (["tags", "levels", "memberTags", "relationTypes"].includes(key)) {
      for (const bad of invalidCounts) reject({ count: bad })
    }
  }
}

test("all 15 inspect schemas reject missing, excess and mistyped fields", () => {
  checkFields(Spec.StructuralRelation, relation)
  checkFields(Spec.RelationEdge, digest.edges[0])
  checkFields(Spec.RelationDigest, digest)
  checkFields(Spec.EntityDigest, entities.entity)
  checkFields(Spec.EntityRelationEdge, entities.edges[0])
  checkFields(Spec.EntityGraphNeighbor, entities.neighbors[0])
  checkFields(Spec.EntityGraphDigest, entities)
  checkFields(Spec.FamilyRelationMember, family.members[0])
  checkFields(Spec.FamilyGraphSnapshot, family)
  checkFields(Spec.PersonDigest, person)
  checkFields(Spec.ProjectGraphSnapshot, project.graph)
  checkFields(Spec.ProjectStatusSnapshot, project.status)
  checkFields(Spec.ProjectTimelineEntry, project.timeline.entries[0])
  checkFields(Spec.ProjectTimelineSnapshot, project.timeline)
  checkFields(Spec.ProjectDigest, project)
})

test("JSON count keys survive even when they shadow Object.prototype", () => {
  const tags = { ["__proto__"]: 0, constructor: 1, toString: Number.MAX_SAFE_INTEGER }
  const read = strict(Spec.EntityDigest)
  const entity = read({ ...entities.entity, tags, relationCount: Number.MAX_SAFE_INTEGER })
  for (const row of [entity, Schema.encodeSync(Spec.EntityDigest)(entity)]) {
    expect(Object.hasOwn(row.tags, "__proto__")).toBe(true)
    expect(row.tags).toStrictEqual(tags)
    expect(row.relationCount).toBe(Number.MAX_SAFE_INTEGER)
  }
  expect(() => read({ ...entity, tags: { ["__proto__"]: -1 } })).toThrow()
})
