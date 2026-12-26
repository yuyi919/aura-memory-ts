# ADR 0049 · 按胜出假设归组，逐快照发现因果模式

状态：采纳

## 背景与约束

TASK-5.2 需要把[同域抽边](0048-causal-window.md)、[模式评分](0047-causal-score.md)和[证据门控](0046-causal-evidence.md)组成可核验的发现流程。[causal.rs:L607-L787](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L607-L787) 每轮报告候选及其证据，也会复用旧引擎。[belief.rs:L1832-L1839](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1832-L1839) 特别提醒，下游不应把已决信念的每一条记录都算到胜出假设里。

## 候选与取舍

- 由调用方直接标记每条记录的信念 ID，接入容易，但会丢失胜负关系，无法分辨落败假设被重复使用。
- 逐字移植反向索引、拼接键和缓存命中路径，可以重现原报告，也会让相反主张互相增加支持，或让已更新的效果继续得到旧的信号。
- 选择复用 `resolveBelief` 的同域结果、带类型的端点和新建的分组表。保留底层 ID、f32 运算与真实支持边的对照。每次发现重新扫描输入，避免存下隐式的跨轮状态。

## 决策与非目标

- [`discoverCausalPatterns(window, beliefs, mode, topology)`](../../packages/service-memory/src/causal-discovery.ts) 是只读发现。调用方给出单域、已授权且可见的完整记录快照、同一时点有效的归组结果以及可选同域拓扑。`beliefs` 缺省为空，模式缺省为 `StrictRepeatedWindows`。授权、真实性和分组时效仍由调用方负责。报告标明所用模式并保留 `extraction`，包括未定向和时间边舍弃量。
- [UP-049](../references/upstream-issues.md#up-049) 只将 `singleton` 或 `resolved` 中胜出假设的记录归到信念。其余记录保留各自的记录身份，不能给胜方增加支持。校验域、成员存在性与唯一性、创建时间、假设 ID、得分排序和胜者一致性。输入假设得分必须是精确 f32，排序与胜方判定复用[信念裁决](0034-belief-resolution.md)。超过两组必定未决。保留由矛盾图强制未决的输入，不依据表面分差重新提拔。输入须是稳定的自有数据，列表须连续。材料不全时拒绝本批。
- [causal.rs:L964-L1086](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L964-L1086) 中的自环过滤在预算分配后进行，不补回超额边。同一原因各结果组的显式边数总和减本组显式数，得到本组反证。显式结果种类同理。纯时间边不增加别组反证，自己仍承受同因其他显式结果的竞争。逐组复用 `scoreCausalGroup`，域内记录总数始终取自整份快照。
- [UP-050](../references/upstream-issues.md#up-050) 用结构化身份归组。普通键沿用 `域:原因→效果`，记录前缀为 `orphan:`。域名含冒号、任一分量含箭头或信念 ID 以保留前缀开头时，使用 `[域, 原因类型, 原因 ID, 效果类型, 效果 ID]` 的 JSON，并将裸箭头写成 `\u2192`。两种表示的键空间不重合。按 [causal.rs:L1436-L1448](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1436-L1448) 计算带 `ca-` 前缀、至少 12 位的小写十六进制 XXH3-64。模式 ID 仅便于引用，同批碰撞拒绝整批。持久化或跨快照引用需同时核对域和完整键。
- [UP-051](../references/upstream-issues.md#up-051) 对每份输入重新发现。[UP-052](../references/upstream-issues.md#up-052) 报告按模式键 UTF-8 升序排列，均值对全部模式逐项 f32 累加。`patterns.length` 包含被拒绝的模式。支持、重复、竞争通过数分别累计，先计证据不足，再计反事实拦截。达到全部门槛后仍可能因分数不足被拒绝。稳定状态并不保证因果关系成立。
- 本轮不跨轮保存状态、不改变召回或建议，不承诺发现所有真实因果关系。手动失效、来源删除、持久化和重排仍需单独验证，`causal.rs` 保持 `partial/temp`。

## 可重复证据

- 基线 `bdaee42`，固定上游 `739081e6`。[原版双跑](../../scripts/fixtures/README.md#phase-4-因果发现)通过公开 `discover` 得到 25 组、30 个模式。1 和 4 线程结果相同。共 11 个稳定、2 个候选、17 个拒绝。对比键、ID、来源、门控、分数和报告，f32 按位比较。另存 10 组问题观测，不计作零偏差。
- `pnpm exec vp test run causal outcome belief topology` 与 `pnpm run verify`。Node 26.15 和 Chromium 156 都运行[端到端对照](../../packages/service-memory/tests/causal-discovery.test.ts)、[问题观测](../../packages/service-memory/tests/causal-identity.test.ts)和[产品不变量](../../packages/service-memory/tests/causal-discovery-safety.test.ts)，包含分组前后预算、重排、方向、分隔符、缺失或重复证据。性能与真实因果质量未评测。

## 回滚与复查条件

停用只读发现不会改变记录、拓扑或信念。引入增量缓存、保存失效状态或把模式接入建议前，复查同域删除、键的唯一性、缺边、反证随分组变化和失效模式的传播。
