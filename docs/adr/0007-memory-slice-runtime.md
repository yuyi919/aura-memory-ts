# ADR 0007 · 首轮内存存储、词法召回与胶囊预算

状态：采纳

> [ADR 0008](0008-lexical-default-and-storage-search.md) 已更新默认实现和存储查询边界。本文保留首轮选择和当时的实测数据。

## 背景与约束

[ADR 0006](0006-vertical-delivery.md) 要求首轮能从真实写入得到可追溯、有预算上限的上下文。以 `3530c8f` 为工作区基线。目标是小型本地集合、Node 26 与浏览器共用，不预设数据库、模型服务或原生扩展。对照上游 `teolex2020/aura-memory@739081e6d9c5ed3b1411f97ac27ea663be36e29f`。

## 候选与取舍

| 选择点 | 候选和代价                                                                                                                                    | 最终选择与原因                                                                                                                                  |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 编排   | 跨包 Forma 链接尚未验证。直接用 Effect 可避免生成步骤                                                                                         | 单模块 Forma 能表达保存、查询和调用召回后打包，三步共用服务标签和错误通道。保留既有生成链，避免跨包链接                                         |
| 存储   | SQLite 和 IndexedDB 需要宿主生命周期与事务。拼接字符串键可能混淆命名空间和 ID                                                                 | 每次建层分配按命名空间、ID 两级索引的 Map。单进程内可重复测试，不提供重启持久性                                                                 |
| 召回   | 只用 MiniSearch 无法重放原始分数和顺序。只用 TS 会失去现有运行路径和比较基线。                                                                | 两个 Effect Layer 共用 `Algorithm` 服务。纯 TS BM25 用于对齐测试，保留 `minisearch@7.3.0` 作为独立对照与现有运行时默认。                        |
| 分词   | 宿主 Unicode 版本会改变分词及大小写。只给 Node 26 补差量会依赖浏览器数据版本。                                                                | 从生成样本的 Rust 工具链导出 Unicode 18 词字符与小写表。纯 TS 路径使用固定数据，MiniSearch 保留宿主语义。                                       |
| 平局键 | `xxh3-ts@3.1.0` 声明只提供依赖 `Buffer` 的 XXH3-128。`pure-xxhash@0.1.0` 在加载时创建 `TextEncoder`。两者均不满足纯 ES2023 下的同步 XXH3-64。 | 仅移植无种子的 XXH3-64 单次调用，复用 `shared` 的 UTF-8 编码。遇到平局才计算，按原文在一次排序内复用。                                          |
| IDF    | `Math.fround(Math.log(x))` 在部分输入上偏离 Rust 样本一个最小浮点间距。                                                                       | 采用 Arm 的单精度对数算法，只处理 IDF 所需的有限 `f32` 输入 `x ≥ 1`。保留[来源与许可证](../../packages/service-memory/THIRD-PARTY-NOTICES.md)。 |
| 胶囊   | `gpt-tokenizer` 适合宿主模型计费，编码、消息开销及体积均会改变结果。直接按 JS 字符串长度切片可能截断代理对                                    | 复用上游的 Unicode 标量估算与省略号规则。无需词表，能用真实 Rust 样本直接验证边界                                                               |

## 决策与非目标

- ID 由调用方提供。同一命名空间内重复写入报错且不覆盖原值，不同命名空间可复用 ID。命名空间是数据分区，调用方负责授权。只接收约定的基础字段，业务时间使用有限 Unix 秒，区间为 `[validFrom, validUntil)`。
- [两条检索路径](../../packages/service-memory/src/layers.ts)共享 `Algorithm.rank` 和胶囊打包。`createMemory(Bm25Memory)` 组合 `InMemoryStorage` 与 `Bm25Algorithm`，是回归、Golden Fixtures 和独立消费测试的默认选择。无参 `createMemory()` 与宿主示例沿用 `MemoryLive`，其中 `LexicalAlgorithm` 保留为 `MiniSearchAlgorithm` 的别名。切换 Layer 无需修改 Forma、门面或存储。按 [ADR 0006](0006-vertical-delivery.md) 复查拆包条件，两个实现共用同一服务契约和调用方，当前用独立文件与 Layer 隔离。
- 先选单一命名空间内有效的记录，再在正文内提取连续的 Unicode `Alphabetic`、`Number` 和下划线，按词转小写，不做 NFC/NFKC 或中文分词。仅匹配完整词。每次按候选集重建，成本随正文总量增长。上游 `LexicalIndex` 本身不筛时间，比较时传入同一可见集。首轮不提供增量索引、多命名空间联合查询或独立的 `local_stats` 开关。
- [纯 TS BM25](../../packages/service-memory/src/bm25.ts) 按 Rust 字符串顺序排序查询词并去重。统计所有有词文档，重复词计入长度和词频。算法内部对无词查询、空集合、零限量返回空（公开接口要求限量为 1 至 100），跳过无命中词。`avgdl = max(1, totalLength / N)`，`IDF = ln(1 + (N - df + 0.5) / (df + 0.5))`。`k1 = 1.2`、`b = 0.75`，分母下限为 `f32::EPSILON`，逐步按 `f32` 舍入，按固定词序累加。先按得分降序，再按正文原始 UTF-8 的无符号 XXH3-64、ID 的 UTF-8 字节序依次升序，最后截取前 K 条。
- [MiniSearch](../../packages/service-memory/src/minisearch.ts) 使用 BM25+ 默认参数 `k=1.2, b=0.7, d=0.5`，按不同词的数量计算字段长度，还考虑匹配词数。平分按 ID 的 UTF-16 码元升序。分数和排名差异会影响阈值及胶囊中保留的正文。
- 胶囊按本次召回顺序打包。预算为 1 到 32768 的整数，越界直接报错，上游对其钳制。剩余不超过 24 时停止，每条预留 16，再按正文每 4 个 Unicode 标量估算 1 个 token，向上取整，截断保留省略号。遗漏数只统计本次限量召回中未装入的条目。预算约束针对估算值，不能用作模型计费或完整提示词保证。未覆盖上游分类优先级、压缩与哈希。

## 可重复证据

- 在 Linux x64 上用 Node 26.15.0、pnpm 12.29.0、TS 7.1.2、Vite+ 1.10.0 核对。独立临时包安装 `minisearch@7.3.0`，`pnpm peers check`、裸 ESM 导入与 ES2023、`types: []`、`skipLibCheck: false` 的声明检查通过。仅包含索引和探针的浏览器入口经 `vp build --target es2023` 打包为 19.40 kB（gzip 6.42 kB）。
- 输入 `deployment failed with ERR_AUTH_431`、`deployment 431`、`今天吃苹果`。查询 `ERR_AUTH_431` 时默认分词命中前两条，保留下划线后只命中第一条。查询 `苹果` 无命中。Node 与 Chromium 156 上四种查询的命中及顺序相同，所见分数末位差最大约 `2.22e-16`。不承诺任意语料逐位相等。
- [记忆服务复现步骤](../../packages/service-memory/README.md)覆盖生成漂移、严格类型、独立消费和浏览器构建。`forma check spec/memory.lisp` 输出 `0 errors, 0 warnings`。完整模块交给 `generateEffectProgram` 时，`0.22.0` 对末尾 `export` 报 `mechanics/top-level-form`。沿用 [Spike](../../packages/service-forma-spike/README.md) 的单程序适配，核对清单后只移除这条声明。`vp pack` 的 ESM 和声明无需 Forma 运行时。跨模块链接仍未验证。
- 单独消费打包后的 `createMemory` 时，TS 7.1.2 按仓库 `lib: ["ES2023"]`、`types: []`、`skipLibCheck: true` 的配置通过。保持相同环境并关闭 `skipLibCheck`，`effect@4.2.1/dist/Channel.d.ts` 等声明缺少 `ReadableStream` 等宿主类型，报 `TS2304`。补入 DOM 后完整声明检查通过。沿用纯源码配置，避免将 DOM 全局引入算法层。需要全量声明检查的消费者应提供宿主类型。[复现方法](../../packages/service-memory/README.md)区分这三种情况。
- 通过 `pnpm run demo:memory` 与独立浏览器入口运行相同的两个分区写入。Chromium 156.0.8078.79 与 Node 的 JSON 一致。`vp build --target es2023` 生成的示例脚本含 Effect、MiniSearch 与服务，共 114.74 kB（gzip 38.60 kB），另有加载入口 2.44 kB（gzip 1.17 kB）。这是该示例的构建结果，未测生产应用增量、大库延迟或长期内存占用。

按[上游样本生成说明](../../scripts/fixtures/README.md)在 Linux x64、glibc 2.41、Rust 1.100.1 上重放固定提交。`pnpm exec vp test run packages/service-memory/tests` 覆盖以下对照。

- [原始样本](../../packages/service-memory/tests/golden.test.ts)保持不变。3 个预算案例与 1 组双文档排名逐项严格相等。预算 24、25、26 分别消耗 0、25、26，预算 25 在 🌌 后添加省略号。
- [扩展样本](../../packages/service-memory/tests/bm25.test.ts)含 16 组 Rust 查询，覆盖大小写、无兼容归一化、重复词、统计作用域、空结果、并列与截取。正序、倒序输入均逐项相等。另验 24 个 `Record::tie_key` 值，长度覆盖 0 至 2049 字节。Node 26 和 Chromium 156 实跑打包后的服务，20 组查询均与 Rust 原值一致。常规 CI 只在 Node 重放和构建浏览器入口。
- Rust 1.100.1 使用 Unicode 18，Node 26.15.0 使用 Unicode 17。后者的内建词字符类遗漏 12833 个码点，如 `U+0558`。固定数据后所有 1112064 个标量与 161940 个词字符的 Sigma 上下文检查通过。字符键曾被压缩器改写为 Chromium 156 无法解析的标识符，改用码点数字键。`pnpm run test:packages` 同时打包两条路径并用 Node 解析压缩脚本，常规示例可移除未使用的对齐 Layer。
- 查询 `𐀀 ｚ a` 时，按 UTF-8 顺序累加首项得分为 `1.518398404121399`。换作 JS 默认排序会得到 `1.5183982849121094`，扩展样本逐项锁定原值。
- `N = df = 17` 时，Rust 返回 `0.028170932084321976`，直接对 JS 对数舍入得到 `0.028170933946967125`。对 `1 ≤ df ≤ N ≤ 1024` 的 524800 组 IDF 对数输入做位比较，直接舍入有 5318 处偏差，`idfLog` 为 0。该扫描只比较对数步骤。换 Rust 数学库或 Unicode 版本仍需重新核验。
- [MiniSearch 对照测试](../../packages/service-memory/tests/minisearch.test.ts)只对自身分数使用绝对误差 `tolerance = 5e-13`，显式断言与 Rust 的顺序反转。下表查询均为 `aurora`。

| 语料                       | Rust BM25 与纯 TS           | MiniSearch 7.3.0            | 影响                                       |
| -------------------------- | --------------------------- | --------------------------- | ------------------------------------------ |
| 一条以 `aurora` 开头的样本 | 0.28768211603164673         | 0.4315231086776713          | ID 相同，分差约 0.143841。旧分数阈值需重估 |
| 两条中的 `aurora`          | 0.22920429706573486（第一） | 0.30007089555671695（第二） | 两条的分数都未平分                         |
| 同组的 `aurora aurora bay` | 0.2197849452495575（第二）  | 0.3216822869870348（第一）  | `limit=1` 时进入胶囊的正文发生改变         |

保留 [ADR 0005](0005-algorithm-library-adoption-boundaries.md) 的拒绝条件。多文档相关性评估和默认运行时选择见 [ADR 0008](0008-lexical-default-and-storage-search.md)。TASK-3.1 的规范化投影和同义词留待后续。

## 回滚与复查条件

若分词、位精度或平局键出现偏差，先把失败输入加入固定提交的 Rust 对照。可独立回退任一 Layer，保持原始夹具和差异测试。若重建成为热点，先在同一批输入上比较增量索引的成本和排序，再决定默认策略。若出现持久化或多进程需求，通过 Storage 更换宿主适配器，另验事务、恢复和迁移。
