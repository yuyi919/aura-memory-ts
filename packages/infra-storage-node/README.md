# Node 记忆存储

`sqliteStorage(path, options?)` 为 [记忆服务](../service-memory/README.md) 提供一个 Effect `Storage` Layer。使用 Node 26 内置的 `node:sqlite` 和 FTS5。宿主应提供可写目录中的专用数据库路径并负责鉴权。每个客户端共享一条同步连接，最后一次操作结束后调用 `close()`。

从仓库根目录运行 `pnpm run build:packages`。以下示例可放进本包根目录的临时 `.mjs` 文件，用 Node 运行。每次运行都在独立临时目录中写入、关闭、重开并查询，结束时删除临时文件。要跨进程保留记录，请传稳定的文件路径，避免重复写入同一 ID。

```js
import { mkdtempDisposableSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Layer } from "effect"
import { Bm25Algorithm, createMemory } from "@aura-memory/service-memory"
import { sqliteStorage } from "@aura-memory/infra-storage-node"

using dir = mkdtempDisposableSync(join(tmpdir(), "aura-example-"))
const path = join(dir.path, "memory.sqlite")
const connect = () => createMemory(Layer.merge(sqliteStorage(path), Bm25Algorithm))
const writer = connect()
try {
  await writer.remember({ namespace: "lab", id: "m1", content: "aurora lights", validFrom: 100 })
} finally {
  await writer.close()
}
const reader = connect()
try {
  const request = { namespace: "lab", query: "aurora", at: 100, limit: 3 }
  console.log(await reader.recall(request))
  console.log(await reader.contextCapsule(request, 25))
} finally {
  await reader.close()
}
```

## 可选标签、固定状态和版本兼容

旧版 v1 库可照常读取和追加无标签记录。第一次成功写入显式 `tags`（包括空数组）时，记录、FTS 和可空标签列在同一事务内升级到 v2。**旧版适配器无法重新打开 v2 文件**。如需保留回退能力，先备份旧库。同时省略标签和固定状态不会升级 v1。仅支持本仓创建的专用表结构。

首次显式写入 `pinned: false` 或 `pinned: true` 时，v1、v2 在同一写事务升级为 v3，旧行的固定状态仍然缺失。之后省略仍为未知，不会因为重开而改变。失败写入连同升级一起回滚。**旧版适配器无法打开 v3**，需要回退时使用升级前的备份。见 [ADR 0029](../../docs/adr/0029-fact-preservation.md)。

两种查询都会返回标签，只有内存多路排名将其用于检索。要让持久化记录参与四路召回，导入 `MultiSignalAlgorithm`，改用 `createMemory(Layer.merge(sqliteStorage(path, { pushdown: false }), MultiSignalAlgorithm))`。默认 FTS5 仍只索引正文。详见 [ADR 0012](../../docs/adr/0012-tag-jaccard.md)。

## 两种查询方式

- 默认由 SQLite 过滤命名空间、业务时间并排序限量。查询词按完整词做并集，保留下划线，不解释 FTS5 语法。同分按 ID 的 UTF-8 字节序升序。只有选中的页面进入 TS。胶囊仍由传入的算法打包。
- 使用 `sqliteStorage(path, { pushdown: false })` 省略 `search` 能力。`read` 返回整个命名空间，交由 `Bm25Algorithm` 筛选和排名。需要与默认内存客户端一致的分词、分数或平局顺序时用此模式。两种模式都在写入时维护持久化索引，可以重开切换。直接查询返回空页或出错时不会切到另一模式。
- 在 Effect 程序的最外层一次性 `Effect.provide(Layer.merge(sqliteStorage(path), Bm25Algorithm))` 可在作用域结束时自动关闭连接。`:memory:` 仅用于连接内的临时数据。仅接收普通文件路径或字面量 `:memory:`。拒绝空路径、`file:` URI、NUL、未配对代理码元及非 UTF-8 数据库。

同一命名空间的重复 ID 会被拒绝，原记录与索引保留。打开失败在存储方法中通过 `StorageError` 返回，修复路径或权限后创建新客户端重试。建库只接受空库，重开检查应用标识和版本。请勿在外部修改表或使用其他应用的文件。数据库含明文正文。同步查询和可见集维护会占用事件循环，当前面向小型本地集合。范围、分差和限制见 [ADR 0009](../../docs/adr/0009-node-sqlite-fts5.md)。

从根目录验证打包产物、回归和独立消费。

```sh
pnpm run build:packages
pnpm exec tsc --project packages/infra-storage-node --noEmit
pnpm exec vp test run packages/infra-storage-node/tests
pnpm run test:packages
```
