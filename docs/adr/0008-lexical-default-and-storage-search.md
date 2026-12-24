# ADR 0008 · 统一词法检索默认实现，允许存储直接查询

状态：采纳

## 背景与约束

[ADR 0007](0007-memory-slice-runtime.md) 在 `0ff1392` 保留两条路径。测试用纯 TS BM25，无参客户端用 MiniSearch。同一查询在限量时可能把不同正文放入胶囊。原 Forma 流程还要求每次先读取整个命名空间，再交给内存算法。这样会抵消持久化索引的价值。

本决策更新 ADR 0007 的默认实现和查询边界。沿用 [ADR 0004](0004-forma-effect-service-isolation.md) 的服务隔离、[ADR 0006](0006-vertical-delivery.md) 的按需交付、内存 Map 和原预算规则。核心须同时支持 Node 26 和浏览器。

## 候选与取舍

| 方案                     | 收益                                                            | 代价与选择                                                                                                      |
| ------------------------ | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 保留两个隐式默认         | 旧客户端行为不变                                                | 回归无法代表真实运行路径，调用方难以解释分差。放弃                                                              |
| 统一用 MiniSearch        | 复用成熟库，直接装配 Effect 时示例较小                          | 平局、词长及分数都与 Rust 不同。保留显式适配器                                                                  |
| 统一用纯 TS BM25         | 运行时直接重放上游，固定 Unicode 和排序规则，小样本质量未见劣势 | 需要维护字符表和单精度运算，起初按请求重建，后续见 [ADR 0011](0011-scoped-lexical-index.md)。选为跨平台核心默认 |
| 让存储提供可选的词法查询 | 索引宿主能直接返回前 K 条，旧内存实现仍可用                     | 需验证外部返回的作用域和顺序。现在确定契约，推迟具体持久化实现                                                  |

## 决策与非目标

1. `createMemory()`、`MemoryLive`、示例和常规回归统一用 `Bm25Memory`。`LexicalAlgorithm` 指向 `Bm25Algorithm`。要保留原行为，显式传 `MiniSearchMemory` 或装配 `MiniSearchAlgorithm`。MiniSearch 是可选的浏览器增强入口，仍是包的安装依赖。本轮不启用模糊、前缀匹配或中文分词。
2. [Forma](../../packages/service-memory/spec/memory.lisp) 的 `recall` 只调用 `AuraLexical.search`，`contextCapsule` 复用召回再调用 `Algorithm.pack`。写入能力和词法查询是内部契约。调用方仍只装配 `Storage` 与 `Algorithm`，共用同一存储实例。[存储适配](../../packages/service-memory/src/storage.ts)在 `save` 之外接受 `read` 或 `search`，两者都有时优先 `search`。缺少 `search` 时才读取同域记录并交由已选的 `rank` 计算，默认纯 TS。查询成功但无命中、查询失败或返回非法结果均不触发全量回退。
3. 下推按 `{ namespace, query, at, limit }` 检索，在截取前满足命名空间和 `[validFrom, validUntil)` 可见性。适配器负责确定性的同分顺序，返回不超过限量、ID 唯一、分数有限且非递增的完整命中。服务在解码前后核对限量，拒绝越界结果或不可读字段并报告 `StorageError`，保留原始合法顺序和分数。调用方仍负责授权。门面无法从一页结果证明候选完整性或统计范围。
4. 进入 Node 持久化阶段后，优先评估内置 `node:sqlite` + FTS5，在宿主层一并持久化记录与倒排索引，使用 `MATCH` 和 `bm25()`，无需第三方原生编译。届时验证分词、查询语法、统计隔离、事务和恢复，处理 FTS5 分数越小越相关的方向差异，单独记录与 TS 的排序偏差。浏览器和纯算法层保持无 Node 依赖。本轮仅用测试替身验证下推，未实现 SQLite、持久化索引或额外包。

## 可重复证据

- `879c84c` 在评分前固定[40 条记忆、21 个查询及相关性判据](../../fixtures/evaluation/README.md)，`e40a51d` 加入 `pnpm run eval:lexical`。Linux x64、Node 26.15.0、pnpm 12.29.0、TS 7.1.2、Vite+ 1.10.0、Effect 4.2.1 下，两者首位直接命中均为 15/21。TS 与 MiniSearch 7.3.0 的 Recall@3 分别为 0.7222 和 0.6984，nDCG@3 分别为 0.7263 和 0.7100。倒序写入及混入异域、过期、未来记录均未改变结果。
- `q07` MiniSearch 把第二条直接答案排得更靠前，`q08` 仅 TS 在前三条找到负责人。两题涉及同一对平分文档。事后只交换它们的 ID 并按原内容评分，两条线逐题持平。预算 64 的胶囊 ID 全部相同。两边都漏掉 `q05`、`q12` 两条中文查询。选型主要依据是可复用 Rust 回归和消除分叉，样本不足以推断普遍质量优势。
- 按[生成步骤](../../scripts/fixtures/README.md)运行 `teolex2020/aura-memory@739081e6d9c5ed3b1411f97ac27ea663be36e29f`，Rust 1.100.1 两次重放输出逐字节相同。`pnpm run verify` 覆盖[原始样本](../../packages/service-memory/tests/golden.test.ts)、[多文档对照](../../packages/service-memory/tests/lexical-quality.test.ts)和[下推替身](../../packages/service-memory/tests/retrieval.test.ts)。切换前无参客户端首条分数为 `0.4315231086776713`，切换后为 `0.28768211603164673`。新增 21 题全部 53 个分数及命中顺序与 Rust 严格相等。
- 按[独立消费步骤](../../packages/service-memory/README.md)以 `vp build --target es2023` 构建，Node 和 Chromium 156.0.8078.79 实跑默认层的 41 组查询，与上游一致。两条线 21 题的命中及胶囊 ID 均与各自 Node 结果一致。示例业务脚本 gzip 后，无参客户端 50.96 kB，显式 `createMemory(MiniSearchMemory)` 57.16 kB，后者保留两套实现。直接用 Effect 提供 `MemoryLive` 和 `MiniSearchMemory` 分别为 49.86 kB 和 37.95 kB。均另有加载入口 1.17 kB。CI 只打包和检查浏览器语法。未测实际应用增量、其他引擎、大库吞吐或持久化。

## 回滚与复查条件

旧调用方依赖原次序时显式选 MiniSearch，并重新校准分数阈值。直接查询在作用域、排序或事务上不满足契约时停止装配该能力，改用可提供 `read` 的实现。出现真实语料回归、重建热点或宿主持久化需求时，用同一批查询重新测量。若 MiniSearch 没有独立使用场景，可移除适配器、出口及依赖，保留差异记录。
