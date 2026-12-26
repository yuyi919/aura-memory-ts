# ADR 0080 · 在多路召回中按证据重排并控制当前页准入

状态：采纳

## 背景与约束

TASK-5.4 把 [信念重排](0078-bounded-belief-rerank.md) 和[其余三层](0079-cognitive-rerank-signals.md) 接入 Algorithm。[recall.rs:L1661-L1716](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L1661-L1716) 输出经过信任和来源调整的候选页。[aura.rs:L3733-L3789](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L3733-L3789) 在截断和激活前重排、移除已决失利者。Phase 2 普通检索与 [ADR 0017](0017-provenance-credibility.md) 的结构化候选预算不同。所有层关闭时均须保留既有行为。

## 候选与取舍

- 对已截断的前 K 条重排，排第一的失利者可能直接耗光配额。反过来，始终加倍候选会改变关掉所有层的普通查询。三条雷达记录查询 `radar night`，K=1 的首条是 r02，取两倍时变成 r00。选择只在结构化查询或显式启用层时扩大一次。
- 在每个 Layer 重写后处理容易漏掉向量预算、证伪检查或历史查询。选择[共同的候选页处理](../../packages/service-memory/src/recall-page.ts)，保持 Forma 的服务签名不动。单个可信快照限制了长时间复用，代价是变更后需刷新。
- [UP-139](../references/upstream-issues.md#up-139) 表明单靠共识会激活已证伪赢家。仅取消正权挡不住高基分与小页。直接把失利者改成赢家没有外部依据。选择保留完整预览，当前页独立排除已决失利方和被证伪赢家，不反转事实、不修改信念、不删除记录。

## 决策与非目标

1. `makeMultiSignalAlgorithm`、`withEmbeddings`、`makeTemporalMemory` 共用可选 `MultiSignalOptions.rerank`。在创建 Layer 时校验证据并生成只读索引。未提供任何层即关闭，传入某层的空列表表示启用但没有覆盖。其他命名空间不使用这份证据。`MemoryLive` 保持 BM25。具备完整 `Storage.search` 的宿主继续自己选页和准入，不能假设这条路径有内存重排保护。
2. [快照检查](../../packages/service-memory/src/cognitive-rerank.ts) 要求当前同域可见集与证据逐项相同，包括页外记录、有效区间、正文、标签顺序和置顶状态。请求不得早于证据，时间向前且可见版本未变化时可复用。缺失、重复、增加或不匹配时以 `AlgorithmError` 退出。记录和查询在可选向量调用前取快照。[record.rs:L286-L303](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L286-L303) 的有效期仍按左闭右开。每次启用需读取并暂存当前记录，没给持久层增加索引。
3. 普通 `recall`、`contextCapsule` 的活动域和结构化 `recallProvenanceRanked` 在采集各路前取 `min(2K,100)`。[recall_service.rs:L179-L199](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall_service.rs#L179-L199) 用原始 K 依次重排信念、概念、因果和策略。每层 ±2 相对本层输入，跳过规则、乘数与 f32 保护沿用预览。[recall.rs:L2115-L2139](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L2115-L2139) 的失利排除仅在提供信念层时生效，独立于是否实际打分。准入后截断，允许缺额。删除位置、截断和来源排序不计入单层位移。
4. [赢家判定](../../packages/service-memory/src/belief-signal.ts) 按 [belief.rs:L168-L206](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L168-L206)、[belief.rs:L394-L432](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L394-L432) 和 [ADR 0069](0069-policy-verdicts.md) 分离共识与事实。`verdicts` 可省略。掌握外部判定时必须同时给出 `beliefs` 和完整判定，逐项绑定同域当前赢家。拒绝缺漏、重复、旧目标和未决组上的判定。已决或单项赢家被明确证伪，或有任一原型带反驳标记时，其全部成员信念乘数为 1，保留覆盖和预览，从当前页排除。仅失利端有标记不会否决赢家。待核实和未决保持原有规则。证伪身份及成员同时约束概念、因果和策略。若同一快照中的因果模式被否决，引用该模式 ID 的 `Prefer` 和 `Recommend` 即使只列出其他记录也被拒绝。`Avoid` 和独立提示不受此限制。宿主负责授权、及时更新和未投影的事实，快照不自行跟踪外部判定。
5. [时态入口](../../packages/service-memory/src/temporal.ts) 中的 `recallAsOf`、`recallAt` 遵循 [recall_service.rs:L302-L319](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall_service.rs#L302-L319)，均使用原始历史路径。后者按原约定激活历史命中。结构化当前页先准入，再激活至多十条已选结果，再按 [aura.rs:L3016-L3047](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L3016-L3047) 进行来源调整。普通召回和胶囊不额外激活。不做训练、自动判定、存储改写或新依赖。

## 可重复证据

基线 `5715974`，Rust `739081e6`。[重放命令](../../scripts/fixtures/README.md#phase-4-召回准入与激活) 在 1 和 4 线程输出逐字节一致。[主对照](../../fixtures/golden/phase-4/recall-stack.json) 36 组，308 条候选、157 条最终命中，22 组移除共 25 条。全部 16 种开关、中文、K 为 1、11、20、21、51、100 及无结果，原始页、重排页和最终页逐项零偏差。合成信念与其他信号，真实采集与打分。脚本按源码次序组合公开函数，不调用私有服务。[6 组证伪诊断](../../fixtures/golden/phase-4/admission-verdicts.json) 另行对照原版激活行为。

`pnpm exec vp test run recall-stack recall-admission recall-verdicts` 共 54 项。另用不一致的宿主投影验证间接引用。修正前仅靠被否决的因果 ID 就能给四条记录加权 1.02，修正后构造 Layer 和预览都会拒绝。另用 27 组 Phase 2 原页验证三种关闭方式。`pnpm run verify` 包括独立消费者、声明与浏览器构建。把上述 54 项的服务导入换成 `dist/index.mjs`，临时运行 `node "$work/test.ts"` 与 `pnpm exec vp build "$work" --target es2023 --base ./ --outDir "$work/dist"`，HTTP 和 Playwright 检查页面与控制台。Node 26.15.0，`PASS Chromium 156.0.8078.79 and Node output identical 54`。含样本脚本 SHA-256 为 `d213071cd925e8c47008c6a891ac7f9c7ba79618e332f8953c20a41c524656b3`。未把浏览器实跑放入 CI。无真实流量质量结论，未验证外部授权、在线刷新或跨写入事务。

## 回滚与复查条件

移除 `rerank` 恢复默认普通和结构化路径。变更候选预算、激活时机、证据更新策略或下推范围前，重放关层页面、越界排列、过期快照和证伪反例。
