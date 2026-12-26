import { recencyDecay } from "../../packages/service-memory/src/belief-exp.ts"

let index = 0
let drift = 0
let pending = Buffer.alloc(0)
for await (const chunk of process.stdin) {
  const bytes = pending.length ? Buffer.concat([pending, chunk]) : chunk
  const end = bytes.length - (bytes.length % 16)
  for (let i = 0; i < end; i += 16) {
    const x = bytes.readDoubleLE(i)
    const expected = bytes.readDoubleLE(i + 8)
    if (!Object.is(recencyDecay(x), expected)) throw new Error("binary64 drift at " + x)
    if (!Object.is(2 ** x, expected)) drift++
    index++
    if ([498733, 1998733, 2905112].includes(index))
      console.log({ count: index, hostPowDifferences: drift })
  }
  pending = bytes.subarray(end)
}
if (pending.length || index !== 2905112) throw new Error("incomplete recency scan")
