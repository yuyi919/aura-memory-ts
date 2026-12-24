# 本地记忆服务

在仓库根目录运行 `pnpm run demo:memory`，构建私有 ESM 包并执行[示例](demo.mjs)。无需外部模型、数据库或网络请求。现有 Todo 应用保持独立。

```ts
import { Bm25Memory, createMemory } from "@aura-memory/service-memory"

const memory = createMemory(Bm25Memory)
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

- 使用 `MemoryLive` 或 `Bm25Memory` 时，`InMemoryStorage` 为每个客户端分配独立的 Map。每个实例可重复查询。相同命名空间下重复 ID 会收到 `StorageError`，原记录保留。数据只在当前实例中可用，没有持久化。`namespace` 按字符串精确匹配，调用方负责鉴权。
- `id`、`namespace`、`content` 和 `query` 要求有非空白文本。拒绝未配对代理码元和额外字段。`validFrom`、`validUntil` 可省略，显式 `null` 或 `undefined` 会失败。时间均为有限 Unix 秒，`at` 由调用方指定，有效区间左闭右开。
- `recall` 仅搜索同域有效记录的正文。`limit` 为 1 到 100 的整数。仅匹配完整词，`ERR_AUTH_431` 保持为一个词。连续汉字不自动分词。按请求重建索引适用于小集合。
- `contextCapsule` 重新召回，再按得分顺序装入条目。预算为 1 到 32768 的整数，实际估算不会超预算。剩余 24 或更少时停止。`omittedCount` 仅包含本次限量召回中未装入的记录。截断的条目标记 `truncated`，不会改写原文。这是上游标量估算，模型实际消耗可能不同。
- 非法输入返回 `InputError`，读写失败返回 `StorageError`，排名或打包失败返回 `AlgorithmError`。Promise 调用失败时可按 `_tag` 区分。Effect 调用方可直接组合 `remember`、`recall`、`contextCapsule`，在整段程序外一次性提供 `MemoryLive`，避免逐次提供产生不同的内存实例。

## 替换与验证

上面的 TS 代码和常规回归用 `createMemory(Bm25Memory)` 对齐 Rust。`Bm25Memory` 组合 `InMemoryStorage` 和 `Bm25Algorithm`。分词和小写映射采用由 Rust 1.100.1 导出的 Unicode 18 数据。得分相同时先按原文 UTF-8 的 XXH3-64 升序，再按 ID 的 UTF-8 字节序排列。

无参 `createMemory()` 和 `demo:memory` 沿用 `MemoryLive`。其中 `LexicalAlgorithm` 是 `MiniSearchAlgorithm` 的兼容别名，使用当前 JS 引擎的 Unicode 数据，平分按 ID 的 UTF-16 码元排序。MiniSearch 的分数与命中顺序可能不同，限量时会改变胶囊内容。两条路径共用同一份输入校验、存储契约、编排与打包规则。

`Storage` 与 `Algorithm` 是 Effect v4 服务。通过 `Layer.merge(InMemoryStorage, MiniSearchAlgorithm)` 显式选择适配器，或用同样方式组合自定义服务后传给 `createMemory(layer)`。替代存储应在同域内保证 ID 唯一。建立索引时发现有词的有效文档 ID 重复会报 `AlgorithmError`。纯 TS 路径遇到无词查询会直接返回空结果。宿主接入生产存储时还须处理权限、迁移、事务和恢复。[注入测试](tests/services.test.ts)覆盖服务错误传播。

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

可用上一步的临时目录单独核验 TS 7 的声明边界。下列第一条编译命令按仓库基线通过，第二条复现 Effect 声明缺少宿主类型，第三条提供 DOM 声明后通过。

```bash
echo 'import { Bm25Memory, createMemory } from "@aura-memory/service-memory"; const memory = createMemory(); await memory.close()' > "$work/consumer.mts"
echo '{"compilerOptions":{"strict":true,"target":"ES2023","module":"NodeNext","lib":["ES2023"],"types":[],"noEmit":true,"exactOptionalPropertyTypes":true,"noUncheckedIndexedAccess":true,"verbatimModuleSyntax":true,"skipLibCheck":true},"include":["consumer.mts"]}' > "$work/tsconfig.json"
pnpm exec tsc --project "$work"
pnpm exec tsc --project "$work" --skipLibCheck false
pnpm exec tsc --project "$work" --skipLibCheck false --lib ES2023,DOM
```

已验证范围、两条记录发生排序反转的例子和替换条件见 [ADR 0007](../../docs/adr/0007-memory-slice-runtime.md)。上游期望的生成方法见 [Rust 样本说明](../../scripts/fixtures/README.md)。
