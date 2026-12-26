import { expect, test } from "vite-plus/test"
import reflexSamples from "../../../fixtures/golden/phase-4/cortex.json" with { type: "json" }
import { ActiveCortex, cortexSignature, type ReflexPayload } from "../src/index.ts"
import { SdrEncoder } from "../src/sdr.ts"
import { f32Hex, readF32 } from "./float-fixture.ts"

function point(bits: readonly string[] | null) {
  if (bits === null) return null
  const [x, y, z] = bits
  if (!x || !y || !z || bits.length !== 3) throw new Error("Expected three coordinates")
  return { x: readF32(x), y: readF32(y), z: readF32(z) }
}
function describePayload(p: ReflexPayload | null) {
  if (!p) return null
  const { record, docId, intensity, coords } = p
  return {
    text: record.content,
    docId,
    intensity: f32Hex(intensity),
    coords: coords === null ? null : [coords.x, coords.y, coords.z].map(f32Hex),
  }
}

for (const { name, input, expected } of reflexSamples.cases) {
  test("Rust cortex signature and operations " + name, () => {
    const { text, indices, intensity, identity, coords, docId, hits, misses } = input
    expect("0x" + cortexSignature(indices).toString(16).padStart(16, "0")).toBe(expected.signature)
    if (text === null) {
      expect(expected.states).toStrictEqual([])
      return
    }
    expect([...new SdrEncoder().encode(text, identity)]).toStrictEqual(indices)
    const cache = new ActiveCortex("ops")
    const query = { text, identity, namespace: "ops", at: 10 }
    const original = {
      record: { namespace: "ops", id: "source", content: text, pinned: !identity },
      identity,
      intensity: readF32(intensity),
      coords: point(coords),
      docId,
    }
    function state(name: string, result: ReflexPayload | null = null) {
      const bits = new DataView(new ArrayBuffer(8))
      bits.setFloat64(0, cache.hitRate())
      return {
        name,
        contains: cache.contains(query),
        empty: cache.isEmpty(),
        len: cache.len(),
        stats: cache.stats(),
        rate: bits.getBigUint64(0).toString(16).padStart(16, "0"),
        payload: describePayload(result),
      }
    }
    const states = [state("cold")]
    expect(cache.insert(original)).toBe(true)
    states.push(state("inserted"))
    let latest: ReflexPayload | null = null
    for (let i = 0; i < hits; i++) latest = cache.getReflex(query)
    for (let i = 0; i < misses; i++)
      expect(cache.getReflex({ ...query, text: "absent key sentinel" })).toBe(null)
    states.push(state("lookup", latest))
    cache.insert({ ...original, intensity: 0.25, coords: null, docId: "0" })
    states.push(state("replacement", cache.getReflex(query)))
    states.push(state("removed", cache.remove("ops", "source")))
    cache.insert(original)
    cache.clear()
    states.push(state("cleared"))
    expect(states).toStrictEqual(expected.states)
  })
}
