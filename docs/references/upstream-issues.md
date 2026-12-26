# 上游问题台账

固定 [teolex2020/aura-memory@739081e6](https://github.com/teolex2020/aura-memory/tree/739081e6d9c5ed3b1411f97ac27ea663be36e29f)。编号只增不改。源码保留一行 `// @aura-issue UP-001 (docs/references/upstream-issues.md#up-001)`，与 `@aura-source` 分工。前者解释偏离或风险，后者定位移植依据。

[合并样本](../../fixtures/golden/phase-3/consolidation.json)按原签名顺序验收 `compat`。[重开与维护观察](../../fixtures/golden/phase-3/upstream-issues.json)保留原始失败，不作为产品期望。见[复现步骤](../../scripts/fixtures/README.md#phase-3-上游问题观察)、[核心不变量](../../packages/service-memory/tests/fact-preservation.test.ts)及 [SQLite 重开不变量](../../packages/infra-storage-node/tests/fact-preservation.test.ts)。

## UP-001

**确认误删 · 金额变号和主客体互换**

- [ngram.rs:L57-L83](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/ngram.rs#L57-L83)、[consolidation.rs:L44-L55](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/consolidation.rs#L44-L55)、[consolidation.rs:L92-L128](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/consolidation.rs#L92-L128)、[consolidation.rs:L152-L167](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/consolidation.rs#L152-L167)。MinHash 负责找候选。最终判定又把正文转成小写词集合，符号、顺序和重复次数消失。上游写入时反而要求正文和其他属性相等，见 [aura.rs:L1761-L1786](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L1761-L1786)。
- 在两个独立批次共 64 个进程中，`The balance is +10 USD` 对 `-10 USD`、Alice 与 Bob 对换 owner/reviewer 都是相似度 1，每次均从两条变一条。`10` 对 `11` 是 0.8046875，均未合并。`sign-*` 与 `roles-*` 固定两种顺序。[background_brain.rs:L88-L96](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L88-L96) 默认启用，[maintenance_service.rs:L532-L550](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L532-L550) 也会触发。只关闭该选项，金额反例重开后保留两条。
- [ADR 0029](../adr/0029-fact-preservation.md) 要求 `safe` 比较原文，连大小写、空格和标点也不折叠。显式 `compat` 用于隔离副本重放，会实际写入。

## UP-002

**确认误删 · 有效期不同的同文事实**

- [record.rs:L284-L303](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L284-L303) 规定半开区间。[consolidation.rs:L57-L128](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/consolidation.rs#L57-L128) 未比较时间，[graph.rs:L305-L369](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/graph.rs#L305-L369) 沿用幸存者的边界。
- `time-*` 的同文门牌分别在 [10, 20) 和 [30, 40) 生效。64 次都从两条变一条，时点 15、35 由各命中一次变成其中一次无结果，重开后仍然如此。默认维护重现，关闭合并则保留两条。
- [ADR 0029](../adr/0029-fact-preservation.md) 要求左右端点分别一致。相邻、交叠或缺失边界不同也不合并。取并集会在历史空档虚构事实。

## UP-003

**确认误删 · 固定的记录消失**

- [record.rs:L40-L45](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L40-L45)、[consolidation.rs:L74-L123](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/consolidation.rs#L74-L123)、[graph.rs:L305-L393](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/graph.rs#L305-L393)。优先级比较未保护固定指令，合并后也没有继承被删行的固定状态。
- `pin-*` 固定 Working 与未固定 Decisions 同文，正反顺序都删掉前者。64 个进程全部复现。仅把标志复制到幸存者仍会丢失原 ID。
- [ADR 0029](../adr/0029-fact-preservation.md) 只允许显式未固定的两条记录进入安全合并。缺失也不删。宿主单独授权的 `remove` 仍是显式删除。

## UP-004

**确认重开漂移 · 显式取消固定被覆盖**

- [levels.rs:L42-L50](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/levels.rs#L42-L50) 把 Domain、Identity 映射到 `user_core`。[storage.rs:L525-L534](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/storage.rs#L525-L534)、[storage.rs:L600-L610](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/storage.rs#L600-L610) 据此建立锚点。[aura.rs:L870-L884](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L870-L884) 把锚点或高稳定度当作旧固定指令，[aura.rs:L980-L989](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L980-L989) 把推断持久化，无法区分新记录的显式 `false`。
- 无需合并。四个级别均写 `false`，重开一次和两次均得到 `false, false, true, true`。
- [ADR 0029](../adr/0029-fact-preservation.md) 在记忆记录和 SQLite 中保留缺失、假、真，不按级别推断。Identity 的独立归档保护仍然有效。无错误迁移开关。

## UP-005

**确认重开漂移 · 一位浮点误差改变有效期**

- [record.rs:L55-L64](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L55-L64)、[record.rs:L284-L303](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L284-L303)、[cognitive_store.rs:L306-L318](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/cognitive_store.rs#L306-L318)、[cognitive_store.rs:L411-L421](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/cognitive_store.rs#L411-L421)。固定构建中，`serde_json` 日志读回的 `f64` 与原值相差一个可表示步长。时间比较本身符合半开区间。
- 以 `Duration::from_millis(ms).as_secs_f64()` 写起点。1118 ms 从 `1.1179999999999999` 变为 `1.118`，在原起点命中 1→0。1128 ms 从 `1.1280000000000001` 变为 `1.128`，在 1.128 命中 0→1。两个值的 JSON 与认知日志对照另见 [ADR 0016](../adr/0016-temporal-recall.md)。
- [ADR 0029](../adr/0029-fact-preservation.md) 保留二进制双精度与严格比较，SQLite 两条检索路径重开都保持原边界。无容差或模拟漂移。

## UP-006

**不可复现顺序 · 同分时的幸存者**

- [ngram.rs:L211-L236](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/ngram.rs#L211-L236) 遍历签名散列表。[consolidation.rs:L74-L94](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/consolidation.rs#L74-L94) 平票保留左端，后续候选还会读到已更新的重要性。
- 同一输入跨 64 个进程，第一条与第二条留存数分别为金额 38/26、角色 31/33、时间 41/23。以仓内生成器再跑 64 次得到 36/28、31/33、38/26，三个反例仍全部误合并。该分布只描述观察结果，重新运行无需得到相同比例。
- [ADR 0027](../adr/0027-controlled-consolidation.md) 与 [ADR 0029](../adr/0029-fact-preservation.md) 按输入顺序确定性执行。用原版实际遍历顺序做逐帧比较，不按展示顺序重排。

## UP-007

**隔离风险 · 其他域影响本域自动关联**

- [aura.rs:L1934-L1974](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L1934-L1974)、[graph.rs:L161-L215](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/graph.rs#L161-L215)。公共标签按全库计算热度，再按命名空间筛选候选。其他域同标签行由 8 增至 9，统计由 10/20 变成 11/20，本域连接由 1 条变 0 条。
- 这是统计耦合，实验未观察到跨域读取正文或直接连边。[ADR 0021](../adr/0021-associative-tags.md) 保留原始阈值和统计口径，自动关联默认关闭。要求租户独立时分开实例。

## UP-008

**不可复现顺序 · 熵的末位**

- [salience.rs:L214-L244](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/salience.rs#L214-L244) 以随机哈希表顺序累加 `f32`。`a b c d d` 在同一进程的 128 次重算中出现 `0x3f7601bc` 和 `0x3f7601bd`。加法次序改变舍入。
- [临时顺序探针](../../scripts/fixtures/README.md#phase-3-显著性)在原循环逐项打印频数。按 1、1、1、2 相加得到前者，其余三种排列得到后者。[ADR 0030](../adr/0030-contextual-salience.md) 采用单词首次出现顺序，两种结果都保留在[观察样本](../../fixtures/golden/phase-3/salience.json)。

## UP-009

**公式未接入 · 显著性与跨记忆共鸣**

- [salience.rs:L148-L164](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/salience.rs#L148-L164) 无上下文入参，总分使用 1。[salience.rs:L247-L268](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/salience.rs#L247-L268) 另有几何平均函数，只乘正数却用全部元素计数。实测 `[0, 0]` 返回 1，`[0, 0.125, -1]` 返回 0.5。空输入回退 1 有注释依据。
- [memory.rs:L505-L519](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/memory.rs#L505-L519) 和 [memory.rs:L764-L775](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/memory.rs#L764-L775) 只调用旧评分。增强公式未接入写入，不能推断现有写入排序有误。原版 `[0, 0.125]` 独立共鸣为 `0.3535533845424652`，`Hello world` 的增强评分仍用 1，得到 1.25。
- [ADR 0030](../adr/0030-contextual-salience.md) 对无上下文保留 1，正值按原公式。显式相似度参与总分，已知 0 使几何平均为 0，越界拒绝。[原始观察](../../fixtures/golden/phase-3/salience.json)与[修正后的业务测试](../../packages/service-memory/tests/salience-context.test.ts)分开。

## UP-010

**参考平台差异 · 单精度幂的末位会影响百分位舍入**

- [salience.rs:L253-L267](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/salience.rs#L253-L267) 使用 `f32::powf`，[salience.rs:L153-L159](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/salience.rs#L153-L159) 将总分按百分位舍入。原始独立共鸣输入为 `f32::from_bits(0x1fc17ed9)` 后接 85 个 1。在同一 Linux x86-64 二进制上，glibc 2.41 启用融合乘加时得到 `0x3f1991bd`，禁用后为 `0x3f1991be`。见[复现步骤](../../scripts/fixtures/README.md#融合乘加的宿主差异)。这是数学库分派差异。
- 第一版 TS 在多个多项式中分别做乘法与加法，多一次舍入，命中后一个值。[修正公式](../adr/0030-contextual-salience.md) 在权重 `(0, 0, 0.023337997496128082)` 下会把总分从 0.03 推到 0.04。此处影响的是已接入上下文的 TS 公式。原始无上下文总分不读取相似度。
- 选定参考 FMA 路径，TS 用精确整数对齐后一次舍入，保持两端一致。[固定样本](../../fixtures/golden/phase-3/salience.json) `fma-reciprocal-86` 和独立的百分位边界断言同时纳入 `verify`。更换参考平台需重跑原始对照。

## UP-011

**规则误判 · 翻译请求被纳入身份上下文**

- [certainty.rs:L178-L218](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/certainty.rs#L178-L218) 在规范化时丢失双引号。[certainty.rs:L239-L257](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/certainty.rs#L239-L257) 未识别其他信号时返回 `asserted`，按子短语识别个人信息。[aura.rs:L1828-L1836](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L1828-L1836) 在未指定级别时据此升为 `Identity`，[recall.rs:L1159-L1205](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L1159-L1205) 可将这条记录纳入身份块。
- [五组写入观察](../../fixtures/golden/phase-3/upstream-issues.json)在各自的临时库用 `recorded` 写入，直接对已保存的记录调用 `identity_block`。`Translate "My name is Iris" into French.` 在默认关闭规则时留在 `Working`，开启规则且未指定级别时与真实自述一样进入身份块。指定 `Working` 或改成 `I heard my name is Iris.` 均未进入。没有证据表明关闭规则的默认写入也会触发。
- [ADR 0031](../adr/0031-explicit-claim-classification.md) 保留词表、分类和系数。`identityPhrase` 仅表示短语出现，调用分类不产生写入或身份晋升。[业务反例](../../packages/service-memory/tests/certainty-layer.test.ts)与上游观察分开验收。

## UP-012

**误确认 · 变更时间和否定句被当作支持证据**

- [aura.rs:L12438-L12473](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L12438-L12473) 选最近记录，查到关联信念且 Tanimoto 达 `0.65_f32` 就返回 `Confirmation`。[aura.rs:L12474-L12510](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L12474-L12510) 的矛盾检查此时已没有机会运行。
- [临时库观察](../../fixtures/golden/phase-3/upstream-issues.json)写入周一九点开门和一条相关说明，关闭合并后维护。原句、改为八点、加入 `never`、加上 `It is incorrect that`，四次预览均确认原信念。按同一缓存路径另算与原句的相似度，后三者约为 0.770、0.726、0.659。这四次未入队，不据此声称信念已被持久化修改。
- [ADR 0032](../adr/0032-experience-confidence-and-overlap.md) 保留精确阈值。`high` 只描述重合度，比较函数不生成确认事件；矛盾判断必须单独提供。见[独立反例](../../packages/service-memory/tests/experience-safety.test.ts)。

## UP-013

**隔离缺失 · 其他命名空间的经验预览命中原信念**

- [aura.rs:L12337-L12386](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L12337-L12386) 在冻结策略前调用无命名空间参数的增强逻辑，[aura.rs:L12417-L12472](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L12417-L12472) 从全库选择最近记录，没有按域筛选。
- [原始事件](../../fixtures/golden/phase-3/upstream-issues.json)的两条种子记录都在 `lab`。用 `other` 预览同一句，返回 `Confirmation`，其中的信念 ID 与 `lab` 原记录所属信念相同。该实验未观察到正文跨域返回。
- [ADR 0032](../adr/0032-experience-confidence-and-overlap.md) 只接收调用方已经授权的单条参照，在读取其正文前检查自有命名空间字段完全相等。不搜索全库。

## UP-014

**预处理不一致 · 大小写改变确认事件**

- [sdr.rs:L247-L258](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/sdr.rs#L247-L258) 的 `text_to_sdr_lowered` 要求调用方已完成小写化。[aura.rs:L1975-L1978](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L1975-L1978) 缓存的是标准编码，[aura.rs:L12424-L12446](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L12424-L12446) 在原始陈述及缓存未命中路径直接使用快捷接口。[experience.rs:L534-L592](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/experience.rs#L534-L592) 只把临时小写文本用于部分匹配，事件仍携带原句。
- [同句大小写对照](../../fixtures/golden/phase-3/upstream-issues.json)中，全小写为 `Confirmation`，全大写为 `Claim`。参考缓存路径另算与原句的相似度分别为 1、约 0.0197。双方改用 Rust 标准编码时均为 1。
- [ADR 0032](../adr/0032-experience-confidence-and-overlap.md) 对两侧统一调用已对齐的 SDR 通用区编码，不改变底层位选择或 Tanimoto 计算。

## UP-015

**写入越界 · 冻结策略和目标域在队列中丢失**

- [aura.rs:L12366-L12396](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L12366-L12396) 只在预览时应用冻结策略。[experience.rs:L325-L338](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/experience.rs#L325-L338) 的 `ExperienceCapture` 没有目标域。[aura.rs:L6402-L6427](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L6402-L6427) 出队后重新计算全局策略，[aura.rs:L12710-L12737](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L12710-L12737) 写入时传 `None` 作为命名空间。
- [四个临时库](../../scripts/fixtures/README.md#phase-3-经验置信度与重合度)分别测试 `default` 和 `lab`，各有冻结与未冻结对照。`Limited` 模式，无会话。冻结的两次预览返回 `policy:no_new_records` 和 0，入队并维护后却各新增一条。四次记录都在 `default`，关闭重开仍能读到，生成置信度均为 `0.4_f32`。与 UP-013 的只读预览分开验证。
- [ADR 0032](../adr/0032-experience-confidence-and-overlap.md) 提供纯计算，`passesContradictionGuard` 不授予写权限。未来如接入队列，必须携带目标域并在提交时重新验证冻结与授权，缺失时拒绝写入。

## UP-016

**时效漏洞 · 过期和未来事实进入同一假设**

- [belief.rs:L1347-L1352](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1347-L1352) 的无 SDR 更新在 [belief.rs:L1379-L1405](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1379-L1405) 检查 [record.rs:L377-L380](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L377-L380) 的存活状态，未按 [record.rs:L286-L303](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L286-L303) 检查业务有效期。[belief.rs:L263-L284](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L263-L284) 取最新生效时间并将负年龄裁到零。
- [两个公开接口实验](../../fixtures/golden/phase-3/upstream-issues.json)给纪元时的有效证据各加一条同标签记录。过期于第 1 秒或第 100000000000 秒才生效的记录在当前均无效，却都进入了两条记录的假设。前一组时效和得分均为 0，后一组时效变成 1、得分变成 0.75。实验覆盖 `BeliefEngine::update`，未推断所有维护入口。
- [ADR 0033](../adr/0033-hypothesis-scoring.md) 要求整组证据在指定时刻已创建、同域且满足半开有效期。任一条越界即拒绝整组。

## UP-017

**进程差异 · 同一假设 ID 对应不同的单精度分数**

- [belief.rs:L1379-L1405](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1379-L1405) 遍历 `HashMap`，无显式边的普通分组在 [belief.rs:L1802-L1817](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1802-L1817) 保留遍历顺序。[belief.rs:L238-L249](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L238-L249) 仅在生成 ID 时排序，[belief.rs:L252-L294](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L252-L294) 按传入顺序累加单精度数。
- [64 个独立进程](../../scripts/fixtures/README.md#phase-3-信念假设)输入 `a,b,c`，置信度分别为 0.9、0.9、0.4。保留实际分组顺序，统一把时效设为 1 后重算。26 次为 `0.6769230365753174`，38 次为 `0.6769229769706726`。频次随进程随机化，两种确定顺序均有原始样本。
- [ADR 0033](../adr/0033-hypothesis-scoring.md) 对原型列表、置信度、质量与方差统一按 ID 的 UTF-8 字节序计算，选取 `abc` 的 Rust 结果。

## UP-018

**输入歧义 · 含 NUL 的记录 ID 可产生相同的假设标识**

- [belief.rs:L238-L249](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L238-L249) 用零字节连接信念和排序后的记录 ID，没有编码长度或转义分隔符。
- [构造输入](../../fixtures/golden/phase-3/upstream-issues.json)中，`orchard` 下的 `["a","b","c"]`、`["a\0b","c"]`、`["a","b\0c"]` 在散列前字节完全相同，均输出 `fad988ea90556b68`。仅证实调用方可构造歧义，未发现自动生成的记录 ID 含 NUL。
- [ADR 0033](../adr/0033-hypothesis-scoring.md) 在假设入口拒绝含 NUL 的信念和记录 ID。保留合法输入的原编码，身份仅在相应命名空间内使用。

## UP-019

**关系误判 · 否定词也能触发冲突边**

- [aura.rs:L5305-L5341](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L5305-L5341) 和 [record.rs:L511-L516](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L511-L516) 接受调用方给出的关系文字，[belief.rs:L1641-L1664](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1641-L1664) 只查找区分大小写的子串 `conflict` 或 `contradict`。
- [公开更新对照](../../fixtures/golden/phase-3/upstream-issues.json)中，两条同标签记录的关系写作 `non_conflicting` 或 `not_contradictory`，都和 `contradicts` 一样变成两个假设。`supports` 与 `CONTRADICTS` 各得到一个假设。证据均从纪元起算，双假设时分数都已衰减到零，所以未决。这里只检验关系识别，不据此判断两句自然语言是否冲突。
- [ADR 0034](../adr/0034-belief-resolution.md) 接受显式端点对。只有调用方确认为矛盾的边才参与二染色，不扫描自由文本关系名。

## UP-020

**状态残留 · 清空假设后仍有置信度和连续胜出次数**

- [belief.rs:L456-L481](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L456-L481) 的空数组路径只重置状态、胜者和分数便提前返回。[epistemic_runtime.rs:L251-L274](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/epistemic_runtime.rs#L251-L274) 的统计仍读取稳定性。
- [直接调用 `Belief::resolve`](../../scripts/fixtures/upstream-issues.rs)，用同一假设连续胜出两次后传空数组。结果为 `Empty`、无胜者、分数 0，置信度仍是 0.75，支持量与冲突量仍为 2 和 1，稳定性仍为 2。未断言常规维护也会走此分支。
- [ADR 0034](../adr/0034-belief-resolution.md) 根据当次证据生成结果。空组的所有统计归零，即便传入前一赢家也不延续历史。

## UP-021

**总量少报 · 默认展示上限截断了矛盾簇总数**

- [epistemic_runtime.rs:L240-L280](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/epistemic_runtime.rs#L240-L280) 把 `get_contradiction_clusters(None, None)` 返回的长度当总数。[epistemic_runtime.rs:L282-L288](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/epistemic_runtime.rs#L282-L288) 默认只返回 20 个，显式上限最高 100，[epistemic_runtime.rs:L456-L469](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/epistemic_runtime.rs#L456-L469) 在返回前截断。
- [公开引擎和统计接口](../../scripts/fixtures/README.md#phase-3-信念检查)分别输入 20、21、101 组同域独立标签，每组两条。摘要依次报告 20、20、20 个簇，显式请求 100 个时列表长度依次为 20、21、100。
- [ADR 0035](../adr/0035-belief-inspection.md) 先计算所有分量，总数与展示窗口分开。`limit=0` 也返回完整统计。

## UP-022

**受限输入边界 · 手工构造的域名可被冒号截断**

- [belief.rs:L635-L648](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L635-L648) 用冒号拼接信念键，[epistemic_runtime.rs:L297-L309](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/epistemic_runtime.rs#L297-L309) 以首个冒号前的部分判断域。[record.rs:L532-L551](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L532-L551) 的验证器拒绝冒号，[aura.rs:L1720-L1728](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L1720-L1728) 等常规写入路径调用该验证器。
- [直接构造记录](../../scripts/fixtures/upstream-issues.rs)绕过写入校验。`org:west` 和 `org:east` 各有两条带 `pear` 的记录，查询 `org:west` 得到空列表，`org` 却得到含四个 ID 的一簇。把第二组改为 `org` 和标签 `west:pear` 后，在聚类前两组已共用同一信念键。未发现标准写入能触发这一现象。
- [ADR 0035](../adr/0035-belief-inspection.md) 沿用 TS 显式域，每条记录和信念都校验同域，不从展示键解析权限。拒绝域和身份中的 NUL，参见 [UP-018](#up-018) 与 [epistemic_runtime.rs:L434-L438](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/epistemic_runtime.rs#L434-L438)。

## UP-023

**配对风险 · 排序后的信念 ID 与遍历顺序中的键错位**

- [epistemic_runtime.rs:L341-L383](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/epistemic_runtime.rs#L341-L383) 对 `belief_ids` 单独排序，`belief_keys` 仍按深度优先遍历顺序返回。即使固定映射顺序，三个彼此相连的节点也可能按 `a,c,b` 出栈。
- [64 个公开运行时进程](../../scripts/fixtures/README.md#phase-3-信念检查)中，仅 11 次能够按位置正确配对。固定五个节点的额外图扫描中，3,144 个键数组与对应 ID 的顺序不同。键集合本身完整，未发现持久化记录因此被修改。
- [ADR 0035](../adr/0035-belief-inspection.md) 按信念 ID 同步排列两个列表。统计量仍按原遍历顺序进行单精度累加。

## UP-024

**持久化越域改写 · 一条外域结果能确认或证伪本域信念**

- [aura.rs:L2022-L2062](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L2022-L2062) 验证结果自身的域。[aura.rs:L2084-L2099](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L2084-L2099) 忽略图连接的错误，即使 [aura.rs:L5305-L5342](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L5305-L5342) 拒绝跨域连接，[aura.rs:L2185-L2237](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L2185-L2237) 仍独立解析每个链接，按信念 ID 或记录反查找到信念，未比对目标域即调用 [belief.rs:L403-L429](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L403-L429) 并保存。
- [真实临时库对照](../../scripts/fixtures/README.md#phase-3-信念事实判定)先在 `lab` 建立待验证信念。`lab` 的反驳按记录 ID、信念 ID、带 `belief:` 前缀的信念 ID 均可生效。改从 `other` 发出同样三次反驳，三个独立库中 `lab` 的信念也都变为 `Refuted`。再用新库从 `other` 通过记录 ID 支持，目标变为 `Confirmed`。四次跨域结果都存入 `other`，均未连接原记录，重开后改写仍在。两域名均通过公开写入，和 [UP-022](#up-022) 的构造输入不同。
- [ADR 0036](../adr/0036-scoped-world-verdict.md) 只预览显式绑定的单个信念。先核对结果和目标的域及 ID，再读结果。无全局反查、自动连边或落库。域相等不能证明调用者具备授权。

## UP-025

**矛盾信号偏向确认 · 支持词与负信任、反驳词与正信任都判为支持**

- [consequence.rs:L45-L66](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/consequence.rs#L45-L66) 先判断正信任或支持词，任一命中就跳过反驳分支。[aura.rs:L2224-L2236](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L2224-L2236) 依据极性更新并保存信念。
- [两个独立同域库](../../scripts/fixtures/README.md#phase-3-信念事实判定)分别传 `REFUTES` 和 `+1`、`SUPPORTS` 和 `-1`。两次极性都是 `supports`，待验证信念都变为 `Confirmed`，重开仍保留。上游未说明冲突的方向应由哪一个字段决定。
- [ADR 0036](../adr/0036-scoped-world-verdict.md) 拒绝这两类矛盾输入，交给调用者核实。未知词与非零信任继续按信任方向判定。

## UP-026

**证伪信息遗漏 · 两个已证伪信念仍能组成并展示稳定概念**

- [belief.rs:L168-L206](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L168-L206) 明确区分内部共识和外部证伪。[concept.rs:L759-L776](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L759-L776) 只检查共识、稳定性和置信度。[concept.rs:L647-L672](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L647-L672) 按支持、置信、稳定与凝聚度打分，[concept.rs:L1904-L1929](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L1904-L1929) 允许稳定候选进入展示。两处都不检查外部判定。
- [四次独立发现](../../fixtures/golden/phase-4/concept-issues.json)使用同一批四条合成记录，公开 `BeliefEngine::update_with_sdr` 六次得到两个信念。依次保持未核实、全部确认、证伪北门、证伪两门。四次都展示同一稳定概念，分数均为 `0.8980079889297485`，最后一组的两个来源均已证伪。32 个独立进程重放结果一致。未观察到记录被修改。
- [ADR 0037](../adr/0037-scoped-concept-discovery.md) 在截断和聚类前剔除 `Refuted`。未核实的信念可参与探索，候选另列 `unverifiedBeliefIds`，稳定性不能替代事实确认。

## UP-027

**派生来源丢失 · 同键概念在重建时互相覆盖**

- [concept.rs:L1353-L1370](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L1353-L1370) 只保留达到半数的标签。[concept.rs:L1415-L1450](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L1415-L1450) 从域、这些标签、语义类型、前五个核心词和中心位集合签名生成标识。[concept.rs:L707-L730](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L707-L730) 先累计各簇状态数，再按标识插入映射，同键的后一簇覆盖前一簇。
- [64 个独立进程](../../scripts/fixtures/README.md#phase-4-概念发现)从 20 条同文不同 ID 的内存记录形成两条互不相连的标签链。每侧五个信念，每个标签最多属于两个信念，未达到三个的门槛。两簇的完整键均为 `lab::fact:every,gates,monday,nine,open:f0888318`。每次都报告 2 个稳定簇，却只返回 1 个候选及其 10 条来源。30 次留下东侧，34 次留下西侧。这是同一键的重复插入。原始记录仍在，未测试常规写入口是否会先消除重复文本。
- [ADR 0037](../adr/0037-scoped-concept-discovery.md) 检测同批标识重复并拒绝整次预览，保留输入供复核。禁止无声覆盖，也不自动合并来自两个独立簇的证据。

## UP-028

**检查结果遗漏 · 全局榜单截断了单条记录的关联概念**

- [aura.rs:L7635-L7660](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L7635-L7660) 提供按记录查询。[epistemic_runtime.rs:L485-L524](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/epistemic_runtime.rs#L485-L524) 先调用全局展示，再按记录 ID 过滤并取最多 3 条。[concept.rs:L1834-L1841](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L1834-L1841) 与 [concept.rs:L1952-L1997](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L1952-L1997) 已将全局、单域结果限制为 10 和 5，后续无法找回被排除的概念。
- [5 组公开运行时观察](../../fixtures/golden/phase-4/concept-window.json)中，`lab` 域的 `target` 仅关联 `wanted`。同域有 4 条更高分无关概念或其他域合计 9 条时仍找到它。增加到同域 5 条或其他域合计 10 条时，按记录查询均返回空。后者按域查询仍能找到目标。实验直接注入候选，影响展示完整性，未发生源记录删除。
- [ADR 0038](../adr/0038-scoped-concept-surface.md) 保留全局与单域配额，按记录检查时先在授权快照中匹配域和记录，再取最多 3 条。

## UP-029

**误改原文 · 时间词吞掉词内子串**

- [semantic/temporal.rs:L141-L164](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/temporal.rs#L141-L164) 对小写文本做 `contains`，再用无词界的正则替换。[semantic/temporal.rs:L222-L240](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/temporal.rs#L222-L240) 查范围也只做子串判断。
- [原版观察](../../fixtures/golden/phase-4/semantic-recency.json)固定到 2024-02-29。`Snow in knowledge` 变成 `S2024-02-29 in k2024-02-29ledge`，`last weekend` 被改为 `2024-02-22 to 2024-02-28end`，还得到 7 个日期。其余三组覆盖粘连专名、下划线和数字。
- [ADR 0039](../adr/0039-semantic-calendar.md) 在原始文本上按 Unicode 词界匹配，文字替换与日期列表共用匹配结果。只生成派生查询，不改记录。

## UP-030

**时段错日 · 重复注入日期，昨晚变今天**

- [semantic/temporal.rs:L120-L138](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/temporal.rs#L120-L138) 将 `tonight`、`last night` 都映射成 `night`，[semantic/temporal.rs:L190-L192](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/temporal.rs#L190-L192) 固定使用当天。[semantic/temporal.rs:L147-L160](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/temporal.rs#L147-L160) 按长度逐轮改写上轮结果，短时段会再次处理已经替换的文本。
- [7 组固定日观察](../../fixtures/golden/phase-4/semantic-recency.json)中，`this morning` 输出 `2024-02-29 2024-02-29 morning`，`yesterday morning` 输出 `2024-02-28 2024-02-29 morning`，`last night` 输出 `2024-02-29 night`。下午、傍晚、上周五及显式日期同样有对照。
- [ADR 0039](../adr/0039-semantic-calendar.md) 一次匹配完整日期和时段，避免重新扫描替换结果。昨晚归前一天，今晚归当天。

## UP-031

**范围不稳定 · 同一查询有多个时间范围时随机选中一个**

- [semantic/temporal.rs:L19-L23](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/temporal.rs#L19-L23) 与 [semantic/temporal.rs:L223-L239](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/temporal.rs#L223-L239) 直接遍历 `HashMap`，遇到第一个命中的范围就返回。选择顺序与原文出现位置无关。
- [固定日原函数，128 个独立进程](../../scripts/fixtures/README.md#phase-4-语义日期与权重)解析 `last week and next week`。59 次返回 2024-02-22 至 02-28，69 次返回 2024-03-01 至 03-07。只要求区间内容可复现，频次随进程改变。
- [ADR 0039](../adr/0039-semantic-calendar.md) 固定展开原文最先出现的完整区间，文本仍解析全部命中。不把多个区间之间的间隙当作命中。

## UP-032

**输入保护缺口 · 非正半衰期产生非数或越界权重**

- [semantic/temporal.rs:L254-L268](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/temporal.rs#L254-L268) 注明结果在 0 到 1 之间，未校验除数。用时差除以半衰期再以 2 为底计算幂，零天除零得到非数，负半衰期反转衰减。
- [原版观测值](../../fixtures/golden/phase-4/semantic-recency.json)中，当天传入 0 天得到 `NaN`，7 天前传入 −7 天得到 2。用字符串保存原始打印值。
- [ADR 0039](../adr/0039-semantic-calendar.md) 先校验两个日期和有限正半衰期，再判断未来日和计算权重。合法输入保留固定版二进制双精度结果。

## UP-033

**配额遗漏 · 重复同义词和原词自身挤掉不同的邻居**

- [semantic/synonym.rs:L156-L180](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/synonym.rs#L156-L180) 在小写归一前按原拼写排除自身，并直接向向量追加，双向添加也未排重。[semantic/synonym.rs:L196-L213](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/synonym.rs#L196-L213) 对向量前几项直接截断。
- [6 组原版样本](../../fixtures/golden/phase-4/semantic-duplicates.json)中，默认词表追加 `car / AUTO` 和 `car / coach`，限四个邻居时输出 `Car auto automobile vehicle auto`，没有 `coach`。登记 `Dog / dog / hound`，上限一时得到 `DOG dog`。重复成员、重叠分组、同名词对和反向重复添加同样占用名额。问题由这些新增映射触发，固定默认词表本身未检出重复邻居。
- [ADR 0040](../adr/0040-semantic-synonyms.md) 先归一并去重，再按首次登记顺序取直接邻居。原查询自身的重复词保留。Phase 2 的 `src/synonym.rs` 语义不变。

## UP-034

**层级重复 · 刚好到达深度上限的词未被登记**

- [semantic/concepts.rs:L217-L261](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/concepts.rs#L217-L261) 由父帧先写入邻居，再递归检查深度。刚好达到上限时子帧先返回，未在 `visited` 中标记该词，另一条路径会再次输出它。
- [固定图及菱形图观察](../../fixtures/golden/phase-4/semantic-paths.json)中，`device` 向上两跳得到 `technology, object, object`。自定义的两条路径 `a → b → d` 和 `a → c → d` 在两个方向都输出 `b, d, c, d`。对默认图[扫描 1,680 次](../../scripts/fixtures/README.md#phase-4-语义概念层级)，32 次查询共多出 33 项。
- [ADR 0041](../adr/0041-bounded-concept-hierarchy.md) 分开管理首次输出与允许继续展开的节点。达到上限仍只输出一次，后续从更短路径遇到时仍允许展开。

## UP-035

**层级遗漏 · 较长路径先占访问标记，短路径失去剩余深度**

- [semantic/concepts.rs:L189-L261](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/concepts.rs#L189-L261) 先沿一条分支深度优先搜索，已展开集合没有记录到达深度。抵达同一节点的新路径即使更短，也无法继续访问邻居。[semantic/concepts.rs:L305-L316](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/concepts.rs#L305-L316) 用祖先列表判断上下位关系，也可能误报为否。
- [固定版公开 API](../../fixtures/golden/phase-4/semantic-paths.json) 从 `object` 向下三跳，先经 `machine` 到 `vehicle`，后来跳过直达的 `vehicle`。反向 `is_a("car","object",3)` 返回真，向下却找不到 `car`。[默认图扫描](../../scripts/fixtures/README.md#phase-4-语义概念层级)核到该查询遗漏 13 个可达词。自定义图中 `a → x → b → c → d` 加上 `a → b`，原版仍判三跳无法从 `a` 到 `d`。
- [ADR 0041](../adr/0041-bounded-concept-hierarchy.md) 遇到更短路径时按最短距离补齐范围。保留已有词的首次顺序，缺失项按层追加，不扩大最大深度。

## UP-036

### 无新词时重复原文，改变短查询的 SDR

- [semantic/mod.rs:L78-L118](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/mod.rs#L78-L118) 注释写明对原文和两路扩展做并集，实际把日期解析后的原文与两段完整输出拼接。[semantic/synonym.rs:L196-L213](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/synonym.rs#L196-L213) 与 [semantic/concepts.rs:L267-L282](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/concepts.rs#L267-L282) 各自都已包含原词。即使两项配额均为零，开启两路仍会拼接三份。新增空格与相邻字串会改变 [sdr.rs:L293-L492](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/sdr.rs#L293-L492) 的字符窗口。固定版 `src/` 中仅在该模块和自身测试查到 `SemanticEnhancer` 与 `.expand_query(`，影响范围限定为显式使用该辅助函数的调用方。
- [公开函数的原始输入输出](../../fixtures/golden/phase-4/semantic-query.json)中，`仓` 变成 `仓 仓 仓`，常规区活跃位从 2 变成 46，[sdr.rs:L217-L245](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/sdr.rs#L217-L245) 相似度为 0。`密钥` 从 2 到 69，相似度仅约 0.0143。`car` 在两项配额都为零时仍从 4 到 92。[重放](../../scripts/fixtures/README.md#phase-4-统一语义查询)同时记录每对文本的相似度位值。
- [ADR 0042](../adr/0042-semantic-query.md) 保留原文中的重复、顺序和内部空白，只追加未出现的扩展项。没有增量时保留日期解析后的 SDR。有增量时明确返回新增词供调用方选择，不自动用于检索。

## UP-037

### 邻居没有交集，足迹重叠仍可能为 1

- [neighbor_mass.rs:L130-L141](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/neighbor_mass.rs#L130-L141) 的方法注释称无共同邻居时得分为 0。但 [neighbor_mass.rs:L14-L34](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/neighbor_mass.rs#L14-L34) 和 [neighbor_mass.rs:L241-L260](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/neighbor_mass.rs#L241-L260) 已明确警告高连接度会使近似值偏高。这里记录方法注释的限制。[neighbor_mass.rs:L81-L105](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/neighbor_mass.rs#L81-L105) 将任意数量的 ID 投影到 512 位，每个 ID 设置三个位。不同 ID 可能设置相同位置。方法计算的是亮位交并比，实际共享 ID 数量无法从中恢复。
- [两类不相交邻域](../../fixtures/golden/phase-4/neighbor-mass.json)先在 Rust 核对两组 ID 的确互不相交。`[0,120)` 与 `[2000,2120)` 仍有 243 位重合，亮位并集为 414，得分约 0.587。两边各 500 个时都点亮 512 位，得分 1。改用 `lab-a-i` 与 `lab-b-i` 经 [topology.rs:L53-L76](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/topology.rs#L53-L76) 生成 ID，各 500 个时仍有 462/512 的重叠。
- [ADR 0043](../adr/0043-neighbor-mass.md) 保持低层原语逐位一致，标明其近似性质。相似度不能证明邻居相同、记录同一或存在因果边，禁止用来授权合并。需要确证共享邻居时直接比较原始 ID 集合。

## UP-038

### 同一个加权邻域交并比会在两个 f32 位值之间变化

- [topology.rs:L383-L406](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/topology.rs#L383-L406) 将两组邻居放进 `HashSet`，再按迭代顺序分别累加各边权的最小值与最大值。每次调用重新建立集合。f32 逐步舍入不满足结合律，故即使图和查询都没变，结果也可能不同。
- [原版观测与固定顺序样本](../../fixtures/golden/phase-4/topology-order.json)中，两组共同邻居为 `[3,4,5]`，第一组权重全为 1，第二组为 `[1, 2⁻²⁴, 2⁻²⁴]`。两个小数若分别加到 1，会两次舍回 1。若先相加再加 1，则多保留一个最低位。分母都是 3。[固定提交实测](../../scripts/fixtures/README.md#phase-4-内存拓扑) 64 个进程各算 256 次，每个进程都得到两种结果。一次合计 `3eaaaaab` 11,010 次、`3eaaaaac` 5,374 次，次数会随随机遍历变化。
- [ADR 0044](../adr/0044-ordered-topology.md) 固定按无符号节点 ID 的数值升序累加，每一步保持 f32。对照模块只替换第 389 行的集合类型。[topology.rs:L273-L309](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/topology.rs#L273-L309) 中无顺序承诺的源节点也升序输出，原有向边的登记顺序照常保留。

## UP-039

### 同一个提升度数字传入两个入口会改变因果标签

- [causal.rs:L124-L151](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L124-L151) 直接比较原始提升度和 1。[causal.rs:L188-L222](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L188-L222) 比较模式内归一化提升度和 0.2。[causal.rs:L1163-L1185](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1163-L1185) 将原始值截到 5 后除以 5。字段同名，比例尺不同。
- [原始观测](../../fixtures/golden/phase-4/causal-evidence.json)中，支持 2、无竞争，传入 0.5 得到 `enables` 和 `causes`。给原始入口传 2.5 后两者相同。单位明确后可以复用原始分类规则。
- [ADR 0046](../adr/0046-causal-evidence.md) 的接口只收 `normalizedLift`，由评分方转换，拒绝超过 1 的值。对区间内填错的单位无法自动识别。原始标签与可用标签分开核验。

## UP-040

### 一条显式链接可被无关记录推成稳定模式

- [causal.rs:L244-L251](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L244-L251) 和 [causal.rs:L1316-L1321](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1316-L1321) 仍提到支持数门槛，[causal.rs:L1262-L1277](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1262-L1277) 与 [causal.rs:L1284-L1291](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1284-L1291) 却明确让单条显式链接绕过门槛。[causal.rs:L1163-L1185](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1163-L1185) 把同域记录数引入基准概率。信任来源和证据重复性在这里混为一谈。
- [causal.rs:L1341-L1348](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1341-L1348) 在没有支持也没有竞争时把竞争占比设为零。构造零支持、归一化提升度 0.5、正票 1，原始标签仍为 `causes`，模式被拒绝。TS 拒绝这类自相矛盾的统计输入。
- [八次独立发现](../../scripts/fixtures/causal-evidence.rs)只给 `r0 → r1` 一条显式边，两记录间隔 1 秒。同域追加三条与其他记录相隔至少 700,000 秒的记录，边数仍为 1。`ExplicitTrusted` 下归一化提升度从 0.4 到 1，强度从 0.57415056 到 0.78415054，`Candidate` 升为 `Stable`。无极性和标为负向都能复现。严格模式始终拒绝。
- [causal.rs:L1206-L1220](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1206-L1220) 还对单条可信显式边应用 0.6 的方向下限。[同刻记录](../../fixtures/golden/phase-4/causal-score.json)没有严格时间先后时，原版仍以 `3f2a05c5` 晋级 `Candidate`。[ADR 0047](../adr/0047-causal-score.md) 在总支持不足两条时移去该下限，统一给出处罚后的强度，拒绝晋级。
- [ADR 0046](../adr/0046-causal-evidence.md) 采用 TASK-5.2 的两条支持下限。信任选项可以改变重复条件与一致性检查，无法以单条边晋级。上游允许单边属于显式设计取舍，风险是把孤例当成可执行依据。

## UP-041

### 没有占优的正向证据也会得到 causes

- [causal.rs:L94-L110](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L94-L110) 和 [causal.rs:L178-L187](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L178-L187) 描述 `causes` 需要正向占优。[causal.rs:L188-L216](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L188-L216) 仅排除负向占优，正负持平就继续比较提升度。[causal.rs:L1072-L1117](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1072-L1117) 的竞争数来自同一原因的其他显式结果，不能证明移除原因会改变结果。
- [两次严格模式发现](../../fixtures/golden/phase-4/causal-evidence.json)将两个效果记录归入同一信念，签名相同。两次分别无极性和正负各一。原版都给出 `Stable`、`causes`，强度位值 `3f439dd9`。原始分类入口本身也不查看晋级状态，见 UP-040 中的严格拒绝样本。
- [ADR 0046](../adr/0046-causal-evidence.md) 保留原始晋级分数和状态。业务接口在正向未占优时不输出 `causes`，拒绝的候选不输出任何强标签。模式稳定程度与因果证明力分开说明。

## UP-042

### 时间一致性把不存在的边算进了分母和分子

- [causal.rs:L1056-L1066](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1056-L1066) 保留支持边的时差，[causal.rs:L1187-L1205](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1187-L1205) 却把所有原因记录和效果记录两两配对。注释定义的是方向正确的边所占比例。两端分别去重后再做笛卡尔积，会引入从未出现的连接。
- [公开发现反例](../../scripts/fixtures/causal-score.rs)中，组内原因比效果早一秒，各组相距 800,000 秒。两组时只有两条正序显式边，原版给 3/4，三组时只有三条正序边，原版给 6/9。跨组的假想倒序对降低了得分。
- [ADR 0047](../adr/0047-causal-score.md) 以真实边逐条判断正序，再应用原有显式方向下限。两例的时间一致性恢复为 1，强度分别为 0.6941273 和 0.70830107。原始分数保留在独立观测。

## UP-043

### 不同效果签名拼接成同一字符串

- [causal.rs:L1405-L1421](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1405-L1421) 在标签之间插入 `|`，没标签时在语义类型和小写正文间插入 `:`，未区分来源与字段边界。[causal.rs:L1228-L1236](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1228-L1236) 以拼接结果计数，导致 [causal.rs:L1365-L1376](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1365-L1376) 的冲突检查失效。
- [两组公开发现](../../fixtures/golden/phase-4/causal-score.json)各含一个原因和两个同时发生的效果。单标签 `a|b` 与双标签 `a`、`b` 相撞。单标签 `event:ok` 与没有标签的 `event` 类型、正文 `OK` 相撞。原版两次都计一种签名并晋级 `Stable`。
- [ADR 0047](../adr/0047-causal-score.md) 保留标签 ASCII 小写、排序与去重，用带类型的数组区分字段边界。两组都得到两个签名，数值分数不变，严格模式拒绝晋级。

## UP-044

### 遍历顺序可以改变同一因果模式的晋级状态

- [causal.rs:L805-L825](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L805-L825) 遍历 `HashMap`，[causal.rs:L1049-L1057](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1049-L1057) 依首次出现顺序保留效果 ID。[causal.rs:L1223-L1255](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1223-L1255) 依次用 f32 累加均值和方差，[causal.rs:L722-L728](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L722-L728) 再与稳定阈值比较。不同累加次序足以越过阈值。
- [三条效果记录](../../fixtures/golden/phase-4/causal-order.json)的强度位值依次为 `3dcccccd`、`3d4ccccd`、`3e3a4a4d`。每个独立进程构造 256 份相同输入，64 个进程都观察到六种顺序。其中四种给 `3f400000`（0.75，`Stable`），两种给 `3f3fffff`（略低于 0.75，`Candidate`）。顺序种类数不能解释为概率。
- [ADR 0047](../adr/0047-causal-score.md) 对唯一效果 ID 固定 UTF-8 升序，仍按原式逐步舍入。六种输入边顺序与两种记录顺序均为 `3f400000`。固定次序仅解决可重复性问题，不能排除评分本身靠近阈值的敏感性。

## UP-045

### 命名空间的边上限漏算显式边，遗漏统计使用了记录数

- [causal.rs:L52-L57](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L52-L57) 将预算描述为每域 5,000 条记录级边。[causal.rs:L805-L881](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L805-L881) 先加入全部显式边，[causal.rs:L900-L949](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L900-L949) 再以独立计数器收集时间边。截断后用记录数减去 1 和已入选时间边数，无法据此反推未收集的记录对。
- [公开发现](../../fixtures/golden/phase-4/causal-window.json)中，101 条记录可容纳 5,050 条显式边。322 条逐秒记录在 16 后继下有 5,016 对，原版只收 5,000 条却报告漏掉 0 条。若前 22 对有显式关系，其中 16 对占用近邻位置，原版合计收 5,022 条。默认全扫描时，101 条逐秒记录仅有一条显式边也可收 5,001 条。
- [ADR 0048](../adr/0048-causal-window.md) 对两类边共享上限。显式超额时整批失败。TS 扫完每源最多 16 个位置，在窗口内单独统计因总额受限而舍弃的合法时间边。322 条的两组结果分别省略 16 和 22 条。

## UP-046

### 不同端点拼接出相同的去重键

- [causal.rs:L807-L840](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L807-L840) 和 [causal.rs:L916-L932](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L916-L932) 共享 `cause→effect` 字符串键。记录 ID 允许含箭头，未转义的分隔符会丢失端点边界。
- [四条同刻记录](../../scripts/fixtures/causal-window.rs)声明两对关系，`("a→b","c")` 与 `("a","b→c")` 都得到 `a→b→c`，原始采集只保留最先访问的那一对。
- [ADR 0048](../adr/0048-causal-window.md) 分别以原因和效果 ID 建立嵌套索引，保留两条边。模式聚合时仍须单独处理模式键的字段边界。

## UP-047

### 双向存储的同刻关系会变成互为因果

- [aura.rs:L8691-L8710](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L8691-L8710) 向两个端点写入同一类型关系。[causal.rs:L828-L869](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L828-L869) 用 `<=` 选择较早一端为因，同时访问两个同刻持有方就产生相反的方向。[causal.rs:L807-L826](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L807-L826) 的显式父记录也不能阻止 [causal.rs:L919-L937](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L919-L937) 在时间倒置时推断出反向边。
- [原版反例](../../fixtures/golden/phase-4/causal-window.json)中，a 和 b 同时出现，只有一条对称关系却得到两条显式边。即使已声明 a 为 b 的原因，两条仍在。若只保留该声明并让 b 更早出现，又会产生一条反向时间边。
- [ADR 0048](../adr/0048-causal-window.md) 先读取直接声明，不从其他提示倒推其反向。若只有同刻类型关系，计一次歧义，两个方向都不选。两个有来源的相反直接声明仍分别保留，后续须独立处理冲突。

## UP-048

### 两端静态权重不同时，先访问哪一端决定结果

- [causal.rs:L805-L813](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L805-L813) 迭代无固定顺序的记录表。[causal.rs:L839-L864](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L839-L864) 先到的方向占用去重键，没有学习权重时只看当前记录的静态连接。
- [生成器](../../scripts/fixtures/causal-edges.rs)为同一有序对建立两份类型关系。原因端静态权重 0.25，效果端 0.75，256 次重建得到 `3e800000` 和 `3f400000` 两种权重。
- [ADR 0048](../adr/0048-causal-window.md) 先取同域拓扑权重，包括零值。类型关系的两端均可用时固定先看效果端，再看原因端。该权重仅用于边检查，原版强度公式不读取它。

## UP-049

### 已决信念中的相反假设一起增加支持

- [belief.rs:L488-L521](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L488-L521) 区分胜出与落败的假设，[belief.rs:L1832-L1839](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1832-L1839) 明示下游需要同时查看信念与假设。[causal.rs:L1130-L1151](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1130-L1151) 只检查信念已决或单例，把落败假设也映射到同一个信念。
- [原版观测](../../fixtures/golden/phase-4/causal-identity.json)的 `opposed-C` 与 `opposed-E` 各有十条记录、两条显式边。将原因或效果拆成两个相反假设，分数固定为 1 和 0.1，胜方只拥有一条记录。两种情况下原版都把两条支持合为一个 `Stable` 模式。用例验证给定分组后的行为，未估计真实语料里的发生率。
- [ADR 0049](../adr/0049-causal-discovery.md) 仅将胜出假设的记录归到信念。其余记录保留独立身份，两个反例均产生两个拒绝模式，各有一条支持。落败效果仍可作为同因其他显式结果参与竞争。

## UP-050

### 未归组记录与信念共用字符串身份，模式键还会吞掉分隔符

- [causal.rs:L1000-L1020](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1000-L1020) 使用 `orphan:` 前缀，[causal.rs:L1081-L1089](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1081-L1089) 与 [causal.rs:L1436-L1448](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1436-L1448) 把域和两端用冒号、箭头相连并计算 ID。[causal.rs:L739-L743](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L739-L743) 用该 ID 覆盖写入。不同结构可先得到相同字符串，随后使用同一个 ID。
- [合成输入](../../scripts/fixtures/causal-identity.rs)使用可控外部 ID。`A → B→C` 和 `A→B → C` 报告两个候选，实际只保留一个。信念 `orphan:c0` 和未归组记录 `c0` 之间的边被当成自环。域与原因分别为 `one:A`、`B` 和 `one`、`A:B` 的两次发现得到相同键。原版自动生成的信念 ID 不一定能产生上述字符，风险主要位于外部输入和恢复边界。
- [ADR 0049](../adr/0049-causal-discovery.md) 按端点类型与身份分组。普通键和 XXH3-64 ID 保持原值。可能歧义的键用无裸箭头的结构化表示，发现同域 ID 冲突就拒绝整批。

## UP-051

### 只变更结果、强度或分组时沿用过期模式

- [causal.rs:L554-L594](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L554-L594) 的指纹只收录记录 ID、域、创建时间、显式父 ID 和因果连接 ID。[causal.rs:L607-L649](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L607-L649) 命中即重用模式。实际分组还读取信念，[causal.rs:L1222-L1255](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1222-L1255) 还读取效果签名、信号和强度。
- [三次改动](../../fixtures/golden/phase-4/causal-identity.json)均保持边不变。将正面改为负面后原引擎仍报正面两票，重新发现得到负面两票。移除分组或将其中一条效果强度从 0.5 改为 0，原引擎仍报一个稳定模式，新引擎均为零个。
- [ADR 0049](../adr/0049-causal-discovery.md) 对每份授权快照重算，不缓存旧分数。后续若加速，必须同时比较分组、内容、证据模式与输入的全部有效字段。

## UP-052

### 发现报告的平均强度随散列表顺序波动

- [causal.rs:L1078-L1088](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1078-L1088) 从无固定迭代顺序的映射产出模式。[causal.rs:L693-L744](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L693-L744) 与 [causal.rs:L755-L759](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L755-L759) 按到达顺序以 f32 累加后求平均。
- [原版重复实验](../../scripts/fixtures/causal-identity.rs)固定一个双支持模式和三个单支持模式，在 256 个新引擎上得到 `3ee6eda4` 与 `3ee6eda5` 两个相邻结果。该例影响报告，未观察到单个模式晋级变化。
- [ADR 0049](../adr/0049-causal-discovery.md) 先按键的 UTF-8 升序排列，再逐步 f32 求和与取均值。上述十种记录轮换和反向链接顺序均为 `3ee6eda4`。

## UP-053

### 零边重建丢失人工撤销，再次发现还会报告上一轮的边

- [causal.rs:L651-L673](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L651-L673) 在清空前收集人工失效的模式。没有边时提前返回，跳过 [causal.rs:L746-L765](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L746-L765) 的标记恢复与统计更新，却已保存新指纹。[causal.rs:L612-L649](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L612-L649) 因此在下一轮回放旧边数。[causal.rs:L1983-L2029](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L1983-L2029) 的原版测试只覆盖有边重建。
- [四组原版观测](../../fixtures/golden/phase-4/causal-gap.json)先从十条记录得到一个有两条显式支持的稳定模式，执行撤销，再传入 0、1、2 或 10 条记录的无边快照。四种情况均丢失撤销，连续第二次无边发现都报告两条边。恢复原快照后原版均重新晋级。保留十条记录的用例只去掉了直接关系，记录和信念均未删除。
- [ADR 0050](../adr/0050-causal-history.md) 独立维护人工失效及原始来源。空快照、临时无边或模式未出现时都保留标记，报告使用本轮抽边结果。显式删除来源另走清理入口。

## UP-054

### 失效模式改变有效模式的报告均值

- [causal.rs:L617-L645](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L617-L645) 在缓存命中时对所有模式求平均，包含沿用旧分数的失效模式。[causal.rs:L690-L703](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L690-L703) 在重建时跳过失效模式的评分，[causal.rs:L739-L759](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L739-L759) 又将默认零分和数量计入均值。
- [原版双模式实验](../../scripts/fixtures/causal-gap.rs)令两个稳定模式都为 `3f6774e3`，撤销其一时命中缓存仍报该值。仅将所有记录向后平移一秒触发重建，剩余模式的原始分数不变，报告均值变为一半，即 `3ee774e3`。
- [ADR 0050](../adr/0050-causal-history.md) 将人工失效项从模式列表、门控计数与均值中一起排除。原始抽边与同因反证保留，防止撤销某项后让原先受反证拦截的另一项自动晋级。

## UP-055

### 显式信任能让单次观察或低强度模式生成建议

- [policy.rs:L28-L31](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L28-L31) 定义最低强度和支持数。[policy.rs:L286-L346](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L286-L346) 明确允许 `ExplicitTrusted` 模式下的显式关系绕过这两项和原因信念门槛。这是原版有意放宽的设计，与 TASK-5.3 规定的准入下限冲突。和 [UP-040](#up-040) 的因果发现入口需要分别防护。
- [原版公开调用](../../scripts/fixtures/policy-gates.rs)先发现再生成策略。一对记录、一条边，效果标签和元数据各有一票正向，强度约 0.574151，却产生稳定的 `Recommend`。另外两条同刻显式边的强度约 0.574127，仍产生候选 `Recommend`。第一组只有一次观察，两个信号不能当作两条支持。
- [ADR 0051](../adr/0051-policy-evidence.md) 对所有模式应用 f32 的 0.65 及两条支持下限。显式信任选项仍可放宽重复条件和原因信念要求，不能放宽来源可信度或绕过竞争。

## UP-056

### 信念置信度为零时回退到更高的记录均值

- [policy.rs:L659-L682](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L659-L682) 对已决或单例信念取平均，无信念时也返回 0。[policy.rs:L573-L590](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L573-L590) 用均值大于零判断是否有信念，混淆了两个状态。
- [原始对照](../../fixtures/golden/phase-4/policy-gates.json)的 `zero-confidence` 中，两条原因记录的置信度都为 0，同属一个单例信念，指向一条置信度为 1 的效果记录。信念置信度为 0，原版回退成 1/3，策略分为 `3f1da39f`。
- [ADR 0051](../adr/0051-policy-evidence.md) 只有两侧置信度都缺失时才取记录均值。保留 0 后策略分为 `3f084e4a`。该例仍为候选，不能由这组分差推断已发生状态晋级。

## UP-057

### 低可信正向证据被写成已有风险信号

- [policy.rs:L546-L560](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L546-L560) 把所有低可信来源的行动降为 `VerifyFirst`。[policy.rs:L598-L611](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L598-L611) 仍按原极性计算风险，[policy.rs:L685-L725](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L685-L725) 却对这个动作一律宣称观察到风险信号。
- [原始对照](../../fixtures/golden/phase-4/policy-ambiguity.json) 的 `trust` 有两个正信号、零个负信号，风险位为 `00000000`。一条效果记录为 `generated`，提示却出现 `has shown risk signals`。
- [ADR 0052](../adr/0052-policy-hints.md) 保留核验要求。仅负向极性使用风险文案，正向和中立改为请核验来源。没有从低可信推断负面结果。

## UP-058

### 标签同频会改变提示所属域和文案

- [policy.rs:L636-L657](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L636-L657) 使用哈希表统计标签，仅按出现次数排序，取前两个拼接。[policy.rs:L732-L757](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L732-L757) 用域名决定是否冲突，[policy.rs:L1018-L1046](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L1018-L1046) 也用它分配名额。
- [原版重放](../../scripts/fixtures/policy-ambiguity.rs) 的 `tags` 在相同原因记录上带 `z` 与 `a`。64 次重建中实测 `a/z` 与 `z/a` 两种排列，一次追踪中分别出现 30 和 34 次。频次每轮会变。
- [ADR 0052](../adr/0052-policy-hints.md) 先按频次降序，再按 UTF-8 升序取前两项。单标签内的 `%` 和 `/` 先转义，避免一个标签与两个标签共用同一域名。

## UP-059

### 同分冲突能随机改变建议方向

- [policy.rs:L732-L791](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L732-L791) 枚举哈希表中的提示对。在同域、方向相反且原因重叠时，严格小于才抑制前者，平分便抑制后者。
- [原始冲突](../../fixtures/golden/phase-4/policy-ambiguity.json) 的 `conflict` 由同一原因指向两个正向和两个负向效果，`ExplicitTrusted` 下两条策略分均为 `3f7768e8`。64 次重建的一轮观测中，36 次只剩 `Avoid`，28 次只剩 `Prefer`。
- [ADR 0052](../adr/0052-policy-hints.md) 保持分数优先。同分时抑制正向建议，固定保留非正向一方。两条提示与抑制状态都能追溯，审计结果不直接分发。

## UP-060

### 加入信念均值的模型记录没有进入建议来源

- [belief.rs:L252-L278](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L252-L278) 汇总假设成员置信度，[policy.rs:L659-L682](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L659-L682) 再使用信念均值。[policy.rs:L528-L560](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L528-L560) 只对因果边两端的记录计算来源下限，遗漏同一胜出假设中未参与边的记录。
- [公开引擎重放](../../scripts/fixtures/policy-ambiguity.rs) 的 `member` 中，直接原因置信度 0.25，额外 `generated` 记录置信度 1，同属信念 C。原因信念升至 0.625，与效果信念平均得 0.8125。原版只列 `c`、`p0` 和 `p1`，仍标 `recorded` 并给出 `Prefer`。
- [ADR 0052](../adr/0052-policy-hints.md) 将胜出假设全部成员计入支持记录和最低信任度。这组仍为 0.8125，行动降至 `VerifyFirst`。冲突判断继续使用实际原因记录，额外成员不能凭空制造重叠。

## UP-061

### 单域配额测试只有一条真正参与计数

- [policy.rs:L1980-L2011](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L1980-L2011) 的测试工厂只用域名生成文案。[policy.rs:L2244-L2269](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L2244-L2269) 用同一个 `deploy` 域构造六条输入，只断言结果不超过三条。[policy.rs:L1035-L1046](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L1035-L1046) 先按文案去重，余下一条，无法检出删除配额检查的回归。
- [公开接口对照](../../fixtures/golden/phase-4/policy-surface.json) 的 `same-domain-duplicate` 重放该形状得到 `h0`。仅让六份文案各不相同，`same-domain-distinct` 恰好保留 `h0`、`h1`、`h2`。这是测试缺口，原版上限自身有效。
- [ADR 0053](../adr/0053-policy-surface.md) 同时保留两类原始对照，另由真实记录生成六个提示，检查前三条与跨域补位。

## UP-062

### 长域名遮住核验理由，截断后重复展示

- [policy.rs:L685-L725](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L685-L725) 只限制原因摘要。[policy.rs:L1035-L1058](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L1035-L1058) 对完整文案去重，然后把输出裁至 200 个 Unicode 标量并追加三个点。长域名位于核验原因之前，可以使两条不同的提示变成完全相同的可见文字。
- [公开因果、策略与展示接口](../../scripts/fixtures/policy-presentation.rs) 的 `long-domains` 使用两个域，均有 220 个相同的非 BMP 字符，末尾数字不同。两条 `verify` 文案最终各为 203 个标量，正文相同，都看不到负向结果所需的核验提示。
- [ADR 0053](../adr/0053-policy-surface.md) 对实际生成的建议保留完整行动、摘要与核验理由，优先省略域名中段。完整域名另在 `domain` 与审计结果中保留。按最终可见文字去重，折叠后的重名可能只显示优先级较高的那条。

## UP-063

### 已超配额的提示仍会占用其他域的文案

- [policy.rs:L1025-L1046](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L1025-L1046) 在检查当前域的配额之前登记去重键和文案。实际不会展示的第四条也能拦住另一个域的合法提示。
- [原始对照](../../fixtures/golden/phase-4/policy-presentation.json) 的 `over-cap-text` 用五组真实记录生成四种文案。两个域的摘要和标签恰好包含模板分隔文字，第四和第五条拼成同一字符串。第四条超出其域配额，第五条在另一域却因重复被过滤。原版只显示三条。
- [ADR 0053](../adr/0053-policy-surface.md) 只为实际接纳的提示占用配额、键和文案。该输入显示四条，保留第五条的完整来源。调用方应使用结构化字段识别域与行动。

## UP-064

### 核验行动的注释和实际输出拼写不同

- [policy.rs:L903-L910](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L903-L910) 和 [policy.rs:L935-L939](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L935-L939) 把核验标记写作 `verify_first`。[policy.rs:L816-L824](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L816-L824) 与 [policy.rs:L1050-L1067](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L1050-L1067) 实际转换为 `verify`。
- [原始对照](../../fixtures/golden/phase-4/policy-surface.json) 的 `action-names` 与 `source-floors` 均返回 `verify`。来源标志由最低可信等级决定，行动降级发生在策略发现阶段。
- [ADR 0053](../adr/0053-policy-surface.md) 对外只输出 `verify`，与内部 `VerifyFirst` 的键编码相同。

## UP-065

### 已撤回的提示在相同证据重建后重现

- [policy.rs:L254-L261](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L254-L261) 只从提示和键索引删除当前项。[aura.rs:L9636-L9659](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L9636-L9659) 保存更改并记录纠正。[policy.rs:L270-L280](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L270-L280) 清空派生状态，[policy.rs:L371-L397](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L371-L397) 重新生成时没有读取撤回记录。[aura.rs:L23317-L23369](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L23317-L23369) 同时使因果模式失效，只核对重开后状态。
- [17 组撤回](../../fixtures/golden/phase-4/policy-retraction.json) 经 [policy.rs:L837-L881](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L837-L881) 重开均保持最后视图。[5 组重新发现](../../fixtures/golden/phase-4/policy-rebuild.json) 在底层因果仍有效时，重开无提示，再发现后原 ID、键和分数全部复现。正向样本 `p-f20df5232b47a7db` 的 f32 位串为 `3f6adda5`，中间经过空窗口也可重现。
- [ADR 0054](../adr/0054-policy-retraction.md) 在同一 TS 历史实例内保留按模式和行动定位的纠正。只移除建议，保留证据与冲突抑制。[ADR 0084](../adr/0084-atomic-policy-retractions.md) 对同一份审计上的多条纠正实行整批提交。跨实例恢复尚未实现。

## UP-066

### 健康检测对六类免归档记录发出归档预警

- [insights.rs:L94-L118](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L94-L118) 只判断 `0.05 ≤ strength < 0.15`。[record.rs:L420-L431](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L420-L431) 对部分记录保持强度，[maintenance_service.rs:L97-L119](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L97-L119) 还要核对 [guards.rs:L131-L144](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/guards.rs#L131-L144) 的六类保护。预警遗漏了这个条件。
- [原始对照](../../fixtures/golden/phase-4/insight-health.json) 的六个强度 0.06 单例均收到风险提示，实际保护均为真，衰减一步均不会归档。`mixed` 提示 8 条风险，其中只有 `ordinary-a` 和 `ordinary-b` 会归档。两条晋升候选不受影响。
- [ADR 0055](../adr/0055-record-health-insights.md) 在原始强度区间内排除置顶、Identity、Refuted、有截止时间、被替代和标签保护的记录，再计算 ID、数量与文案。保留普通低强度预警，即使一次衰减尚不会归档。

## UP-067

### 同一记录重复列出标签即可凑出三条记录的簇

- [insights.rs:L149-L178](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L149-L178) 与 [insights.rs:L185-L220](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L185-L220) 按每次出现的标签累加 ID，未核实成员唯一性或标签内容。
- [原始对照](../../fixtures/golden/phase-4/insight-relationship-issues.json) 中 `one-member` 返回三次 `a`。`duplicate-conflict` 产生额外的簇和重复的冲突票，`blank-domain` 将三个空白标签当成主题。
- [ADR 0056](../adr/0056-relationship-insights.md) 只用非空白标签，每条记录对每个原样标签只计一次。保持大小写和非空标签原有空格。
- [insights.rs:L722-L754](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L722-L754) 用集合算分后又沿首条记录的原始标签生成说明。[决策反例](../../fixtures/golden/phase-4/insight-cross-issues.json) `duplicate-decision-tags` 对同一对记录写出 `x, x` 或 `x`。[ADR 0057](../adr/0057-cross-domain-insights.md) 的说明和分数共用去重标签。
- [belief.rs:L630-L647](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L630-L647) 的 Standard 分组先排序再取前三，未去重或排除空白。[三组引擎实测](../../fixtures/golden/phase-4/claim-groups.json) 中，`duplicate-join` 把 `[a,b,b,c]` 和 `[a,b,b,d]` 错归一组。`duplicate-drop` 拆开 `[a,a,c,x]` 和 `[x,a,c]`。`blank-only` 也形成一组。[ADR 0065](../adr/0065-maintenance-claim-groups.md) 先按原样去重并排除空白，再排序取前三。

## UP-068

### 关系洞察会报告跨域成员、缺失端点与虚假度数

- [aura.rs:L5691-L5694](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L5691-L5694) 将整个记录集交给检测器。[insights.rs:L149-L178](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L149-L178) 不区分命名空间，[insights.rs:L301-L350](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L301-L350) 不校验目标存在性，且直接取原始边数计算枢纽。
- [`foreign`、`dangling` 与 `missing-hub`](../../fixtures/golden/phase-4/insight-relationship-issues.json) 分别将异域成员凑入簇、报告未提供的目标 ID、把自连与九条悬空边计成十个连接。全库调用本就可读这些域，不能据此推断宿主存在越权读取。
- [ADR 0056](../adr/0056-relationship-insights.md) 对混域输入整体拒绝，只计算当前授权窗口里的非自身端点。记录本身的访问授权仍由宿主验证。

## UP-069

### 只靠标签生成的关联边被解释成共同召回

- [graph.rs:L173-L224](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/graph.rs#L173-L224) 仅凭共享标签创建 `associative` 边。[insights.rs:L300-L325](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L300-L325) 只要求权重至少 0.5 并按 ID 取向，不检查关系类型。
- [`auto-association`](../../fixtures/golden/phase-4/insight-relationship-issues.json) 让两条激活次数为零的记录共享两个标签。原版 `auto_connect` 建立 0.5 关联边，检测器随即声称存在强共激活。`untyped` 与 `causal` 也会触发同一文案。
- [ADR 0056](../adr/0056-relationship-insights.md) 仅让同向明确标为 `coactivation` 的有效权重参与判断。[graph.rs:L117-L132](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/graph.rs#L117-L132) 会保留已有标签，因而旧记录即使后来共同召回，也可能缺乏可辨识的共激活类型。接受少报，避免把普通关联解释成实际共同召回。

## UP-070

### 单向强共激活边因 ID 字典序丢失

- [record.rs:L505-L517](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L505-L517) 只写当前记录。[insights.rs:L301-L324](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L301-L324) 用起点 ID 小于终点 ID 作为去重条件，默认双向权重对称，缺失或不对称的方向会影响提示。
- [原始对照](../../fixtures/golden/phase-4/insight-relationship-issues.json) 中 `reverse-only` 只有 `b → a` 权重 0.625，`weaker-first` 正向 0.25、反向 0.75，两组原版均无提示。
- [ADR 0056](../adr/0056-relationship-insights.md) 先核对各方向的关系类型，按两个完整 ID 去重，取实际标为共激活的最大权重。两组各输出一次，显示 `0.62` 和 `0.75`。

## UP-071

### 分叉后的因果链由散列表顺序决定

- [insights.rs:L353-L405](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L353-L405) 从无父节点的根出发，每跳都用 `values().find` 取遇到的第一个子节点，记录不变时也可能走向不同分支。
- [`branches`](../../fixtures/golden/phase-4/insight-relationship-issues.json) 在同一根下放入 U+E000 与 U+10000 两个子节点。重建 256 次观察到两种路径，仅规范化结果集合，不重排路径。
- [ADR 0056](../adr/0056-relationship-insights.md) 保留每个根一条链与十跳上限，每一步取 UTF-8 顺序首个子节点，即本例的 U+E000。此链不代表所有分支。

## UP-072

### 反向因果证据可能被当成意外关联

- [insights.rs:L417-L482](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L417-L482) 按无向端点标记已处理，却只读先遇到的强边的方向、类型和权重，未检查另一端或父记录引用。
- [原始对照](../../fixtures/golden/phase-4/insight-cross-issues.json) 的 `causal-reverse` 可报告或跳过同一对。`causal-weak` 和 `parent` 始终报告已知因果关系。`asymmetric` 在 0.75 与 0.88 间切换。
- [ADR 0057](../adr/0057-cross-domain-insights.md) 先排除任一方向的因果标记或父记录引用，再从通过筛选的方向中取实际最强边，类型与权重同源。相同权重以 UTF-8 较小的起点优先。

## UP-073

### 缺失或未知类型也能触发意外关联

- [insights.rs:L421-L425](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L421-L425) 列出三种关系，[insights.rs:L456-L482](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L456-L482) 却只排除显式 `causal`，未分类的边也能通过。
- [原始对照](../../fixtures/golden/phase-4/insight-cross-issues.json) 的 `untyped` 和 `unrecognized` 各生成一条跨主题提示，前者没有类型，后者类型为 `custom`。
- [ADR 0057](../adr/0057-cross-domain-insights.md) 只认可明确的 `associative`、`reflective`、`coactivation`。旧数据缺少类型时可能少报，不能仅凭强度推测来源。

## UP-074

### 知识缺口取决于两个主题簇的遍历方向

- [insights.rs:L589-L638](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L589-L638) 从无序映射取出两个簇，只查前者指向后者的边。调换簇的顺序会漏计或更改证据。
- [原始对照](../../fixtures/golden/phase-4/insight-cross-issues.json) 中 `bridge-direction` 计 0 或 1 条，`unequal-weights` 权重显示 0.62 或 0.88。`two-one-way` 可能遗漏两条连接而报零。`two-opposite` 有两组不同端点，任一方向却都只报一条。
- [ADR 0057](../adr/0057-cross-domain-insights.md) 按无向端点计数。同一对只保留最大权重，第二对出现即排除该缺口。方向信息不从底层图删除。

## UP-075

### 同速记录顺序随哈希表变化

- [insights.rs:L525-L565](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L525-L565) 只按速度降序排列。上游同速记录保留没有稳定保证的映射顺序。
- [原始对照](../../fixtures/golden/phase-4/insight-cross-issues.json) 中 `velocity-tie` 的 U+E000 与 U+10000 各自都曾排在第一位，最高速度均由 2.25 显示为 2.2。
- [ADR 0057](../adr/0057-cross-domain-insights.md) 只在 f32 同速时按 ID 的 UTF-8 字节序排列，保留原有速度阈值、时间端点和舍入。

## UP-076

### 两个各有 65,536 名成员的断开簇没有缺口提示

- [insights.rs:L589-L624](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L589-L624) 已要求两个簇分别至少三人，随后把两个成员数的乘积强制转换为 `u32` 并再与 9 比较。在 64 位宿主上，65,536² 转换后为 0，完全没有连接的两簇被跳过。
- [原始对照](../../fixtures/golden/phase-4/insight-gap-overflow.json) 用[原版完整检测器](../../scripts/fixtures/insight-gap-overflow.rs)检查两个无重叠、无连边的簇。每簇 65,535、65,536、65,537 名成员时分别报告 1、0、1 项。仅记录可还原输入的规模、标签与实际报告数。
- [ADR 0057](../adr/0057-cross-domain-insights.md) 直接使用每簇至少三名不同成员的前置条件，不做窄化乘法。三组均检查一对且报告一项。

## UP-077

### 反思类别统计完全并列时，最后一个名额随哈希表变化

- [maintenance_service.rs:L1001-L1053](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L1001-L1053) 从无序映射收集类别，以高严重性数量、出现次数、平均分为序，三个值都相同时没有稳定的最终顺序，随后只保留 12 类。
- [原始观测](../../fixtures/golden/phase-4/maintenance-history.json) 的 `observations` 各重建 256 次。`equal-kind-order` 同时出现 `a,z` 和 `z,a`。`equal-kind-cutoff` 在前十一类分数严格不同时，第十二名可能是 `a` 或 `z`。这会影响报告包含的类别。
- [ADR 0058](../adr/0058-maintenance-history.md) 只在三项统计相同时按类别名 UTF-8 升序破同分，在截断前确定顺序。保留原有分类、f32 累加和分数，发现列表的稳定同分顺序不变。

## UP-078

### 今天尚未到时的任务被报告为高危逾期

- [maintenance_service.rs:L786-L838](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L786-L838) 排除未来日期却包括当日。[background_brain.rs:L1133-L1152](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L1133-L1152) 和 [aura.rs:L9268-L9281](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L9268-L9281) 只有早于今天才算逾期。
- [原始对照](../../fixtures/golden/phase-4/maintenance-schedule.json) 在 2026-02-28 12:00 UTC 重放 `today-future-high`。19:00 才到期，提醒为今天到期，时间线列为即将到期，反思却以高严重性报告逾期 0 天。午夜样本也报告零天。
- [ADR 0059](../adr/0059-scheduled-task-review.md) 按原版提醒与时间线一致的严格日界判断。同日可提醒，不能成为逾期阻塞项。

## UP-079

### 只有日历日期的过期任务在反思中消失

- [maintenance_service.rs:L798-L805](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L798-L805) 只尝试 RFC 3339。[background_brain.rs:L1117-L1133](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L1117-L1133) 和 [aura.rs:L8171-L8180](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L8171-L8180) 还接受 Chrono 的 `%Y-%m-%d`。
- [原始对照](../../fixtures/golden/phase-4/maintenance-schedule.json) 的 `past-date`、`past-short-date`、`past-negative-year` 在提醒和时间线均已逾期，阻塞列表却为空。
- [ADR 0059](../adr/0059-scheduled-task-review.md) 两种输入复用同一日历日和有效性检查。无效日期仍跳过，不自动顺延。

## UP-080

### 跨午夜的偏移量改变阻塞项日期

- [maintenance_service.rs:L799-L806](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L799-L806) 换成 UTC 后取日期，[background_brain.rs:L1122-L1149](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L1122-L1149) 与 [aura.rs:L9268-L9281](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L9268-L9281) 直接取原始偏移下的日历日期。
- [原始对照](../../fixtures/golden/phase-4/maintenance-schedule.json) 在 2 月 28 日中午 UTC，`tomorrow-in-offset` 的 `2026-03-01T01:00:00+05:00` 同时收到明天到期和逾期零天。`different-overdue-days` 的 2 月 26 日晚 23 时（−04:00）被少计一天。
- [ADR 0059](../adr/0059-scheduled-task-review.md) 以明确参考时刻的 UTC 日为今天，任务保留原始日历日期。仅适用于日级任务，不改写时间戳或其他精确时间排序。

## UP-081

### 已有完成标记的任务仍被提醒和报告阻塞

- [aura.rs:L8159-L8169](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L8159-L8169) 与 [aura.rs:L9268-L9281](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L9268-L9281) 会识别独立完成标志。[background_brain.rs:L1107-L1116](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L1107-L1116) 和 [maintenance_service.rs:L788-L798](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L788-L798) 只检查 `status`。
- [原始对照](../../fixtures/golden/phase-4/maintenance-schedule.json) 的三组 `active-completed-*` 同时提供 `active` 与 `completed` 的 `true`、`1` 或 `yes`。项目时间线均不计逾期，另两条路径仍然报警。
- [ADR 0059](../adr/0059-scheduled-task-review.md) 保留原始字符串，按上游精确匹配。明确的完成信号优先，两个输出同时跳过该任务。

## UP-082

### 三条同分任务的阻塞名单与提醒顺序随重建改变

- [background_brain.rs:L1156-L1161](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L1156-L1161) 和 [maintenance_service.rs:L832-L839](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L832-L839) 保留散列表中的同分顺序。后者只选前两条。[maintenance_service.rs:L942-L950](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L942-L950) 在各组截断后才计算 `total_findings` 和 `capped`，无法据此推断真实逾期总数。
- [原始对照](../../fixtures/golden/phase-4/maintenance-schedule.json) 的 `tied-over-budget` 重建 256 次，观察到六种不同顺序。始终只保留两项且 `capped=false`。
- [ADR 0059](../adr/0059-scheduled-task-review.md) 两处并列均按 ID 的 UTF-8 顺序决定，保留阻塞上限两条。另返回截断前的 `overdueCount`，不改变历史报告的原有计数含义。

## UP-083

### 全局趋势固定使用默认域，单域汇总无法直接复用

- [aura.rs:L6561-L6607](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L6561-L6607) 用全局指标和未限定域的矛盾簇生成反思。[maintenance_service.rs:L909-L940](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L909-L940) 写入 [record.rs:L140-L140](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L140-L140) 的 `DEFAULT_NAMESPACE`，趋势本身没有项目参数。这是全局模型在单域调用上的局限，实验证据没有证明上游发生了跨域泄漏。
- [原始对照](../../fixtures/golden/phase-4/maintenance-reflection.json) 的 `nondefault-trend` 和 `nondefault-with-blocker` 均用 `ops` 范围的数据。趋势都标记为 `default`。混合样本的阻塞项标记为 `ops`，同一份摘要不能直接通过只允许 `ops` 的历史校验。
- [ADR 0060](../adr/0060-maintenance-reflection.md) 只接收同一授权域的指标和证据，生成时直接使用该域。不得给多域或全局结果改标签后冒充单域结果。

## UP-084

### 一条记录可以给自己提供支持或冲突

- [record.rs:L123-L130](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L123-L130) 要求独立邻居。[background_brain.rs:L850-L869](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L850-L869) 扫标签时排除自身，读取连接表时却没有同样的约束。[record.rs:L505-L516](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L505-L516) 也允许目标 ID 等于自身。
- [原始对照](../../fixtures/golden/phase-4/epistemic-signals.json) 中 `self-support` 与 `self-untyped-tag` 只有一条记录，各有一张支持票。`self-conflict` 产生一张冲突票，独自触发晋升阻止。实验使用显式传入的连接表，不能据此断定正常写入会自动建自环。
- [ADR 0061](../adr/0061-epistemic-signals.md) 在标签分组、稀疏邻接和关系修正中都排除自身。原始图不改写。

## UP-085

### 空白标签能独立制造邻居证据

- [background_brain.rs:L766-L790](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L766-L790) 对标签去重但不排除空白，随后 [background_brain.rs:L896-L914](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L896-L914) 只看交集大小、层级与语义类型。
- [原始对照](../../fixtures/golden/phase-4/epistemic-signals.json) 的 `blank-support` 在两条同语义记录间产生两张支持票。`blank-levels` 在工作记忆和身份记忆间产生两张冲突票。两例唯一交集都是空白。
- [ADR 0061](../adr/0061-epistemic-signals.md) 沿用 [UP-067](#up-067) 的标签证据边界，忽略空白标签，保留其他标签的大小写及前后空格。

## UP-086

### 单侧的明确冲突会漏过另一端的长期晋升保护

- [maintenance_service.rs:L147-L156](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L147-L156) 要求先刷新冲突再晋升。[record.rs:L73-L78](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L73-L78) 称连接为双向，[background_brain.rs:L850-L890](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L850-L890) 仅从当前端的连接或共有标签取邻居，并优先采用出向关系。缺少出边时可能漏掉邻居，存在普通出向类型时又可能遮住反向冲突。
- [原始对照](../../fixtures/golden/phase-4/epistemic-signals.json) 的 `asymmetric-conflict`、`incoming-conflict` 和 `hidden-conflict` 都由 b 指向 a 声明冲突。两条记录均为 Decisions、激活 10 次、强度 0.8。更新后只有 b 检出冲突。紧接着运行 [background_brain.rs:L977-L1033](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L977-L1033)，a 升到 Domain，b 留在 Decisions。是否会收到这样的非对称快照取决于宿主。
- [ADR 0061](../adr/0061-epistemic-signals.md) 两个同域存活端点有任一连接或共享实质标签时，任一方向的明确冲突都优先，两端各计一次。保留 [record.rs:L465-L485](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L465-L485) 的原有晋升门槛。普通单向支持仍按方向判断。

## UP-087

### 置信度已经改变，波动率却读不到旧值

- [record.rs:L132-L136](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L132-L136) 将置信度变化列为波动来源。[record.rs:L601-L619](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L601-L619) 从当前字段读取前值，直到相减都未更新字段，所以对有限值差额恒为零。
- [原始对照](../../fixtures/golden/phase-4/epistemic-signals.json) 的 `confidence-flip` 先以 0 执行一次更新，再把置信度改为 1。两轮支持和冲突数都为零，后一次仍是 `volatility=00000000`，`updatedRecords=0`。
- [ADR 0061](../adr/0061-epistemic-signals.md) 宿主有同一记录上一轮的观测时可提供 `previousConfidence`，上例波动率为 f32 的 0.3。未观测时只计可确认的变化。不推断历史，也不为缺少公式的层级变化自行设权重。

## UP-088

### 永久身份标签在较低层级仍会衰减甚至消失

- [trust.rs:L18-L26](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/trust.rs#L18-L26) 对身份标签承诺不衰减、不归档。[background_brain.rs:L678-L701](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L678-L701) 仅在修正已有 Identity 级别时读取这组标签。[record.rs:L408-L431](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L408-L431) 按层级和路径衰减，[guards.rs:L123-L144](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/guards.rs#L123-L144) 另读归档标签。默认的 `user-profile` 出现在 [trust.rs:L38-L41](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/trust.rs#L38-L41)，没有出现在 [trust.rs:L86-L96](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/trust.rs#L86-L96)。
- [原始对照](../../fixtures/golden/phase-4/maintenance-lifecycle.json) 的 `profile-decay-archive` 让强度 0.06 的低层级用户资料在衰减阶段消失。`profile-reflect-archive` 关闭衰减后仍在晋升阶段删除低于生存线的资料。`identity-tag-decay` 保住了记录，强度却从 0.06 衰减到 `3d449ba6`。`custom-anchor-decay` 复现自定义身份标签失效。
- [ADR 0062](../adr/0062-maintenance-lifecycle.md) 在单轮维护中单独收集永久身份 ID，两处归档都跳过它们，保持原强度。不改变 `pinned`、宿主标签保护位或原始层级。
- [background_brain.rs:L1219-L1249](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L1219-L1249) 在后置归档中也只调用通用保护。[四组归档对照](../../fixtures/golden/phase-4/maintenance-archival.json) 证明默认 `user-profile` 和自定义 `anchor` 的低层级记录，在年龄和完成规则下都被删除。[ADR 0063](../adr/0063-maintenance-archival.md) 对两条路径应用相同的身份保护。

## UP-089

### 不应进入身份层的记录可以在降级当轮升回

- [trust.rs:L25-L26](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/trust.rs#L25-L26) 与 [background_brain.rs:L702-L719](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L702-L719) 明确了非身份标签的降级规则。[maintenance_service.rs:L91-L160](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L91-L160) 先修级，后晋升。[background_brain.rs:L977-L1012](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L977-L1012) 仅通过 [record.rs:L446-L490](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L446-L490) 检查晋升资格，忽略刚才使用的标签约束。
- [原始对照](../../fixtures/golden/phase-4/maintenance-lifecycle.json) 的 `cache-immediate-repromotion` 把带 `cache` 和 `consequence-support` 的记录从 Identity 降到 Domain，强度从 1 衰减至 0.98，随后凭 20 次激活当轮升回。`cache-domain-promotion` 和 `custom-transient-promotion` 表明该问题也存在于非修级轮次和自定义词表。
- [ADR 0062](../adr/0062-maintenance-lifecycle.md) 保留原版修级优先级，普通门槛全部通过后，非身份标签仍会阻止自动进入 Identity，计入 `blockedNonIdentity`。显式身份标签优先。

## UP-090

### 零修级间隔在首个步骤引发 panic

- [background_brain.rs:L69-L78](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L69-L78) 使用允许零的 `u64`，[maintenance_service.rs:L91-L95](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L91-L95) 直接取余。
- [原始对照](../../fixtures/golden/phase-4/maintenance-lifecycle.json) `zero-interval` 在 `src/maintenance_service.rs:92:12` 抛出 `attempt to calculate the remainder with a divisor of zero`。生成器只在该例捕获 panic 并核对日志未变化。
- [ADR 0062](../adr/0062-maintenance-lifecycle.md) 在预演开始前拒绝零间隔。周期编号本身允许零。按十进制无符号 64 位整数精确计算。

## UP-091

### 晋升阶段归档与无权重的类型可能留下悬空关系

- [maintenance_service.rs:L120-L144](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L120-L144) 只遍历权重键清边，且位于晋升之前。[background_brain.rs:L1014-L1025](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L1014-L1025) 再次删除死亡记录后没有清理活端。[maintenance_service.rs:L170-L182](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L170-L182) 把这个结果提交给存储。
- [原始对照](../../fixtures/golden/phase-4/maintenance-lifecycle.json) 的 `reflect-dangling-edge` 关闭衰减后仍归档 `dead`，`live` 的连接和类型都指向它。`decay-dangling-type` 中即使衰减开启，仅有类型的条目也会残留。两组重新读取原版存储结果相同。
- [ADR 0062](../adr/0062-maintenance-lifecycle.md) 在两处归档结束后，按本轮实际移除的 ID 清掉权重与类型，保留 `causedById` 作为历史来源。未出现在当前授权窗口里的其他目标不据此删除。

## UP-092

### 刚完成的旧任务在下一次维护中被立即删除

- [aura.rs:L4975-L5000](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L4975-L5000) 更新元数据时保留原始 `timestamp`。[background_brain.rs:L1232-L1258](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L1232-L1258) 处理终态记录时先查 `completed_at`，缺失或解析失败后用旧 `timestamp`、元数据 `created_at` 或 [background_brain.rs:L1164-L1180](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L1164-L1180) 的记录创建时间替代。完成后的保留期因此可能在任务完成前就已结束。
- [真实更新实验](../../scripts/fixtures/archival-transition.rs) 用 `CognitiveStore` 写入 2020 年创建的活动任务。初次维护归档 0 条。只更新状态为 `completed` 或另带无效完成时间，第二次维护均删除 1 条。写入当前完成时间则保留。[五组固定时钟对照](../../fixtures/golden/phase-4/maintenance-archival.json) 还覆盖 `scheduled-task` 与两种创建时间回退。
- [ADR 0063](../adr/0063-maintenance-archival.md) 规定完成规则只接受有效完成时刻。缺失时保留并报告待核实 ID。年龄规则仍独立运行，单独的缓存过期条件不受影响。

## UP-093

### 规则天数在允许的整数范围内仍可能使归档中断

- [background_brain.rs:L25-L54](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L25-L54) 允许无符号 32 位天数。[background_brain.rs:L1208-L1212](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L1208-L1212) 和 [background_brain.rs:L1232-L1236](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L1232-L1236) 在匹配前直接按天做日期减法，结果可能早于 Chrono 0.4.45 支持的最小日期。
- [六组原始诊断](../../fixtures/golden/phase-4/maintenance-archival.json) 分别运行年龄与完成规则。`2026-02-28T12:00:00Z` 下 96,485,804 天可用，再多一天和 `u32::MAX` 都报 `overflowed`。闰秒 `2016-12-31T23:59:60.123456789Z` 下 96,482,459 天仍可用，再多一天也触发 panic。
- [ADR 0063](../adr/0063-maintenance-archival.md) 在生成移除名单前检查每条规则减去偏移后的实际日期。越界时整批拒绝，保留输入。

## UP-094

### 二跳提示会随哈希表重建改变内容和数量

- [background_brain.rs:L1055-L1075](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L1055-L1075) 在随机遍历的记录中取前十个有连接的活起点，之后按两层哈希表出边迭代，达到上限就不再追加。[maintenance_service.rs:L559-L571](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L559-L571) 固定只取三条。在大图上，收集之后再排序也无法恢复已经错过的路径。
- [原版多次重建](../../scripts/fixtures/maintenance-connections.rs) 每个输入重新构造 512 次记录表和出边表。`eleven-starts` 中仅一个起点有发现，返回过空和非空两种结果。`limited-start`、`limited-via`、`limited-target` 各捕获两种不同的首条路径。
- [ADR 0064](../adr/0064-maintenance-connections.md) 在采样和每次扩展之前都按 ID 的 UTF-8 字节序排列，保留原始的十个起点和默认三条提示。固定窗口可能长期看不到靠后的 ID。

## UP-095

### 单向二跳路径的第一支箭头指向不存在的边

- [record.rs:L505-L517](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L505-L517) 的两种连接方法只写当前对象。[background_brain.rs:L1062-L1087](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L1062-L1087) 沿 `A → B → C` 读取，却固定打印 `A ← B → C`。仅有 `A → B` 时，文案断言的 `B → A` 没有证据。
- [原始诊断](../../fixtures/golden/phase-4/maintenance-connections.json) 的 `typed-one-way` 和 `untyped-one-way` 分别用带类型与普通出边构造三点链。两种输入都缺少反向边，原版均输出 `A ← B → C (indirect connection)`。四节点全枚举还发现 98,304 条同类路径。
- [ADR 0064](../adr/0064-maintenance-connections.md) 在存在反向边时保留原模板。其余路径按实际方向展示为 `A → B → C`。同时返回三个明确 ID，展示文本不用于恢复边、去重或断言因果关系。

## UP-096

### 更新正文后，维护仍用旧 SDR 判定是否属于同一主张

- [aura.rs:L4944-L4951](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L4944-L4951) 更新正文时重建 n-gram 和词法索引。[aura.rs:L5034-L5039](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L5034-L5039) 清空的两个召回缓存见 [aura_state.rs:L147-L150](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura_state.rs#L147-L150)，不含维护用的 SDR。[maintenance_service.rs:L215-L232](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L215-L232) 只检查 ID 还在不在，命中后直接复用。
- [真实存储实验](../../scripts/fixtures/claim-diagnostics.rs) 以两条同标签记录运行维护，仅更新第二条内容，再运行维护，关闭、重开并再次运行。不同文本改成相同文本时，信念数依次为 0、0、1。反向修改时依次为 1、1、0。[两条对照](../../fixtures/golden/phase-4/claim-diagnostics.json) 的中间步骤均复用 2 条旧向量，重启后重算 2 条。关闭合并并核实编辑后的正文已保存。
- [ADR 0065](../adr/0065-maintenance-claim-groups.md) 依据本次快照的实际文本计算通用区 SDR。仅在本次分组内复用相同正文的结果。编辑后的首轮就要与上游冷启动结果一致。

## UP-097

### 标点能合并不同标签，也能让有效标签被当作空标签

- [belief.rs:L635-L647](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L635-L647) 直接以逗号拼接前三个标签，以冒号拼接域、标签和语义类型。[belief.rs:L1380-L1406](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1380-L1406) 又通过键是否含 `::` 判断标签缺失。
- [原样本](../../fixtures/golden/phase-4/claim-groups.json) 的 `comma-collision` 用 `["a","b"]` 与 `["a,b"]` 得到同一个 `ops:a,b:fact`。`semantic-boundary-collision` 用 `a:b` 和 `a` 分别搭配 `fact` 和 `b:fact`，得到同一个 `ops:a:b:fact`。`double-colon-skip` 的两条 `a::b` 记录反而无法成组。
- [ADR 0065](../adr/0065-maintenance-claim-groups.md) 分字段保存域、语义类型和标签。标签是否缺失由过滤后的数组决定，标点不再改变分组。

## UP-098

### 同一批记录反复维护时，信念身份在两个话题之间交换

- [belief.rs:L942-L951](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L942-L951) 从哈希表依次取出分量，[belief.rs:L1516-L1525](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1516-L1525) 把遍历序号当作子键后缀。[belief.rs:L1535-L1544](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1535-L1544) 据此决定复用哪一个信念 ID。
- [`cluster-key-order`](../../fixtures/golden/phase-4/claim-groups.json) 在同一引擎重复执行 128 轮。成员始终为 `[a,b]` 和 `[c,d]`，记录 `a` 实际归到过 `ops:topic:fact#0` 和 `ops:topic:fact#1`。生成器同时断言该记录经历了多个信念 ID，排除仅有打印顺序变化。
- [ADR 0065](../adr/0065-maintenance-claim-groups.md) 用结构化分组字段及排序后的完整成员 ID 列表标识这一组。独立话题的加入或退出不改写现有分组。成员变化时生成新键，旧反馈不能直接移交给新组。

## UP-099

### 信念分组入口注释写的相似度门槛高于实际默认值

- [belief.rs:L1354-L1360](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1354-L1360) 写的是 0.60。实际默认模式为 [belief.rs:L147-L151](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L147-L151) 的 Standard，[belief.rs:L1437-L1454](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1437-L1454) 调用 [belief.rs:L620-L623](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L620-L623)，读取 [belief.rs:L52-L63](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L52-L63) 的 0.15。
- [原始阈值对照](../../fixtures/golden/phase-4/claim-diagnostics.json) 在并集 10,000 位时，共享 1,499 位不成组，共享 1,500 位成组。`threshold-comment` 的实际文本仅为 `3e92e88a`（约 0.287），也成组。[真实文字边界](../../fixtures/golden/phase-4/claim-groups.json) 进一步覆盖 0.15 两侧与等值。
- [ADR 0065](../adr/0065-maintenance-claim-groups.md) 保留运行时默认值和 f32 的大于等于比较。标签相同且相似度越过门槛只意味着可能相关，不能证明是同一事实。

## UP-100

### 置信度下限能把负向反馈变成增强

- [belief.rs:L77-L81](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L77-L81) 与 [belief.rs:L1975-L1977](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1975-L1977) 对调整结果无条件套用 0.05 下限。[belief.rs:L3261-L3306](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L3261-L3306) 的负向测试只从 0.82 开始。
- [原始反馈](../../fixtures/golden/phase-4/layer-feedback.json) 中 `floor-from-zero`、`floor-from-low` 用 Avoid 要求降低 0.10，初始 0、0.01 都升到 0.05。`floor-without-pressure` 强度为零也升到 0.05。`floor-exceeds-boost` 从 0.01 仅请求约 +0.005，却升到 0.05。
- [ADR 0066](../adr/0066-layer-feedback.md) 以原置信度和 0.05 的较小值为本轮下限。低于下限时不再降低，正向只按实际请求限幅增加。

## UP-101

### 只有波动变化也会被报告成削弱

- [belief.rs:L1986-L1988](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1986-L1988) 允许只有波动变化的条目入账，[belief.rs:L2005-L2012](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L2005-L2012) 把置信度未升高的所有变更计作降低。
- [原始反馈](../../fixtures/golden/phase-4/layer-feedback.json) 的 `relief-at-ceiling` 中，Prefer 使波动由约 0.2 降为 0.195，置信度保持 1，削弱计数却为 1。`increase-at-floor` 的负向信号也只改变波动。
- [ADR 0066](../adr/0066-layer-feedback.md) 保留触及次数与波动明细。只有置信度严格升降才计对应方向。触及减去升降之和得到仅波动变化的数量。

## UP-102

### 同一组反馈的最终置信度随哈希表顺序改变

- [belief.rs:L1883-L1899](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1883-L1899) 和 [belief.rs:L1918-L1928](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1918-L1928) 遍历两个哈希表，[belief.rs:L1963-L1970](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1963-L1970) 按遍历顺序累加 f32，[belief.rs:L2005-L2007](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L2005-L2007) 再按目标哈希表顺序汇总。逐项舍入使结果依赖顺序。
- [五个策略来源](../../scripts/fixtures/feedback-order.rs) 重建 8,192 次，实际收集到全部 120 种排列。[原始位型](../../fixtures/golden/phase-4/feedback-order.json) 的最终置信度为 `3db95810` 或 `3db95811`，净变化分别为 `bd0d4fe0` 和 `bd0d4fde`。只保存去重结果，未把出现频率作为契约。
- [ADR 0066](../adr/0066-layer-feedback.md) 先策略后因果，各按来源 ID 的 UTF-8 字节顺序，同样按目标 ID 顺序汇总。测试枚举 120 种输入排列，逐位对照 Rust 排序分支。

## UP-103

### 置信度接近零时有限分数会被更新成无穷大

- [belief.rs:L1990-L1995](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1990-L1995) 先将新旧置信度相除，再乘旧分数。f32 比值可在乘法之前溢出。
- [次正规数实验](../../fixtures/golden/phase-4/feedback-order.json) 从 `score = confidence = 0x00000001` 的 f32 位型出发，强度 1 的 Prefer 得到 `confidence = 0x3d4ccccd`，分数却为正无穷 `0x7f800000`。这里直接构造引擎状态，未测真实业务频率。
- [ADR 0066](../adr/0066-layer-feedback.md) 保留可表示的 f32 运算。仅当中间比值溢出时用较宽的比值完成乘法，结果仍舍入到 f32。最终仍不有限则拒绝本次预览。

## UP-104

### 极小变化的净值不能从来源分摊相加还原

- [belief.rs:L1986-L1988](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1986-L1988) 在两项变化都严格小于 f32 的 EPSILON 时才跳过。[belief.rs:L2014-L2024](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L2014-L2024) 只在请求总量的绝对值严格大于 EPSILON 时计算比例，避免在接近相消时除以极小的数。
- [边界实测](../../fixtures/golden/phase-4/layer-feedback.json) 中 `confidence-epsilon-at` 单来源净变化为 `34000000`，来源分摊为 0。`volatility-epsilon-at` 的波动变化为 `b4000000`，来源分摊也为 0。
- [ADR 0066](../adr/0066-layer-feedback.md) 将此项作为数值边界保留，兼容性检查覆盖阈值两侧。报告按目标的前后值和净变化核账，来源分摊仅供解释。

## UP-105

### 改写正文后原先的外部确认和连续胜出次数仍然有效

- [belief.rs:L233-L252](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L233-L252) 只用信念 ID 与成员 ID 确定假设，[belief.rs:L1534-L1545](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1534-L1545) 按分组键复用信念。[belief.rs:L456-L481](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L456-L481) 与 [belief.rs:L503-L524](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L503-L524) 用赢家 ID 判断连续性。[belief.rs:L394-L408](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L394-L408) 的外部确认属于整个信念，重建假设没有核对事实版本。
- [未改动时钟和算法的引擎实验](../../scripts/fixtures/belief-version.rs) 中，同一组的两条证据在第二轮得到外部确认，第三轮把正 300 分改为负 300 分。每次都从当前正文重算 SDR，排除了 [UP-096](#up-096) 的旧缓存因素。[五条原始轨迹](../../fixtures/golden/phase-4/belief-version.json) 在正负反转、主客体互换、来源、有效起点和创建时间变更后仍保留 `Confirmed`，稳定次数 2 变 3，修订数为 0。
- [ADR 0067](../adr/0067-belief-round.md) 将正文、来源类型、创建时点和有效区间绑定到同域成员版本，任一字段改变就结束旧身份。新目标从第一次胜出起算，旧确认事件不能跨目标应用。保留旧目标的证伪记录，参见 [ADR 0036](../adr/0036-scoped-world-verdict.md)。该轮只产出共识，不自动转移外部结论。

## UP-106

### 落败假设的正文能让无关的赢家聚成稳定概念

- [concept.rs:L780-L831](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L780-L831) 收集信念下所有假设的原型记录和 SDR 位。[concept.rs:L891-L950](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L891-L950) 使用这些文本和标签连边，[concept.rs:L573-L630](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L573-L630) 再从所有来源抽取词项。
- [两轮公开引擎实验](../../scripts/fixtures/winner-issues.rs) 中，天文记录 `a` 和报销记录 `c` 始终胜出。[对照组](../../fixtures/golden/phase-4/winner-issues.json) 没有概念。仅给落败的 `b` 和 `d` 各追加相同的八个词，原版就产出一个含四条记录、23 个外层词的稳定概念，分数位型 `3f41002d`。
- [ADR 0068](../adr/0068-winner-concepts.md) 只从当前赢家取得标签、正文和 SDR。两组输入都没有概念，落败的假设保留在信念裁决中。

## UP-107

### 仅给落败假设增加支持量即可升格概念

- [belief.rs:L515-L518](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L515-L518) 记录了胜者的得分和置信度，却合计所有假设的支持量。[concept.rs:L647-L672](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L647-L672) 直接用该总量计算支持分。
- [固定相同正文和胜者的对照](../../fixtures/golden/phase-4/winner-issues.json) 中，赢家 `a`、`c` 的支持量均为 0。仅给败方 `b`、`d` 各增加 1 单位支持，概念支持量从 0 变为 2，分数从 `3f070a3e` 变为 `3f60a3d6`，超过稳定阈值 0.75。
- [ADR 0068](../adr/0068-winner-concepts.md) 让概念与策略按相同赢家的成员和支持量核对，两组都保留候选等级及原始零支持的分数。原裁决的总支持量仍可审计。

## UP-108

### 有证伪标记的赢家仍能支撑稳定概念

- [record.rs:L382-L406](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L382-L406) 将 `consequence-refute` 认定为已证伪。[concept.rs:L759-L777](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs#L759-L777) 只检查信念状态、稳定次数和置信度，没有读取该标记。这与信念层的 [UP-026](#up-026) 是两条独立路径。
- [四条记录对照](../../fixtures/golden/phase-4/winner-issues.json) 的第一组赢家包含 `a`、`b`。给两条记录增加证伪标记后，原版仍给出相同的稳定等级、支持量 8 与分数位型 `3f5ae147`。
- [ADR 0068](../adr/0068-winner-concepts.md) 要求赢家中任一成员已证伪就排除整条种子，即使它带有外部确认。已投影的概念发现入口也检查来源，策略拒绝用带证伪标记的成员支撑已核实的稳定概念。

## UP-109

### 已经外部证伪的信念仍触发稳定推荐和双端加分

- [belief.rs:L417-L429](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L417-L429) 允许外部证伪。[policy.rs:L659-L682](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L659-L682) 只读取胜出状态与置信度，[policy.rs:L442-L497](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L442-L497) 用结果票数决定行动。[belief.rs:L1882-L1959](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1882-L1959) 按策略和因果两路反馈，没有核对两端世界判定。
- [实际引擎对照](../../scripts/fixtures/policy-verdict-issues.rs) 用两个迁移动作、两个成功结果和两条显式边，分别证伪原因、结果或两端。[原始样本](../../fixtures/golden/phase-4/policy-verdict-issues.json) 的判定仍为 `Refuted`，提示仍为稳定的 `Recommend`，强度位型 `3f5afe6a`，两端置信度都从 0.85 增至 `3f62d5d4`，约 0.886075。
- [ADR 0069](../adr/0069-policy-verdicts.md) 以完整的同域赢家判定拦截两端相关的正向策略和因果增强。保留因果审计、负向证据及风险提示。调用方必须传入已掌握的当前判定。

## UP-110

### 记录证伪标记可被结果多数票掩盖

- [record.rs:L382-L406](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L382-L406) 规定反驳标记优先。[outcome.rs:L50-L74](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/outcome.rs#L50-L74) 将该标记记一张反对票。[policy.rs:L442-L485](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L442-L485) 仅统计结果记录的票数，原因端的证伪完全不参与，结果端则可能被其他票数超过。
- [两个正向反例](../../fixtures/golden/phase-4/policy-verdict-issues.json) 中，`cause-scar` 给原因记录加证伪标记，仍是 2 票支持、0 票反对。`effect-conflicting-scar` 的结果同时带支持、反驳和正向元数据，共 4 票支持、2 票反对。两者都推荐并增强了两个目标。另存原生负向对照 `effect-scar-risk`。
- [ADR 0069](../adr/0069-policy-verdicts.md) 检查完整胜出成员和直接因果端点。保留真实计票与警告，禁止用证伪来源生成正向提示或增强。当受限的强推荐与另一风险提示冲突时，前者也不能压制后者。

## UP-111

### 旧证据的反馈波动可跨事实或赢家延续

- [belief.rs:L363-L388](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L363-L388) 把波动初值设为零。[belief.rs:L1534-L1545](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1534-L1545) 复用组键对应的信念，[belief.rs:L456-L524](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L456-L524) 重算赢家、稳定性和分数却保留原波动。[belief.rs:L1978-L1996](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1978-L1996) 在原波动上累积新的反馈。
- [四组各跑 16 次](../../fixtures/golden/phase-4/discovery-volatility.json)。首轮单条被拒的显式边使两端波动升至约 0.03（`3cf5c28f`）。第二轮移除该边，反馈数为零。维持原证据、把正 300 改成负 300、把来源从 `recorded` 改成 `inferred`、交换两条竞争证据的置信度使赢家从 a 变成 b，四种情形均沿用同一信念 ID 和原波动。
- [ADR 0070](../adr/0070-discovery-round.md) 在版本或赢家变化时从零开始。同一证据和赢家保留原值，未改变的结果端不受影响。上游也可能期望记录整组的争议历史。TS 优先隔离新事实，保留原始实验供复查。

## UP-112

### 维护报告仍可带出已失效或刚移除的任务及两跳提示

- [maintenance_service.rs:L559-L617](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L559-L617) 在归档前生成两个提示。[background_brain.rs:L1048-L1099](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L1048-L1099) 与 [background_brain.rs:L1101-L1162](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L1101-L1162) 均未调用 [record.rs:L286-L303](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L286-L303) 的有效期检查。归档会清理记录和残边，但 [aura.rs:L6536-L6542](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L6536-L6542) 取得的提醒仍由 [aura.rs:L6624-L6630](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L6624-L6630) 直接返回。
- [六组真实维护与日志回读](../../fixtures/golden/phase-4/post-discovery-issues.json) 固定 `2026-02-28T12:00:00Z`。任务恰好生效、恰好失效、晚一秒生效、中间节点恰好失效、任务或中间节点因缓存标签被归档，原版均输出同一句当天提醒和同一条两跳提示。后两组回读确认对应节点已移除。
- [ADR 0071](../adr/0071-post-discovery.md) 在归档后按半开有效期选择可见端点，重新计算提醒和两跳路径。仅中间节点失效或移除时仍保留任务自身的有效提醒。独立的缓存年龄规则与完成规则不变。

## UP-113

### 失效记录仍能晋升或否决其他记录的晋升

- [maintenance_service.rs:L78-L169](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L78-L169) 把全表传给 [background_brain.rs:L744-L800](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L744-L800) 刷新支持与冲突，再由 [background_brain.rs:L970-L1034](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L970-L1034) 晋升。[maintenance_service.rs:L170-L200](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L170-L200) 已把更新写入认知日志。直到 [aura.rs:L6452-L6476](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L6452-L6476) 构建信念快照才按 [record.rs:L286-L303](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L286-L303) 筛选有效期。
- [原始重放](../../fixtures/golden/phase-4/maintenance-cycle-issues.json) 在 2026-02-28 12:00 UTC 关闭衰减。强度 0.95、激活 23 次的 L2 记录即使刚到有效期终点或还差 1 秒生效也被写为 L3。对另一条有效记录，失效或尚未生效的同标签矛盾记录仍制造一票冲突、双向共两条冲突链接、波动位型 `3e75c290`，阻止其晋升。每组 8 次均刷新并回读真实临时日志。
- [ADR 0072](../adr/0072-maintenance-cycle.md) 先按半开有效期取本轮证据。非当前记录保留在完整快照中，不参与认知更新、晋升、提示或争用归档保留名额。实测在 TS 末段让未来记录参与年龄排序会挤掉唯一当前记录，已加[独立反例](../../packages/service-memory/tests/maintenance-cycle-safety.test.ts)。

## UP-114

### 满载后更新已有锚点也会淘汰一千项

- [cortex.rs:L40-L42](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/cortex.rs#L40-L42) 容量为 10,000。[cortex.rs:L106-L118](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/cortex.rs#L106-L118) 在计算签名、判断是否为覆盖前直接调用 [cortex.rs:L152-L171](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/cortex.rs#L152-L171) 的 10% 批量淘汰。
- [原始重放](../../fixtures/golden/phase-4/cortex-issues.json) 顺序插入再访问所有条目。新增第 10,001 项后剩 9,001 项。单独重建，改为只更新最后一项，前 1,000 个无关条目仍被清理，剩 9,000 项。影响内存命中，未观察到删除持久记录。
- [ADR 0073](../adr/0073-scoped-reflex-cache.md) 以授权域内的记录 ID 更新。完整校验后先去掉旧映射，仅在真正新增且仍满载时淘汰。

## UP-115

### 第一次命中与从未命中无法区分

- [cortex.rs:L60-L69](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/cortex.rs#L60-L69) 新项访问标记为零。[cortex.rs:L89-L96](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/cortex.rs#L89-L96) 从零开始，[cortex.rs:L124-L135](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/cortex.rs#L124-L135) 将 `fetch_add` 的旧值赋给条目。[cortex.rs:L154-L171](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/cortex.rs#L154-L171) 在带随机遍历顺序的表上只按这个数排序。
- [原始字段](../../fixtures/golden/phase-4/cortex-issues.json) 中第一次命中与未命中均为 0，第二次命中才为 1。填满后只读第一项再新增一项，[重建实验](../../scripts/fixtures/README.md#phase-4-锚点缓存)两批各 64 次分别有 6、9 次把刚读过的第一项淘汰。具体次数依次重建会变化。
- [ADR 0073](../adr/0073-scoped-reflex-cache.md) 先按写入顺序清理未命中项，再按最近命中顺序淘汰，第一次命中即进入后者。`contains` 只探测。

## UP-116

### 不同原文的 SDR 相同，锚点能相互覆盖

- [sdr.rs:L293-L304](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/sdr.rs#L293-L304) 去除首尾空白，[sdr.rs:L405-L415](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/sdr.rs#L405-L415) 转小写。[cortex.rs:L100-L150](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/cortex.rs#L100-L150) 将 SDR 的签名作为唯一键。[aura.rs:L1979-L1989](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L1979-L1989) 只把正文、强度和常量文档号 0 放入缓存，没有记录 ID 和域隔离。
- [同投影重放](../../fixtures/golden/phase-4/cortex-issues.json) 的 `PIN AbC123` 与 `pin abc123` 都有 165 个相同位，签名均为 `0x05dc802501ea978e`。只写前者，用后者查询也命中，写入后者再查前者则取到后者。空白和希腊字母对照结果相同。实验直接调用缓存，未证明上游默认召回会展示错误记录。
- [ADR 0073](../adr/0073-scoped-reflex-cache.md) 保留有序 SDR 和签名。将缓存限制为单一授权域，额外核对分区、完整正文和半开有效期。多个当前来源匹配时回退。

## UP-117

### 签名注释与实际哈希函数不同

- [cortex.rs:L98-L104](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/cortex.rs#L98-L104) 注释称内部用 xxHash，实际调用 Rust `DefaultHasher::new()`，并对整个 u32 切片执行 `Hash`。
- [签名样本](../../fixtures/golden/phase-4/cortex.json) 中空切片为 `0xbd60acb658c79e45`，含长度前缀恰好 256 字节的样本为 `0x9c110ccd0eac0583`。另验证顺序、重复和无符号上界。
- [ADR 0073](../adr/0073-scoped-reflex-cache.md) 对齐 Rust 1.100.1 的 64 位小端结果，升级前重放。签名不作持久身份。

## UP-118

### 单次重复用词可以越过跨记录共现门槛

- [semantic_learner.rs:L49-L60](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic_learner.rs#L49-L60) 逐位置计算两边的笛卡尔积。小写和排序能合并键，不能去除一次观察内的重复贡献。
- [原版诊断](../../fixtures/golden/phase-4/semantic-learning-issues.json) 中 `credit credit credit` 对 `debit` 一次即跨过阈值 3。`fast quick` 对 `quick fast` 也在一次内跨过阈值 2。
- [ADR 0074](../adr/0074-semantic-learning.md) 每次观察的无向词对最多贡献一次。支持数仅代表观察次数，调用方须确保没有重放同一事件。

## UP-119

### 共现表超出上限时可能全部保留或全部清空

- [semantic_learner.rs:L16-L26](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic_learner.rs#L16-L26) 定义最大跟踪数。[semantic_learner.rs:L62-L66](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic_learner.rs#L62-L66) 超限时按注入阈值过滤，没有按容量选优。
- [容量对照](../../fixtures/golden/phase-4/semantic-learning-issues.json) 中容量 1、阈值 1 仍有 4 对，容量 0 仍有 1 对。容量 1、阈值 3 时，即使相同两对观察两次也会在每轮后归零。
- [ADR 0074](../adr/0074-semantic-learning.md) 在每次成功观察后强制容量上限，按支持数降序、两端 UTF-8 升序保留。淘汰过的实例报告 `limited`，遗忘的证据不会自动恢复。

## UP-120

### 重叠率配置没有参与同义词判断

- [semantic_learner.rs:L11-L26](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic_learner.rs#L11-L26) 声明 `min_overlap` 并默认设为 0.3。[semantic_learner.rs:L49-L82](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic_learner.rs#L49-L82) 没有读取它，也没有定义词重叠率的计算口径。
- [原始样本](../../fixtures/golden/phase-4/semantic-learning-issues.json) 在 0 和 1 两种设置下，对无交集的 `north` 和 `south` 连续观察三次，都注入一条边。
- [ADR 0074](../adr/0074-semantic-learning.md) 暂不开放该字段。配置含 `min_overlap` 或 `minOverlap` 时直接报错，避免误判为已启用保护。

## UP-121

### 词对竞争受字典序与哈希遍历次序支配

- [semantic_learner.rs:L55-L57](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic_learner.rs#L55-L57) 先对端点排序。[semantic_learner.rs:L69-L82](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic_learner.rs#L69-L82) 遍历 `HashMap` 时仅检查左端是否已有同义词，写入 [synonym.rs:L24-L36](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/synonym.rs#L24-L36) 的双向词环后改变后续判断。
- [左右对照](../../fixtures/golden/phase-4/semantic-learning-issues.json) 中已有 `alpha–omega` 时跳过 `alpha–zoo`，已有 `zoo–omega` 时却将同一建议加入词环。另让 `anchor–apply` 与 `anchor–approach` 分别出现 9 次和 3 次，[重放脚本](../../scripts/fixtures/semantic-learning-issues.rs) 两批各建 64 个实例，较强边分别胜出 28、16 次。随机次数只记到标准错误。
- [ADR 0074](../adr/0074-semantic-learning.md) 按支持数与 UTF-8 排序，保护已知和本轮选中词对的两端。只返回待审核候选，未接入默认检索。

## UP-122

### 词表投影替换了另一个词的内部片段

- [learner.rs:L404-L421](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L404-L421) 注释声称按词边界替换，实际对全文执行 `str::replace`。[learner.rs:L294-L302](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L294-L302) 的提词边界没有在投影复用。
- [投影诊断](../../fixtures/golden/phase-4/learned-map-issues.json) 加入 `car → auto` 后，`carpet` 变成 `autopet`，`scar` 变成 `sauto`。加入 `猫 → 犬` 后，`熊猫` 变成 `熊犬`。[memory.rs:L354-L368](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/memory.rs#L354-L368) 是可选的旧入口，实验未观察到原始持久化记录被改写。
- [ADR 0075](../adr/0075-learned-map-projection.md) 仅在派生文本内按上游提词边界匹配完整词，保留分隔符，默认检索不启用投影。

## UP-123

### 空的映射键会插入字符，空目标会删掉单位

- [learner.rs:L458-L482](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L458-L482) 仅检查小写后是否相等，允许空键、空目标和纯空白词。[learner.rs:L412-L418](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L412-L418) 将它们传给字符串替换。
- [空值对照](../../fixtures/golden/phase-4/learned-map-issues.json) 中 `"" → ok` 将 `abc` 投影成 `okaokbokcok`，`USD → ""` 使 `USD 10` 仅剩空格和 `10`。
- [ADR 0075](../adr/0075-learned-map-projection.md) 只接受两端均为单个非空词的种子与恢复条目。无效项会使整批失败。

## UP-124

### 链式词表会随哈希顺序产生不同投影

- [learner.rs:L140-L147](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L140-L147) 使用 `HashMap`。[learner.rs:L412-L420](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L412-L420) 在每轮替换中复用上次输出，目标词可能成为下一次输入。
- [独立重放](../../scripts/fixtures/learned-map-issues.rs) 每次新建词表并加入 `foo → bar`、`bar → baz`。输入 `foo`，两批各 64 次，分别有 29、31 次得到 `bar`，其余得到 `baz`。频率仅用于诊断。
- [ADR 0075](../adr/0075-learned-map-projection.md) 一次投影的查找只针对输入词，即使存在循环也不会扫描替换结果。调用方应始终从原始文本派生。

## UP-125

### 手动种子可突破词表容量且不会被容量回收

- [learner.rs:L68-L69](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L68-L69) 声明上限。[learner.rs:L458-L490](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L458-L490) 没有校验种子容量，[learner.rs:L851-L869](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L851-L869) 裁剪时又排除了手动种子。
- [容量对照](../../fixtures/golden/phase-4/learned-map-issues.json) 中容量为 0 时添加并启用了 1 对，容量为 1 时添加并启用了 2 对。
- [ADR 0075](../adr/0075-learned-map-projection.md) 恢复时检查总量，新增时按不同有效键计算余量，超限时整批拒绝。

## UP-126

### 每条时间邻居的上限多算一个

- [learner.rs:L591-L609](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L591-L609) 规定每条最多 50 个后继。索引从 0 开始，但只在 `pairs_from_i > 50` 时停止，同一时间还会依赖头缓存的初始遍历顺序。
- [Rust 重放](../../fixtures/golden/phase-4/learning-gap-issues.json) 用不同分组、无链、每秒一条的 52 条记录得到 1,326 对，101 条得到 3,825 对。按 50 个后继应分别为 1,325 和 3,775 对。
- [ADR 0076](../adr/0076-learning-gap-evidence.md) 按原始 f64 时间升序，以 UTF-8 ID 解决平局，每条最多向后查看 50 条，窗口右端仍包含等值。

## UP-127

### 批学习把分组和时间窗口误标为时间链

- [learner.rs:L120-L131](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L120-L131) 定义不同的来源。[learner.rs:L560-L609](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L560-L609) 将信号合并成计数，[learner.rs:L754-L764](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L754-L764) 把少于 5 次的证据统一写成 `Temporal`。两条记录即使相互指向、分组相同且处于同一窗口，最多也只有 4 次。
- [来源诊断](../../fixtures/golden/phase-4/learning-gap-issues.json) 不建立任何时间链，仅同组、仅近时或两者同时具备均记录为 `Temporal`。三种信号齐备时写入的 f32 置信度为 `3e99999a`，标签仍不变。
- [ADR 0076](../adr/0076-learning-gap-evidence.md) 按实际链路、分组、时间窗口保留三个位。多种来源同时成立才标多来源。另有 [64 组词频对照](../../fixtures/golden/phase-4/learning-gap-idf.json)，42 条候选和 22 次过滤的数值对齐单列。

## UP-128

### 缺少 SDR 会被当作存在语义差距

- [sdr.rs:L217-L241](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/sdr.rs#L217-L241) 对任一空集合返回 0。[learner.rs:L624-L655](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L624-L655) 直接比较相似度和阈值，因此无法区分未提供编码与两个非空编码完全不相交。
- [空向量对照](../../fixtures/golden/phase-4/learning-gap-issues.json) 用共同分组和时间窗口的 `credit`、`debit`，两边 SDR 都为空仍产生 1 个缺口和 1 条 f32 为 `3e4ccccd` 的映射，低于启用阈值但已持久化。
- [ADR 0076](../adr/0076-learning-gap-evidence.md) 保留底层空集结果。记录仍可用于词频与共现，任一端缺少 SDR 时跳过该缺口。

## UP-129

### 双向相邻链把同一种证据算成两次

- [learner.rs:L249-L256](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L249-L256) 对有序键每次递增。[learner.rs:L564-L570](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L564-L570) 逐记录遍历指向关系，互指时同一无向链路会提交两次。
- [互指诊断](../../fixtures/golden/phase-4/learning-gap-issues.json) 两条记录相隔 500 秒且分组不同，仅互指就达到默认门槛 2。加上同组和近时，置信度达到 0.4。
- [ADR 0076](../adr/0076-learning-gap-evidence.md) 每个无向对的每种信号只计一次。自指和缺少可见端点的链不参与。两个额外信号均有效时最高支持数为 3。

## UP-130

### 同分且目标不同的学习候选由遍历次序决定

- [learner.rs:L705-L708](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L705-L708) 取两个无序集合的差。[learner.rs:L747-L780](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L747-L780) 每个词只保留严格更高的分数，首个并列项占位。
- [重放脚本](../../scripts/fixtures/learning-gap-issues.rs) 对 `alpha beta` 和 `gamma` 仅用一条时间链，最低支持数 1。两批各 64 次，`gamma` 分别有 34、37 次被映射到 `alpha`，其余映射到 `beta`。次数只输出到标准错误。
- [ADR 0076](../adr/0076-learning-gap-evidence.md) 最高分对应不同目标时返回有序备选和证据，排除出无冲突候选列表。同词同目标重复出现时保留最先检查的最高分证据。

## UP-131

### 不同目标也会为原有词义增加置信度

- [learner.rs:L793-L815](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L793-L815) 只以 token 找已有条目并增加观察次数及置信度，未核对 canonical。[learner.rs:L832-L846](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L832-L846) 也按 token 跳过衰减。
- [冲突重放](../../fixtures/golden/phase-4/learning-cycle-issues.json) 先让 `gamma` 指向 `alpha`，随后两次有证据指向 `beta`。旧目标没有再出现，却从 f32 的 0.1 升至 0.25 和 0.4，越过 0.3 启用门槛。手工种子也受影响。
- [ADR 0077](../adr/0077-approved-learning-cycle.md) 对比键和目标，冲突单独返回。即使批准冲突候选也不加分、不替换。原有普通项继续按未确认处理。

## UP-132

### 确认同义词会使手工种子失去保护

- [learner.rs:L797-L812](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L797-L812) 把不同来源合为 `MultiSource`，覆盖 `Seed`。[learner.rs:L832-L868](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L832-L868) 用来源来判断衰减和回收豁免，导致受保护条目变为可删除。
- [种子实验](../../fixtures/golden/phase-4/learning-cycle-issues.json) 中同一词对得到一次相同目标的时间链确认，种子置信度变为 `3f733334`。此后空周期第 14 次已不活跃，第 36 次被删除。
- [ADR 0077](../adr/0077-approved-learning-cycle.md) 手工种子同目标审批只记在 `protectedSeeds`，原始来源、强度、计数和时间全部不动。

## UP-133

### 启用阈值被注释写成了保存阈值

- [learner.rs:L62-L63](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L62-L63) 将 `min_confidence` 描述为最低持久化分数。实际 [learner.rs:L815-L845](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L815-L845) 接受低分新项，仅对未确认项在衰减后按 0.05 清除。[learner.rs:L523-L541](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L523-L541) 保存词表，[learner.rs:L202-L227](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L202-L227) 以此配置筛选启用项。
- [落盘读回](../../fixtures/golden/phase-4/learning-cycle-issues.json) 默认阈值 0.3 时能恢复置信度 `3dcccccd` 的未启用新项，报告 active 为 0。
- [ADR 0077](../adr/0077-approved-learning-cycle.md) 保留实际累积语义，明确区分快照内容与投影门槛。需要彻底去除未批准证据时应避免写入快照。

## UP-134

### 同置信度的词表裁剪结果取决于哈希表顺序

- [learner.rs:L854-L868](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L854-L868) 只按置信度排序，未给来源为非种子的并列键指定次序，裁剪沿用无序表迭代先后。
- [重放脚本](../../scripts/fixtures/learning-cycle-issues.rs) 同时产生 `bravo → alpha` 和 `delta → charlie`，置信度均为 f32 的 0.1，容量为 1。1 和 4 线程的两批 64 次重放分别有 33、27 次留下 `bravo`，其余留下 `delta`。频数只输出到标准错误。
- [ADR 0077](../adr/0077-approved-learning-cycle.md) 并列时先保留旧项，再优先保留 UTF-8 字节序较小的键。种子从不参与淘汰。

## UP-135

### 相邻交换可能原地反复，未守住每层最多两位的上限

- [recall.rs:L1954-L1957](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L1954-L1957) 明确要求最多两位。[recall.rs:L2027-L2055](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L2027-L2055) 找到第一个越界项后，只向原位置交换一步并重新扫描，最多 n 次。若交换到首位的下一条也来自远处，下一步会立刻换回。相同结构见 [recall.rs:L2477-L2502](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L2477-L2502)、[recall.rs:L2730-L2755](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L2730-L2755)、[recall.rs:L2974-L2999](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L2974-L2999)。
- [真实信念重排](../../fixtures/golden/phase-4/belief-rerank.json) 从 1 开始每次减 0.001，前半页为失利假设，后半页为赢家。六条时新次序以原位置 3、4、5 开始，位置 3 与 4 在前两位反复交换，最后各有三条上移或下移三位。6、7、8、10、20、40 条的最大位移分别为 3、4、4、5、10、20。另用[所有短页排列](../../fixtures/golden/phase-4/bounded-order.json) 核验，46,224 种目标中 32,764 种越界。这里的输入是刻意构造的排列，不能推断线上发生率。
- [ADR 0078](../adr/0078-bounded-belief-rerank.md) 保留原版 f32 分数和所有合规次序。仅在原有轮数仍不足时，按最迟落位位置和分数优先级完成有界排列，基于结果重算实际位移和重叠率。

- [后三层复核](../../fixtures/golden/phase-4/rerank-issues.json) 各以八条做概念、因果和策略重排，三次均有四条上移四位、四条下移四位。另给五条记录中的前两条和第二至第三条分别施加稳定的 `Avoid`，末位从第五升到第一。按 [ADR 0079](../adr/0079-cognitive-rerank-signals.md) 共用同一位移保护。

## UP-136

### 强因果候选算出了结果侧乘数，却从未写入

- [recall.rs:L2560-L2567](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L2560-L2567) 的概述把稳定和强候选放在一起。更具体的 [recall.rs:L2581-L2588](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L2581-L2588) 单列强度至少 0.65 时的结果侧乘数 1.015。[recall.rs:L2632-L2667](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L2632-L2667) 算出该值后又判断原因侧，遇到非稳定状态直接跳过整个模式，连结果侧也没有写入。
- [候选实验](../../scripts/fixtures/rerank-issues.rs) 分别取 f32 的 0.65、0.70 和 0.75 的前一值，5 条中有 2 个原因、2 个结果。三次均报告 `no causal coverage`，覆盖率为 0，分数未动。
- [ADR 0079](../adr/0079-cognitive-rerank-signals.md) 采用专属常量和匹配条件。通过 [causal.rs:L701-L730](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L701-L730) 的候选在 0.65 起仅给结果侧 1.015，覆盖率为 2/5。稳定模式的结果和原因分别保持 1.03 和 1.01。

## UP-137

### 共享支持记录的策略让同一条记录随机加分或降分

- [policy.rs:L729-L793](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L729-L793) 只在同一命名空间和领域内检查原因记录的交集。不同原因可以有相同的支持记录。[recall.rs:L2884-L2914](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L2884-L2914) 遍历无序表，正向乘数会盖过先前的降权，负向又能盖过正向，结果取决于最后一项。
- [实测](../../fixtures/golden/phase-4/rerank-issues.json) 用稳定 `Prefer` 与 `Avoid`，原因分别为 r2、r3，均支持 r0。以 1 和 4 线程各新建引擎 64 次，r0 分数从 1 变为 0.99（`3f7d70a4`）的次数分别为 33、35，其余为 1.02（`3f828f5c`）。保留两种输出，频数不作验收。
- [ADR 0079](../adr/0079-cognitive-rerank-signals.md) 对同一支持记录优先采纳稳定 `Avoid`。其余取最强有效正向信号。反序输入、重复覆盖均不改变方向或叠乘。

## UP-138

### 原因或结果已标为证伪，因果重排仍给两端加分

- [record.rs:L382-L406](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L382-L406) 对同时支持和反驳的记录判为 `Refuted`。[recall.rs:L2632-L2667](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L2632-L2667) 仅根据模式级状态、强度和成员 ID 建表，[recall.rs:L2692-L2720](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L2692-L2720) 将表中正向权重施加到候选，没有读端点的证伪标记。
- [原始对照](../../fixtures/golden/phase-4/rerank-issues.json) 在一条稳定模式中分别给结果 r0 或原因 r1 加上相同的支持和反驳标签，原始方法两次均返回 `Refuted`。两次打分仍覆盖 4/5 条，r0 从 1 到 `3f83d70a`，r1 从 f32 的 0.9 到 `3f68b439`。实验固定已有模式，未测量引擎重新发现概率。
- [ADR 0079](../adr/0079-cognitive-rerank-signals.md) 延续 [ADR 0069](../adr/0069-policy-verdicts.md) 的证据保护。直接端点已证伪时，该模式保留供审计，整条模式不提供重排乘数。保留原记录、其他独立模式和负向提示。另对引用带此标记成员的概念和正向提示拒绝输入，见 [UP-108](#up-108) 和 [UP-110](#up-110)。

## UP-139

### 外部已证伪的赢家仍可主导当前召回并被激活

- [belief.rs:L168-L206](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L168-L206) 明确区分群体共识和事实判定。[belief.rs:L394-L432](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L394-L432) 规定确认不能解除已有证伪。[recall.rs:L1991-L2010](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L1991-L2010) 只按共识加权，[recall.rs:L2115-L2139](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L2115-L2139) 又只按赢家 ID 排除失利者，两步都遗漏外部证伪和 [record.rs:L382-L406](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L382-L406) 的记录标记。[aura.rs:L3767-L3789](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L3767-L3789) 在此后截取并激活结果。
- [六组实验](../../scripts/fixtures/admission-verdicts.rs) 先真实裁决，再用 `refute_by_world` 并尝试再次确认，或在记录上同时标记支持和反驳。用指定初始页运行原版重排、准入和[实际激活](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L857-L899)。[原始对照](../../fixtures/golden/phase-4/admission-verdicts.json) 中已决赢家 1 变为 `3f866666`，单项为 `3f828f5c`。另两组只有两条，虽不打分，首条仍准入。六次均激活证伪记录一次。原判定未被更改，实验没有证明磁盘数据损坏。
- [ADR 0080](../adr/0080-cognitive-recall-admission.md) 在启用信念层的当前查询中，已证伪赢家的全部成员使用中性信念乘数，且不进入最终页。已决失利者仍独立排除。保留完整审计页与历史查询，不自动反转结论。跨层复用相同的证伪限制。

## UP-140

### 维护去重先生成全部相似对，重复数据放大时间和内存开销

- [ngram.rs:L211-L238](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/ngram.rs#L211-L238) 对每个签名枚举所有后继，比较全部位置。合格对复制两端 ID，先在各行收集再合并。[consolidation.rs:L37-L51](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/consolidation.rs#L37-L51) 随后按域过滤、统计 `checked`，再通过删除集合跳过失效对。[maintenance_service.rs:L531-L555](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L531-L555) 将此路径用于维护。并行遍历没有减少配对数量。
- [固定上游实测](../../scripts/fixtures/maintenance-pairs.rs) 向原版 `NGramIndex` 写入相同正文和不同 ID。256、512、1,024 条记录分别物化 32,640、130,816、523,776 对，分数均为 1。[诊断数据](../../fixtures/golden/phase-4/maintenance-pairs.json) 记录实际返回数量。未测 Rust 峰值内存，未观察到事实误删。旧 TS 在额外的安全检查前也生成了所有对，且每次合并重新扫描全图。
- [ADR 0081](../adr/0081-bounded-maintenance-pairs.md) 限定在只读维护路径。按签名重数计算完整候选数，稀有位置筛选后精确比较。只在已确认孤立、正文与保护字段一致的组内尝试安全合并。不同签名高度重叠且超预算时整轮失败，不返回部分计数。公开列举和手工图合并仍有各自的成本。

## UP-141

### 信念聚类的分块上限没有限制共享位的累计访问量

- [belief.rs:L52-L67](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L52-L67) 将块和批次设为 4,096 行和 512 行。标准分组在 [belief.rs:L1437-L1477](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1437-L1477) 进入 [belief.rs:L866-L953](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L866-L953) 的连通分量算法。[belief.rs:L954-L1056](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L954-L1056) 给每个共同位上的每对记录累加一次交集。某一位有 d 个成员就产生 `d × (d − 1) / 2` 次累加，分块只改变每次需要驻留的行数。
- [实验](../../scripts/fixtures/claim-pressure.rs) 在同一标签下先放八条互异正文，再输入编号不同的相同模板。用原版 `SDRInterpreter` 编码并用 `BeliefEngine` 求实际成员。[256、512、1,024 条](../../fixtures/golden/phase-4/claim-pressure.json) 分别对应 10,254,700、41,903,863、168,572,412 次共享位配对。数字按真实位频率推导，未在 Rust 内插桩。旧 TS 预选八个代表，在这个顺序上也逐项触发相同访问量。这里记录资源风险，未发现这些样本误分组。
- [ADR 0082](../adr/0082-bounded-claim-postings.md) 先利用每个位最近的成员证明部分连通，再对尚未证实连通的分量做完整匹配，保留跨块桥。倒排预算不足即明确失败，不交付片段化的信念。

## UP-142

### 重复归档规则反复扫描不变的记录集

- [background_brain.rs:L1191-L1229](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L1191-L1229) 每条年龄规则各自遍历记录，按域收集匹配项并按需重排。[background_brain.rs:L1232-L1257](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L1232-L1257) 每条完成规则再次遍历。重复标签没有共享扫描进度。若 n 条记录全程保留，两类规则各 n 条，两段外层过滤共检查 `2n²` 条记录，尚未计算时间解析或排序。
- [固定时钟实验](../../scripts/fixtures/archival-pressure.rs) 设置同一标签、已完成、远期保留，实际执行上游归档并核实每条记录不变。[三组观察](../../fixtures/golden/phase-4/archival-pressure.json) 的 128、256、512 条记录均零删除，对应 32,768、131,072、524,288 次记录访问。访问量按循环与存留数推导，未给 Rust 插桩。这里发现的是资源开销，实验中没有误删。
- [ADR 0083](../adr/0083-ordered-archival-quotas.md) 保留年龄规则的原始次序，按每个标签最老存活项的名次推进。逐个校验完成规则，再合并同一标签的截止时刻。
