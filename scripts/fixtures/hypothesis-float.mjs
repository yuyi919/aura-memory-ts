// Log mode streams the reference values for all integer f32 arguments in [1, 2^56].
import { beliefExp } from "../../packages/service-memory/src/belief-exp.ts"
import { idfLog } from "../../packages/service-memory/src/idf-log.ts"

const mode = process.argv[2]
const length = new Map([
  ["midpoint", 983_040],
  ["exp", 2_192_076],
  ["log", 285_212_672],
]).get(mode)
if (!length) throw new Error("expected log, midpoint or exp")
const log = mode === "log"
const stride = log ? 4 : 12
const f = new Float32Array(1)
const bits = new Uint32Array(f.buffer)
let count = 0
let nativeDifferences = 0
let rest = Buffer.alloc(0)
for await (const chunk of process.stdin) {
  const bytes = rest.length ? Buffer.concat([rest, chunk]) : chunk
  const end = bytes.length - (bytes.length % stride)
  for (let offset = 0; offset < end; offset += stride) {
    count++
    if (log) {
      const first = 2 ** 24
      bits[0] = 0x4b80_0000 + (count - first)
      const x = count < first ? count : f[0]
      if (!Object.is(idfLog(x), bytes.readFloatLE(offset))) throw new Error("log mismatch for " + x)
    } else {
      const n = bytes.readDoubleLE(offset)
      const x = mode === "midpoint" ? -(n / 86400) / 14 : n
      const expected = bytes.readFloatLE(offset + 8)
      if (!Object.is(beliefExp(x), expected)) throw new Error("exp mismatch for " + x)
      if (!Object.is(Math.fround(Math.exp(x)), expected)) nativeDifferences++
    }
  }
  rest = bytes.subarray(end)
}
if (rest.length || count !== length) throw new Error("incomplete probe")
console.log(mode, log ? { count } : { count, nativeDifferences })
