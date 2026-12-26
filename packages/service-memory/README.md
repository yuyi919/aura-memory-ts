# 本地记忆服务

在仓库根目录运行 `pnpm run demo:memory`，构建私有 ESM 包并执行[示例](demo.mjs)。无需外部模型、数据库或网络请求。现有 Todo 应用保持独立。

```ts
import { createMemory } from "@aura-memory/service-memory"

const memory = createMemory()
try {
  const namespace = "lab"
  await memory.remember({ id: "m1", namespace, content: "aurora over the bay", validFrom: 100 })
  const request = { namespace, query: "aurora", at: 100, limit: 3 }
  const hits = await memory.recall(request)
  const capsule = await memory.contextCapsule(request, 25)
  console.log(hits[0]?.record.id, capsule.entries[0]?.content)
} finally {
  await memory.close()
}
```

## 使用边界

- 使用 `MemoryLive`、`Bm25Memory`、`MiniSearchMemory` 或 `MultiSignalMemory` 时，`InMemoryStorage` 为每个客户端分配独立的 Map。每个实例可重复查询。相同命名空间下重复 ID 会收到 `StorageError`，原记录保留。数据只在当前实例中可用，没有持久化。`namespace` 按字符串精确匹配，调用方负责鉴权。
- `id`、`namespace`、`content` 和 `query` 要求有非空白文本。拒绝未配对代理码元和额外字段。`validFrom`、`validUntil` 可省略，显式 `null` 或 `undefined` 会失败。时间均为有限 Unix 秒，`at` 由调用方指定，有效区间左闭右开。
- `pinned` 接受显式布尔值，未提供时保留未知状态，不从级别推断。旧记录在确认固定指令前不会进入默认合并。
- `tags` 是可选的只读字符串数组。外部写入按原数组计数，最多 50 项。保留顺序、重复、大小写和空字符串。拒绝 `consequence-unit`、`consequence-support`、`consequence-refute`、`consequence-inconclusive`。错误信息中的 `capture_consequence()` 是 Rust 的内部采集入口。
- `recall` 只搜索同域有效记录。默认仅查正文。`limit` 为 1 到 100 的整数。默认 BM25 仅匹配完整词，`ERR_AUTH_431` 保持为一个词。连续汉字不自动分词。BM25 在每个算法实例内维护最近一次可见集合的倒排索引，复用未变正文的词频。每次请求仍需扫描读到的记录。MiniSearch 按请求重建。见 [ADR 0011](../../docs/adr/0011-scoped-lexical-index.md)。
- `contextCapsule` 重新召回，再按得分顺序装入条目。预算为 1 到 32768 的整数，实际估算不会超预算。剩余 24 或更少时停止。`omittedCount` 仅包含本次限量召回中未装入的记录。截断的条目标记 `truncated`，不会改写原文。这是上游标量估算，模型实际消耗可能不同。
- 非法输入返回 `InputError`，读写失败返回 `StorageError`，排名或打包失败返回 `AlgorithmError`。Promise 调用失败时可按 `_tag` 区分。Effect 调用方可直接组合 `remember`、`recall`、`contextCapsule`，在整段程序外一次性提供 `MemoryLive`，避免逐次提供产生不同的内存实例。

## 选择检索实现

`createMemory()`、`demo:memory`、`MemoryLive` 和常规回归默认使用纯 TS BM25。`Bm25Memory` 组合 `InMemoryStorage` 和 `Bm25Algorithm`，与 `MemoryLive` 相同。`LexicalAlgorithm` 也指向 `Bm25Algorithm`。分词和小写映射采用由 Rust 1.100.1 导出的 Unicode 18 数据。得分相同时先按原文 UTF-8 的 XXH3-64 升序，再按 ID 的 UTF-8 字节序排列。

依赖旧分数或排序的调用方改用 `createMemory(MiniSearchMemory)`。它等价于 `createMemory(Layer.merge(InMemoryStorage, MiniSearchAlgorithm))`。MiniSearch 使用宿主 Unicode 数据，平分按 ID 的 UTF-16 码元排序。切换实现会改变阈值和限量时进入胶囊的内容。运行 `pnpm run eval:lexical` 查看[实测差异与局限](../../fixtures/evaluation/README.md)。

只需要一种适配器的浏览器入口可直接装配对应的 Effect Layer。无参客户端可裁掉 MiniSearch 和多路索引。`createMemory(MiniSearchMemory)` 的默认参数仍会保留核心 BM25，体积实测见 [ADR 0008](../../docs/adr/0008-lexical-default-and-storage-search.md)。

```ts
import { Effect } from "effect"
import { MiniSearchMemory, remember, recall } from "@aura-memory/service-memory"

const program = Effect.gen(function* () {
  yield* remember({ id: "m1", namespace: "lab", content: "aurora over the bay" })
  return yield* recall({ namespace: "lab", query: "aurora", at: 100, limit: 3 })
})
const hits = await Effect.runPromise(program.pipe(Effect.provide(MiniSearchMemory)))
```

## 可选的多路召回

在上面的客户端示例中一并导入 `MultiSignalMemory`，改用 `createMemory(MultiSignalMemory)`。它等价于 `createMemory(Layer.merge(InMemoryStorage, MultiSignalAlgorithm))`。当记录有共同的字符或字节片段时，即使没有相同的完整词，也可能被召回。多路分数不适用 BM25 的阈值。相似片段和稀疏位碰撞也会带来无关结果。

多路检索把标签作为独立的一票。查询按空白分词后转小写，存储标签的索引键保留原样。写入小写 `route` 能匹配 `ROUTE`，写入大写 `ROUTE` 则不能。未命中标签时保持原有三路结果。标签不拼入正文或胶囊。见 [ADR 0012](../../docs/adr/0012-tag-jaccard.md)。

```ts
import { createMemory, MultiSignalMemory } from "@aura-memory/service-memory"

const memory = createMemory(MultiSignalMemory)
try {
  await memory.remember({ id: "m1", namespace: "lab", content: "x", tags: ["route"] })
  const request = { namespace: "lab", query: "route", at: 100, limit: 2 }
  const hits = await memory.recall(request)
  console.log(hits[0]?.record.id, hits[0]?.score) // m1 1
} finally {
  await memory.close()
}
```

多路实例在 BM25 之外还缓存最近一次可见集合的 SDR 和 MinHash 索引。写入、有效期、分区或写入次序改变时，按当前可见 ID、正文及顺序判断是否重建。只在 `Storage` 没有提供 `search` 时运行内存排名。请勿把下推返回的一页当成多路候选全集。见 [ADR 0010](../../docs/adr/0010-in-memory-multisignal.md)，运行 `pnpm run eval:multisignal` 可复测[中文整句及退化样本](../../fixtures/evaluation/README.md)。

## 按关系扩展召回

可信宿主可以按域和 ID 提供只读的节点、边和因果父节点。即使 `why` 的正文没有查询词，下面的查询也会沿因果关系找到它。

```ts
import { Layer } from "effect"
import {
  createMemory,
  InMemoryStorage,
  makeMultiSignalAlgorithm,
} from "@aura-memory/service-memory"

const options = {
  expandConnections: true,
  minStrength: 0.5,
  nodes: [{ namespace: "lab", id: "start", causedById: "why" }],
}
const memory = createMemory(Layer.merge(InMemoryStorage, makeMultiSignalAlgorithm(options)))
try {
  await memory.remember({ namespace: "lab", id: "start", content: "x", tags: ["route"] })
  await memory.remember({ namespace: "lab", id: "why", content: "y" })
  const hits = await memory.recall({ namespace: "lab", query: "route", at: 0, limit: 2 })
  console.log(hits.map((hit) => hit.record.id)) // ["start", "why"]
} finally {
  await memory.close()
}
```

节点可填写 `strength` 和 `connections: [{ id: "next", weight: 0.8 }]`。边权限制在 [0, 1]，同向重复时最后一次生效。强度和门槛必须在 [0, 1] 内，默认分别为 1 和 0。非法标识、重复节点、非法强度和非有限权重在创建 Layer 时抛出 `RangeError`。图和因果只在显式开启时运行，先扩散两跳，再向上追溯三跳。最后乘强度并按 `limit` 截断。

`withEmbeddings("family", options)` 接受相同配置。图在创建 Layer 时复制，宿主负责可信关系、访问权限和 ID 稳定性。更换图时需重新装配，已有的内存实例和向量不会转移。配置不写入数据库，也不能通过 `remember` 传入。启用 `Storage.search` 时只按存储页排名。见 [ADR 0014](../../docs/adr/0014-recall-expansion.md)。

## 按来源与时效评分

在上面的 `options` 中增加 `trust: {}` 并由可信宿主提供每个节点的 `provenance`。也可以单独启用评分，不开图扩散。以下配置把模型生成的消息标为 `generated`，对来源 `worker` 指定权威系数。

```ts
import { makeMultiSignalAlgorithm } from "@aura-memory/service-memory"

const algorithm = makeMultiSignalAlgorithm({
  trust: { sourceAuthority: new Map([["worker", 0.75]]) },
  nodes: [
    {
      id: "report",
      namespace: "lab",
      provenance: {
        sourceType: "generated",
        source: "worker",
        channel: "reports",
        trustScore: 0.5,
        timestamp: "2026-01-02T03:04:05Z",
      },
    },
  ],
})
```

- 只在宿主控制的配置中声明来源。默认 `sourceType` 是 `recorded`，非一手内容须明确标记。`trustScore` 接受 [0, 1] 内的有限数。模型转述用 `relayedByModel: true`，`claimCertainty` 为 `hearsay` 或 `speculative` 时按上游降低来源等级。未启用 `trust` 却传入 `provenance` 会抛出 `RangeError`。返回的记录不携带评分配置。
- 评分读取 Effect 系统时钟。查询 `at` 只确定当前可见记录。`timestamp` 省略时才读 `createdAt`，两者均为 RFC 3339 文本。缺失或无效按 14 天前计。`recencyBoostMax` 默认 0.2，`recencyHalfLifeDays` 默认 7，时效加成按整小时线性递减。配置在创建 Layer 时复制。
- 四路各自检查同主题、同来源类型和渠道的重复项。当副本超过两条且一手记录参与竞争时，可让出候选位，并在最终排序前折减超额项。向量只参与后续融合和评分。使用 `Storage.search` 的宿主仍负责完整排名。详见 [ADR 0015](../../docs/adr/0015-recall-trust.md)。

## 显式启用向量召回

`withEmbeddings(mode)` 接收 `Storage` 和 `LLM` 两个 Layer 提供的服务。下面的固定向量只演示注入。返回 `Option.none()` 表示本次不能提供向量。离线可直接用 `DefaultNoopLlmLayer` 替换 `model`。

```ts
import { Effect, Layer, Option } from "effect"
import { createMemory, InMemoryStorage, LLM, withEmbeddings } from "@aura-memory/service-memory"

const model = Layer.succeed(LLM, {
  embed: (text, kind) =>
    Effect.succeed(kind === "document" || text === "🪐" ? Option.some([1, 0]) : Option.none()),
})
const live = withEmbeddings("family").pipe(Layer.provide(Layer.merge(InMemoryStorage, model)))
const memory = createMemory(live)
try {
  await memory.remember({ namespace: "lab", id: "m1", content: "x" })
  const hits = await memory.recall({ namespace: "lab", query: "🪐", at: 100, limit: 1 })
  console.log(hits[0]?.record.id) // m1
} finally {
  await memory.close()
}
```

| 有向量命中时的模式    | 参与最终 RRF 的列表                    |
| --------------------- | -------------------------------------- |
| `equal`（省略参数时） | 各条非空词法信号和向量分别投票         |
| `family`              | 全部词法信号先合并成一票，再加向量一票 |
| `embedding_only`      | 仅向量                                 |
| `bm25_embedding`      | 非空的 BM25 和向量                     |

没有向量命中时，**所有模式**都使用可用的词法信号。向量输入必须是非空、同域同维度、可表示为有限 `f32` 的数字数组。宿主负责模型授权和超时。模型失败不撤销已保存记录。中断仍会传播，重试前请确认记录是否已提交。允许覆盖的存储须按提交顺序完成 `save`。

默认客户端和普通 `MultiSignalMemory` 不调用模型。仅在显式启用向量且存储未提供 `search` 时，新提交的正文和存在可见向量时的查询会传给注入的提供者。向量仅在当前实例内使用，不自动补算历史记录。重开 SQLite 后旧记录仍可通过词法查询，默认 FTS5 下推始终优先。范围及失败语义见 [ADR 0013](../../docs/adr/0013-optional-embedding-fusion.md)。

## 回看业务时间与系统时间

`makeTemporalMemory()` 使用独立内存实例和显式模型提供者。`recallAsOf` 查当时有效的记录，包括事后补录。`recallAt` 只查当时已写入且有效的记录，成功后激活前十条并加强共召回的边。`at` 和 `memoryActivity` 中的时间均为 Unix 秒。下例先回看写入之前，再查询恰好写入的时刻。

```ts
import { Layer, ManagedRuntime, Option } from "effect"
import {
  DefaultNoopLlmLayer,
  makeTemporalMemory,
  memoryActivity,
  recallAsOf,
  recallAt,
  remember,
} from "@aura-memory/service-memory"

const runtime = ManagedRuntime.make(makeTemporalMemory().pipe(Layer.provide(DefaultNoopLlmLayer)))
try {
  const request = { namespace: "lab", query: "ledger", at: 100, limit: 1 }
  await runtime.runPromise(
    remember({ namespace: "lab", id: "m1", content: "ledger", validFrom: 100 }),
  )
  const activity = memoryActivity("lab", "m1")
  const { createdAt } = Option.getOrThrow(await runtime.runPromise(activity))
  const fact = await runtime.runPromise(recallAsOf(request))
  const known = await runtime.runPromise(recallAt(request))
  console.log(fact.length, known.length) // 1, 0
  await runtime.runPromise(recallAt({ ...request, at: createdAt }))
  console.log(Option.getOrThrow(await runtime.runPromise(activity)).activationCount) // 1
} finally {
  await runtime.dispose()
}
```

默认按 `family` 融合，开启关系扩散和信任，最低强度为 0.1。`recall` 与 `contextCapsule` 在此装配上仍只读。召回按当前的同域统计量和关系权重计算，事后新增记录可能改变过去时点的分数。命名空间的访问控制由宿主负责。排名后、激活前可以取消。即使单独运行 `recallAt`，在状态已发布、结果尚未送达时仍可能收到中断，已完成的激活不会回滚。重试前可检查 `memoryActivity`。并发时计数无法唯一标识某次调用，避免盲目重试。释放实例后无历史恢复。详见 [ADR 0016](../../docs/adr/0016-temporal-recall.md)。

## 反馈怎样改变下一次召回

复用同一个 `makeTemporalMemory` 实例。宿主先校验当前调用者对该域和记录的反馈权限。`recordFeedback` 立即调整强度，`memoryFeedback` 读取正负计数、有符号净分和最后一次反馈时间。下面的负反馈会阻止下次激活加强该记录。

```ts
import { Effect, Layer, Option } from "effect"
import {
  DefaultNoopLlmLayer,
  makeTemporalMemory,
  memoryActivity,
  memoryFeedback,
  recallAt,
  recordFeedback,
  remember,
} from "@aura-memory/service-memory"

const program = Effect.gen(function* () {
  yield* remember({ namespace: "lab", id: "m1", content: "ledger" })
  yield* recordFeedback("lab", "m1", false)
  const before = Option.getOrThrow(yield* memoryActivity("lab", "m1"))
  yield* recallAt({ namespace: "lab", query: "ledger", at: before.createdAt, limit: 1 })
  const after = Option.getOrThrow(yield* memoryActivity("lab", "m1"))
  console.log(after.strength === before.strength, after.activationCount) // true, 1
  console.log(Option.getOrThrow(yield* memoryFeedback("lab", "m1")).net) // -1
})
await Effect.runPromise(
  program.pipe(Effect.provide(makeTemporalMemory().pipe(Layer.provide(DefaultNoopLlmLayer)))),
)
```

投票本身不激活。负反馈占优时，即使记忆仍能命中，激活也只更新时间、次数、速度与关联。平票后恢复增强。缺失记录的反馈写入返回 `false`，读取返回 `None`。已有记录初始计数为零，`last` 由 `null` 更新为带三位小数的 Unix 秒字符串。重复提交会累计，释放实例后丢失。详见 [ADR 0026](../../docs/adr/0026-temporal-feedback.md)。

## 跨查询强化关联

在同一时态实例内，用宿主分配的键绑定 `makeRecallSession`。`recallAt` 与 `recallProvenanceRanked` 将激活的前十条加入会话。来源重排不改变成员。普通查询和只读回看不加入会话。下面两条记录分别命中，结束时形成一对关联。

```ts
import { Layer, ManagedRuntime, Option } from "effect"
import {
  cleanupStaleSessions,
  DefaultNoopLlmLayer,
  makeRecallSession,
  makeTemporalMemory,
  remember,
} from "@aura-memory/service-memory"

const runtime = ManagedRuntime.make(makeTemporalMemory().pipe(Layer.provide(DefaultNoopLlmLayer)))
try {
  const namespace = "lab"
  const visit = makeRecallSession("visitor-7/visit-2")
  for (const content of ["quartz", "pine"]) {
    await runtime.runPromise(remember({ namespace, id: content, content }))
    await runtime.runPromise(visit.recallProvenanceRanked({ namespace, query: content, limit: 1 }))
  }
  const stats = Option.getOrThrow(await runtime.runPromise(visit.end()))
  console.log(stats.sessionRecords, stats.pairsStrengthened) // 2, 1
  await runtime.runPromise(cleanupStaleSessions())
} finally {
  await runtime.dispose()
}
```

`end()` 消费会话。未登记或已消费时返回 `None`，仅有空命中时返回两项均为零的 `Some`。同一实例中复用相同键会共享进度，先等参与查询结束再结算。成员按命名空间和 ID 去重，只在同域配对。统计会合计这个键涉及的全部域，请按权限隔离会话键。不要直接信任外部传入的键。

宿主调用 `cleanupStaleSessions()` 会结算当前实例中浮点秒差严格大于 1800 的会话。与 Rust 一样，恰好半小时时可能因舍入已被清理。空页也会刷新最后活动时刻。没有后台定时器，未清理前仍可继续同一会话。单域配对开销随成员数平方增长，请限制会话规模。详见 [ADR 0020](../../docs/adr/0020-recall-sessions.md)。

## 按共享标签自动关联

宿主可显式开启 `associateByTags`。写入按原样标签匹配，在同域生成关联边。`expandConnections` 独立决定读取是否沿边扩散。下例中 `quartz` 只直接匹配第一条，第二条由共同标签 `bond` 带出。

```ts
import { Effect, Layer } from "effect"
import {
  DefaultNoopLlmLayer,
  makeTemporalMemory,
  recallAsOf,
  remember,
} from "@aura-memory/service-memory"

const memory = makeTemporalMemory({ associateByTags: true }).pipe(
  Layer.provide(DefaultNoopLlmLayer),
)
const page = Effect.gen(function* () {
  const namespace = "lab"
  yield* remember({ namespace, id: "stone", content: "quartz", tags: ["bond"] })
  yield* remember({ namespace, id: "tree", content: "pine", tags: ["bond"] })
  return yield* recallAsOf({ namespace, query: "quartz", at: 100, limit: 2 })
})
const hits = await Effect.runPromise(page.pipe(Effect.provide(memory)))
console.log(hits.map((hit) => hit.record.id)) // ["stone", "tree"]
```

默认关闭。新记录的重复标签会重复加权，同一对记录的新关联可覆盖宿主预置的权重。需要固定关系时请保持关闭。一个实例内的所有域共享标签热度统计，其他域的写入可能影响是否建边。宿主应分开装配相互隔离的租户，并控制可写入的标签。自动关联每端最多 50 条，可能产生单向边。详见 [ADR 0021](../../docs/adr/0021-associative-tags.md)。

## 检查单域的近似重复记录

`findSimilarMemoryPairs` 接收宿主已授权、按需过滤时间的单域快照，返回无序候选对。只比较有签名的记录，对内和对间都按 ID 的 UTF-8 字节序展示。阈值取 0 到 1 间的有限数，按 `f32` 舍入，包含等号。全量两两比较的开销随记录数平方增长，适合小批量离线检查。

```ts
import { findSimilarMemoryPairs } from "@aura-memory/service-memory"

const records = [
  {
    namespace: "lab",
    id: "draft",
    content: "Check the seals before launching the weather balloon.",
  },
  {
    namespace: "lab",
    id: "final",
    content: "Check the seals before launching the research balloon.",
  },
]
const pairs = findSimilarMemoryPairs("lab", records, 0.7)
console.log(pairs) // [{ left: "draft", right: "final", score: 0.7109375 }]
```

第四个参数可传双向词对，如 `[{ left: "fast", right: "quick" }]`。多邻居按加入顺序展开。修改顺序可能改变结果。混域、重复 ID、无效记录和越界阈值会抛错。即使得分为 1 也可能有信息差异，此函数不会改写、合并或删除任何记录。详见 [ADR 0022](../../docs/adr/0022-minhash-pair-inspection.md)。

## 显式维护单域图

`makeMaintenanceGraph(namespace, records, append)` 接受宿主已授权的**完整单域图**。输入含原记录、级别、强度、激活数、来源类型、出边及关系类型。`auraId` 和 `causedById` 可省略。`MemoryRecord.pinned` 可省略。显式 `false`、`true` 和未知分别保留，未知禁止安全合并。端点由调用方指定，宿主负责先核实是否可合并或删除。不要自动提交上一节找到的近似对。

```ts
import { Effect } from "effect"
import { makeMaintenanceGraph, type GraphFrame } from "@aura-memory/service-memory"

const records = ["draft", "copy"].map((id) => ({
  record: { namespace: "lab", id, content: "quartz", tags: ["stone"], pinned: false },
  sourceType: "recorded",
  level: 1,
  activationCount: 1,
  strength: 0.5,
  connections: [],
  connectionTypes: [],
}))
const journal: GraphFrame[] = []
const graph = makeMaintenanceGraph("lab", records, (frame) =>
  Effect.sync(() => {
    journal.push(frame)
  }),
)
await Effect.runPromise(graph.apply({ kind: "merge", keepId: "draft", removeId: "copy" }))
const after = graph.snapshot()
console.log(after.records[0]?.record.tags, journal[0]?.deletes) // ["stone"], ["copy"]
```

示例只保存在内存中。实际 `append` 需按 `namespace` 隔离，同一批的 `upserts` 与 `deletes` 原子写入，一并保留宿主持有的其他元数据，写入失败返回 `StorageError`。每个实例串行写入，回调应能结束，不能等待本实例下次变更。中断不会撤回已经提交的操作。调用前后用 `snapshot()` 读取独立副本。`nodes` 仅提供连接、因果父和强度，授信信息仍需宿主单独配置。既有运行时不会自动更新。

单独删除用 `graph.apply({ kind: "remove", removeId: "copy" })`。它只追加删除标记，重放原始帧可能留下入边。合并会一起提交引用清理，但不会补齐幸存者新增标签的在线倒排。需要按当前记录重建的宿主须明确区分这两种状态。详见 [ADR 0023](../../docs/adr/0023-graph-mutations.md)。

## 在批准的维护图上合并重复记录

`graph.consolidate()` 会向写入器提交真实的合并和删除。先由宿主选择同一授权域、允许合并且已经备份的记录。`graph.apply(change)` 和 `graph.consolidate()` 均默认 `"safe"`。双方必须显式未固定、正文和有效期相同、来源已知且相同、级别、显著性和有序标签一致，并且没有后果标签、别名、边、关系类型或因果引用。不满足时批量跳过，指定两个现存端点时返回 `InputError`。下面仅向内存数组写入，同源同分时保留先输入的记录。

```ts
import { Effect } from "effect"
import { makeMaintenanceGraph, type GraphFrame } from "@aura-memory/service-memory"

const records = ["z", "a"].map((id) => ({
  record: { namespace: "lab", id, content: "North star", pinned: false },
  level: 1,
  strength: 0.5,
  activationCount: 0,
  sourceType: "recorded",
  connections: [],
  connectionTypes: [],
}))
const journal: GraphFrame[] = []
const graph = makeMaintenanceGraph("lab", records, (frame) =>
  Effect.sync(() => {
    journal.push(frame)
  }),
)
const report = await Effect.runPromise(graph.consolidate())
console.log(report.checked, report.merged, report.mergedIds[0]) // 1 1 a
console.log(report.failures.length, journal.length) // 0 1
```

`checked` 计入阈值以上的全部候选，包含随后被保护或跳过的对。候选按签名输入顺序处理，与只读近似对展示顺序分开。每笔成功后更新图。只有存储错误时，单笔失败会带着 `keepId`、`removeId` 和 `reason` 出现在 `failures`，不阻止其他候选。若同时出现中断或内部错误，整轮停止，中断前已经提交的帧仍然有效。再次执行会按当前图重新计算。

仅对隔离副本使用 `graph.consolidate("compat")` 或 `graph.apply(change, "compat")`。前者按原版词集合规则执行，后者按指定方向直接合并。两者都会写入，有[误删风险](../../docs/references/upstream-issues.md#up-001)。两两比较适合有限的离线批次。详见 [ADR 0029](../../docs/adr/0029-fact-preservation.md)。

## 单独估计文本显著性

`SalienceScorer` 是纯计算，不会修改记忆或改变默认检索。`scoreText` 复现旧版快速重要性，`computeSalience` 给出强度、词熵、共鸣和 [0, 10] 的总分。可指定 `{ alpha, beta, gamma }` 三个有限单精度权重。持久记录的 `salience` 范围为 [0, 1]，不能直接写入此总分。

```ts
import { SalienceScorer } from "@aura-memory/service-memory"

const scorer = new SalienceScorer({ alpha: 0.5, beta: 0.3, gamma: 0.2 })
scorer.computeSalience("Hello world").total // 1.25
scorer.computeSalience("Hello world", [0.25, 1]).total // 1
scorer.computeSalience("Hello world", [0, 0.125]).total // 0.75
scorer.isSafetyCritical("keep this secret") // true
```

相似度由宿主提供，须在 [0, 1] 内。省略或空列表沿用原版基线 1。非空列表取单精度乘积的几何平均，有 0 或乘积下溢时为 0。不跳过非法值。`isSafetyCritical` 使用固定的英语和乌克兰语关键词，不能判定文本是否安全。详见 [ADR 0030](../../docs/adr/0030-contextual-salience.md)。

## 预测衰减与检查晋升

宿主从可信记录取得当前强度、激活次数及冲突信息。`inspectMemoryDynamics` 同时返回当前资格、旧版频次衰减和维护用的路由衰减。两种强度各自从当前值计算一步。输入缺失、越界或有额外的可枚举自有字段时抛错。此操作不读写存储。

```ts
import { describeMemoryLevel, inspectMemoryDynamics } from "@aura-memory/service-memory"

const report = inspectMemoryDynamics({
  level: 3,
  pinned: false,
  strength: 0.9,
  activationCount: 20,
  connectionCount: 2,
  tags: ["consequence-refute"],
  salience: 0.2,
  semanticType: "fact",
  conflictMass: 0,
  volatility: 0.2,
})
console.log(describeMemoryLevel(3)?.name, report.routeState) // DOMAIN Refuted
console.log(report.canPromote, report.autoPromotionBlock) // true high_volatility
```

`level.next` 提供下一档编号，自动晋升须另看 `canAutoPromote`。`alive` 只比较当前强度，不能据此删除记录。路由衰减会保留 Refuted 的强度，旧版仍可能衰减。保留标签限可信数据使用。详见 [ADR 0024](../../docs/adr/0024-record-dynamics.md)。

## 预演维护衰减

由宿主提供经过授权、已修正级别的完整同域图，以及每条记录的固定状态、替代时间和标签保护结论。下面假设当前仅保护 `vault` 标签，并已确认所有记录均未固定也没有替代时间。

```ts
import { previewMemoryDecay, type GraphRecord } from "@aura-memory/service-memory"

function preview(graphs: readonly GraphRecord[]) {
  const rows = graphs.map((graph) => ({
    graph,
    pinned: graph.record.pinned ?? true,
    supersededAt: null,
    archiveProtected: graph.record.tags?.includes("vault") ?? false,
  }))
  const first = previewMemoryDecay("lab", rows)
  return previewMemoryDecay("lab", first.records)
}
```

每轮返回处理数 `decayed`、归档数 `archived`、本轮归档名单 `archivedIds` 和保留快照 `records`。第三个参数传 `false` 时仍校验并将强度和边权归一到 `f32`，保留该快照且不衰减。保护事实缺失会报错。结果仅供预演，勿据此直接删除在线记录。冲突刷新、晋升及原子提交需在完整维护流程中处理。见 [ADR 0025](../../docs/adr/0025-maintenance-decay.md)。

## 检查保留策略与回放阈值

```ts
import { GateRegistry, isRetentionActive } from "@aura-memory/service-memory"

const disabled = isRetentionActive() // false
const ageOrCount = isRetentionActive({ maxAgeDays: 30, maxRecords: 1000 }) // true
const rounded = isRetentionActive({ autoDeleteBelowStrength: 2 ** -150 }) // false
const referenceMs = GateRegistry.RECALL_LATENCY_MAX_MS // 2
```

只读取普通选项对象的可枚举自有字段。任一字段大于零即启用，天数使用双精度，强度按单精度比较。计数接受非负安全整数和 64 位无符号 `bigint`。无效计数或拼错的选项会抛错。此查询不会触发删除。冻结的阈值表供回放评估使用。见 [ADR 0028](../../docs/adr/0028-stability-and-retention.md)。

## 从家庭与项目关系构建节点

`makeStructuralGraph` 只读取宿主提供的同域记录。每个元素包含 `record`，可另带 `familyRelation`、`projectId`。先检查返回的 `relations`、`family` 和 `persons`，再决定是否装配 `nodes`。

```ts
import { Layer } from "effect"
import {
  createMemory,
  InMemoryStorage,
  makeMultiSignalAlgorithm,
  makeStructuralGraph,
} from "@aura-memory/service-memory"

const namespace = "lab"
const items = [
  { record: { namespace, id: "p", content: "x", tags: ["user-profile", "route"] } },
  { record: { namespace, id: "b", content: "x" }, familyRelation: "family.sister", projectId: "q" },
  { record: { namespace, id: "t", content: "x", tags: ["research-project"] }, projectId: "q" },
]
const { nodes } = makeStructuralGraph(namespace, items)
const algorithm = makeMultiSignalAlgorithm({ nodes, expandConnections: true })
const memory = createMemory(Layer.merge(InMemoryStorage, algorithm))
try {
  for (const { record } of items) await memory.remember(record)
  const hits = await memory.recall({ namespace, query: "route", at: 0, limit: 3 })
  console.log(hits.map((hit) => hit.record.id)) // ["p", "b", "t"]
} finally {
  await memory.close()
}
```

家庭边从 `user-profile` 出发。没有 `family.` 前缀的有效提示时会按上游英文短语表匹配，`my song` 也会命中儿子。项目边从带 `projectId` 的 `research-project` 出发，同一对记录的项目关系会覆盖家庭关系。重复 ID、多个资料锚点、同一项目多个锚点或混合命名空间均会被拒绝。

检查结果与输入分离，提供只读类型，运行时没有深度冻结。人物与家庭摘要包含原始正文，宿主必须先筛选已授权记录、核对 ID，避免直接信任外部标签。普通 `remember` 不接受关系元数据。关系只随本次装配生效，变更后重新生成。详见 [ADR 0019](../../docs/adr/0019-structural-relations.md)。

## 按可信渠道写入

由宿主在装配时指定 `write`。例如语音入口可绑定 `voice`，下例同时演示自定义来源权重和稳定标签优先级。

```ts
import { Effect, Layer, Option } from "effect"
import {
  DefaultNoopLlmLayer,
  makeTemporalMemory,
  memoryWriteStamp,
  remember,
} from "@aura-memory/service-memory"

const layer = makeTemporalMemory({
  write: { channel: "voice", sourceTrust: new Map([["user-voice", 0.125]]) },
}).pipe(Layer.provide(DefaultNoopLlmLayer))

const stamp = await Effect.runPromise(
  Effect.gen(function* () {
    yield* remember({ namespace: "lab", id: "p", content: "quartz", tags: ["cache", "contact"] })
    return Option.getOrThrow(yield* memoryWriteStamp("lab", "p"))
  }).pipe(Effect.provide(layer)),
)
console.log(stamp.source, stamp.trustScoreText, stamp.volatility) // user-voice 0.12 stable
```

- 省略 `write` 时沿用原有配置，`memoryWriteStamp` 返回 `None`。`write: {}` 启用无渠道写入，类型默认为 `recorded`。显式传 `channel: "agent"` 则默认为 `inferred`。
- `sourceTrust` 的键使用解析后的来源，按键覆盖默认值。`stableTags` 和 `volatileTags` 分别整组替换默认集合。只认原样标签，稳定优先。
- 可信节点仍能指定 `sourceType` 与事件 `timestamp`。开启 `write` 后，节点不再允许覆盖 `channel`、`source`、`trustScore` 或 `createdAt`。`remember` 不接受这些字段。门禁和配置均由宿主掌握，`verified` 只是上游按来源前缀推导的标记，不具备认证能力。详见 [ADR 0018](../../docs/adr/0018-trusted-write-provenance.md)。

## 按证据来源重排

`recallProvenanceRanked` 以当前时间取准入后的前 K 条，激活其中前十条，再按证据类型调整分数。同分保留原次序。示例中的草稿更接近查询原文，记录报告经调整后排在首位。

```ts
import { Effect, Layer } from "effect"
import {
  DefaultNoopLlmLayer,
  makeTemporalMemory,
  recallProvenanceRanked,
  remember,
} from "@aura-memory/service-memory"

const namespace = "lab"
const layer = makeTemporalMemory({
  nodes: [{ namespace, id: "draft", provenance: { sourceType: "generated" } }],
  expandConnections: false,
  minStrength: 0,
  trust: { recencyBoostMax: 0 },
}).pipe(Layer.provide(DefaultNoopLlmLayer))

const results = await Effect.runPromise(
  Effect.gen(function* () {
    yield* remember({ namespace, id: "report", content: "quartz" })
    yield* remember({ namespace, id: "draft", content: "quartz cedar" })
    return yield* recallProvenanceRanked({ namespace, query: "quartz cedar", limit: 2 })
  }).pipe(Effect.provide(layer)),
)
console.log(
  results.map(({ record, kind, baseScore, score }) => [record.id, kind, baseScore, score]),
)
```

只传 `namespace`、`query` 和 `limit`，不要传 `at`。宿主可在 `nodes` 的 `provenance.cuProvenance` 提供以换行分隔的可信证据，禁止直接透传外部输入。证据只绑定命名空间和 ID。宿主须分配或校验 ID，并在开放外部写入前用可信记录占用已配置证据的 ID，否则抢先写入的正文会继承这些证据。

相同请求会再次激活。已有 `Hit[]` 可用 `makeProvenanceRanker(nodes)(hits)` 只读重排，不会扩大候选页或激活记录。`new SourceCredibility().getScore(url)` 仅做本地启发式评分，不参与上述查询，也不能用于安全检查。详见 [ADR 0017](../../docs/adr/0017-provenance-credibility.md)。

## 替换存储

`createMemory(Layer.merge(storage, Bm25Algorithm))` 可接收自定义 `Storage` Layer。`save` 必填，须原样保存可选标签以及 `pinned` 的缺失、显式假和真。写入与返回应使用同一次解码的快照。不支持这些字段的适配器应在写入含相应字段的记录前返回 `StorageError`。`read` 与 `save` 返回的记录由适配器保证有效，来自外部的数据应先用 `decodeRecord` 校验，校验失败映射为 `StorageError`。另提供以下至少一个方法。所有方法都必须返回 Effect。适配器负责用 `Effect.try` 或 `Effect.tryPromise` 把驱动异常映射为 `StorageError`。

| 能力              | 约定                                                                                                                                                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `read(namespace)` | 旧适配器继续可用。未提供 `search` 时才读取记录，由已选算法筛选、排名。有效且有词的重复 ID 会触发 `AlgorithmError`。                                                                                                      |
| `search(query)`   | 接收完整 `RecallQuery`，返回 `Effect.Effect<readonly Hit[], StorageError>`，可省略 `read`。过滤命名空间和有效期后再取前 K，分数有限且从高到低，同分由适配器稳定排序。空命中返回 `Effect.succeed([])`，存储错误原样传递。 |

两者都有时调用 `search`。原来直接访问服务对象的代码要先判断 `read` 是否存在。服务校验返回页的形状、可见性、唯一 ID、分数方向和条数，异常页整页报 `StorageError`。上层不重新排序。检索完整性和匹配语义由适配器负责。`contextCapsule` 复用该查询并按原顺序打包。见[替身测试](tests/retrieval.test.ts)和[原有错误路径](tests/services.test.ts)。本包没有持久化实现。

## 验证

从根目录验证。`pnpm run verify` 已包括下面的生成校验、测试、产物消费与浏览器打包。修改[规格](spec/memory.lisp)后先运行 `pnpm --dir packages/service-memory run generate`。

```sh
pnpm run build:packages
pnpm --dir packages/service-memory run check:generated
pnpm exec tsc --project packages/service-memory --noEmit
pnpm exec vp test run packages/service-memory/tests
pnpm run test:packages
```

如需在浏览器实跑，在构建后从仓库根目录执行下列 Bash 命令。临时消费者只复制清单和 `dist`，链接声明的运行时依赖。打开预览地址，在浏览器控制台对比 `node "$work/demo.mjs"` 的输出。常规 CI 只做浏览器打包。

```bash
work=$(mktemp -d)
for name in shared service-memory; do
  pkg=packages/$name
  dest="$work/node_modules/@aura-memory/$name"
  mkdir -p "$dest/node_modules"
  cp -R "$pkg/dist" "$pkg/package.json" "$dest/"
done
for dep in effect minisearch; do
  ln -s "$PWD/$pkg/node_modules/$dep" "$dest/node_modules/$dep"
done
cp "$pkg/demo.mjs" "$work/"
echo '<!doctype html><meta charset="utf-8"><script type="module">await import("./demo.mjs")</script>' > "$work/index.html"
node "$work/demo.mjs"
pnpm exec vp build "$work" --target es2023 --base ./ --outDir "$work/dist"
pnpm exec vp preview "$work" --outDir "$work/dist"
```

要在浏览器复测三路最终 ID 和每条原始分数，可在上面的临时目录另建入口。先结束上次预览进程，保留 `work` 变量。以下脚本在 Node 和浏览器控制台均应输出 `27`。逐路中间值由[内部测试](tests/multisignal.test.ts)验证。

```bash
cp fixtures/evaluation/lexical-quality.json "$work/corpus.json"
cp fixtures/golden/phase-2/multisignal.json "$work/golden.json"
cat > "$work/check.mjs" <<'JS'
import { createMemory, MultiSignalMemory } from "@aura-memory/service-memory"
import corpus from "./corpus.json" with { type: "json" }
import golden from "./golden.json" with { type: "json" }
const { namespace, limit, pool } = golden
let checked = 0
for (const [rows, cases, k] of [
  [corpus.documents, golden.cases, limit],
  [golden.edgeDocuments, golden.edgeCases, limit],
  [pool.documents, [pool.forward], pool.limit],
  [pool.documents.toReversed(), [pool.reverse], pool.limit],
]) {
  const memory = createMemory(MultiSignalMemory)
  try {
    for (const { id, content } of rows) await memory.remember({ namespace, id, content })
    for (const { input, expected } of cases) {
      const hits = await memory.recall({ namespace, query: input.query, at: 100, limit: k })
      const actual = hits.map(({ record, score }) => [record.id, score])
      const rust = expected.fused.map(({ id, score }) => [id, score])
      if (JSON.stringify(actual) !== JSON.stringify(rust)) throw Error(input.id)
      checked++
    }
  } finally {
    await memory.close()
  }
}
console.log(checked)
JS
node "$work/check.mjs"
echo '<!doctype html><meta charset="utf-8"><script type="module" src="./check.mjs"></script>' > "$work/index.html"
pnpm exec vp build "$work" --target es2023 --base ./ --outDir "$work/dist"
pnpm exec vp preview "$work" --outDir "$work/dist"
```

复测体积时恢复第一个示例的 `index.html`，保持同一份 `demo.mjs` 输入。显式客户端只需导入 `MiniSearchMemory` 或 `MultiSignalMemory` 并传给 `createMemory`。直接装配 Effect 时，将 `effect` 链接到临时项目的 `node_modules`，像上面的 `Effect.gen` 示例一样用 `yield*` 运行同样的两次写入、召回和胶囊请求，在最外层提供 `MemoryLive` 或 `MiniSearchMemory`。在 `vp build` 后加 `--sourcemap hidden` 可检查实际保留的模块。

可用上一步的临时目录单独核验 TS 7 的声明边界。下列第一条编译命令按仓库基线通过，第二条复现 Effect 声明缺少宿主类型，第三条提供 DOM 声明后通过。

```bash
echo 'import { createMemory } from "@aura-memory/service-memory"; const memory = createMemory(); await memory.close()' > "$work/consumer.mts"
echo '{"compilerOptions":{"strict":true,"target":"ES2023","module":"NodeNext","lib":["ES2023"],"types":[],"noEmit":true,"exactOptionalPropertyTypes":true,"noUncheckedIndexedAccess":true,"verbatimModuleSyntax":true,"skipLibCheck":true},"include":["consumer.mts"]}' > "$work/tsconfig.json"
pnpm exec tsc --project "$work"
pnpm exec tsc --project "$work" --skipLibCheck false
pnpm exec tsc --project "$work" --skipLibCheck false --lib ES2023,DOM
```

首轮两条记录排序反转的例子见 [ADR 0007](../../docs/adr/0007-memory-slice-runtime.md)。当前选型及复查条件见 [ADR 0008](../../docs/adr/0008-lexical-default-and-storage-search.md)。上游期望的生成方法见 [Rust 样本说明](../../scripts/fixtures/README.md)。

## 显式判别陈述

`classifyClaim` 只分析传入的陈述。`RuleClaimClassifierLayer` 与 `DefaultNoopLlmLayer` 是同一离线层，用英语和乌克兰语词组判断。不会在写入或召回时自动分类。

```ts
import { Effect, Option } from "effect"
import {
  classifyClaim,
  RuleClaimClassifierLayer,
  makeClaimClassifierLayer,
} from "@aura-memory/service-memory"

const claim = classifyClaim("I heard my name is Iris.")
const local = await Effect.runPromise(claim.pipe(Effect.provide(RuleClaimClassifierLayer)))
// local.certainty 为 hearsay，local.identityPhrase 为 true。

const model = makeClaimClassifierLayer((text) =>
  Effect.succeed(text.startsWith("据说") ? Option.some("hearsay") : Option.none()),
)
const result = await Effect.runPromise(classifyClaim("据说今天有雨").pipe(Effect.provide(model)))
```

`Some` 必须是 `asserted`、`hedged`、`speculative` 或 `hearsay`。可用 `parseClaimCertainty` 解析名称，未知名称返回 `undefined`。`None` 表示交给离线规则，调用失败返回 `ClassificationError`。工厂第二个参数可传已有 `{ embed }`，保留向量钩子。`confidenceFactor` 是单精度系数，`identityPhrase` 仅表示命中了短语。翻译请求也可能命中，不能据此修改身份或信任，见 [ADR 0031](../../docs/adr/0031-explicit-claim-classification.md)。

## 只读核对生成陈述

```ts
import { compareExperienceClaim, inspectGeneratedClaim } from "@aura-memory/service-memory"

const reference = { namespace: "lab", content: "The scheduled train leaves the station at 09:30" }
const overlap = compareExperienceClaim(
  "lab",
  "The scheduled train leaves the station at 09:45",
  reference,
)
const checks = inspectGeneratedClaim({
  certainty: "asserted",
  level: 4,
  confidence: 0.9,
  contradictsRecordedBelief: true,
})
```

此处 `overlap.band` 为 `high`。发车时间变了，调用方单独提供矛盾判断，`checks.passesContradictionGuard` 为假。数值预览将层级限制到 3，置信度限制到 `Math.fround(0.7)`。未传置信度时，使用对应陈述的基准。`describeExperienceSource` 返回来源基准和标签，`ExperienceThresholds` 给出原始常量。

只传已授权、当下可见的参照。域不一致会在读取参照正文前拒绝。两项计算都不写入记忆，也不批准自动确认。见 [ADR 0032](../../docs/adr/0032-experience-confidence-and-overlap.md)。

## 按证据时间评估单个假设

`scoreHypothesis` 只读一组由调用方授权和归类的证据。时间均为 Unix 秒。`at` 固定观察时点，每条证据必须已创建、同域、ID 唯一且当时有效。只传示例中的字段，可选 `validFrom`、`validUntil` 和 `lastActivated`。

```ts
import { scoreHypothesis } from "@aura-memory/service-memory"

const rule = scoreHypothesis({
  namespace: "lab",
  beliefId: "policy",
  at: 28 * 86400,
  evidence: [
    {
      id: "rule",
      namespace: "lab",
      createdAt: 0,
      lastActivated: 28 * 86400,
      confidence: 0.8,
      supportMass: 3,
      conflictMass: 0,
    },
  ],
})
```

这里刚召回的规则仍有 28 天证据年龄，`rule.recency` 为 `0.1353352814912796`。`validFrom` 出现时取代创建时间，含 0。空组、重复 ID、信念或记录 ID 含 NUL、越界时点等会同步抛错。假设 ID 需要和域一起使用。本函数不写回、不推断分组、不选胜者。详见 [ADR 0033](../../docs/adr/0033-hypothesis-scoring.md)。

## 在一个信念内裁决显式矛盾

`resolveBelief` 接受上节相同的证据快照，允许空组。传入已确认的矛盾端点对和明确标为反方的记录 ID。未知端点、自环、重复反方 ID 或越界证据会同步抛错。成对的反向边会被合并。没有旧赢家时显式传 `previous: null`。

```ts
import { resolveBelief } from "@aura-memory/service-memory"

const shared = { namespace: "lab", createdAt: 0, supportMass: 0, conflictMass: 0 }
const result = resolveBelief({
  group: {
    namespace: "lab",
    beliefId: "departure",
    at: 0,
    evidence: [
      { ...shared, id: "nine", confidence: 0.8 },
      { ...shared, id: "ten", confidence: 0.79 },
    ],
  },
  contradictions: [{ left: "nine", right: "ten" }],
  opposingIds: [],
  previous: null,
})
```

上例分数接近，返回 `state: "unresolved"` 和 `winnerId: null`。分数和置信度仍记录第一名，不能用它们判断是否胜出。`winnerId` 指向 `hypotheses` 中的假设，原记录在其 `prototypeRecordIds`。只有同域、同信念的上一次胜者才可作为 `previous` 传入，包含 `namespace`、`beliefId`、`winnerId` 和 `stability`。调用方负责确保来源、时序与身份真实。状态只描述候选间的共识，不证实事实。见 [ADR 0034](../../docs/adr/0034-belief-resolution.md)。

## 检查信念波动率与矛盾簇

在同一个观察时点，传入已授权的信念摘要和它们引用的记录标签。`inspectBeliefs` 不读取存储，也不修改证据。上节的 `result` 可这样使用。

```ts
import { inspectBeliefs } from "@aura-memory/service-memory"

const { namespace, beliefId, state, stability, conflictMass } = result
const view = inspectBeliefs({
  namespace,
  beliefs: [
    {
      namespace,
      beliefId,
      state,
      stability,
      conflictMass,
      key: "lab:departure:fact",
      volatility: 0.2,
      recordIds: result.hypotheses.flatMap((h) => h.prototypeRecordIds),
    },
  ],
  records: ["nine", "ten"].map((id) => ({ namespace, id, tags: ["departure"] })),
  limit: 10,
})
```

`key` 是调用方给出的域内唯一键，`volatility` 由调用方提供，示例处于高波动阈值。`view.summary` 汇总所有信念，发车时间争议在 `view.clusters` 中出现一次。候选还包括稳定性不高于 1、高波动或有冲突量的信念。簇是待核查的集合，可能只有一个成员。没有重复标签时 `sharedTags` 返回最多三个代表标签。

每个记录 ID 必须有唯一的同域标签条目。域、信念、记录 ID 需非空且无 NUL，标签需为非空白文本。无效快照同步抛错。列表默认 20、最多 100 个簇，`limit: 0` 只读汇总。`summary.contradictionClusterCount` 始终反映全部候选分量。见 [ADR 0035](../../docs/adr/0035-belief-inspection.md)。

## 预览外部结果对一个信念的影响

由调用方核实目标和证据来源。`previewConsequence` 与 `previewRefutationClear` 只返回新快照。它们不读取记录，不写入存储，也不会从内部共识推导实际真伪。

```ts
import { previewConsequence, previewRefutationClear } from "@aura-memory/service-memory"

const target = { namespace: "lab", beliefId: "orchard" }
const observed = previewConsequence(
  { ...target, worldVerdict: "EvidenceDebt" },
  { ...target, consequence: "failed", trust: -1 },
)
const reopened = previewRefutationClear(observed.next, {
  ...target,
  reason: "原观测设备故障，须复测",
})
```

`observed.next.worldVerdict` 为 `Refuted`，普通支持不能解除证伪。显式撤销后 `reopened.next.worldVerdict` 为 `EvidenceDebt`。`needsVerification` 仅表示待验证，不能把 `false` 当作已确认。结果和目标的域或信念 ID 不同、已知方向与信任值相反时同步抛错。详见 [ADR 0036](../../docs/adr/0036-scoped-world-verdict.md)。

## 从有效信念发现概念

`discoverConcepts` 接收同一授权域、同一业务时点的记录与信念投影。`recordIds` 和 `supportMass` 只取当前胜出假设的 `prototypeRecordIds` 和 `supportMass`。请勿传入合计所有假设的 `BeliefResolution.supportMass`。信念 `tags` 对应标准键中的主标签，不得为空或包含冒号、逗号。记录自身的 `tags` 用于比较主题。`semanticType` 可带 `#数字` 子簇后缀。由调用方提供真实的共识指标和外部判定。

```ts
import { discoverConcepts, type ConceptBelief } from "@aura-memory/service-memory"

const records = ["north", "south"].map((id) => ({
  namespace: "lab",
  id,
  content: "The " + id + " orchard gate opens every Monday",
  tags: ["orchard", id],
}))
const beliefs = records.map((row): ConceptBelief => ({
  namespace: row.namespace,
  beliefId: "gate-" + row.id,
  tags: row.tags,
  semanticType: "fact",
  state: "singleton",
  worldVerdict: "EvidenceDebt",
  stability: 3,
  confidence: 0.9,
  supportMass: 2,
  recordIds: [row.id],
}))
const discovery = discoverConcepts({ namespace: "lab", at: 100, records, beliefs })
```

`discovery.candidates[0]?.unverifiedBeliefIds` 保留两个尚未核实的来源。将任一信念改为 `Refuted`，就只剩一个可用种子，无法组成概念。结果包含供检查的 `rejected` 项，`stable` 只说明抽象分达到阈值。每个语义分区至多保留 80 个种子，`seedsCapped` 表示剔除数。证据不完整、任一记录跨域或不在有效期、两个簇生成相同 ID 时同步抛错。只读计算，不更新记忆或召回。见 [ADR 0037](../../docs/adr/0037-scoped-concept-discovery.md)。

## 检查一条记录关联的概念

沿用上面的 `discovery`，把最新且已获授权的候选交给只读展示函数。

```ts
import { surfaceConcepts } from "@aura-memory/service-memory"

const related = surfaceConcepts(discovery.candidates, {
  mode: "inspect",
  namespace: "lab",
  recordId: "north",
})
```

默认关闭，`inspect` 和 `limited` 在此均只做检查。先匹配域和记录再取最多 3 条，保留 `unverifiedBeliefIds`。省略记录 ID 时单域最多 5 条，显式 `namespace: null` 则从已授权的所有域取最多 10 条，可用 `limit` 缩小上限。来源、词项和标签须用普通连续数组，元素不能是访问器。证据、时点或权限变化后须重新生成候选。详见 [ADR 0038](../../docs/adr/0038-scoped-concept-surface.md)。

## 解析相对日期

`resolveTemporal` 使用一次 Effect Clock 采样，默认以 UTC 为业务日。下例指定 UTC+8。宿主负责给出业务时点对应的偏移，包括夏令时变化。

```ts
import { Effect } from "effect"
import { resolveTemporal, temporalRecencyWeight } from "@aura-memory/service-memory"

const query = await Effect.runPromise(resolveTemporal("yesterday morning and next week", 480))
const weight = query.date === null ? null : temporalRecencyWeight(query.date, query.today, 7)
```

`resolved` 是解析后的英文查询，`date` 来自其中首个形如日期的片段，`dates` 展开首个滚动区间。示例中首日是昨天，区间为明天起的 7 天，权重以今天为基准计算。时间解析失败返回 `InputError`，权重函数要求有效 `YYYY-MM-DD` 和有限正半衰期，传错时同步抛出 `RangeError`。不改变默认召回。见 [ADR 0039](../../docs/adr/0039-semantic-calendar.md)。

## 按词扩展同义词

`SemanticSynonyms` 默认加载 93 个英文组。传入 `[]` 创建空词典，或提供独立的自定义组。每个实例可以追加组和双向词对。第二个参数限制每个原词的不同邻居数。

```ts
import { SemanticSynonyms } from "@aura-memory/service-memory"

const vocabulary = new SemanticSynonyms()
vocabulary.addPair("car", "AUTO")
vocabulary.addPair("car", "coach")
const text = vocabulary.expandText("Car", 4) // Car auto automobile vehicle coach
```

`words()` 按 UTF-8 顺序返回词头，`getSynonyms(word)` 保留直接邻居的登记顺序。`areSynonyms(a, b)` 也接受小写后相同的词。文本按空白拆分，保留标点和原词重复，不自动改写已有召回。具体取舍见 [ADR 0040](../../docs/adr/0040-semantic-synonyms.md)。

## 查询语义上下位关系

`ConceptHierarchy` 使用内置概念链。传入 `[]` 从空图开始，也可传入自定义的子到父链。

```ts
import { ConceptHierarchy } from "@aura-memory/service-memory"

const hierarchy = new ConceptHierarchy()
hierarchy.addChain(["courier", "driver", "person"])
const matches = hierarchy.isA("car", "object", 3) // true
const related = hierarchy.getDescendants("object", 3) // 包含 car
const expanded = hierarchy.expandUpward("courier", 2) // courier driver person
```

直接父子用 `getParents` 和 `getChildren`，多跳用 `getAncestors` 和 `getDescendants`。上行和下行均需显式深度，零跳保留原词。按首次发现顺序去重，有更短路径时补齐界内遗漏。该词表与信念聚类独立。见 [ADR 0041](../../docs/adr/0041-bounded-concept-hierarchy.md)。

## 显式组合查询扩展

`SemanticEnhancer` 对每次查询先解析日期，再分别查找同义词和上位词。可以只用解析结果，也可以把新增项交给自己的检索策略。

```ts
import { Effect } from "effect"
import { SemanticEnhancer } from "@aura-memory/service-memory"

const enhancer = new SemanticEnhancer({ resolveTemporal: false, maxConceptDepth: 1 })
enhancer.synonyms.addPair("courier", "messenger")
enhancer.concepts.addRelation("courier", "person")
const query = Effect.runSync(enhancer.expandQuery("courier"))
// query.resolved 为 "courier"
// query.additions 为 ["messenger", "person"]
// query.text 为 "courier messenger person"
```

`expandSynonyms`、`useConcepts` 和 `resolveTemporal` 默认开启。每个原词最多取 5 个同义词，向上最多 3 跳，分别由 `maxSynonymsPerWord` 和 `maxConceptDepth` 控制，零表示无增量。只接受普通对象和无原型字典，构造时校验并冻结配置。每次执行 Effect 时读取该实例当前词表，时间解析使用一次注入时钟，第二个参数指定 UTC 偏移分钟，默认 0。非法文本、时间或偏移产生 `InputError`。

`resolved` 原样保留日期处理后的文本。`text` 去除首尾 Unicode 空白，保留中间空白和手写重复，再按同义词、上位词顺序追加新项。默认召回和存储都不使用此辅助函数。实测有的查询首位改善，有的退化，见 [ADR 0042](../../docs/adr/0042-semantic-query.md)。

## 比较邻域足迹

在应用已授权的同一个图内，`nodeIdFor` 将记录 ID 的完整 UTF-8 字节映射为无符号 64 位 `bigint`。不折叠大小写，不去空白，不引入命名空间。各域应使用独立的节点集合。传输层如需 JSON，可用带 `0x` 前缀的 16 位十六进制字符串表示，勿转成 JS `number`。

```ts
import {
  NeighborMassFootprint,
  neighborMassRoleSimilarity,
  nodeIdFor,
} from "@aura-memory/service-memory"

const first = [nodeIdFor("left"), nodeIdFor("shared")]
const second = [nodeIdFor("shared"), nodeIdFor("right")]
const estimate = neighborMassRoleSimilarity(first, second)
const footprint = new NeighborMassFootprint(first)
const words = footprint.words // 8 个 bigint 的独立副本
const sharedBits = footprint.intersectionCount(new NeighborMassFootprint(second))
```

`popcount()`、`intersectionCount` 和 `unionCount` 返回亮位数，`overlap` 返回这些位的交并比，空并集返回 0。只接受普通数组中的无符号 64 位 `bigint`。重复 ID 不会增加权重。不同的邻居集合可能点亮相同位置，甚至得到 1 分。判断是否有共同邻居须比较原始 ID。详见 [UP-037](../../docs/references/upstream-issues.md#up-037) 和 [ADR 0043](../../docs/adr/0043-neighbor-mass.md)。

## 维护独立的内存拓扑图

`Topology` 只存 u64 节点和 f32 权重。每个实例只用于一个授权域。使用者明确选择节点，图不读取记忆，也不参与 `safe` 判定。

```ts
import { Topology, nodeIdFor } from "@aura-memory/service-memory"

const topology = new Topology()
const left = nodeIdFor("a")
const right = nodeIdFor("b")
const shared = nodeIdFor("shared")
topology.connectBidirectional(left, shared, 0.25)
topology.connectBidirectional(right, shared, 0.5)
const exact = topology.tanimotoNeighbors(left, right) // 1
const weighted = topology.weightedNeighborOverlap(left, right) // 0.5
topology.reinforceEdge(left, shared, 0.25)
const removed = topology.weakenEdge(right, shared, 0.5, 0.1) // 2 条有向边
```

重复连接不覆盖权重。`reinforceEdge` 对缺边建立连接，权重上限为 1。`weakenEdge` 减去指定值，`decayEdges` 乘以保留比例，均只剪掉严格低于阈值的边。`nodeCount` 为非空源节点数，`edgeCount` 和剪枝数均计两个方向。`edgeWeight` 对缺边返回 `undefined`，零权重仍有连接。`sourceIds`、`neighborSet` 升序，`neighborEdges` 保留登记顺序。

`removeNode` 清理关联边。`mergeNodes(keep, remove)` 只在调用方确认后重接这两个图节点，去掉二者之间的边，冲突时保留更大权重。没有剩余边的节点会消失。操作不改变对应记录。图只保存在内存中，进程重启会丢失。见 [ADR 0044](../../docs/adr/0044-ordered-topology.md)。

## 结果信号

`parseOutcome` 将元数据键 `outcomeMetadataKey`（`"outcome"`）的值解析为 `"positive"`、`"negative"` 或 `undefined`。将可信内部记录的标签、语义类型和可选元数据值投影给 `recordOutcomeSignals`，批量用 `countOutcomeSignals`。例如 `{ tags: ["consequence-support"], semanticType: "contradiction", metadataOutcome: "negative" }` 得到 `{ positive: 1, negative: 3 }`。同一个标签出现两次就计两次，调用方应另行核对独立证据数量。正文不参与判断，`remember` 保留写入限制。见 [ADR 0045](../../docs/adr/0045-outcome-signals.md)。

## 因果证据

`assessCausalEvidence(input, mode)` 评估单个同域模式的统计快照。由调用方核对证据来源和去重，仅传归一化提升度与强度。默认 `StrictRepeatedWindows` 要求两条显式边或两个时间桶。`TemporalClusterRecovery` 和 `ExplicitTrusted` 必须显式选择，任何模式都至少要两条支持边才能晋级。

`state` 是评分状态，`kind` 可能为空。例如稳定但正负持平的高提升度模式不会得到 `causes`。竞争占比超过 0.5 时拒绝，满足数量和重复条件的只保留 `precedes` 弱提示。标签不证明干预有效，核心不会据此执行动作。参数和原版差异见 [ADR 0046](../../docs/adr/0046-causal-evidence.md)。

## 单个因果模式评分

`scoreCausalPattern(input, mode)` 需要同域内完整可见的 `records` 和已归入同一个模式的 `edges`。每条边给出 `causeId`、`effectId`、`explicit`。`competingSupport` 和 `competingOutcomes` 分别是同一原因指向其他结果的显式边数与结果种类数。来源和分组由调用方核实。时间为 Unix 秒，效果记录可带 `metadataOutcome`。

结果包含 `temporalConsistency`、`outcomeStability`、`evidence` 和 `assessment`。只给支持边的端点记录会改变域内基准率。评分按真实边计时、按唯一效果 ID 计票，不写入数据。边界与复现见 [ADR 0047](../../docs/adr/0047-causal-score.md)。

## 同域因果边

`extractCausalEdges({ namespace, records, links }, topology?)` 在一次已授权快照中抽边。`links` 的每行包括 `namespace`、`recordId`、可选 `causedById`、`connections` 和 `connectionTypes`，没有关系可传空列表。学习权重需显式传 `{ namespace, graph }`，其中 `graph` 为同域 `Topology`。

直接父记录优先。每个原因最多检查最近 16 个后继，两类边合计不超过 5,000。`omittedTemporalEdges` 记录因总额舍弃的时间边，`ambiguousPairs` 记录无法定向的同刻类型关系。显式边单独超额会拒绝整批。`edges` 中的 `support` 可供同一模式的评分使用，不能把不同模式的边一起计分。见 [ADR 0048](../../docs/adr/0048-causal-window.md)。

## 同域因果发现

`discoverCausalPatterns(window, beliefs = [], mode = "StrictRepeatedWindows", topology?)` 读取同域的 `CausalWindow` 和 `resolveBelief` 的结果。调用方须提供授权快照与当时有效的分组，不能将不同阶段的成员混入同一轮。仅胜出假设共用信念端点。未归组、未决或落败的记录保留独立身份。

`patterns` 包含被拒绝的模式，每项都有来源、`score.evidence` 和 `score.assessment`。`stable` 是稳定数，`extraction` 保留原始抽边与超额信息。模式键用于区分身份，不应通过拆分字符串解析端点。每次调用按当前快照重算，可显式提供给策略与召回层。详见 [ADR 0049](../../docs/adr/0049-causal-discovery.md)。

## 人工撤销和来源删除

需要跨轮保留撤销时，为单个授权上下文创建 `new CausalHistory(namespace)`，重复调用 `history.discover(window, beliefs, mode, topology)`。用返回的模式作为目标调用 `history.invalidate(pattern, at, reason)` 或 `history.retract(pattern, at)`。`at` 是 Unix 秒。`history.active()` 列出未人工失效的引用，其中可能有被证据门槛拒绝的模式。`history.invalidations()` 返回含来源和原因的失效项。

撤销后重新发现以取得最新报告。明确删除记录时调用 `history.removeRecordProvenance({ namespace, recordId, beliefIds })`，并在后续输入中移除记录和受影响的信念。无边重算不会清除撤销。已替换的历史来源被删除时，仅移除相关旧引用。返回值只包含完全清理的模式 ID。丢弃内存对象会丢失这些标记，无历史的纯计算函数也不会读取它们。见 [ADR 0050](../../docs/adr/0050-causal-history.md)。

## 单个模式的策略证据

`assessPolicyEvidence(input, mode = "StrictRepeatedWindows")` 只接受已核实的模式统计。需提供 `causal`、`temporalConsistency`、`outcomeStability`、`causeConfidence`、`effectConfidence`、`recordConfidence` 与 `evidenceSourceFloor`。两侧信念置信度用 `null` 表示缺失，0 是实际值。`recordConfidence` 是来源记录去重后的均值，`evidenceSourceFloor` 是其中最低的有效来源等级。

没有生成资格时返回 `null`。有评分的结果仍可能是 `Rejected`，或因来源受限而只能 `VerifyFirst`。本函数不核实授权、记录是否存在或失效标记，不会直接发出建议。见 [ADR 0051](../../docs/adr/0051-policy-evidence.md)。

## 从当前发现生成只读策略提示

使用同一个 `CausalHistory` 和同一授权快照。每条记录的 `PolicyOrigin` 必须有 `namespace`、`id`、`sourceType` 和 `confidence`，还可提供 `claimCertainty` 与 `relayedByModel`。`input.beliefs` 由同一 `at` 的 `resolveBelief` 得到。没有相关概念时传 `concepts: []`。

```ts
import { CausalHistory, type PolicyInput } from "@aura-memory/service-memory"

function inspectHints(history: CausalHistory, input: PolicyInput) {
  history.discover(input.window, input.beliefs)
  return history.policyHints(input)
}
```

有当前世界判定时，把同一份 `WinnerVerdict[]` 交给 `round.discoverConcepts(verdicts)` 和 `PolicyInput.verdicts`。每个赢家一项。省略时服务只能检查记录自身的反驳标记。已证伪的原因或结果不会产生正向建议及加分，风险提示、负向反馈和原始因果仍保留。详见 [ADR 0069](../../docs/adr/0069-policy-verdicts.md)。

使用历史实例上的人工撤销记录。内容、标签或连边有任何变化都先重新发现。仅凭相同记录 ID 无法识别这些变化。概念来自同次可信 `discoverConcepts`，调用方须保证世界判定、内聚度和簇签名真实。授权、数据完整性、时间和可见性由宿主负责。提示含原文、实际原因、参与打分的支持来源、最低信任度及关联的因果、信念、稳定概念 ID。`Suppressed` 与 `Rejected` 也出现在审计结果中。请勿把整个列表直接交给用户或模型。见 [ADR 0052](../../docs/adr/0052-policy-hints.md)。

## 只展示通过筛选的策略

在同一授权窗口发现后调用 `history.surfacePolicyHints(input, limit, topology)`。`input` 与上节相同。可省略 `limit` 和 `topology`。默认最多 10 条，每个主题域最多 3 条，`limit` 只能是非负安全整数。默认排序先看策略分、置信度与风险分，再看状态和完整键。

返回值仅含稳定或达到双阈值的候选提示。展示使用 `prefer`、`recommend`、`verify`、`avoid` 和 `warn` 五种短名。低可信证据带 `untrustedEvidence` 标记。请直接读取 `domain` 和 `actionKind`，长域名在 `recommendation` 中可能省略中段。所有字段都应作为数据处理，不自动执行建议。人工撤销后重新获取列表，先前返回的结果不会自行更新。见 [ADR 0053](../../docs/adr/0053-policy-surface.md)。

### 撤回单条建议

展示行缺少完整键和时间。确认用户看到的是当前授权快照后，在同一个 `CausalHistory` 实例中用审计报告定位目标。如果发现时传入了 `topology`，请同时将它作为 `policyHints` 的第二个参数和 `retractPolicyHint` 的第四个参数。

```ts
const target = history.policyHints(input).hints.find((hint) => hint.id === selectedId)
const removed = target ? history.retractPolicyHint(input, target, "outdated") : false
```

重复或时间不符的引用返回 `false`，跨域或证据不完整会抛错。撤回后重新获取报告与展示列表。

若多个纠正必须同时生效，把普通数据对象组成的 `[{ target, reason }]` 数组交给 `history.retractPolicyHints(input, requests, topology)`。该方法只重建一次审计。整批成功才返回 `true` 并写入纠正，返回 `false` 或抛错时保留此前全部状态。发现轮次也在处理因果失效前完成整批撤回。详见 [ADR 0084](../../docs/adr/0084-atomic-policy-retractions.md)。

`history.policyRetractions()` 返回人工纠正。同一因果模式的新行动可以出现。原行动在重新发现后继续隐藏，仍保留对冲突提示的抑制。需要撤销因果证据时另用 `history.invalidate`。请按 [ADR 0054](../../docs/adr/0054-policy-retraction.md) 维护已删除的记录和信念。丢弃历史实例会丢失撤回，理由中请勿包含敏感内容。

### 记录健康洞察

`detectHealthInsights(namespace, rows)` 与 `previewMemoryDecay` 使用相同的单域 `DecayRecord` 快照。只传普通数据对象和稠密数组，不使用 getter 或代理。宿主须明确给出置顶、替代时间和按当前标签体系计算的归档保护。返回只读 `Insight` 列表，先列 `decay_risks`，再列 `promotion_candidates`。空组省略。记录 ID 按 UTF-8 排序，字符串证据以 `{ key, value }` 数组表示。

强度在 `[0.05, 0.15)` 且无归档保护才进入预警。预警可能早于实际归档多轮。基本晋升候选不代表获准自动晋升，需要另查 `inspectMemoryDynamics(...).canAutoPromote`。本入口不写入记录。见 [ADR 0055](../../docs/adr/0055-record-health-insights.md)。

### 关系洞察

同一时刻、同一命名空间的完整授权窗口可交给 `detectRelationshipInsights(window)`。`window` 包含 `namespace`、Unix 秒 `at` 和 `records`。每项提供 `row`（上面的 `DecayRecord`）、`semanticType`、`lastActivated`（Unix 秒）和 `activationVelocity`。所有字段使用普通数据。未来激活时间、重复 ID 或混域将拒绝整批。

检测结果依次涵盖标签簇、潜在层级冲突和明确矛盾、长期未访问与近期活跃、共激活、枢纽和因果链。共激活须有明确类型。只统计当前窗口内存在的另一端，缺失引用不会出现在输出里。因果链只展示每个根的一条路径，最多十跳。请把描述和标签当作待核查的数据。见 [ADR 0056](../../docs/adr/0056-relationship-insights.md)。

### 跨主题与三阶段汇总

对相同的 `InsightWindow`，`detectCrossDomainInsights(window)` 只检查意外关联、近期趋势、知识缺口、偏好和潜在决策冲突。`detectInsights(window)` 在前面加上健康、关系两阶段的结果。跨主题仍严格限于同一命名空间。两种入口都返回 `InsightReport`。

```ts
const report = detectInsights(window)
const partial = [report.serendipity, report.knowledgeGaps, report.decisions].some(
  (budget) => !budget.complete,
)
```

三项 `checked` 各自统计已核验的候选对，最多 5,000。`partial` 为真时请明确标出结果不完整，空列表也不能排除未检查的风险。无标签的两条决策沿用上游的相似度 1，可能触发宽泛提示。报告只供复核，无论是否截断都不会执行合并、撤回或维护。见 [ADR 0057](../../docs/adr/0057-cross-domain-insights.md)。

### 维护历史

`summarizeMaintenanceHistory({ namespaces, cycles, limit? })` 读取宿主已经授权的 `MaintenanceCycle[]`。每轮 `metrics` 与 `reflection` 的时间标签和主阶段必须一致。`namespaces` 是显式允许的域清单，越域发现会使整次读取失败。调用方须自行保证指标与文本也在同一授权范围内。

```ts
const { trends, digest, recent } = summarizeMaintenanceHistory({
  namespaces: ["project"],
  cycles,
  limit: 8,
})
```

按写入顺序传入，从旧到新。`trends.recent` 留最后 32 轮。为恢复窗口首轮准确的纠正增量，若有前一轮应一起传入。反思最多保留 16 轮，默认读取最近 8 轮。`recent` 从新到旧返回，`digest` 按原始写入顺序累计同一窗口。这个函数不会保存历史。见 [ADR 0058](../../docs/adr/0058-maintenance-history.md)。

### 计划任务提醒和逾期阻塞项

`reviewScheduledTasks({ namespace, at, taskTag, tasks })` 接收同一授权域中的 `ScheduledTask[]`。使用显式 RFC 3339 时刻 `at` 的 UTC 日期作为今天。到期日接受 RFC 3339 或日期，保留任务原文所写的日历日。缺失的 `status`、`completed`、`dueDate` 或 `description` 传 `null`，宿主自行提供任务标签（上游默认 `scheduled-task`）。

只检查带指定标签、`status` 为 `active` 且没有明确完成标记的任务。今天和明天到期会提醒，只有早于今天才可能产生阻塞项。`reminders` 保留全部命中的提醒，`blockers` 按独立分数取前两条，`overdueCount` 表示全部已逾期任务数。这个入口只返回展示数据，不安排通知或写回。见 [ADR 0059](../../docs/adr/0059-scheduled-task-review.md)。

### 单轮反思

`buildMaintenanceReflection({ schedule, clusters, metrics })` 生成本轮 `summary`，同时返回提醒、逾期总数和所给簇中的矛盾候选数。`schedule` 使用上面的窗口，`clusters` 传同域 `inspectBeliefs` 取前四个簇的结果。`metrics` 必须来自同一授权范围，按写入顺序提供，最后一轮时间标签必须等于 `schedule.at`。

```ts
const { clusters } = inspectBeliefs({ ...inspection, limit: 4 })
const review = buildMaintenanceReflection({
  schedule,
  clusters,
  metrics: [...previous.map((entry) => entry.metrics), current],
})
const history = summarizeMaintenanceHistory({
  namespaces: [schedule.namespace],
  cycles: [...previous, { metrics: current, reflection: review.summary }],
})
```

`summary.report` 统计分组筛选后的条目。阻塞和矛盾各最多两项，趋势最多一项。调用方先按授权范围准备指标，入口无法从汇总数字还原来源。此处不保存历史，不修改信念。见 [ADR 0060](../../docs/adr/0060-maintenance-reflection.md)。

### 晋升前的支持与冲突

`reviewEpistemicSignals({ namespace, records })` 只读处理同域的 `EpistemicRecord[]`。每项提供衰减后的 `row`、`semanticType`、`confidence`、`supportMass`、`conflictMass`、`volatility`。如果有同一记录上一轮的置信度，可另传 `previousConfidence`。下一轮用本轮的当前置信度更新该前值。没有历史就省略。

返回 `report` 和按 ID 字节序排列的 `records`，后者包含信号与 `health`。按 ID 关联回原始记录后再判断晋升。不要按输入位置配对，也不要把超出重叠预算的错误当成零冲突。调用方须在同一授权范围内准备完整快照。不会修改图或保存状态。见 [ADR 0061](../../docs/adr/0061-epistemic-signals.md)。

### 层级与生命周期预演

`previewMaintenanceLifecycle({ namespace, records, cycle })` 用一份完整的 `EpistemicRecord[]` 做一次修级、衰减、信号刷新和受控晋升，按 ID 返回幸存的 `records` 与 `removedIds`。`cycle` 为无前导零的十进制 u64 字符串，`"0"` 也合法。`levelFixInterval` 默认 `"10"`，不能为零。`decayEnabled` 与 `reflectEnabled` 默认开启，两者均关闭也刷新信号。

`identityTags` 和 `nonIdentityTags` 分别替换默认集合，空数组明确清空。各行的 `archiveProtected` 仍由宿主填入。永久身份标签保护强度和存在性，不重写 `pinned`。`previousConfidence` 仅用于当前轮，返回记录不携带该前值。下一次观察置信度有变化时，使用变更前的值重新填入。

预演不提交任何数据。调用方不能按返回位置覆盖输入，不能用部分结果继续晋升。临时标签升入身份层被拦截时查看 `reflect.blockedNonIdentity`。详见 [ADR 0062](../../docs/adr/0062-maintenance-lifecycle.md)。

### 归档预演

`previewMaintenanceArchival({ namespace, at, records })` 返回已授权单域的 `removedIds`、`archived`、筛选和清边后的 `records`，以及缺少有效完成时间的 `missingCompletionIds`。`at` 是显式 RFC3339 时钟。每条 `ArchivalRecord` 提供 `row`、以 Unix 秒表示的 `createdAt`，以及可为空的 `status`、`timestamp`、`createdAtMetadata`、`completedAt`。`row.graph.salience` 必填，`row.archiveProtected` 由宿主传入。标记任务完成时应提供本次实际完成时刻。

`rules` 和 `completedRules` 分别控制按年龄与按完成时间归档。省略采用默认值，传 `[]` 单独关闭。按年龄归档先执行，混有缓存标签的任务可能因此到期。仅按完成时间归档时，缺失或无效的完成时间不会导致误删。预演不写数据，调用方应先核实缺失时间和混用标签。重复年龄规则保持传入顺序，跨标签删除会改变后续名额。完成规则按标签取最晚截止时刻，任一无效期限仍会拒绝整批。详见 [ADR 0063](../../docs/adr/0063-maintenance-archival.md) 和 [ADR 0083](../../docs/adr/0083-ordered-archival-quotas.md)。

### 间接连接

`discoverCrossConnections({ namespace, records, limit })` 在已经过授权和可见性筛选的单域图上，按 UTF-8 ID 顺序从前十个有出边的活起点查找两跳路径。默认返回至多三条。只检查起点生存状态，中间节点与终点可能是历史记录。结果的 `sourceId`、`viaId` 和 `targetId` 可用于检查原始路径。`message` 是按字节截断的提示，勿用来推断因果或创建连接。详见 [ADR 0064](../../docs/adr/0064-maintenance-connections.md)。

### 信念候选分组

`groupMaintenanceClaims({ namespace, at, records })` 读取单域 `EpistemicRecord` 快照。`at` 为 Unix 秒。使用当时有效、存活、有标签且正文至少 10 个 UTF-8 字节的记录。按语义类型和前三个去重标签分桶，用当前正文的通用 SDR 做单链分组。仅返回至少两条记录的组，包含 `namespace`、`semanticType`、`tags`、`recordIds` 和 `key`。

[ADR 0082](../../docs/adr/0082-bounded-claim-postings.md) 规定单桶倒排工作上限。高度重叠的信号超限时，分组抛出 `RangeError`，全周期以发现阶段 `AlgorithmError` 结束。不得把失败解释为空分组，也不要分批后直接拼接分量。

键用于对照成员，不能证明内容版本或事实等价。一次分组内也可能包含不同站点、不同事件的文本。正文修改后重新计算分组和后续证据，不能由候选直接触发合并。详见 [ADR 0065](../../docs/adr/0065-maintenance-claim-groups.md)。

### 分层反馈预览

在同一 `CausalHistory` 上调用 `discover` 后，把同一批已授权证据、原始裁决和来源交给 `previewLayerFeedback(input, previous, topology?)`。`input` 与 `policyHints` 共用 `PolicyInput`。`previous` 为本次每个信念提供一条 `{ namespace, beliefId, volatility }`，首次出现时显式给 0。原始裁决与上一轮波动的真实性由调用方负责。

返回 `FeedbackReview`，含每个目标的预览值、触及及升降次数、净变化和逐来源解释。仅波动变化也算触及，极小变化的分摊可能为 0。请用前后值核账。手动撤回策略只排除该策略，撤回因果也排除其派生提示。预览不保存、不改变胜者和稳定次数，不能把预览分数写进下一次的 `BeliefResolution`。详见 [ADR 0066](../../docs/adr/0066-layer-feedback.md)。

### 单轮信念裁决

`new BeliefRound(input, previous?)` 接收完整的授权域快照。`input` 包含 `namespace`、非负 Unix 秒 `at`、`records` 与 `contradictions`。每行 `{ record, createdAt }` 对应一条 `EpistemicRecord` 和它的创建时点。即使没有冲突也要显式传空数组。冲突必须是已核实的 `{ left, right }` 记录 ID 对。关系文字不自动转成端点。

`claims` 与 `beliefs` 按相同顺序列出候选组及共识。`report` 给出创建、移除、修订和当前状态计数。前轮使用同一域紧邻的真实实例，缺失时从空历史开始。实例在内存中保留当前各组的版本比对材料，使用完毕及时释放。更改成员、正文、来源类型、创建时点或有效区间会换身份。当前分数与稳定次数不能证明外部确认，证伪历史仍由宿主保留。详见 [ADR 0067](../../docs/adr/0067-belief-round.md)。

### 当前赢家的概念

调用 `round.discoverConcepts(verdicts)`。每个已产生赢家的信念都要给一项 `{ namespace, beliefId, winnerId, worldVerdict }`，未决组无需提供。请核实当前赢家的判定，有待核实就传 `EvidenceDebt`。`discovery` 只使用胜出成员和这些成员的支持量，`excluded` 说明信念证伪、记录证伪或标签歧义。低层 `discoverConcepts` 需要调用方提供一致的赢家投影。两处都排除带有证伪标记的来源。保留原始裁决与历史纠错。详见 [ADR 0068](../../docs/adr/0068-winner-concepts.md)。

### 四层发现和反馈

`new DiscoveryRound(input, decide, previous?)` 从完整的授权域快照计算当前 `belief`、`concept`、`causal`、`policy`、`feedback` 与 `stability`。`DiscoveryInput` 沿用信念轮次的时点、记录和显式冲突，记录可另带 `metadataOutcome`、`claimCertainty` 和 `relayedByModel`。同步回调 `decide(currentBeliefRound)` 必须为每个当前赢家返回一份真实判定。回调请保持只读。`surfacePolicyHints(limit?)` 使用与审计相同的输入。

可在输入中传入 `retractions` 和 `invalidations`，每项为 `{target, reason}`。从紧邻前轮的活动提示摘取 `{namespace, id, key, lastUpdated}`，从活动因果模式摘取 `{namespace, id, key}`。先撤回提示，再使模式失效。用 `policyRetractions()`、`invalidations()` 查看记录。仅在成功后接收新实例，丢弃前轮会失去纠错和连续性。请在宿主侧保留外部判定及纠错，不向未授权调用方暴露完整证据。详见 [ADR 0070](../../docs/adr/0070-discovery-round.md)。

### 发现后的去重、归档和当前提示

`previewPostDiscovery(input)` 在同一授权域内只读计算。`PostDiscoveryWindow` 要求 `namespace`、RFC3339 时点 `at`、完整 `records` 和 `contradictions`。每条 `MaintenanceRecord` 包含 `evidence: DiscoveryRecord`、激活时点与速度、任务和归档元数据。没有的元数据显式填 `null`，图中必须提供显著性。非负 Unix 时点需能无跨秒舍入地投影到记录使用的 f64。

`consolidationEnabled`、`archivalEnabled`、`synthesisEnabled` 默认开启。安全合并只考虑明确未固定、无引用且语义和元数据相同的孤立副本。宿主无法确认其他字段可互换时，请关闭合并。任务或带缓存标签的记录若不应按年龄归档，请设置 `archiveProtected` 或调整 `rules`。`records` 是完整幸存投影，可能包含失效记录。当前 `tasks` 和 `connections` 只从有效幸存者计算。`consolidation.mergedIds`、`archivedIds` 及 `removedIds` 分别给出去重、归档和全部移除项。预演结果不能直接作为并发删除授权。详见 [ADR 0071](../../docs/adr/0071-post-discovery.md)。

[ADR 0081](../../docs/adr/0081-bounded-maintenance-pairs.md) 保留完整的 `consolidation.checked`，包括最终没有合并的近似对。若不同签名过度重叠，比较量超出 `max(2²², 256 × 不同签名数)` 时，独立预览抛出 `RangeError`，全周期返回末段 `AlgorithmError`。可关闭合并重新预演。

### 单域维护全周期

`previewMaintenance(request, decide, previous?)` 在创建 Effect 前复制输入，求值时只读预演完整流程。`window` 是上述 `PostDiscoveryWindow`，`cycle` 是无前导零的十进制 u64 字符串。首次可传 `"0"`，之后必须严格递增。`decide` 和四层发现的判定约束相同。宿主只应交付同一授权域的完整快照。未核实时可以明确返回 `EvidenceDebt`。

```ts
import { Effect } from "effect"
import { previewMaintenance, type PostDiscoveryWindow } from "@aura-memory/service-memory"

function inspect(window: PostDiscoveryWindow) {
  return Effect.runPromise(
    previewMaintenance({ window, cycle: "1" }, ({ beliefs }) =>
      beliefs.flatMap(({ namespace, beliefId, winnerId }) =>
        winnerId ? [{ namespace, beliefId, winnerId, worldVerdict: "EvidenceDebt" as const }] : [],
      ),
    ),
  )
}
```

下一次调用传入新快照和上次成功的 `MaintenanceRun`，无内部写库。`levelFixInterval` 默认 `"10"`，`decayEnabled`、`reflectEnabled` 和 `insightsEnabled` 默认开启。`reflectEnabled` 控制晋升和弱记录清退。`report.current.reflection` 每轮仍会构建，`report.history.digest` 是最近 8 轮的历史汇总。

只有检查时点有效的记录参与晋升、洞察与归档名额分配。`report.post.records` 包含其他时段的存留记录。`report.removedIds` 汇总所有移除。传入下一轮前同步过滤已移除的矛盾端点。`discovery` 供审计，只展示 `hints` 中的当前建议。末段实际移除时清空活动发现状态以防沿用失效依据，下一轮重新发现。显式 `invalidations`、`retractions` 分别作用于前轮仍活动的模式和提示，结果可从 `invalidations()`、`policyRetractions()` 查询。详见 [ADR 0072](../../docs/adr/0072-maintenance-cycle.md)。

### 可选锚点缓存

`new ActiveCortex(namespace)` 每个已授权域单独建立，默认召回不使用它。`insert({ record, identity, intensity, coords, docId })` 接收可信宿主确认的身份记录或显式置顶项。`docId` 是十进制 u64 字符串，`coords` 为 `{ x, y, z }` 或 `null`。相同记录 ID 更新时旧投影立即失效。非身份项显式 `pinned: false` 只撤下缓存并返回 `false`，缺少固定判定则拒绝。

用 `getReflex({ namespace, text, identity, at })` 在指定 Unix 秒查询完整原文，`identity` 选择 SDR 分区。没有唯一有效结果就返回 `null`，此时交给正常召回。`contains` 不记访问。`remove(namespace, id)` 返回被移除的完整载荷，限持有该域管理权限的宿主调用。`clear()` 清空条目和计数。宿主应在更新、失效、删除或撤权时同步更新或销毁缓存，不能以缓存命中代替权限检查。

`cortexSignature(indices)` 只用于有序 u32 序列的 Rust 兼容性对照，返回 `bigint`。详见 [ADR 0073](../../docs/adr/0073-scoped-reflex-cache.md)。

只在完整授权快照已就绪后提供查询。返回记录已冻结且无原型，请用 `Object.hasOwn` 判断可选字段。容量淘汰会使相关签名回退到常规检索，避免把部分幸存的来源误认成唯一有效记录。首次淘汰会分配 128 KiB，可能导致额外的未命中。长时间高周转时，可用最新完整快照重建缓存。

### 显式评审同义词建议

在一个授权域内使用 `new WordPairLearner({ namespace })`。用 `observe({ namespace, left, right })` 提交一次共同激活的两条记录的分词数组。同一观察内重复、大小写或方向不增加支持。调用方负责去重事件，语料授权或词表来源变更后重新建立实例。

`preview({ namespace, known })` 接收当前已批准的 `SynonymPair[]`，返回冻结的 `proposals`、十进制 `cycle`、`trackedPairs` 与是否发生信息丢失的 `limited`。预览只推进周期。即使达到阈值，反义词也可能共现。仅将审核通过的 `proposal.pair` 加入下一次的 `known`，或显式传给 `findSimilarMemoryPairs`。默认流程不自动学习或写入。

`minCooccurrence` 默认为 3。`maxPairs` 默认为 10,000，允许 0 至 10,000。单次去重、过滤后的两侧词数乘积上限为 10,000，超限整次拒绝。无定义的重叠率配置会被拒绝。容量淘汰后的计数受事件顺序影响，详见 [ADR 0074](../../docs/adr/0074-semantic-learning.md)。

### 显式学习词表与派生投影

`new LearnedCanonicalMap({ namespace }, previous?)` 按授权域创建词表。`seed({ namespace, at, pairs })` 接收显式 Unix 秒和有方向的 `{ token, canonical }`。只接受单词，忽略小写后相同的两端。已有键优先，批内先到优先。限额 `maxLearnedPairs` 默认 50,000，失效项也占用容量。非法、回溯或超限批次整体拒绝。

`lookup(namespace, token)` 使用已小写的精确键。`projection(namespace)` 返回达到 `minConfidence`（默认 0.3）的有序词对。`project(namespace, text)` 返回一次性派生文本。空表保留原样，非空表先转小写，再对完整词替换一次，保持空白和 ASCII 标点。不能把派生文本作为原始事实写回。

`snapshot(namespace)` 返回不可变状态，可在同域按相同设置恢复。设置和语料授权由宿主持有，不自动写盘或激活召回。与 `WordPairLearner` 的预览之间没有自动转换。详见 [ADR 0075](../../docs/adr/0075-learned-map-projection.md)。

### 批学习的候选证据

`previewLearningCandidates({ namespace, at, headers })` 接受已授权的单域头快照。每个头提供 `record`、分组 `dna`、Unix 秒 `timestamp`、`nextId`（无则 `null`）和严格升序、不重复的 u16 `sdrIndices`。宿主保证记录、分组、链路和编码来自同一版本。未来或不在有效期的记录不参与。空编码只可参与词频和共现。

`cooccurrencePairs` 和 `gapsFound` 是整个可见窗口的统计。`inspected` 只含前 500 个缺口。每个候选都含原始记录 ID、三种支持信号和 SDR 相似度。最高分同词异目标进入 `ambiguous`，其余进入 `candidates`。结果冻结，候选代表共现证据，仍需审核。此调用不会写入 `LearnedCanonicalMap`、修改默认召回或访问存储。参数、计算成本与已知局限见 [ADR 0076](../../docs/adr/0076-learning-gap-evidence.md)。

### 审批后预览学习周期

使用 `previewLearningCycle(window, previous, review)`。初始 `previous` 可由 `new LearnedCanonicalMap({ namespace }).snapshot(namespace)` 建立。`review` 传同域、同一 Unix 秒 `at`、`previousCycles: previous.totalCycles` 和经授权者逐条审查的完整 `approved` 候选数组。候选来自 `previewLearningCandidates(window)`。不要自动批准整批。即使审批列表为空，提交此周期仍会让已有非种子项衰减。只想查看时直接调用候选预览。

函数按同一窗口重算证据，截断、歧义审批、重复审批或计数过期都会拒绝。`conflicts` 列出与已有映射目标不同的建议，`protectedSeeds` 列出获准但未改写的手动种子。`next` 是新的冻结快照，含低于启用门槛的已批准项。`totalActive` 只计达到门槛者。确认业务条件后，宿主自行以相同配置恢复下一状态。授权、记录版本、事件去重、并发提交和撤销由宿主负责。不会自动改写关联记录或切换检索。见 [ADR 0077](../../docs/adr/0077-approved-learning-cycle.md)。

### 在固定时点预览有界重排

`previewCognitiveRerank(evidence, hits, topK)` 接受同域、同一时点的授权证据和已有候选页。`evidence` 提供 `namespace`、Unix 秒 `at`、涵盖候选和所有参与记录的 `records`。可选 `beliefs` 使用该时点 `resolveBelief` 或 `BeliefRound` 的输出。省略则关闭，传入空数组则按门槛返回跳过原因。不能仅提供赢家而丢弃对立假设。宿主保证授权、来源和版本绑定，输入只能使用普通数据。

`hits` 是有序记录与分数，支持 1 至 100 的 `topK`，预览保留整页。信念层在至少四条、`topK` 不超过 20 且有覆盖时启用，按赢家、失利、单项和未决使用不同系数。返回冻结的 `hits` 和 `reports`。因为每条记录最多移动两位，结果可能不按分数单调排列。调用方应保留返回次序。此预览不会写入、激活或修改默认召回。见 [ADR 0078](../../docs/adr/0078-bounded-belief-rerank.md)。

### 四层信号

同一个 `previewCognitiveRerank` 可选传入 `concepts`、`causal`、`hints`。分别使用同一次 `DiscoveryRound` 的 `concept.discovery.candidates`、`{ mode: causal.mode, patterns: causal.patterns }` 和 `policy.hints`。与 `beliefs` 一起按信念、概念、因果、策略顺序执行。每层相对其输入最多移动两位，累计可以更多。仅传入可信、当前的证据，`records` 覆盖所有参与记录，包含页外成员。缺少成员、跨域、过期提示和与模式不一致的因果评估会失败。

强因果候选只提升结果侧。概念和正向提示拒绝带有证伪标记的成员。任一直接因果端点已证伪时保留记录和原始模式，跳过该模式的加分。不同策略共享支持记录时稳定的 `Avoid` 优先，正向取最大值。关闭某层可省略对应字段。见 [ADR 0079](../../docs/adr/0079-cognitive-rerank-signals.md)。

### 把可选重排接入当前召回

`makeMultiSignalAlgorithm({ rerank })`、`withEmbeddings("equal", { rerank })` 和 `makeTemporalMemory({ rerank })` 接受同一个 `RerankEvidence`。配置在创建 Layer 时复制。默认所有层关闭。省略单个可选层不会运行它，传入空列表仍会启用该层的候选预算。普通 `recall` 和 `contextCapsule` 在任一层开启时取至多 `min(100, 2 * limit)` 条，用原始 `limit` 执行重排和准入，再截断。`recallProvenanceRanked` 本来就取两倍候选，仅扩大一次，激活准入结果后再按来源调分。

`records` 在此必须完整覆盖目标域当前可见集合，包含所有页外证据和未参与评分的可见记录。请求时点不得早于证据时点。记录增减、正文、标签顺序、有效区间或置顶状态改变会返回 `AlgorithmError`。更新真实证据、授权或判定后重新装配 Layer。其他域和历史接口 `recallAsOf`、`recallAt` 保持原有路径，后者仍会激活历史命中。带 `Storage.search` 的适配器自行负责完整结果和准入，核心不会改写下推页。需要这里的保护时请装配按域读取的存储。

启用 `beliefs` 后，已决失利记录不进入当前页。掌握外部判定时还须在 `verdicts` 里为每个单项和已决赢家提供一个当前的 `WinnerVerdict`。已证伪的赢家也不能进入当前页，不能靠同组其他来源绕过。即使只命中两条或 `limit > 20` 跳过打分也执行准入。若候选不足，允许少于请求数。不删除原记录。完整预览仍可用于解释。见 [ADR 0080](../../docs/adr/0080-cognitive-recall-admission.md)。
