# ADR 0038 · 在授权范围内先匹配记录再限制概念展示数

状态：采纳

## 背景与约束

TASK-5.7 接续 [ADR 0037](0037-scoped-concept-discovery.md) 的只读候选。[concept.rs:L1834-L1841](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L1834-L1841) 限制全局 10 条、单域 5 条，[epistemic_runtime.rs:L485-L524](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/epistemic_runtime.rs#L485-L524) 又限制单条记录最多 3 条。按域查询会先选域，按记录查询却只搜索全局榜单。[UP-028](../references/upstream-issues.md#up-028) 说明无关记录能让关联概念消失。

## 候选与取舍

- 保持全局榜单再筛记录的做法可复用截断结果，但检查一条记录时会漏掉它唯一的关联概念。提高全局上限仍可能漏项。
- 对每条记录建立持久反向索引会增加失效和授权同步成本。当前调用方已有候选快照，选择直接过滤，按需排序。保留原始榜单和记录查询样本，不另设兼容运行时。
- 从调用方提供的候选猜测可见范围会在多域输入下暴露额外内容。要求显式给出域，只有检查已获授权的全体候选时才传 `null`。

## 决策与非目标

- [`surfaceConcepts`](../../packages/service-memory/src/concept-surface.ts) 接收宿主在同一时点、已授权且按最新证据重新发现的候选。记录查询必须同时给出确切的域和记录 ID。它不查询存储，不代替权限校验，也无法凭旧快照发现后续证伪。
- [concept.rs:L139-L161](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L139-L161) 与 [epistemic_runtime.rs:L819-L822](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/epistemic_runtime.rs#L819-L822) 决定开关。默认关闭。`inspect` 与 `limited` 都可检查，后者涉及的召回调整留给 TASK-5.4。合法选项下关闭或限制为零时不读取候选。
- 启用后校验整批身份及来源，延续 [UP-027](../references/upstream-issues.md#up-027) 的冲突拒绝规则。按域和记录精确匹配，排除缺少记录或信念、无核心词也无标签、已拒绝及单精度抽象分低于 0.70 的候选态。稳定态按已有状态展示。按 [concept.rs:L1891-L1997](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L1891-L1997) 依次比较抽象分、置信度、簇大小、稳定优先，最后按 UTF-8 键升序。
- 逐项采集候选。先复制当前候选中作为数据属性的列表，再逐个求值访问器并立即复制返回的列表。来源、词项和标签列表只接收连续的自有数据元素。后读访问器不能改写已采集的范围或来源。调用方仍需提供稳定快照，不能隔离任意代理或提前改写尚未读取项的外部副作用。
- 只对匹配项执行 10 / 5 / 3 配额。可传更小的非负安全整数上限。输出复制来源并附 `unverifiedBeliefIds`，保留原数组顺序，不回写记录、信念、统计或排序状态。`concept.rs` 与 `epistemic_runtime.rs` 仍为 `partial/temp`。

### 同一规则用于来源输入

TASK-5.8 扩查[信念检查](../../packages/service-memory/src/belief-input.ts)和[概念发现](../../packages/service-memory/src/concept-input.ts)。只复制对象字段会留下数组引用，读取置信度时能把原本的两条来源替换成一条，读取稳定性时能让两个独立信念共享记录。前置复制来源 ID 与标签可在这些入口复用同一规则，无需改变常规输入的排序和匹配。宿主应提供普通数据数组。这是 TS 接口的快照问题。

## 可重复证据

- 在 Linux 按[夹具说明](../../scripts/fixtures/README.md#phase-4-概念展示)运行固定提交 `739081e6` 的公开运行时。1 与 4 线程结果逐字节相同。16 组[兼容样本](../../fixtures/golden/phase-4/concept-surface.json)覆盖模式、单精度阈值、来源、并列和配额。正序、倒序分别比对全部上游输出字段。
- `pnpm exec vp test run concept-surface concept-window` 在 Node 26 运行。另在 Chromium 156 复测相同的 16 组对照和 10 项[产品测试](../../packages/service-memory/tests/concept-window.test.ts)。其中 [5 组观察](../../fixtures/golden/phase-4/concept-window.json)保留原版榜单和漏项，单独断言 TS 在 5 个场景都能找到目标。未验证持久化索引、鉴权服务、后台重新发现或召回重排。

- `pnpm exec vp test run concept-safety inspection-safety` 新增四个反例，覆盖相邻字段改变记录 ID、信念标签和记录标签。固定版 31 组发现与 31 组检查的 Rust 样本不变。

## 回滚与复查条件

保持默认关闭即可停用展示。修改配额、引入缓存或把展示接入排序时，重跑全局、按域和记录三个层次的拥挤样本，并确认未核实来源仍可见、已证伪来源不再进入新快照。
