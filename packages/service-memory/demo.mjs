import { createMemory } from "@aura-memory/service-memory"

const memory = createMemory()
try {
  const id = "sky-1"
  const namespace = "observatory"
  await memory.remember({
    id,
    namespace,
    content: "aurora 夜色中沿着海岸向北走，越过灯塔后停在观测台等待星光出现🌌记下时间。",
    validFrom: 1_700_000_000,
  })
  await memory.remember({ id, namespace: "archive", content: "aurora 上一次的观测记录" })

  const request = { namespace, query: "aurora", at: 1_700_000_000, limit: 3 }
  const hits = await memory.recall(request)
  const capsule = await memory.contextCapsule(request, 25)
  console.log(JSON.stringify({ hits, capsule }, null, 2))
} finally {
  await memory.close()
}
