# ADR 0005 · Aura Memory 算法库采用边界

状态：采纳

## 背景与约束

**第一阶段先跑通记忆流程。** 交付顺序按 [ADR 0006](0006-vertical-delivery.md) 更新。首轮词法与预算算法的最终选择及实测差异见 [ADR 0007](0007-memory-slice-runtime.md)。满足当前契约的方案中，现成包接入和维护更简单就直接用，允许计算精度、分数、排序或分组与 Rust 不同。后续可按实际需要换回自研实现，不预设必须重写或最终逐项对齐。

- decision-1 按 44 个完整移植、14 个选择性移植、31 个排除或替换划定范围。共享核心保持纯 TS、Node 26 与浏览器通用、零原生依赖，不引入 Rust 或 WASM 绑定。纯 JS/TS 库也要检查传递依赖。算法包继承 `lib: ["ES2023"]`、`types: []`，禁止 Node 内置模块、Buffer 和 DOM 全局类型。
- decision-2 以 [doc-1 源码清单](../../backlog/docs/plans/doc-1%20-%20Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md) 和固定提交为准。保留源码映射、Golden Fixtures 对照和阶段审查。首个闭环按下文区分允许的差异和阻断项。
- decision-3 将持久化交给现成数据库的 `Storage` Layer。decision-4 只设 `Storage`、`Algorithm`、`LLM` 三轴。Forma 负责契约、流程与错误编排，确定性算法留在纯 TS，宿主负责 I/O 与资源生命周期。

## 候选与取舍

### 推荐直接复用的 JS/TS 原语

Graphology 先作为宿主候选。0.26.0 的 `dist/graphology.mjs` 裸导入 `events`，Node 会解析到内置模块，浏览器实测使用了显式别名。纯算法包准入仍待验证，不能据此认定默认导入符合双端约束。

| 候选                                  | 复用范围与收益                                                                                                                               | 必须由 Aura 控制的边界                                                                                                                  |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `graphology` + `graphology-traversal` | 为 `graph.rs`、`topology.rs`、`audit_graph.rs` 提供有向图、多重图、出入度索引和邻居遍历，减少双端邻接表维护。可辅助 `recall.rs` 的两跳扩散。 | 会话共激活、命名空间、连接上限、边权、审计可见性和逐跳打分由 TS 控制。普通 BFS 的首次访问不能决定获胜路径。                             |
| `graphology-communities-louvain`      | 与 Sigma.js 共用 Graphology 数据模型，Playground 可直接做探索性社区划分，省去自写 Louvain。                                                  | `concept.rs` 的概念发现使用带条件的并查集。若用 Louvain 近似分组，需固定随机源，记录成员、概念浮现和召回变化，验证晋升规则后才能写回。  |
| `gpt-tokenizer`                       | 纯 TS，无 WASM 初始化。宿主可用 `countTokens` 和 `isWithinTokenLimit` 对指定模型编码的最终提示词做精确预算检查，减少字符或词数近似误差。     | `context_capsule.rs` 若改用模型计数，Loss-Aware 选取、截断、报告与摘要会变化。需明确编码、特殊 token 和消息开销。类型与体积风险见下文。 |

### 暂缓的 WASM 原语

默认仅在 `Algorithm` Layer 内保留可替换实现。**启用任一 WASM 候选前必须先获确认并修订 decision-1 的适用边界**，保持默认纯 TS 路径可独立运行。

- **稀疏位图**。先比较现成纯 JS/TS 集合库与排序去重的 `Uint32Array` 在倒排文档 ID 上的接入成本。若单库超过十万条且剖析确认集合运算是热点，再比较 `@jeange/roaring-wasm`（Rust roaring，零包依赖）与 `roaring-wasm`（CRoaring）。大规模稀疏集的交、并、差、对称差（AND、OR、AND NOT、XOR）可能快于 JS Set，须连同装载、复制、峰值内存及释放成本测量。宿主负责异常路径清理，如 `roaring-wasm` 的 `.dispose()`。优先替换 `index.rs`、`sdr.rs` 中等价集合操作，保留稀有位筛选、重叠计数与 Tanimoto。
- **64 位非加密哈希**。先比较现成同步纯 JS/TS 实现与手写 BigInt。评估 `xxhash-wasm`（`h64` 返回 bigint）或 `hash-wasm`（内联 base64 WASM，支持 tree-shaking）时，需测短输入吞吐及异步初始化成本，不能从大块数据推断收益。XXH64 与 XXH3 不同，即使同种子也不能互换。`hash-wasm` 另有 `xxhash3`，接口名称无法证明字节、种子与结果一致。若更换哈希，记录碰撞、候选集和签名变化，版本化并重建派生索引，禁止混读旧索引。持久化标识仍须遵守既有契约。

### 检索算法按接入成本选型

- **BM25**。优先试用零依赖、双端通用的 `minisearch`，复用增量索引、前缀及模糊匹配。对照 `lexical.rs`、`canonical.rs`、`synonym.rs` 评估规范化和同义词适配。分词与 BM25+ 参数会改变分数、Top-k 成员和 RRF 排名，首个闭环可接受这些已记录的差异。若隔离、更新和删除需要大量补丁，再比较自研；SQLite FTS5 仅限 Node 宿主。
- **3-gram MinHash + LSH**。比较可维护的现成包与纯 TS BigInt 实现。上游按 UTF-8 字节切窗、每个签名位置单独入桶。按字符切窗或改用多行 band 会改变中文相似度和漏召回率。用中文、短串、重复片段与大整数比较候选集，区分有意采用不同算法和意外溢出。不能仅凭 `ngram.rs` 342 行或 `lexical.rs` 304 行断定手写更省事。

### 认知模块保留领域责任

以下模块由纯 TS 层负责。可用现成包简化计算，例如复用二分图遍历。必须显式维护领域判断、顺序与状态不变量，通用库不能自行决定矛盾消解或受控晋升。

- `belief.rs` 的信念假设打分与 BFS 二分图矛盾消解，以及 `epistemic_runtime.rs`、`salience.rs`、`certainty.rs`、`consolidation.rs`、`gates.rs`、`retention.rs` 的状态演进与门禁。
- `recall.rs` 的四路 RRF（k = 60）、信任与时效打分、信念 → 概念 → 因果 → 策略四层有界重排，每层保留 ±2 位移护栏。
- `causal.rs`、`policy.rs`、`insights.rs`、`neighbor_mass.rs`、`versioning.rs` 的领域推断、邻域计算与版本规则。

## 决策与非目标

### 首个闭环如何验收

用合成数据写入并保存一条记忆，再从同一命名空间召回、装入上下文胶囊并检查输出。另设跨命名空间、空结果、预算不足和存储失败用例。命中顺序不同可以解释并记录；返回其他命名空间的记录、超过约定预算、写入失败却报告成功，均阻断验收。未实现的能力要列明，不能用固定返回值证明流程跑通。

保留 Rust 夹具原值，分别报告流程断言和上游差异。按差异类型记录代表性输入、源码范围、包版本与配置、上游值、实际值、影响和替换条件。例如“你好世界”从 1 变为 2 个 token，可能提前截断并改变摘要。已复核的预期差异可放行，未知偏差需查明；禁止改写期望、扩大容差或跳过失败用例。只有明确要求兼容的字段和行为才以对齐为通过条件。

首个闭环可单独验收。TASK-3.1 的 BM25 公式一致性和 TASK-3.3 的 Tanimoto 精确对齐等既有验收项仍需分别验证，未达标时保持开放，不能凭流程跑通勾选或宣称已完成对应阶段。

### 如何证明更简单

在相同输入、输出契约和失败行为要求下，比较库适配与最小自研方案的依赖、双端构建、转换代码、边界分支、测试和长期维护成本。无需为了选包先写一套完整自研实现。选择自研前先从源码列出规则，用同一组正反例逐条验证自研方案。库侧可用对跑结果或可复现的限制说明成本；证明库不适用仍须证明自研正确。例如两条路径同跳到达时，先遇到低分路径的 BFS 可能漏掉高分路径。若短实现靠省略规则才成立，需明确列为功能取舍，不能据此认定自研更简单。

涉及数值精度、排序、截断、哈希、状态迁移或“自研更简单”这类微妙判断时，开发与独立审查分别使用推理强度至少为 **High** 的子代理。此要求优先于常规审查档位和规格锁定后的降档建议。审查者使用独立上下文，只读核对上游、差异和反例，主动寻找遗漏。宿主不能提供相应档位时说明限制并保留待审状态。

### 替换边界与非目标

按 [ADR 0004](0004-forma-effect-service-isolation.md) 通过 `Algorithm` Layer 替换实现。候选包仅在实现内部使用，`packages/contract` 不暴露库对象。服务子包之间通过契约协作，由 `apps/server` 组合根装配。若 `apps/web` 需要 Sigma.js，只从契约数据重建展示图，不导入服务或 Node 基础设施。禁止把算法写入 Forma 或为每个库新增顶层服务。

遵循[重写工程规范](../REWRITE_STANDARDS.md)，按 ADR 0006 在移植模块、关键规则与库替代点标注完整范围，如 `// @aura-source src/context_capsule.rs:L568-L570`，多段连续标注。UTF-8 使用 `@aura-memory/shared` 的 `encodeUtf8` / `decodeUtf8`。32 位 ID 容器不改变 64 位运算规则，u64 哈希、MinHash 和位图字运算使用 BigInt 与 `& 0xffffffffffffffffn` 显式回绕。

本 ADR 初次选型仅做发布物探针。实际引入依赖的验证另见 ADR 0007。

## 可重复证据

### 固定源码与反例

工作区基线 `6fe7f8aa31444c02d83438b3b61c961bf95ae351`。用 `git -C ../aura-memory rev-parse HEAD` 和 `git -C ../aura-memory status --short` 核实[上游](https://github.com/teolex2020/aura-memory/tree/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src)为 `739081e6d9c5ed3b1411f97ac27ea663be36e29f` 且干净。对照 doc-1 符号起点，用 `nl -ba ../aura-memory/src/context_capsule.rs | sed -n '568,589p'` 等命令补查私有逻辑。下表描述上游行为，供识别差异使用。下列复核范围用于定位规则，移植时按 ADR 0006 对模块、关键规则和库适配器标注范围。

| 上游位置                                                                                                       | 复核结果与应覆盖的反例                                                                                                                                                                                                   |
| -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/graph.rs:L14-L14`、`L63-L143`、`L173-L227`，`src/topology.rs:L53-L88`、`L123-L158`                        | 共激活与自动连接隔离命名空间，自动连接受 50 条上限约束。拓扑 ID 为 FNV-1a u64，双向连接幂等，拒绝自环和非法权重，强化饱和至 1。测试重复连接与越界强化。                                                                  |
| `src/audit_graph.rs:L145-L193`、`L231-L242`                                                                    | 同端点关系要区分边键，保留节点属性、关系、记录时间和可选有效区间。有效但尚未被记录的边不可见。按领域格式显式编解码，缺省字段保持缺省，u64 转字符串。                                                                     |
| `src/recall.rs:L39-L42`、`L404-L466`，`src/concept.rs:L357-L385`、`L913-L998`、`L1029-L1115`                   | 两跳扩散按父分 × 边权 × 0.6，阈值 0.05，最多扩展 30 条。同跳后到的高分路径应胜出，按分数、tie key、ID 排序并过滤强度和命名空间。概念合并受相似度和标签条件约束，不能由模块度推导。                                       |
| `src/context_capsule.rs:L17-L19`、`L249-L249`、`L292-L317`、`L568-L589`                                        | 预算限制在 1–32768，剩余 ≤24 时停止，每条开销 16。内容按 Unicode 标量数除以 4 向上取整，最少 1，截断时为省略号留位。测试 24/25、空串、中文及非 BMP 字符。                                                                |
| `src/lexical.rs:L122-L232`、`src/canonical.rs:L135-L181`，`src/recall.rs:L353-L392`                            | 查询词排序去重，按作用域统计，BM25 用 k1=1.2、b=0.75，平分看内容键再看 ID。`minisearch@7.2.0` 的 `dist/es/index.js` 默认按空白或标点切分，k=1.2、b=0.7、d=0.5。`canonical.rs` 是词项投影，未发现需替换的显式 64 位哈希。 |
| `src/ngram.rs:L10-L14`、`L34-L133`、`L153-L178`，`src/sdr.rs:L152-L158`、`L334-L399`，`src/index.rs:L150-L205` | 归一化后不足 3 字节的非空串整体哈希；“你好”产生 4 个三字节窗口（去重前）。XXH3-64 取低 31 位，固定种子生成系数，默认 128 分量，模 2147483647，按分量命中比例计分。SDR 也用 XXH3，倒排检索按 top-k 限制参与位数。         |

### 不安装依赖的发布物实测

Linux x64，`node -v`、`pnpm -v`、`pnpm exec tsc -v`、`pnpm exec vp --version` 分别为 26.15.0、12.29.0、7.1.2、1.10.0。现有工作区 `pnpm peers check` 通过。TS 7 提供 `tsc`，本仓 `pnpm exec tsgo --version` 找不到独立命令。

1. 在仓外临时目录按固定版本解包 npm 发布物，例如 `curl -fsSL https://registry.npmjs.org/graphology/-/graphology-0.26.0.tgz | tar xz -C graphology --strip-components=1`（先建目录）。未执行安装脚本。用 `node --input-type=module` 直接导入 `graphology@0.26.0/dist/graphology.mjs` 与 `gpt-tokenizer@4.1.2/esm/main.js`。
2. `MultiDirectedGraph` 添加节点 1 和 b、两条不同键的同向边，经 `export()`、JSON 往返和 `from()` 保留两条边与节点、边数值属性。`DirectedGraph` 拒绝第二条边，数字 1 与字符串 "1" 冲突。需分域编码键，禁止让默认自环选项或字符串化决定拓扑语义。`graphology-communities-louvain@2.0.2/index.js` 默认随机遍历、使用 `Math.random`，拒绝真正的混合图。
3. 默认 `o200k_base` 下，`countTokens("你好世界")` 为 2，上游估算为 1。限额 1 时 `isWithinTokenLimit` 对该输入返回 false，对 "hello" 返回 1，对空串返回 0，须显式比较 false。默认遇到 `<|endoftext|>` 抛错。
4. 临时 tsconfig 继承仓库 `tsconfig.base.json`，保留 `exactOptionalPropertyTypes` 和 `verbatimModuleSyntax`，用 paths 指向 `graphology-types@0.24.8/index.d.ts`。直接引用上述图、计数器及 `graphology-traversal@0.3.1`、Louvain 的声明，调用建图、`bfs`、聚类及计数 API。`pnpm exec tsc -p <临时目录>` 通过，追加 `--skipLibCheck false` 后 `BytePairEncodingCore.d.ts:16` 报 TS2304（找不到 `TextDecoder`）。禁止向核心添加 DOM 类型绕过。
5. `pnpm exec vp build <临时目录> --config <临时目录>/vite.config.mjs`，目标 es2023，双入口分别向 globalThis 暴露 `MultiDirectedGraph` 和两个计数函数，显式将 `events` 映射到 `events@3.3.0/events.js`。压缩后图入口 66.70 kB（gzip 13.17 kB），计数入口 2087.58 kB（gzip 1046.18 kB，触发体积告警）。Chromium 156 以 ES 模块加载两段产物，平行边数、中文计数、限额 1 结果为 `[2, 2, false]`。这只覆盖独立入口，未包含遍历、Louvain 或完整应用。

### 未验证项与实施前门禁

- Phase 1 / Phase 2 正式引入前，先确认上述差异，再在获准的隔离工作区用固定版本实际安装。复核维护状态、替代品、传递依赖、裸包 ESM 导出、Graphology 的 events 解析与类型 peer，重跑 `pnpm peers check`。验证 TS 7 声明、`vp pack` 的 tsgo 路径、无源码消费、完整浏览器构建与体积增量、Node 和浏览器行为及 Windows CI。上述发布物探针不能证明安装后兼容。
- 位图与哈希只查阅了 `@jeange/roaring-wasm@0.1.4`、`roaring-wasm@1.1.0`、`xxhash-wasm@1.1.0`、`hash-wasm@4.13.0` 发布说明或声明。未测初始化、吞吐、内存及逐位一致性。MiniSearch 的首轮分数与排序已在 ADR 0007 补测。MinHash 包的维护情况仍需逐项确认。
- TASK-2.3 已补首组实跑夹具和范围反例。新增能力时在 `fixtures/golden/phase-<N>/<module>.json` 记录 schemaVersion、upstreamCommit、sourceAnchor 与 cases。以固定 Rust 输出核验上述反例、BM25 / RRF 分数及排序、哈希与签名、胶囊内容及摘要。浮点显式声明 tolerance，u64 用十进制或 0x 字符串逐位比较。比较用于报告差异，是否阻断按首个闭环的验收规则判定。运行 `pnpm run verify` 并通过阶段审查。

## 回滚与复查条件

若类型泄漏、运行时依赖、体积、维护状态或未解释的夹具偏差阻塞采用，先在本 ADR 记录版本、命令、反例与替代方案，报告并等待确认后再写业务代码。发现更优方案时同样复核。保留契约与 Forma 流程，在组合根切回已验证实现。若包适配成本持续上升或实际召回质量不足，可用同组夹具验证自研替代后再切换。按原版本重建受影响的派生索引，重跑夹具和阶段门禁，禁止通过放宽容差掩盖漂移。
