// Stream Rust results without retaining a multi-gigabyte file.
import { log2f, powf } from "../../packages/service-memory/src/salience-float.ts"

const expected = new Map([
  ["log", [0x7f7fffff, 0]],
  ["fusion", [131_327, 131_327]],
  ["thresholds", [5_049_809, 5_034_574]],
  ["subnormals", [8_388_607, 8_388_607]],
  ["random", [12_000_000, 9_999_262]],
])
const mode = process.argv[2]
const counts = expected.get(mode)
if (!counts) throw new Error("Expected log, fusion, thresholds, subnormals or random")
const exhaustive = mode === "log"
const stride = exhaustive ? 4 : 16
const input = new Float32Array(1)
const bits = new Uint32Array(input.buffer)
let logs = 0
let powers = 0
let rest = Buffer.alloc(0)
for await (const chunk of process.stdin) {
  const bytes = rest.length ? Buffer.concat([rest, chunk]) : chunk
  const end = bytes.length - (bytes.length % stride)
  for (let offset = 0; offset < end; offset += stride) {
    bits[0] = ++logs
    const x = exhaustive ? input[0] : bytes.readFloatLE(offset)
    const log = bytes.readFloatLE(exhaustive ? offset : offset + 8)
    if (!Object.is(log2f(x), log)) throw new Error("log2f mismatch for " + x)
    if (exhaustive || x > 1) continue
    const exponent = bytes.readFloatLE(offset + 4)
    if (!Object.is(powf(x, exponent), bytes.readFloatLE(offset + 12)))
      throw new Error("powf mismatch for " + x + " ^ " + exponent)
    powers++
  }
  rest = bytes.subarray(end)
}
if (rest.length || logs !== counts[0] || powers !== counts[1])
  throw new Error("Incomplete Rust output")
console.log(mode, { logs, powers })
