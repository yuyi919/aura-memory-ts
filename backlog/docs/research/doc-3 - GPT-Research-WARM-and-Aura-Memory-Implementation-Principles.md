---
id: doc-3
title: GPT Research - WARM and Aura-Memory Implementation Principles
type: other
created_date: '2026-12-21T06:03:13Z'
updated_date: '2026-12-21T06:03:13Z'
---
> 来源：用户上传的 ChatGPT 调研报告归档（原剪藏日期：2026-12-20，来源：`https://chatgpt.com/local/6b26a7dd-8c78-83ec-bc1e-cbfa8e0a50a6`）。

#### 你说：

调研一下 [https://github.com/writerslogic/warm](https://github.com/writerslogic/warm) 和 [https://github.com/teolex2020/aura-memory](https://github.com/teolex2020/aura-memory)  
我特别关注它们的实现原理，特别不关注它们对于性能和安全上的考量

## WARM 与 Aura Memory 实现原理调研

我阅读了两个仓库的 Rust 核心源码、相关文档和部分测试用例，重点研究它们如何形成记忆、组织记忆、检索记忆，以及如何通过新的信息改变已有记忆。

本次分析基于以下代码快照，属于静态源码调研，没有实际运行测试或基准测试。

---

## 一、核心结论

两个项目虽然都在解决 AI Agent 的长期记忆问题，但它们对「记忆」的理解有很大差异。

**WARM 更接近一个具有时间语义、版本演化和经验归纳能力的知识存储引擎。**

**Aura Memory 更接近一个具有激活、强化、联想、遗忘和反馈机制的认知系统。**

我认为这是理解两个项目最重要的切入点。

| 维度 | WARM | Aura Memory |
| --- | --- | --- |
| 理论出发点 | 信息检索、时态数据库、符号归纳 | 认知科学、联想记忆、稀疏分布式表示 |
| 基本记忆单元 | Fact / Document | Record |
| 记忆的主要属性 | 内容、主体、有效时间、版本关系 | 内容、层级、强度、连接、证据状态 |
| 记忆组织方式 | 文档索引、事实演化关系、经验结构 | 多级记忆、多个检索索引、关联网络 |
| 记忆更新 | 显式替代或策略驱动的版本演化 | 激活、强化、反馈、替代、晋升 |
| 记忆召回 | 混合检索 + 时间有效性判断 | 多信号融合 + 图扩散 + 状态加权 |
| 召回是否改变记忆 | 普通事实召回基本不改变 | 会改变强度和关联关系 |
| 遗忘 | 显式删除、可配置保留策略 | 基于状态的衰减、归档 |
| 经验学习 | 从重复环境观测中归纳操作过程 | 根据行为结果调整记忆和信念 |
| 是否必须依赖 Embedding | 否 | 否 |
| 是否必须依赖 LLM | 否 | 否 |

如果从研究价值来看，我会特别关注下面几个模块。

| 项目 | 最值得研究的机制 |
| --- | --- |
| WARM | 双时间轴、事实替代、结构化经验记忆、程序性记忆归纳 |
| Aura | SDR 编码、共同激活强化、关联图扩散、证据驱动的记忆生命周期 |

---

## 二、WARM 的实现原理

仓库： [writerslogic/warm](https://github.com/writerslogic/warm)

WARM 全称为 WritersLogic Adaptive Retention & Memory。

它的源码覆盖的技术非常多，包括超维计算、Hopfield 网络、向量索引、知识图谱、经验学习等。

但需要特别注意， **这些技术并没有全部参与它默认的记忆处理流程。**

根据当前源码，最值得研究的是三个相对独立的子系统。

纯文本

`                    WARM                       │         ┌─────────────┼──────────────┐         │             │              │      事实记忆       对话记忆        经验记忆     Fact Memory   Conversation    Experience         │             │              │     时间与版本      对话轮次         结构化观测     事实替代       上下文依赖        动作与结果     有效性判断      来源追踪         操作流程归纳         │             │              │         └──────┬──────┘              │                │                     │            文档检索引擎           经验存储引擎                │                     │                └──────────┬──────────┘                           │                        统一召回`

## 2.1 记忆的数据结构

WARM 的普通事实记忆建立在文档存储之上。

一条记忆可以概念化为下面的数据结构。

TypeScript

`interface Fact {     id: string     text: string      subject?: string     entities?: string[]      ingestTime: number     eventTime?: number      validFrom?: number     validTo?: number      supersedes?: string[]     supersededBy?: string[]      metadata?: object     embedding?: number[] }`

这是根据源码简化后的结构，实际实现将部分属性编码到文档的版本字段或者 \_mem 元数据中。

假设我们要记住：

> Alice 目前居住在上海。

可以表示为：

JSON

`{   "id": "fact-001",   "text": "Alice lives in Shanghai",   "subject": "alice/residence",   "validFrom": 1000,   "ingestTime": 1200 }`

其中最有意思的是 subject 。

它可以表示一个具体的、可能发生变化的事实槽位。

纯文本

`alice/residence alice/employer alice/preferred-language project-a/database project-a/deployment-region`

这让 WARM 可以在不理解自然语言语义的情况下，判断两条记忆是否描述同一项属性。

源码：

- [stamp.rs — 事实的持久化结构](https://github.com/writerslogic/warm/blob/8630554/src/core/memory_api/stamp.rs)
- [types.rs — 记忆数据类型](https://github.com/writerslogic/warm/blob/8630554/src/core/memory_api/types.rs)
- [write.rs — 写入流程](https://github.com/writerslogic/warm/blob/8630554/src/core/memory_api/write.rs)

---

## 2.2 事实演化机制：Supersession

这是 WARM 最值得借鉴的设计之一。

传统 RAG 系统遇到下面的信息时，很容易产生矛盾。

纯文本

`1 月：Alice 住在上海。 3 月：Alice 搬到了北京。 6 月：Alice 搬到了深圳。`

如果直接将三条信息放入向量数据库，查询 Alice 住在哪里时，三条信息都可能被检索出来。

WARM 允许建立明确的事实替代关系。

纯文本

`F1：Alice 住在上海          │          │ superseded by          ▼ F2：Alice 住在北京          │          │ superseded by          ▼ F3：Alice 住在深圳`

此时，每条事实都仍然存在，但具有不同的有效状态。

WARM 提供两种主要策略。

### 策略一：ExplicitOnly

默认策略。

调用方明确指定新事实替代哪一条旧事实。

JSON

`{   "id": "F2",   "text": "Alice lives in Beijing",   "supersedes": ["F1"] }`

### 策略二：LatestBySubject

对于具有相同 subject 的事实，根据事实生效时间自动建立替代关系。

其算法可以简化为：

Python

`def resolve(incoming, existing):     before = latest_fact_before(incoming.effective_time)     after = earliest_fact_after(incoming.effective_time)      if before:         incoming.supersedes.add(before.id)      if after:         incoming.superseded_by.add(after.id)`

这里有一个很重要的细节。

**WARM 支持乱序到达的事实。**

假设系统先收到：

纯文本

`6 月：Alice 住在深圳。`

随后才导入：

纯文本

`3 月：Alice 住在北京。`

北京这条记忆写入时，就会被标记为已被后续事实替代。

它不会因为刚刚写入而成为当前事实。

这一点在仓库的 late\_arriving\_older\_fact\_is\_born\_history 测试中有明确验证。

源码：

- [policy.rs — LatestBySubject 实现](https://github.com/writerslogic/warm/blob/8630554/src/core/memory_api/policy.rs#L77-L125)
- [write.rs — 替代关系构建](https://github.com/writerslogic/warm/blob/8630554/src/core/memory_api/write.rs#L415-L490)
- [memory\_api.rs — 乱序到达测试](https://github.com/writerslogic/warm/blob/8630554/tests/memory_api.rs#L318-L346)

### 我的评价

这个机制解决了长期记忆系统中一个非常实际的问题。

**新旧知识的关系可以被明确表达，不需要每次召回后再让 LLM 判断哪条信息是正确的。**

当然，它依赖上层系统正确地识别 subject ，或者明确提供替代关系。WARM 默认不会自动理解任意两段自然语言是否矛盾。

---

## 2.3 双时间轴记忆：Bitemporal Memory

这是我认为 WARM 对事实记忆最有价值的设计。

WARM 区分两个时间维度。

| 时间 | 含义 |
| --- | --- |
| Valid Time | 这个事实在现实世界中什么时候成立 |
| Knowledge Time | 系统什么时候知道这个事实 |

举一个例子。

纯文本

`3 月 1 日：Alice 实际搬到了北京。 3 月 10 日：Alice 告诉了 AI 这件事。`

于是：

纯文本

`validFrom  = 3 月 1 日 ingestTime = 3 月 10 日`

这时系统能够回答三个不同的问题。

| 查询 | 结果 |
| --- | --- |
| Alice 现在住在哪里 | 北京 |
| 根据今天掌握的信息，Alice 在 3 月 5 日住在哪里 | 北京 |
| 在 3 月 5 日那天，AI 认为 Alice 住在哪里 | 上海 |

对应两个查询参数：

Python

`recall(     query="Alice residence",     as_of="2026-03-05",     known_at="2026-03-05" )`

以上为表达语义的伪代码。

其中：

- as\_of 决定观察现实世界的哪个时间点。
- known\_at 决定允许使用截至哪个时间点获得的信息。

这种设计尤其适合长期运行的 Agent。

例如，Agent 可以回溯：

- 当时为什么做出某个决定？
- 当时掌握了哪些信息？
- 后来获得的信息是否推翻了当时的判断？
- 当前的结论是如何演化出来的？

这实际上为 Agent 提供了一种基于历史知识状态进行推理的基础。

源码：

- [recall.rs — 时间有效性与召回](https://github.com/writerslogic/warm/blob/8630554/src/core/memory_api/recall.rs#L493-L562)
- [memory\_api.rs — 双时间轴测试](https://github.com/writerslogic/warm/blob/8630554/tests/memory_api.rs#L248-L316)

---

## 2.4 WARM 的记忆召回算法

WARM 普通事实记忆的检索流程如下。

纯文本

`                  Query                     │           ┌─────────┴─────────┐           │                   │       BM25 词法检索       Embedding 检索           │                   │           └─────────┬─────────┘                     │                分数或排名融合                     │                候选文档集合                     │                时间有效性判断                     │                事实替代关系判断                     │                  文档去重                     │                时间与历史加权                     │                   Top K`

### 第一阶段：多路检索

主要支持两种检索方式。

- BM25，基于词项频率及逆文档频率。
- Dense Vector，基于 Embedding 的余弦相似度。

它支持两种融合算法。

**归一化加权融合**

$$
S(d)=w_l\hat S_{lexical}(d)+w_s\hat S_{semantic}(d)
$$

**Reciprocal Rank Fusion，RRF**

$$
S(d)=\sum_i\frac{1}{k+rank_i(d)}
$$

普通词法检索不需要模型。

### 第二阶段：事实状态判断

取得候选文档以后，会结合：

- 生效时间
- 失效时间
- 写入时间
- 事实替代关系
- 查询时间

计算事实在指定时间点的状态。

随后根据查询模式决定返回哪些结果。

纯文本

`Current       当前有效的事实 Historical    历史事实 All           包含当前和历史`

### 第三阶段：时间加权

WARM 支持基于半衰期的时间衰减。

$$
R(t)=\max\left(floor,0.5^{\frac{age}{halfLife}}\right)
$$

最终得分可以表示为：

$$
Score=RetrievalScore\times RecencyFactor\times HistoricalFactor
$$

例如，配置 30 天半衰期，忽略最低权重限制。

| 记忆年龄 | 时间权重 |
| --- | --- |
| 0 天 | 1.000 |
| 30 天 | 0.500 |
| 60 天 | 0.250 |
| 90 天 | 0.125 |

需要注意，WARM 默认采用 NoRecency ，不会主动降低旧事实的分数。

这种时间衰减主要作用在查询阶段，原始记忆本身可以保持不变。

源码：

- [documents/search.rs — 文档检索](https://github.com/writerslogic/warm/blob/8630554/src/core/documents/search.rs)
- [memory\_api/recall.rs — 召回排序](https://github.com/writerslogic/warm/blob/8630554/src/core/memory_api/recall.rs)
- [policy.rs — 时间衰减策略](https://github.com/writerslogic/warm/blob/8630554/src/core/memory_api/policy.rs#L126-L200)

---

## 2.5 WARM 的对话记忆

WARM 专门为对话设计了一套记忆处理机制。

这部分很值得做聊天 Agent 的开发者关注。

普通 RAG 经常将对话直接切块。

纯文本

`User：我计划去日本旅行。 Assistant：你希望什么时候去？ User：五月份。 Assistant：推荐北海道。`

如果单独检索出：

> 五月份。

这条信息几乎没有独立意义。

WARM 的 Conversation Memory 会保留对话的结构信息。

包括：

- Session ID
- 对话版本
- Turn Index
- Role
- Round
- Premises

其中 Premises 是一个很有意思的设计。

它表示理解当前消息所需要的前置消息。

纯文本

`T1 User：我计划去日本旅行。       │       ▼ T2 Assistant：什么时候去？       │       ▼ T3 User：五月份。       │       ▼ T4 Assistant：推荐北海道。`

当 T3 被命中时，系统可以根据预先建立的依赖关系补回必要的前置消息。

当前实现包含明确的规则，例如保留较早的用户消息、相关用户轮次以及紧邻的助手消息。

它还支持：

- 按角色分别检索。
- 对不同角色的检索结果进行加权 RRF 融合。
- 按对话轮次组织召回内容。
- 控制上下文预算。
- 对涉及统计和聚合的问题调整会话重复程度。

这里最值得学习的思想是：

**记忆的检索单元与最终提供给 LLM 的上下文单元可以不同。**

可以精确检索一句话，再恢复理解这句话所需的上下文。

源码：

- [conversation.rs — 对话记忆主体](https://github.com/writerslogic/warm/blob/8630554/src/core/memory_api/conversation.rs)
- [premises() — 前置上下文构建](https://github.com/writerslogic/warm/blob/8630554/src/core/memory_api/conversation.rs#L282-L313)

---

## 2.6 WARM 最有特色的部分：Experience Memory

如果你关注 Agent 如何从过去的操作中学习，这一部分可能比普通记忆系统更加值得研究。

WARM 实现了一套专门针对重复结构化环境观测的经验记忆。

典型场景是浏览器 Agent 每执行一次操作，就会得到一棵新的 Accessibility Tree。

例如：

Agent 点击 Submit 后，可能得到：

WARM 会对这些观测进行结构化处理。

### 第一步：树结构共享，Hash-consing

相同的子树可以共享同一个结构标识。

这样系统可以明确识别：

- 哪些结构保持不变。
- 哪些结构发生变化。
- 哪些结构在多个情景中重复出现。

### 第二步：区域化，Regions

将一棵很大的树切分成若干有意义的局部区域。

例如：

其实现以相邻兄弟子树的结构 ID 序列作为区域身份，并根据渲染长度限制进行切分。

### 第三步：动作效果记录，Effects

记录某项操作执行前后，环境发生了哪些变化。

此时记忆已经包含动作与环境变化之间的关系。

### 第四步：程序性记忆，Procedures

这是整个 WARM 项目中我个人最感兴趣的一部分。

假设 Agent 多次成功执行了以下操作。

当成功样本达到一定支持数量后，系统可以归纳出一条可复用的操作路径。

纯文本

`Procedure:     Step 1: 登录     Step 2: 进入 Dashboard     Step 3: 打开 Settings     Step 4: 点击 Export`

每个步骤包含类似下面的结构。

Rust

`struct Step {     template: u32,     page: String,     action: String,     next: u32, }`

随后，如果这条操作路径失败：

纯文本

`Settings → Export → Error`

系统会将其记录为反例，即 Refutation。

它会尝试寻找：

> 是否存在一个条件，在所有成功样本中都成立，但在失败样本中都不成立？

例如：

纯文本

`成功样本：Export 按钮处于 Enabled 失败样本：Export 按钮处于 Disabled`

于是原来的规则：

纯文本

`点击 Export。`

可以被修订成：

纯文本

`当 Export 按钮处于 Enabled 时，点击 Export。`

如果无法找到区分成功与失败的条件，并且反例已经达到支持样本的数量，系统可以将该流程退役。

这是一种非常典型的符号归纳学习。

纯文本

`具体经验 Episodes         ↓ 重复操作路径识别         ↓ 可复用过程 Procedures         ↓ 新经验验证         ↓ 增加前置条件 / 修订 / 退役`

它提供了一条从情景记忆（Episodic Memory）发展到程序性记忆（Procedural Memory）的具体实现路径。

整个归纳过程可以通过确定性算法完成，不需要调用 LLM。

当然，当前实现主要面向结构化页面观测及有明确动作标识的任务，泛化到任意自然语言任务还需要额外的表示层。

源码：

- [experience/tree.rs](https://github.com/writerslogic/warm/blob/8630554/src/core/experience/tree.rs)
- [experience/regions.rs](https://github.com/writerslogic/warm/blob/8630554/src/core/experience/regions.rs)
- [experience/effects.rs](https://github.com/writerslogic/warm/blob/8630554/src/core/experience/effects.rs)
- **[experience/procedures.rs — 操作过程归纳与反例修订](https://github.com/writerslogic/warm/blob/8630554/src/core/experience/procedures.rs)**

---

## 2.7 关于 WARM 的超维计算

在 WARM 仓库中还可以看到：

- [hopfield.rs](https://github.com/writerslogic/warm/blob/8630554/src/core/hopfield.rs)
- [phase\_hvec.rs](https://github.com/writerslogic/warm/blob/8630554/src/core/phase_hvec.rs)
- [phase\_resonator.rs](https://github.com/writerslogic/warm/blob/8630554/src/core/phase_resonator.rs)
- [entangled.rs](https://github.com/writerslogic/warm/blob/8630554/src/core/entangled.rs)
- [triple\_store.rs](https://github.com/writerslogic/warm/blob/8630554/src/core/triple_store.rs)
- [diffusion.rs](https://github.com/writerslogic/warm/blob/8630554/src/core/diffusion.rs)

这些模块涉及超维计算、联想记忆、结构绑定等技术。

不过，需要明确区分仓库拥有的算法和默认执行的算法。

根据 [官方 Concepts 文档](https://github.com/writerslogic/warm/blob/8630554/docs/concepts.md) 以及文档检索源码，虽然文档块携带稀疏超向量，但普通文档检索并没有使用它们进行排序。

因此，如果你的目标是理解 WARM 当前面向 Agent 的默认记忆能力，优先研究 memory\_api 、 documents 、 experience 三个目录即可。

---

## 三、Aura Memory 的实现原理

仓库： [teolex2020/aura-memory](https://github.com/teolex2020/aura-memory)

Aura 的设计明显更加偏向模拟生物记忆的部分行为。

它的核心思想是：

**记忆具有持续变化的内部状态。记忆的写入、召回、共同出现以及实际使用结果，都会影响未来的记忆行为。**

其主要架构可以概括为：

纯文本

`                    Input                       │                记忆分类与编码                       │                    Record                       │        ┌──────────────┼──────────────┐        │              │              │     记忆层级        检索索引         关联网络        │              │              │     Identity         SDR         Connections     Domain           BM25        Causal Links     Decisions        MinHash     Beliefs     Working          Tags        Concepts        │              │              │        └──────────────┼──────────────┘                       │                     Recall                       │                  激活与共同强化                       │                  反馈与记忆维护                       │                   更新内部状态`

---

## 3.1 记忆的数据结构

Aura 使用 Record 表示一条记忆。

简化后的概念结构如下。

TypeScript

`interface Record {     id: string     content: string      level: Level     strength: number      activationCount: number     lastActivated: number     activationVelocity: number      connections: Map<string, number>     causedById?: string      tags: string[]     semanticType: string      pinned: boolean      validFrom?: number     validUntil?: number      metadata: object }`

举个例子。

JSON

`{   "id": "M1",   "content": "Alice prefers Python",   "level": "Domain",   "strength": 0.8,   "activationCount": 12,   "connections": {     "M2": 0.75,     "M3": 0.42   },   "tags": ["alice", "programming"] }`

这条记忆除了描述知识，还描述了系统过去如何使用这条知识。

这使得 Aura 可以实现类似下面的行为。

- 经常使用的记忆更容易再次被激活。
- 经常同时出现的记忆会逐渐建立联系。
- 没有得到结果支持的记忆可以逐渐衰减。
- 被证实的经验可以获得更长时间的保留。
- 失败经验可以影响未来的判断。

源码：

- [record.rs — Record 完整实现](https://github.com/teolex2020/aura-memory/blob/739081e/src/record.rs)
- [aura.rs — 核心入口](https://github.com/teolex2020/aura-memory/blob/739081e/src/aura.rs)

---

## 3.2 四级记忆结构

Aura 将记忆划分为四个层级。

纯文本

`           ┌──────────────────┐            │     Identity     │            │     身份记忆      │            ├──────────────────┤            │      Domain      │            │     领域知识      │            ├──────────────────┤            │    Decisions     │            │     决策记忆      │            ├──────────────────┤            │     Working      │            │     工作记忆      │            └──────────────────┘`

| 层级 | 用途 | 示例 |
| --- | --- | --- |
| Identity | 长期身份信息 | 用户叫 Alice，是一名工程师 |
| Domain | 相对稳定的知识 | Alice 熟悉 Python |
| Decisions | 决策、行动与选择 | 当前项目决定采用 FastAPI |
| Working | 临时任务与上下文 | 今天需要修复登录接口 |

内部又将它们组织为两个 Tier。

纯文本

`Core Tier     ├── Identity     └── Domain  Cognitive Tier     ├── Decisions     └── Working`

这些层级会参与编码、晋升、维护、上下文组织等过程。

一条工作记忆在满足一定条件时，可以逐渐成为更长期的记忆。

例如：

纯文本

`Working     用户今天使用 Python         ↓ Decisions     用户决定使用 Python 开发这个项目         ↓ Domain     Python 是用户常用的开发语言`

这里的文字变化是为了说明可能的认知演化。Aura 的层级晋升本身主要改变记录的分类，并不会自动完成上述自然语言抽象和改写。

源码：

- [levels.rs](https://github.com/teolex2020/aura-memory/blob/739081e/src/levels.rs)
- [record.rs — 晋升条件](https://github.com/teolex2020/aura-memory/blob/739081e/src/record.rs#L434-L490)

---

## 3.3 SDR：稀疏分布式表示

Sparse Distributed Representation，SDR，是 Aura 比较有特色的基础技术。

这是它在不依赖神经网络 Embedding 的情况下，实现文本相似度检索的一种方式。

### 什么是 SDR？

假设我们有一个维度为 65536 的二进制向量。

一条文本只激活其中少量位置。

纯文本

`文本 A  [0,0,1,0,0,1,0,0,0,1,0,0,1,...]  文本 B  [0,0,1,0,0,1,0,0,1,0,0,0,1,...]`

实际存储时，可以只记录被激活的位置。

纯文本

`A = {2, 5, 9, 12, ...} B = {2, 5, 8, 12, ...}`

如果两条文本共享较多激活位置，就具有较高相似度。

### Aura 如何将文本转换为 SDR？

主要流程是：

纯文本

`原始文本     ↓ 大小写归一化     ↓ 字符级 N-gram     ↓ 确定性哈希映射     ↓ 稀疏位集合`

例如：

纯文本

`python`

分解为：

纯文本

`2-gram: py, yt, th, ho, on  3-gram: pyt, yth, tho, hon  4-gram: pyth, ytho, thon`

Aura 在编码时给予不同长度的字符片段不同的映射数量，尤其重视四字符片段。

当前标准配置使用 65536 个位置，并划分两个编码区域。

| 区域 | 范围 | 对应记忆 |
| --- | --- | --- |
| Protected | 0–4095 | Identity、Domain |
| General | 4096–65535 | Decisions、Working |

查询时会在两个区域分别进行编码和匹配。

### 如何计算相似度？

Aura 使用 Tanimoto 相似度。

对于二值集合，它等价于 Jaccard 相似度。

$$
Similarity(A,B)=\frac{|A\cap B|}{|A\cup B|}
$$

例如：

纯文本

`A = {2, 5, 9, 12} B = {2, 5, 8, 12}`

交集：

纯文本

`{2, 5, 12}`

并集：

纯文本

`{2, 5, 8, 9, 12}`

最终：

$$
Similarity=\frac{3}{5}=0.6
$$

### SDR 究竟能理解多少语义？

这是研究 Aura 时需要特别留意的问题。

Aura 的 SDR 编码主要来自文本表面特征。

因此：

纯文本

`programming programmer program`

容易产生较高的结构重叠。

而：

纯文本

`汽车 轿车 automobile vehicle`

即使语义相关，也未必通过 SDR 获得足够的重叠。

语义关联仍然需要依靠同义词、概念关系、关联网络或者可选的 Embedding 等手段补充。

因此，我会将 Aura 的 SDR 理解为一种确定性的稀疏特征编码，而不会将它等同于经过神经网络训练的语义向量。

源码：

- **[sdr.rs — 完整编码算法](https://github.com/teolex2020/aura-memory/blob/739081e/src/sdr.rs#L248-L495)**
- [index.rs — 稀疏索引](https://github.com/teolex2020/aura-memory/blob/739081e/src/index.rs)
- [recall.rs — SDR 检索](https://github.com/teolex2020/aura-memory/blob/739081e/src/recall.rs#L100-L173)

---

## 3.4 Aura 的写入流程

Aura 在写入一条新记忆时，会进行多项判断。

纯文本

`             新记忆                 │           判断内容与声明属性                 │              精确去重                 │           ┌─────┴─────┐           │           │         已存在       新内容           │           │        激活旧记忆    新颖性检测        合并标签        │           │         层级调整           │           │           │         创建 Record           │           │           │         SDR 编码           │           │           └─────┬─────┘                 │              更新索引`

### 重复信息处理

当前源码对符合条件的文本使用严格去重。

它会比较：

- 内容
- Namespace
- 来源类型
- 语义类型
- 有效时间区间
- 因果父记录
- 相关元数据

匹配后会重新激活已有记忆，并合并相关标签。

这意味着重复获得相同的信息，可以改变已有记忆的状态。

### 新颖性检测，Surprise Detection

Aura 会通过 N-gram 索引寻找与新内容最相似的已有记忆。

其逻辑大致为：

Python

`best_similarity = find_most_similar(content)  if best_similarity < surprise_threshold:     level = promote(level)`

源码还设有已有记录数量及最高晋升层级等限制。

这里的设计来源于一个认知假设：

> 当输入的信息与已有知识差异较大时，它可能值得额外关注。

我认为这个机制有启发性，但新颖程度和重要程度是两个需要分别建模的属性。

源码：

- [aura.rs — store 写入实现](https://github.com/teolex2020/aura-memory/blob/739081e/src/aura.rs#L1557-L1850)
- [ngram.rs — MinHash N-gram 索引](https://github.com/teolex2020/aura-memory/blob/739081e/src/ngram.rs)

---

## 3.5 Aura 的多信号召回

Aura 的召回流程比 WARM 包含更多状态相关的计算。

纯文本

`                         Query                            │       ┌──────────┬─────────┼──────────┬──────────┐       │          │         │          │          │      SDR        BM25     MinHash     Tags    Embedding       │          │         │          │        可选       └──────────┴─────────┼──────────┴──────────┘                            │                         RRF 融合                            │                      关联图扩散                            │                      因果关系扩展                            │                      记忆状态加权                            │                      可选进一步重排                            │                         激活记忆                            │                      强化共同连接                            │                      上下文组织输出`

### 第一阶段：并行收集检索信号

| 信号 | 原理 |
| --- | --- |
| SDR | 稀疏位集合重叠 |
| BM25 | 词项相关性 |
| N-gram | MinHash 近似 Jaccard 相似度 |
| Tags | 标签匹配 |
| Embedding | 可选语义向量检索 |

### 第二阶段：RRF 融合

Aura 使用：

$$
RRF(d)=\sum_{i=1}^{n}\frac{1}{60+rank_i(d)}
$$

然后根据参与融合的列表数量进行归一化。

例如：

| 记忆 | SDR 排名 | BM25 排名 | N-gram 排名 |
| --- | --- | --- | --- |
| M1 | 1 | 3 | 2 |
| M2 | 2 | 1 | 5 |
| M3 | 3 | — | 1 |

多个检索信号都认为相关的记忆，更容易获得较高的综合得分。

### 第三阶段：图扩散

对于最初召回的记忆，继续寻找与它们存在关联的记忆。

### 第四阶段：记忆状态加权

在基础召回流程中，会使用如下形式。

$$
Score_{final}
=
Score_{relevance}
\times Strength
\times EffectiveTrust
$$

此外，还可能根据配置进行后续的信念、概念或因果重排。

源码：

- **[recall.rs — 主要召回管线](https://github.com/teolex2020/aura-memory/blob/739081e/src/recall.rs#L1654-L1717)**
- [recall.rs — RRF 实现](https://github.com/teolex2020/aura-memory/blob/739081e/src/recall.rs#L353-L399)
- [recall\_service.rs](https://github.com/teolex2020/aura-memory/blob/739081e/src/recall_service.rs)

---

## 3.6 联想记忆：Graph Walk

假设 Aura 中存在下面的记忆。

纯文本

`M1：Alice 正在开发一个 Python 项目。  M2：该项目使用 FastAPI。  M3：该项目部署在 AWS。  M4：AWS 部署需要通过 Terraform 管理。`

它们之间存在如下连接。

纯文本

`M1 ──0.9── M2 ──0.8── M3 ──0.7── M4`

用户查询：

> Alice 的 Python 项目。

普通检索可能优先命中 M1。

Aura 可以继续从 M1 向相邻的记忆传播激活信号。

传播公式为：

$$
S_{child}=S_{parent}\times W_{edge}\times Damping
$$

当前源码中的阻尼系数为 0.6，普通关联图最多扩展两跳。

假设 M1 初始得分为 1。

那么：

纯文本

`M1 = 1.000  M2 = 1.000 × 0.9 × 0.6    = 0.540  M3 = 0.540 × 0.8 × 0.6    = 0.2592`

M3 虽然可能完全没有出现 Python 这个词，却能通过关联关系被召回。

此外，Aura 还提供单独的因果链遍历，通过 caused\_by\_id 寻找导致当前事件发生的上游事件。

例如：

纯文本

`数据库连接失败         ↑ 数据库配置发生变化         ↑ 部署脚本修改了配置`

需要区分两种连接的含义。

| 连接 | 表达的关系 |
| --- | --- |
| Connections | 两条记忆存在关联 |
| CausedBy | 一条事件被记录为另一条事件的原因 |

这使得系统可以分别处理联想和因果追溯。

源码：

- [graph\_walk()](https://github.com/teolex2020/aura-memory/blob/739081e/src/recall.rs#L404-L477)
- [causal\_walk()](https://github.com/teolex2020/aura-memory/blob/739081e/src/recall.rs#L561-L602)

---

## 3.7 共同激活强化：Hebbian Learning

这是 Aura 最值得借鉴的机制之一。

其思想类似于 Hebbian Learning 中常说的：

> Neurons that fire together wire together.

共同激活的神经元会逐渐建立更强的连接。

Aura 将这一思想应用于记忆。

假设一次召回取得了三条记录。

纯文本

`M1：Alice 使用 Python。 M2：Alice 使用 FastAPI。 M3：Alice 喜欢 PostgreSQL。`

Aura 会对排名靠前的记录两两建立或加强连接。

纯文本

`          M1          /  \         /    \        M2────M3`

当前核心实现取前 10 条记录进行处理。

连接更新公式是：

$$
\Delta w=0.05(1-w)
$$
 
$$
w_{new}=w+\Delta w
$$

对应的简化代码：

Python

`for a, b in combinations(top_10_memories, 2):     current = connection(a, b)      delta = 0.05 * (1.0 - current)      new_weight = min(1.0, current + delta)      connect(a, b, new_weight)     connect(b, a, new_weight)`

如果两条记忆初始关联强度为 0，并持续共同出现，忽略其他衰减因素：

$$
w_n=1-0.95^n
$$

| 共同召回次数 | 关联强度 |
| --- | --- |
| 1 | 0.050 |
| 5 | 0.226 |
| 10 | 0.401 |
| 20 | 0.642 |
| 50 | 0.923 |
| 100 | 0.994 |

这会形成一个循环。

纯文本

`记忆共同出现       ↓ 建立或加强连接       ↓ 未来更容易共同召回       ↓ 连接进一步加强`

**这意味着 Aura 能够根据实际使用过程，逐渐学习属于特定用户或任务的关联网络。**

这里也存在一个值得研究的认知问题。

共同出现只能说明关联性，并不能证明两条记忆之间存在真实的因果关系，甚至不能保证这种关联对任务有帮助。因此，共同激活和结果反馈最好作为两种不同的学习信号。

源码：

- **[activate\_and\_strengthen()](https://github.com/teolex2020/aura-memory/blob/739081e/src/recall.rs#L857-L904)**

---

## 3.8 记忆激活与强化

当一条记忆被召回时，Aura 还会改变记忆自身的状态。

主要包括：

纯文本

`activationCount lastActivated activationVelocity strength`

其中普通情况下，强度更新公式为：

$$
Strength_{new}=\min(1,Strength_{old}+0.2)
$$

例如：

纯文本

`初始强度  0.4  第一次激活 0.6 第二次激活 0.8 第三次激活 1.0`

它还会使用指数移动平均计算激活速度。

$$
V_{new}=0.3V_{instant}+0.7V_{old}
$$

其中即时激活速度与两次激活之间的时间间隔有关。

这里有一个重要的反馈机制。

如果某条记忆获得的负面反馈多于正面反馈，普通激活将不会继续提升它的强度。

这可以避免下面的问题。

纯文本

`系统检索出错误信息         ↓ 错误信息因为被召回而强化         ↓ 错误信息更容易再次被检索         ↓ 错误信息不断得到强化`

还需要注意，Aura 在完成实际召回计算时执行强化，缓存命中等路径未必重新执行整个激活过程。

源码：

- [record.rs — activate()](https://github.com/teolex2020/aura-memory/blob/739081e/src/record.rs#L328-L363)
- [aura.rs — recall\_finalize()](https://github.com/teolex2020/aura-memory/blob/739081e/src/aura.rs#L3538-L3565)
- [aura.rs — feedback()](https://github.com/teolex2020/aura-memory/blob/739081e/src/aura.rs#L11088-L11137)

---

## 3.9 记忆衰减与遗忘

Aura 的记忆衰减机制比简单的时间半衰期更有意思。

当前核心维护流程使用了基于结果证据状态的衰减。

它区分以下状态：

| 状态 | 含义 | 每次维护后的保留系数 |
| --- | --- | --- |
| Candidate | 尚未充分验证的候选记忆 | 0.80 |
| EvidenceDebt | 已有结果记录，但证据尚不明确 | 0.90 |
| Confirmed | 已得到结果支持 | 0.98 |
| Refuted | 已被反驳的经验痕迹 | 1.00 |
| Identity | 身份锚定记忆 | 1.00 |
|  | 显式固定的记忆 | 1.00 |

计算方式非常直接：

$$
Strength_{t+1}=Strength_t\times RetentionFactor
$$

假设初始强度均为 1，不考虑中间的激活、晋升和归档。

| 维护次数 | Candidate | EvidenceDebt | Confirmed | Refuted |
| --- | --- | --- | --- | --- |
| 0 | 1.000 | 1.000 | 1.000 | 1.000 |
| 1 | 0.800 | 0.900 | 0.980 | 1.000 |
| 5 | 0.328 | 0.590 | 0.904 | 1.000 |
| 10 | 0.107 | 0.349 | 0.817 | 1.000 |
| 20 | 0.012 | 0.122 | 0.668 | 1.000 |

这里有两个特别值得关注的设计。

### 第一，衰减按照维护事件发生

一次 run\_maintenance() 代表一次衰减机会。

因此它的衰减并不直接等同于经过了多少自然时间。

### 第二，被反驳的经验受到特殊保留

这类记忆被称作 Scar，也就是伤痕。

例如：

纯文本

`情况：     在生产环境执行某项数据库操作。  动作：     使用某个未经验证的迁移步骤。  结果：     导致服务中断。`

如果系统简单地遗忘这次失败，它可能在未来重复同样的错误。

Aura 保留这种负面结果证据，让它有机会继续影响未来的决策。

**被反驳的内容仍然值得记住，关键在于保留其被反驳的状态。**

源码：

- **[record.rs — apply\_route\_state\_decay()](https://github.com/teolex2020/aura-memory/blob/739081e/src/record.rs#L380-L432)**
- [maintenance\_service.rs — 维护与归档流程](https://github.com/teolex2020/aura-memory/blob/739081e/src/maintenance_service.rs#L87-L147)

---

## 3.10 结果记忆：Consequence Memory

Aura 专门提供了一种描述行为结果的数据结构。

核心可以简化为：

TypeScript

`interface ConsequenceUnit {     situation: string     action: string     consequence: string      trust: number     scope: string[]     provenance: string[]     links: object }`

也就是：

纯文本

`Situation → Action → Consequence    情境        行为         结果`

例如：

JSON

`{   "situation": "用户要求修复 Python 依赖冲突",   "action": "直接升级全部依赖包",   "consequence": "引入多个新的兼容性问题" }`

以后遇到类似任务时，这条记忆可以作为过去实际发生过的结果被检索出来。

它在内部仍然被存储为普通 Record，通过特殊标签和元数据表达结果语义，因此可以参与已有的检索、关联、维护与反馈流程。

Aura 还提供了将结果证据关联到已有 Belief 的机制。

从架构上，可以这样理解：

纯文本

`已有信念     ↓ 根据该信念选择行为     ↓ 观察行为结果     ↓ 形成 ConsequenceUnit     ↓ 支持 / 反驳 / 尚不明确     ↓ 修正相关信念的状态     ↓ 影响未来的行为`

这使得 Aura 具备了通过外部结果调整内部记忆状态的基础。

它和强化学习有一定思想上的相似性，但当前主要依赖显式数据结构、规则和状态更新，不涉及训练一个神经网络策略模型。

源码：

- [consequence.rs](https://github.com/teolex2020/aura-memory/blob/739081e/src/consequence.rs)
- [capture\_consequence()](https://github.com/teolex2020/aura-memory/blob/739081e/src/aura.rs#L2015-L2090)
- [belief.rs](https://github.com/teolex2020/aura-memory/blob/739081e/src/belief.rs)
- [evidence.rs](https://github.com/teolex2020/aura-memory/blob/739081e/src/evidence.rs)

---

## 四、两个项目的本质区别

## 4.1 WARM 关注事实如何演化，Aura 关注记忆如何演化

使用同一个例子。

纯文本

`第一天：用户喜欢 Python。 第二天：用户经常使用 Python。 第三天：用户决定改用 Rust。 第四天：用户开始使用 Rust 开发。`

### WARM 的处理思路

在合理设置事实槽位和替代策略的情况下：

纯文本

`preferred_language  Python   有效期：第一天至第三天           │           ▼ Rust   有效期：第三天至今`

它非常适合回答：

- 用户当前喜欢什么语言？
- 用户以前喜欢什么语言？
- 用户什么时候改变偏好的？

### Aura 的处理思路

纯文本

`Python   strength: 0.9   connections:       FastAPI: 0.8       Django: 0.6  Rust   strength: 0.7   connections:       Cargo: 0.5       Tokio: 0.4`

随着用户后续不断使用 Rust，Rust 相关的记忆可能逐渐增强并建立更多关联。

它非常适合表达：

- 用户最近经常接触什么？
- 哪些技术通常一起出现？
- 哪些经验反复对用户有帮助？

Aura 同样支持 supersede\_at() 、 recall\_as\_of() 和 recall\_at() 等时间与版本操作。因此，两者的区别主要在核心设计的侧重点。

---

## 4.2 两种完全不同的遗忘模型

### WARM

纯文本

`记忆本体     │     ├── 是否仍然有效     ├── 是否被新事实替代     ├── 是否符合保留策略     └── 检索时是否降低权重`

### Aura

纯文本

`记忆本体     │     ├── 当前记忆强度     ├── 历史激活次数     ├── 反馈状态     ├── 结果证据状态     ├── 所属记忆层级     └── 维护过程中的状态变化`

这反映了两个不同的问题。

- WARM 主要判断一个事实是否仍然成立。
- Aura 还判断一条记忆是否值得继续被激活。

我认为一个完整的 Agent 记忆系统应该同时具有这两种能力。

因为：

**事实的真实性、记忆的重要性、记忆的可访问性，是三个独立的维度。**

一条正确的事实可能很少使用。

一条经常使用的事实可能已经失效。

一条错误的经验也可能具有很高的保留价值。

---

## 4.3 两种经验学习机制

这个对比尤其有意思。

| WARM | Aura |
| --- | --- |
| Observation | Situation |
| Action | Action |
| Effect | Consequence |
| Successful Episode | Supporting Evidence |
| Refutation | Refuted Evidence |
| Procedure | Belief / Policy |
| Guard | Applicability / Scope |

WARM 的经验学习，偏向从多个具体操作中提取可复用的过程。

纯文本

`多次成功经验       ↓ 提取共同操作路径       ↓ 形成 Procedure       ↓ 根据失败经验修订适用条件`

Aura 的经验学习，偏向根据行为结果调整既有知识和记忆状态。

纯文本

`已有记忆与信念       ↓ 执行操作       ↓ 观察结果       ↓ 形成支持或反驳证据       ↓ 调整信念及记忆状态`

二者结合起来，就接近一个能够持续积累操作技能的 Agent。

---

## 五、如果自己设计一套记忆系统，我会如何结合它们

以下是我基于两个项目提出的架构建议，并非两个仓库已经完整实现的功能。

我不会直接选择其中一个项目的全部架构，而会提取它们分别擅长的机制。

## 5.1 将记忆划分为五种类型

纯文本

`                    Agent Memory                          │      ┌─────────┬─────────┼─────────┬─────────┐      │         │         │         │         │   Working   Episodic  Semantic  Procedural  Belief   工作记忆   情景记忆   语义记忆    程序记忆    信念`

| 记忆类型 | 内容 | 借鉴来源 |
| --- | --- | --- |
| Working | 当前任务、短期上下文 | Aura |
| Episodic | 发生过什么、执行过什么 | WARM Experience |
| Semantic | 抽象事实、用户知识 | WARM Fact |
| Procedural | 如何完成某一项任务 | WARM Procedures |
| Belief | 从经验中获得的结论与假设 | Aura Belief |

## 5.2 将记忆本体与认知状态分离

这是我认为最关键的架构设计。

TypeScript

`interface Memory {     id: string     type: MemoryType     content: string      temporal: TemporalState     cognitive: CognitiveState     epistemic: EpistemicState      relations: Relation[] }`

时间状态借鉴 WARM。

TypeScript

`interface TemporalState {     createdAt: number     validFrom?: number     validTo?: number     supersedes: string[] }`

认知状态借鉴 Aura。

TypeScript

`interface CognitiveState {     strength: number     importance: number     activationCount: number     lastActivated: number }`

知识与证据状态单独设计。

TypeScript

`interface EpistemicState {     confidence: number      status:         | "candidate"         | "confirmed"         | "disputed"         | "refuted"      supportingEvidence: string[]     contradictingEvidence: string[] }`

这样，一条记忆可以同时满足：

纯文本

`有效性：已经过期 重要性：非常高 可信度：曾经被证实 激活强度：很低 历史价值：非常高`

这些属性之间不会互相覆盖。

---

## 5.3 建立多种有明确语义的连接

我会保留 Aura 的联想网络，同时引入 WARM 的事实替代关系。

纯文本

`Memory A    │    ├── supersedes ──────► Memory B    │    ├── caused_by ───────► Memory C    │    ├── associated_with ─► Memory D    │    ├── supports ────────► Memory E    │    ├── contradicts ─────► Memory F    │    └── derived_from ────► Memory G`

每一种边都有不同的含义。

| 关系 | 用途 |
| --- | --- |
| supersedes | 新事实替代旧事实 |
| caused\_by | 因果追溯 |
| associated\_with | 共同激活产生的联想 |
| supports | 支持某项信念 |
| contradicts | 反驳某项信念 |
| derived\_from | 抽象知识的来源 |

这样能够明确区分：

- 统计相关性
- 时间演化关系
- 因果关系
- 逻辑支持关系
- 知识推导关系

这是一个长期运行的记忆系统逐渐形成知识结构的基础。

---

## 5.4 完整的记忆生命周期

综合两个项目，我理想中的处理流程如下。

纯文本

`               外部输入 / Agent 行为                         │                         ▼                    情景记忆写入                         │                         ▼                   事实与事件提取                         │               ┌─────────┴─────────┐               │                   │           事实版本演化         关联关系建立              WARM                Aura               │                   │               └─────────┬─────────┘                         │                         ▼                     多路召回                         │                   时间有效性过滤                         │                     联想扩散                         │                   上下文组织与注入                         │                         ▼                     Agent 决策                         │                         ▼                     外部执行结果                         │               ┌─────────┴─────────┐               │                   │           记忆与信念修正        经验过程归纳              Aura                WARM               │                   │               └─────────┬─────────┘                         │                         ▼                巩固 / 晋升 / 遗忘                         │                         └─────── 循环`

这套架构中，LLM 可以承担自然语言理解、事实提取、抽象总结等任务。

大量记忆状态管理工作则可以使用确定性算法完成。

---

## 六、推荐重点阅读的源码

如果你打算进一步研究甚至自己实现，我推荐按照以下顺序阅读。

## WARM

| 优先级 | 文件 | 研究目的 |
| --- | --- | --- |
| ★★★★★ | [memory\_api/policy.rs](https://github.com/writerslogic/warm/blob/8630554/src/core/memory_api/policy.rs) | 时间、事实替代、遗忘与巩固策略 |
| ★★★★★ | [memory\_api/write.rs](https://github.com/writerslogic/warm/blob/8630554/src/core/memory_api/write.rs) | 新记忆如何改变已有知识 |
| ★★★★★ | [memory\_api/recall.rs](https://github.com/writerslogic/warm/blob/8630554/src/core/memory_api/recall.rs) | 双时间轴与有效性判断 |
| ★★★★★ | [experience/procedures.rs](https://github.com/writerslogic/warm/blob/8630554/src/core/experience/procedures.rs) | 从经验中归纳操作技能 |
| ★★★★ | [experience/effects.rs](https://github.com/writerslogic/warm/blob/8630554/src/core/experience/effects.rs) | 动作与环境变化 |
| ★★★★ | [memory\_api/conversation.rs](https://github.com/writerslogic/warm/blob/8630554/src/core/memory_api/conversation.rs) | 对话上下文恢复 |
| ★★★★ | [tests/memory\_api.rs](https://github.com/writerslogic/warm/blob/8630554/tests/memory_api.rs) | 理解实际记忆行为 |

## Aura Memory

| 优先级 | 文件 | 研究目的 |
| --- | --- | --- |
| ★★★★★ | [record.rs](https://github.com/teolex2020/aura-memory/blob/739081e/src/record.rs) | 激活、衰减、晋升 |
| ★★★★★ | [recall.rs](https://github.com/teolex2020/aura-memory/blob/739081e/src/recall.rs) | 多路召回、图扩散、共同强化 |
| ★★★★★ | [sdr.rs](https://github.com/teolex2020/aura-memory/blob/739081e/src/sdr.rs) | 稀疏分布式表示 |
| ★★★★★ | [consequence.rs](https://github.com/teolex2020/aura-memory/blob/739081e/src/consequence.rs) | 经验结果建模 |
| ★★★★★ | [maintenance\_service.rs](https://github.com/teolex2020/aura-memory/blob/739081e/src/maintenance_service.rs) | 完整记忆生命周期 |
| ★★★★ | [belief.rs](https://github.com/teolex2020/aura-memory/blob/739081e/src/belief.rs) | 信念与证据 |
| ★★★★ | [consolidation.rs](https://github.com/teolex2020/aura-memory/blob/739081e/src/consolidation.rs) | 记忆巩固 |
| ★★★★ | [aura.rs](https://github.com/teolex2020/aura-memory/blob/739081e/src/aura.rs) | 所有子系统如何协作 |

---

## 七、我的最终评价

如果目的是研究 AI Agent 如何拥有更接近人类的长期记忆，我会优先研究 Aura，再深入 WARM 的 Experience 模块。

如果目的是构建一个能够长期积累知识、处理知识变化、复用历史经验的 Agent，两者都有不可替代的参考价值。

**WARM 最值得学习的三个思想：**

1. 用双时间轴和事实替代关系表达知识的演化。
2. 将情景经验组织为动作与环境变化的结构。
3. 从成功经验中归纳程序，并通过失败经验修订程序。

**Aura 最值得学习的三个思想：**

1. 将记忆设计为具有可变认知状态的对象。
2. 通过共同激活形成动态联想网络。
3. 通过实际行为结果决定记忆的强化、保留和修正。

而我认为，两者结合之后最值得探索的方向，是让 Agent 形成完整的学习闭环。

> **记住发生过什么，理解发生了什么，从中归纳出应该怎么做，再用下一次行动的结果修正自己的知识。**

这也是我认为 Agent Memory 相对于传统 RAG 最有研究价值的地方。
