# 架构与依赖方向

```text
apps/web ─┐
          ├─> packages/contract（协议）
apps/server┘
apps/web ─┐
          ├─> packages/shared（纯工具）
apps/server┘
```

- Web 只认识公开协议与纯工具，不引用 Server 源码。API 是运行时边界；Client 对未知响应做合同解码，Server 验证输入。健康检查和不存在的 API 路径不伪装成页面。
- Server 的 `createApp` 不启动监听；`server.ts` 管理端口、信号与静态目录。测试可用临时端口。构建包含应用及其运行时第三方依赖，Node 内置模块由 Node 提供。
- 每个 workspace 都有自己的 `tsconfig.json`。共享源码包不声明 DOM/Node 全局；Web 启用 DOM，工具配置仍可使用 Node 类型。Server 无 DOM。根项目负责全局工具和边界测试。新增包遵守同一约定。
- `packages/*` 统一用 `vite.config.ts` 的 `pack` 构建。默认 `unbundle: true` 保留模块结构，生成 ESM 和声明，`exports.enabled: true` 管理公开出口；只有 `entry` 指定的入口公开，不把内部文件全暴露出去。应用从生成的 `dist` 消费，不配指向源码的替代导出。见 [ADR 0002](adr/0002-packed-shared-packages.md)。
- 现有 `apps/server`、`apps/web`、`packages/contract` 与 `packages/shared`（含基于 Effect UI + oRPC v2 的 Todo 示例，见 [ADR 0003](adr/0003-effect-ui-orpc.md)）作为后续 Aura Memory 服务实现与交互式 Playground 的脚手架预留。

## Aura Memory 重写边界

- [源码清单](../backlog/docs/plans/doc-1%20-%20Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md)按文件分类。89 个 Rust 源文件中，44 个完整移植，14 个选择性移植，31 个不移植原实现。后者包括 6 个由现成存储方案接管的文件。清单中的 TS 路径为规划主落点，随实际功能建包。
- [ADR 0004](adr/0004-forma-effect-service-isolation.md) 确立 Forma 编排、纯 TS 算法和宿主 I/O 的分工。[ADR 0006](adr/0006-vertical-delivery.md) 约定按真实调用方提取共享契约。`Storage`、`Algorithm`、`LLM` 是三个可扩展方向，按使用时机引入。跨包契约归 `packages/contract`，应用的宿主资源由 `apps/server` 统一装配。
- [`packages/service-memory`](../packages/service-memory/README.md) 是平台中立的独立包。单个 Forma 模块描述局部记录、服务和流程。手写门面先验证输入，默认在同一运行时装配 `Storage` 和 `Algorithm`。默认不调用外部模型。[ADR 0013](adr/0013-optional-embedding-fusion.md) 允许在同包内显式注入 `LLM`，把可选向量与四路候选融合。`apps/web` 继续只消费公开协议与纯工具，浏览器兼容性由独立消费者验证。
- `pnpm run demo:memory` 先构建服务，再运行包根的 [demo.mjs](../packages/service-memory/demo.mjs)。宿主只从 `@aura-memory/service-memory` 公开入口导入并负责打印、关闭。核心与生成代码在 `src/` 内，相对导入不能越出该目录。示例、测试和构建配置都不能被核心反向引用。见[导入检查](../tests/workspace.test.ts)。
- [ADR 0005](adr/0005-algorithm-library-adoption-boundaries.md) 规定按契约复用算法库。[ADR 0007](adr/0007-memory-slice-runtime.md) 选择内存 Map、可切换的词法检索 Layer 与 Unicode 标量估算。[ADR 0008](adr/0008-lexical-default-and-storage-search.md) 将测试和运行时统一为纯 TS BM25，平局键复用 `shared` 的 UTF-8 编码。MiniSearch 由调用方显式选择。浏览器持久化预留 IndexedDB。
- [ADR 0009](adr/0009-node-sqlite-fts5.md) 将 `node:sqlite` 与 FTS5 放入 [`packages/infra-storage-node`](../packages/infra-storage-node/README.md)。它只通过记忆服务的公开入口提供 `Storage`。Node 调用方负责提供路径、组合 Layer 和关闭客户端，浏览器与平台中立核心均不依赖此包。持久层只保存记忆记录及词法倒排，宿主可关闭下推重用核心排名。

```text
createMemory() 或调用方提供的 Effect Layer
  └─> 公开门面校验 → Forma 编排
       ├─> remember → Storage.save
       ├─> recall → 词法查询 ┬─> Storage.search（提供时直接返回命中）
       │                     └─> Storage.read → Algorithm.rank（无 search 时）
       └─> contextCapsule → recall → Algorithm.pack
```

[ADR 0010](adr/0010-in-memory-multisignal.md) 允许显式装配 `MultiSignalMemory`。内存 `Algorithm.rank` 在可见记录中收集 SDR、BM25、字节 3-gram 及[可选标签](adr/0012-tag-jaccard.md)候选并按 RRF 融合，保持默认 BM25。[ADR 0014](adr/0014-recall-expansion.md) 允许在可见集内通过可信节点快照显式启用两跳关联与三跳因果追溯。[ADR 0015](adr/0015-recall-trust.md) 通过 Effect 时钟和受信来源快照控制候选保护、时效与重复折减。[ADR 0011](adr/0011-scoped-lexical-index.md) 规定两种路径各自按算法实例维护可见 BM25 倒排索引。实现与索引全部在平台中立的记忆服务内。提供 `Storage.search` 时仍由宿主返回完整页面。

[ADR 0031](adr/0031-explicit-claim-classification.md) 在同一 `LLM` 上提供显式陈述分类。默认规则离线运行，写入和召回不调用分类器，身份短语命中不触发晋升。

[ADR 0016](adr/0016-temporal-recall.md) 允许显式装配 `makeTemporalMemory`。独立内存实例持有写入时间与活动状态。同域索引保留全量统计，`recallAsOf` 只查业务有效性，`recallAt` 再检查系统写入时间并在命中后激活前十条。

[ADR 0017](adr/0017-provenance-credibility.md) 在时态层显式提供来源重排。先按准入页激活再调分，已有结果可只读重排。域名信誉独立计算。

[ADR 0080](adr/0080-cognitive-recall-admission.md) 允许在多路 Algorithm 上显式传入同域证据。当前召回按信任、信念、概念、因果、策略顺序处理。启用信念层时在截断与激活前移除已决失利者和已证伪赢家。历史检索与宿主完整下推不经过该入口。

[ADR 0018](adr/0018-trusted-write-provenance.md) 允许宿主在时态实例上选配写入渠道。记录与来源同时发布，召回读取写入时保留的两位小数信任值。

[ADR 0019](adr/0019-structural-relations.md) 允许可信宿主将同域家庭和项目关系转换为双向节点快照，检查后交给多路召回。普通写入不构建关系。

[ADR 0020](adr/0020-recall-sessions.md) 允许宿主在同一时态实例内显式跟踪会话。每页只登记按来源调分前激活的前十条，结束或主动清理超时会话时仅在域内配对。

[ADR 0021](adr/0021-associative-tags.md) 允许时态实例显式启用共享标签建边。标签热度按实例计数，连接仅在同域生成。默认关闭。

[ADR 0022](adr/0022-minhash-pair-inspection.md) 为单域快照提供只读的 MinHash 近似配对。它与在线检索复用签名，不执行删除或合并。维护预演按 [ADR 0081](adr/0081-bounded-maintenance-pairs.md) 单独统计候选并限制比较量，只合并已确认孤立且可互换的副本。

[ADR 0023](adr/0023-graph-mutations.md) 约定隔离的单域图维护。宿主原子追加成功后才更新记录和派生索引，不接管在线存储。

`packages/service-forma-spike` 保留最小兼容性试验。跨包 Forma 生成尚待实测。
