# ADR 0019 · 显式投影家庭与项目关系

状态：采纳

## 背景与约束

`82a1430` 的[多路召回](0014-recall-expansion.md)可以读取宿主提供的连接。TASK-3.16 要从 [relation.rs](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/relation.rs#L9-L262) 复现家庭短语、项目归属、权重及检查结构。家庭关系可能揭示隐私，英文子串也可能误判。宿主必须先确定可访问的数据，公开写入继续只接收已有记录字段。

## 候选与取舍

| 选择                                 | 收益                                                       | 代价与结论                                                 |
| ------------------------------------ | ---------------------------------------------------------- | ---------------------------------------------------------- |
| 在每次写入时自动构建关系             | 关系随写入更新                                             | 外部标签和文本会直接影响召回，持久化与撤销均需新约束。暂缓 |
| 用分词、词边界或模型识别亲属         | 可能减少误判并覆盖更多语言                                 | 会改变上游匹配规则、证据集合和分数。放弃                   |
| 将完整单域快照转换为可检查的双向连接 | 复用现有 `RecallNode` 和两跳扩散，宿主能检查并决定是否使用 | 记录变化后须重新生成和装配。选择此项                       |

## 决策与非目标

1. [makeStructuralGraph](../../packages/service-memory/src/structural.ts) 接收单一命名空间以及宿主授权的 `record`、可选 `familyRelation` 与 `projectId`。不写回数据库。混域、重复 ID、多个 `user-profile` 或同一项目的多个 `research-project` 锚点直接报错。上游在多锚点冲突时依赖哈希表遍历顺序，宿主需先消除歧义。
2. [文本规则](../../packages/service-memory/src/relation.ts)逐个 Unicode 标量转小写，只保留 ASCII 字母数字，以空格分隔并在两端补空格。按固定表序查找第一个匹配的子串。`My mom and my sister` 命中 `family.sister`，`my song` 也会命中 `family.son`。中文亲属词不会自动识别。合法的 `family.` 前缀优先，其他显式值仍回退到文本。
3. [关系刷新](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L7801-L7999)先从个人资料连出家庭边，再从项目锚点连到项目 ID 完全相同的非项目记录。每对节点只留一种关系，后者可替换前者，两个方向一起更新。家庭与项目权重分别是 `f32(0.95)` 和 `f32(0.92)`。返回完整逻辑边集、双向 `nodes`、家庭图和人物摘要。没有资料时 `family` 为 `null`，有资料但无关联时返回空成员列表。
4. 无序集合按 ID 的 UTF-8 字节序展示，不模拟哈希表的任意截断。家庭成员按上游规定先比较关系类型，再比较记录 ID。检查结果与输入分离但没有深度冻结，人物摘要直接含宿主传入的正文，不受召回时点筛选。只把审核后的连接交给召回，扩散仍按[可见性规则](0014-recall-expansion.md)执行。宿主负责 ID 归属，数据或权限变动时须重建快照。
5. [单一 Forma 模块](../../packages/service-memory/spec/memory.lisp)保留 15 种上游检查结构，计数使用非负安全整数，动态映射保留原键。`relation.rs` 对应的规则与数据结构完整对齐。`identity.rs` 仅使用 `PROFILE_TAG`，计为部分完成。尚未实现完整人物模型、实体推导、项目状态和时间线计算、增量变更或会话强化。本轮只处理结构关系，普通标签关联另行验证。

## 可重复证据

- 使用 Linux x64、Rust 1.100.1、上游 `739081e6d9c5ed3b1411f97ac27ea663be36e29f` 按[重放说明](../../scripts/fixtures/README.md)双跑，四份原始输出分别逐字节一致。执行 `pnpm run build:packages`、`pnpm exec vp test run packages/service-memory/tests/relation.test.ts packages/service-memory/tests/relation-shapes.test.ts packages/service-memory/tests/structural.test.ts` 和 `pnpm run test:packages`。
- Node 26.15.0 与 Chromium 156 各重放 102 组行为样本。55 组文本与 21 组类型谓词覆盖全部短语、空白、标量展开和子串边界。另用 5 个命名空间的 18 条实际存储记录核对 10 条逻辑边、20 个双向权重和 5 份人物摘要。21 组 `recall_as_of` 的 63 个命中逐项对齐。额外一组 Rust 合成结构序列化覆盖 15 种结构，不计入算法样本。
- 查询 `quartz`，未扩散时命中 `home` 与 `lab`。开启扩散后 `sister` 以 `0.2422500103712082` 排第二，`report` 以 `0.07693871110677719` 排第四。同分时先比较正文键，生成器断言 5 个正文键各异。额外 25 轮公开查询导出逐字节相同。TS 另验证隐藏中继、逆序构建、跨域拒绝和 UTF-8 同类排序。没有评估自动判断亲属关系的准确率。

## 回滚与复查条件

停用投影并换回原有节点配置即可，无需迁移。若接入动态关系、混合来源边、多个资料锚点或项目持久化，先复核覆盖顺序、身份授权、撤销与时态可见性。出现越域命中、关系方向错误或分数漂移时保留原快照和查询，停用该装配。
