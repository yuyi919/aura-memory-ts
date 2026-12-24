# ADR 0015 · 以受信来源和系统时钟调整多路召回

状态：采纳

## 背景与约束

`609f134` 已可装配[只读关系快照](0014-recall-expansion.md)，每个节点的信任乘数固定为 1。TASK-3.12 对应 TASK-3.4 第三项验收。上游在四路候选阶段保护同主题的一手记录，扩散之后再按来源、强度与时效折减。查询的业务时点决定可见集合，评分时的系统时间决定新鲜度。

## 候选与取舍

| 选项                                         | 收益                                   | 代价与决定                                               |
| -------------------------------------------- | -------------------------------------- | -------------------------------------------------------- |
| 把来源与评分字段开放给 `remember`            | 一次写入即可携带证据                   | 调用者可自行提高权威，且需要持久化、权限和写入盖章。放弃 |
| 仅对最终页面重排                             | 无需调整收集器                         | 同源副本可能已经把一手记录排出候选池。放弃               |
| 宿主提供来源快照，分路扩大候选池，再逐条加权 | 复用节点和可见集，可测试时钟与空缺回退 | 要求宿主保证同域 ID 稳定、更换来源时重装。选择此项       |

## 决策与非目标

1. 在 `makeMultiSignalAlgorithm` 或 `withEmbeddings` 的配置中传入 `trust: {}` 才开启。由宿主按命名空间和 ID 提供 `nodes[].provenance`。只复制声明的字段，支持不可枚举的来源属性。未配 `trust` 却提交来源会在装配时失败。省略节点或来源类型按上游新记录的 `recorded` 处理，省略分数取 0.5。宿主必须给非一手内容标明实际来源。外部记录、查询和持久化格式不变，`Storage.search` 仍提供最终排名。
2. [候选保护](../../packages/service-memory/src/guard.ts)按原始标签的 UTF-8 顺序确定主题，保留重复、大小写和上游的分隔符拼接规则。转述或弱断言可降低有效来源等级。判定是否一手使用有效等级，分组和信任系数使用原始来源类型。某个非一手组在前 K 中超过两条才将该路扩大至 3K，由同主题的一手记录替换末位超额项。向量路没有这一步。
3. [Effect Layer](../../packages/service-memory/src/layers.ts) 读取 `Clock.currentTimeMillis` 并转成 Unix 秒。各命中共享同一时刻。[信任评分](../../packages/service-memory/src/trust.ts)保留 Chrono 的 RFC 3339 整秒语义。仅缺失 `timestamp` 时尝试 `createdAt`，解析失败按 14 天前计。年龄截至非负整小时，时效加成线性降到 0，默认 7 天。按上游顺序舍入为 `f32`，最终信任限制在 [0.05, 1]。
4. [普通管线](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L824-L853) 先乘强度，再乘信任。仅同主题有一手记录竞争时，同组前两项之后依次乘 0.5、0.25 等。分配折减时按分数及正文键排序，同分同正文键保持原顺序。最后重排才加 ID 键。[追踪管线](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L1824-L1854) 先乘强度与信任，且未执行重复折减，因此只用来核对候选。
5. 本轮在已解析的 `trustScore` 数值边界验证。写入盖章、标签分类、来源域名信誉、完整确定性判别与历史激活未实现。`trust.rs` 和 `certainty.rs` 均计 `partial/temp`。不更换默认 BM25 或既有向量融合模式。

## 可重复证据

- 按[生成步骤](../../scripts/fixtures/README.md)在 Linux x64、Rust 1.100.1 对 `739081e6d9c5ed3b1411f97ac27ea663be36e29f` 双跑，三份原始输出分别逐字节一致。共享建索引步骤调整后，旧三路、标签、向量融合和图扩散夹具均重新生成比对，未改动期望。
- `pnpm run build:packages` 后运行 `pnpm exec vp test run packages/service-memory/tests/trust.test.ts packages/service-memory/tests/guard.test.ts packages/service-memory/tests/trust-pipeline.test.ts` 和 `pnpm run test:packages`。Node 26.15.0 与 Chromium 156 重放 42 组评分、36 个时间戳、10 组来源竞争及 21 组完整查询。219 条判级与折减、298 个信号候选和 92 条最终命中的次序与值严格一致。
- [整小时反例](../../packages/service-memory/tests/trust.test.ts)从 3599.999 秒到 3600 秒时，信任从 `0.5950000286102295` 变为 `0.5939881205558777`。只在末尾舍入会改变分数。[组合反例](../../packages/service-memory/tests/trust-pipeline.test.ts)中 `beacon` 的原始前三条都是副本，四路均以 `beacon-5` 置换 `beacon-2`，一手证据升到最终首位。对 `overflow`，第十条一手记录在 K 为 3 时仍在候选池外，K 为 4 时才进入。
- 合成数据验证了上游行为，未评估真实语料的检索质量。JS 宿主时钟精度以毫秒为限。来源组沿用上游拼接键，带分隔符的原始标签可能产生相同键。宿主应以独立的命名空间访问控制隔离数据。

## 回滚与复查条件

同时移除 `trust` 和节点的 `provenance` 即恢复单位信任，原有强度、图和向量配置仍可使用。若引入来源盖章、持久化来源、跨域查询或改变分组键，先评估已有历史数据和可见性。出现来源可伪造、时间漂移或未知排名偏差时停用并保留输入。
