# ADR 0018 · 由可信写入渠道确定来源与初始信任

状态：采纳

## 背景与约束

`de4dc3b` 可以按[宿主快照](0015-recall-trust.md)打分和[来源类别](0017-provenance-credibility.md)重排，但每条来源都要由宿主预先填写。TASK-3.15 要复现上游 [trust.rs](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/trust.rs#L18-L346) 在写入时计算的来源、核验、波动性与信任值。未经授权的调用方不能通过记忆正文或附加字段获得更高信任。

## 候选与取舍

| 做法                                 | 收益                                           | 代价与结论                                                    |
| ------------------------------------ | ---------------------------------------------- | ------------------------------------------------------------- |
| 允许每条外部记录声明渠道和元数据     | 调用简单                                       | 调用方可以自称 `user-confirmed`，涉及存储迁移与权限策略。放弃 |
| 从已有节点的 `channel` 自动推断      | 不增加配置                                     | 会重新解释只用于重复折减的字段，改变已有召回。放弃            |
| 在单个时态内存实例上显式配置 `write` | 可以在提交时确定来源，并保留原有查询和记录结构 | 每个实例只绑定一个写入渠道。选择此项                          |

## 决策与非目标

1. [时态 Layer](../../packages/service-memory/src/temporal.ts) 在装配时复制渠道、来源权重和用于波动性判断的标签集合。`write` 缺省时完全保留原节点快照。`write: {}` 开启来源推导且不指定渠道。开启后，可信节点仍可显式指定 `sourceType` 和事件 `timestamp`，冲突的 `source`、`channel`、`createdAt`、`trustScore` 在装配时拒绝。宿主管理命名空间和 ID，不允许把请求参数直接用作 Layer 配置。
2. [渠道处理](../../packages/service-memory/src/stamp.ts)沿用两套规则。来源别名只匹配原样的 `telegram`、`desktop`、`voice`，`verified` 仅检查来源是否以 `user-` 开头，不代表身份验证。[来源类型](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L1712-L1717)接受显式值，推导时才去除 Rust 空白并折叠 ASCII 大小写。无渠道和显式 `agent` 都记为来源 `agent`，但前者是 `recorded`，后者是 `inferred`。稳定标签优先于易变标签。
3. [写入和读回](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L1870-L1885)使用两位小数的信任文本。TS 接受 [0, 1] 的有限权重，先舍入为 `f32`，再按恰好半分时取偶数的规则格式化。召回从这段文本解析 `f32`。[精确解析](../../packages/service-memory/src/trust-decimal.ts)仅在 `f64` 恰落到两个 `f32` 的中点时比较十进制尾数，`BigInt` 的大小由浮点格式限定。纯算法保留 Rust 对非法文本的 0.5 回退，以及对 `NaN`、无穷值和负零的解析。公开配置拒绝非有限数字。
4. 原始元数据中与实算值不同的三种声明移到 `claimed_` 键。原有波动性保留。合法的未来时间回落到提交时刻，无效文本保留并在召回时沿用未知时效。比较时间时保留前九位小数、时区和闰秒，召回仍按整秒和整小时计算。使用同一 Effect 时钟的毫秒精度时间发布记录和来源，激活不改写初值。`memoryWriteStamp` 返回副本，未启用或记录不存在时为 `None`。
5. `remember` 继续拒绝渠道及其他附加元数据。内存层不接受未经校验的原始声明。标签分类表七组均已对照，本轮只启用稳定与易变分类，没有启用审批、衰减、归档、跨实例共享或 SQLite 来源持久化。`trust.rs` 升为 `aligned`，`ingress.rs` 和 `aura.rs` 仍部分完成。

## 可重复证据

- 在 Linux x64 用 Rust 1.100.1 对 `739081e6d9c5ed3b1411f97ac27ea663be36e29f` 按[生成说明](../../scripts/fixtures/README.md)双跑三份导出，原始输出分别逐字节一致。执行 `pnpm run build:packages`、`pnpm exec vp test run packages/service-memory/tests/stamp.test.ts packages/service-memory/tests/trust-decimal.test.ts packages/service-memory/tests/stamp-page.test.ts packages/service-memory/tests/trust.test.ts` 和 `pnpm run test:packages`。
- Node 26.15.0 和 Chromium 156 各核对 155 组。包括 70 组渠道、标签和冲突声明，18 组时间比较，42 组原始解析和有效信任，9 组小数格式及 16 组真实公开写入。48 条记录的来源字段、命中 ID、类别、基准分和最终分均严格相等。Rust 墙钟只在生成端校验，TS 使用固定时钟。公开页面关闭扩散和时效加成，未启用模型。
- `voice` 绑定 `user-voice` 的权重为 0.125 时，JS 直接调用 `toFixed(2)` 得到 `0.13`，上游写入 `0.12`。`0.50000002980232238769531250001` 经 JS 双重舍入会降为 0.5，上游得到下一个较大的 `f32`。另验证同一秒内相差 1 纳秒的未来时间、相同 ID 的跨域读取、重复写入失败及不可信字段拒绝。
- 未验证来源权重的真实业务校准效果，也未实现渠道身份认证、全量写入守卫和持久化迁移。

## 回滚与复查条件

移除 `write` 即恢复原宿主快照策略，新建实例不继承旧记录。若未来允许同一实例切换渠道、写入任意元数据或持久化来源，先复查写入授权、重复 ID 处理和原始信任文本的往返精度。发现伪造来源或评分漂移时暂停使用该配置并保留相应写入与查询。
