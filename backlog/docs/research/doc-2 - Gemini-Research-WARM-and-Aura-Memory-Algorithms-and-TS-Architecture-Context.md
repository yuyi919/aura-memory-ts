---
id: doc-2
title: Gemini Research - WARM and Aura-Memory Algorithms and TS Architecture Context
type: other
created_date: '2026-12-21T06:03:13Z'
updated_date: '2026-12-21T06:05:44Z'
---
# WARM 与 Aura-Memory 算法深度调研及纯 TS 重写讨论上下文（Gemini）

- **调研日期**: 2026-12-20
- **关联里程碑**: `m-0` (`M0: Aura-Memory Pure TS Rewrite`)
- **上游锚定基线**:
  - `writerslogic/warm` @ `86305547eef3173917ad1405aba65b69b762cacd`
  - `teolex2020/aura-memory` @ `739081e6d9c5ed3b1411f97ac27ea663be36e29f` (v1.65.0)
- **调研范围约束**: 聚焦实现原理、数据结构与可移植算法，刻意排除底层性能优化（SIMD/allocator/cache）与安全加密（AES/ChaCha/Argon2/Ed25519/RBAC/COSE/LWE）；目标语言为纯 TypeScript，不引入 Rust/WASM。

## 一、核心定位对比

| 维度 | `writerslogic/warm` | `teolex2020/aura-memory` |
|---|---|---|
| **核心范式** | 两套松耦合引擎：混合文档检索 + VSA 向量符号代数库 + 树状 Experience Core | 纯确定性、零 Embedding、零 LLM 的认知记忆运行时 |
| **检索信号与融合** | BM25 + 稠密向量余弦/ANN（`QGraph`）；`blend`（min-max）与 RRF（$k=60$） | BM25 + MinHash LSH 字符 3-gram + 65K-bit SDR + Tag；RRF（$k=60$）+ 2 跳图扩散 + 信任时效 + 4 层有界重排 |
| **核心可移植算法** | `PhaseHVec` (qFHRR)、`PhaseResonator`、`EntangledHVec`、`RoleRegistry`、Hopfield $\alpha$-entmax、Hash-consed 树切片 | BM25/MinHash/SDR 多路召回、二分图矛盾消解、激活/共激活衰减、概念/因果/策略浮现、双时态审计图、Loss-aware 打包 |
| **外部 ML 依赖** | 语义检索依赖外部向量或可选本地模型；VSA 与词法层零依赖 | 核心 100% 零依赖；仅保留两个可选外部回调钩子（Embedding 叠加层、Claim 确定性分类器） |
| **纯 TS 重写难度** | 除 `QGraph`（难）与本地推理（需替换）外均为低到中等 | 全栈核心算法均为低到中等 |

## 二、`writerslogic/warm` 核心实现与可移植算法

1. **文档检索层与 VSA 层解耦**：[`docs/concepts.md`](https://github.com/writerslogic/warm/blob/86305547eef3173917ad1405aba65b69b762cacd/docs/concepts.md) 明确说明文档检索不读取超向量，而是标准 BM25（`k1=1.2, b=0.75`，扁平布尔查询 `+Must`/`-MustNot`/`Should`）+ 稠密余弦 + min-max/RRF 融合。
2. **双时态记忆层（`memory_api/`）**：Fact 即普通文档，记忆元数据存在 `_mem` 键中；区分 Valid Time 与 Knowledge Time，支持 `ExplicitOnly` / `LatestBySubject`（支持乱序到达）与可选 `ExponentialRecency`。
3. **VSA / 全息记忆算法库**：
   - **`PhaseHVec`（qFHRR，$\mathbb{Z}_N^D$）**：Bind $(a+b)\bmod N$、Unbind $(a+N-b)\bmod N$、余弦相似度、顺序无关定点整数累加 Bundle（`SCALE = 1 << 14`）。
   - **`PhaseResonator`**：迭代共轭解绑 + 码本投影 + 量化 `atan2` snap；实测源码中 `convergence_threshold` 未被使用，真正终止条件是 `argmax` 连续 3 轮不变（`stable >= 3`）。
   - **`EntangledHVec` + `RoleRegistry`**：稀疏有序索引（$\rho=1/256$）、Jaccard 相似度、循环移位打破 XOR 交换律（`subject=0, relation=1, object=3`）、Achlioptas 三值随机投影 `from_dense` 与滑动窗口 `from_scalar`。
   - **`Hopfield`（HFYN）**：$\beta=100, \alpha=2.0$ 的 `sparsemax`（$O(n \log n)$ 欧氏单纯形投影）与 `entmax_1.5`（64 步二分）。
4. **Experience Core & Conversation Memory**（后续里程碑重点候选，参考 `doc-3`）：`TermStore` Hash-consing 子树去重、`regions.rs` 按 `UNIT_MAX = 1500` 字符与 3 层 breadcrumb 切片、`effects.rs` 模板引用计数、`procedures.rs`（从成功路径归纳 Procedure 并用反例修订前置条件/退役），以及 `conversation.rs:premises()`（检索单元与上下文恢复单元解耦）。

## 三、`teolex2020/aura-memory` 核心实现与可移植算法

1. **四级记忆与结果路由状态**：`Working (0.80) / Decisions (0.90) / Domain (0.95) / Identity (0.99)`；`RouteStateClass` 中 `Refuted` 为永久伤疤（衰减保留率 `1.0`），`Confirmed=0.98`，`EvidenceDebt=0.90`，`Candidate=0.80`。
2. **零嵌入四路召回 + RRF + 图扩散 + 信任时效**：
   - BM25（查询词先去重排序再累加 + `xxh3_64` 平局键）、MinHash LSH 字符 3-gram（128 组线性哈希 $\bmod (2^{31}-1)$）、65,536-bit SDR（Protected/General 双区、quad=20/tri=2/bi=1、SplitMix64 密度上限、Tanimoto）、Tag 精确匹配；不可信来源组每路上限 `2`。
   - RRF（$k=60$，`family` 默认模式）→ 2 跳 `graph_walk`（`damping=0.6`, max 30）与 3 跳 `causal_walk` → 信任时效加权 `rrf * strength * effective_trust`（`age_hours` 向下取整到整小时防漂移，不可信重复按 $0.5^{\text{surplus}}$ 折扣）。
3. **激活、共激活、双轨衰减与显著性**（已按源码 `record.rs` / `maintenance_service.rs` 核对修正）：
   - **激活与负反馈护栏**（`record.rs:L328-L353`）：EMA 激活速率（$\alpha=0.3$），且仅当 `feedback_negative <= feedback_positive` 时才提升 `strength = min(strength + 0.2, 1.0)`（防止误召回自增强）。
   - **共激活与边权重衰减**：Top-10 共召回边权重强化 $w + 0.05(1-w)$；维护周期（`maintenance_service.rs:L116-L129`）删除 `< 0.05` 或指向归档节点的边，并对其余存活边乘以 **`0.99`**。
   - **两个独立衰减方法（勿混写）**：
     - `apply_decay()`（`record.rs:L361-L371`）：旧版按 `Level` + 激活频率向 `0.999` 插值并叠加 `0.03 * salience`。
     - `apply_route_state_decay()`（`record.rs:L413-L424`）：**`maintenance_service.rs:L104` 实际调用路径**，严格按 `RouteStateClass` 分层衰减（`Refuted=1.0`, `Confirmed=0.98`, `EvidenceDebt=0.90`, `Candidate=0.80`；`pinned` 或 `Identity` 为 `1.0`），不看访问频率，并对 `Refuted` 伤疤启用防归档保护（`L112`）。
   - **显著性**：正则强度 + 归一化词级香农熵 `SalienceScorer`（$\Psi \in [0, 10]$）。
4. **矛盾治理与受控晋升**：
   - 信念假设打分刻意锚定 **`valid_from ?? created_at`**（严禁使用 `last_activated`，防止过时规则自增强死循环）。
   - BFS 二染色二分图冲突消解：仅单连通二分分量拆分竞争假设，奇环保持 `Unresolved`；晋升至 `Domain`/`Identity` 对 `contradiction` / `conflict_mass > 0` / `volatility >= 0.20` 硬拦截。
5. **高阶浮现与 4 层有界重排**：Concept 聚类（`MAX_PARTITION=80`）、Causal 挖掘（7 天窗口 / 24h 分桶、`MAX_EDGES=5000`、`MAX_SUCCESSORS=16`）、Policy 确定性只读模板、零 LLM Insights；重排依次叠加 Belief (`±5%`) → Concept (`±4%`) → Causal (`±3%`) → Policy (`±2%`)，单条排名偏移硬限 **`±2` 位**。
6. **双时态审计图与 Loss-Aware 打包**：`AuditGraph` 从 `Record.metadata`（`aura.audit.v1.*`）动态重建；`ContextCapsule` 按 9 级类别优先级（`RefutationScar=1000` 居首）只读打包，原样保护 `ActiveGoal` 与代码/JSON，剥离 4 个固定废话前缀并计算 SHA-256 哈希。

## 四、Rust → 纯 TypeScript 关键避坑清单

- **64 位整数运算**：JS 位运算会截断为有符号 32 位，MinHash $(a x + b) \bmod (2^{31}-1)$ 与 SDR/SplitMix64 位旋转必须使用 `BigInt` / `BigInt.asUintN(64, ...)`。
- **欧氏取模与舍入**：JS `%` 为带符号取余，需写成 `((x % n) + n) % n`；`Math.round` 对 `.5` 向 $+\infty$ 舍入而 Rust 远离 0。
- **Unicode 与字节偏移**：JS `\b` 对非 ASCII 失效，分词与确定性规则须用 `/\p{L}/u`；UTF-8 字节 3-gram 须用 `TextEncoder`。
- **确定性**：BM25 查询词必须先去重排序；`age_hours` 向下取整到整小时；使用可注入 `Clock` 与确定性 PRNG。

## 五、本轮讨论敲定的工程架构共识（用于指导 `m-0` 编排）

1. **优先重写 `aura-memory`（Milestone `m-0`）**：按文件/模块级冻结 `aura-memory@739081e6` 全部 89 个文件（45 PORT / 13 SELECTIVE / 31 DROP），通过 `@upstream <repo>@<sha>:<path>:L<start>-L<end>` 与 6 道强制审查门禁防止静默偏移。
2. **存储重构原则（`decision-3`）**：不复刻 Aura 的自定义二进制/mmap/WAL 存储引擎，不做过度通用或为性能自研的存储后端；优先采用现成 TS 生态方案（Node 侧 `node:sqlite`/`better-sqlite3` + Drizzle、浏览器侧 IndexedDB/Dexie、测试侧 `InMemoryStorageLayer`）。
3. **Effect v4 顶层 Context 拆分（`decision-4`）**：初期严格收敛为 **3 个粗粒度 `Context.Service`**——**`Storage`** / **`Algorithm`** / **`LLM`**（默认提供零依赖 `DefaultNoopLlmLayer`），不提前拆碎微接口，后续若改路线（如引入 `warm` 的 VSA 或 Experience Procedures）再按需细分组合。
4. **模板与工作流集成**：基于 `yuyi919/ts-workspace-template`（`4b0bb35c`）落地，从 `yuyi919/workflow-skills` 覆盖/安装 `backlog-workflow`、`vite-plus-workflow`、`effect-ts`、`domain-modeling`、`grilling`、`brainstorming`，严格遵守 `tests/docs-drift.test.ts` 与 `backlog doctor` 约束。
