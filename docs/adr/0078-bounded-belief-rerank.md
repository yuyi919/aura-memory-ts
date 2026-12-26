# ADR 0078 · 保留合规的信念重排，逐层限制位移

状态：采纳

## 背景与约束

TASK-5.48 是 TASK-5.4 的第一步。[recall_service.rs:L179-L199](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall_service.rs#L179-L199) 在信任时效之后按顺序运行可选层。信念层的 [recall.rs:L1954-L1957](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L1954-L1957) 规定每条记录相对进入本层的名次最多移动两位。[recall.rs:L2027-L2055](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L2027-L2055) 的实际交换可能在两个位置来回切换。按 [ADR 0029](0029-fact-preservation.md) 将原始证据与产品要求分开。

## 候选与取舍

- 照搬原版线性查找、重扫和相邻交换会留下越界结果。单纯增加轮数无法保证退出。
- 从一开始就按得分贪心分配可行位置会改动已合规顺序。例如目标原下标 `1 2 5 3 0 4`，原版得到 `1 2 0 3 5 4`，直接按得分选位会得到 `1 2 0 5 3 4`。全退回原始页也会丢掉其他可安全移动的结果。
- 选择复用现有分数排序与信念裁决。保留相同的有效交换，只在原轮数后仍越界时，按每项最早和最晚可选位置重建有效页。一个入口、一组规则，无运行时兼容开关。

## 决策与非目标

1. [预览入口](../../packages/service-memory/src/cognitive-rerank.ts) 用显式的单域、非负 Unix 秒、授权记录与可选裁决。校验普通数据字段、有效期、唯一 ID、候选记录与快照各字段一致、同一时点的信念、假设标识、胜者及归属。缺失成员、跨域、冲突归属、无效输入及分数溢出失败。只读当前输入并返回冻结的完整候选页。宿主保证快照可信、记录版本与信念原始证据绑定，校验无法从正文反推出信念真伪。
2. [信念成员](../../packages/service-memory/src/belief-signal.ts) 按 [belief.rs:L1820-L1839](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1820-L1839) 检查记录拥有者。[recall.rs:L1889-L1906](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L1889-L1906) 与 [recall.rs:L1991-L2016](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L1991-L2016) 的乘数为已决赢家 1.05、已决失利 0.95、单项 1.02、未决 0.97、无归属 1。上限 ±5%。组为空时不能包含成员。未决状态容许矛盾图强制保持未决。只使用已有裁决，不在召回时重新打分假设。
3. [得分与报告](../../packages/service-memory/src/limited-rerank.ts) 省略该层时无报告。对提供的层依次检查页长至少 4、请求 topK 不超过 20、至少一项有覆盖。请求范围沿用 1 至 100。未执行时完整保留原始分数和顺序。执行时先转 f32，再分别舍入乘积、变化量、上下限和累计乘数。复用 [topHits](../../packages/service-memory/src/bm25.ts) 的原版正文平局键和 UTF-8 ID 顺序。按 [recall.rs:L2057-L2113](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L2057-L2113) 返回实际移动量、覆盖率、平均乘数及前 min(topK, n) 交集占比，排除墙钟耗时。
4. [UP-135](../references/upstream-issues.md#up-135) 的[顺序保护](../../packages/service-memory/src/bounded-order.ts) 在最多 n 次交换内只回看被影响的两个相邻位置，之前合规前缀保持不变。若仍越界，从目标分数顺序取优先级，在位置 i 先安放原位置 i−2 的未放项，否则选未放且原位置至多 i+2 的最高优先级项。更早的必已放完，每步至少有一个已到最早可用位置的项，因此不会遗漏或超过期限。分数不随位置改变，调用方不得再按分数重排。每层单独度量，未承诺多层累计移动至多两位。
5. 相邻交换只回退至多一步，合计扫描 O(n)。重建每个位置检查至多五个原位，使用 O(n) 额外空间。排序 O(n log n)，文本键另计。还需遍历证据、为假设成员排序并核对标识。本轮不改变默认召回、激活和存储，不做 Shadow 日志、额外的失利记录移除或跨域检索。

## 可重复证据

基线 `3e954a2`，锁定 Rust `739081e6`。[两份生成器与重放命令](../../scripts/fixtures/README.md#phase-4-信念重排与位移保护) 1 和 4 线程各自逐字节一致。[信念层](../../fixtures/golden/phase-4/belief-rerank.json) 43 组共 226 条，34 组执行、9 组跳过，分数位型、名次和报告零偏差。另 6 组共 91 条越界，保留原始诊断且分数逐位相同。

[4 到 8 条全排列](../../fixtures/golden/phase-4/bounded-order.json) 共 46,224 页，原版合规的 13,460 页次序完全一致。余下 32,764 页原始结果保留并单列验证修正。这里只核验排序护栏，不含线上概率估计。[属性检查](../../packages/service-memory/tests/bounded-order.test.ts) 另验至 50,000 项的逆序、分块和交错页。

`pnpm exec vp test run bounded-order belief-rerank belief-round belief-resolution` 通过 112 项，含同一信念下 2 名赢家与 3 名失利成员同时在页的对照。`pnpm run verify` 包含独立消费、打包和业务反例。另把 [55 项公开入口测试](../../packages/service-memory/tests/belief-rerank.test.ts) 改用 `dist/index.mjs`，临时脚本执行 `node "$work/test.ts"` 和 `pnpm exec vp build "$work" --target es2023 --base ./ --outDir "$work/dist"`，HTTP、Playwright 检查控制台和页面错误，实测 `PASS Chromium 156.0.8078.79 and Node output identical 55`。含样本的浏览器脚本 SHA-256 为 `291ef7375cbe96ae67732cb23cdfef8953bd8c21e73ea5bcc3a9a43a35206b08`。临时浏览器运行未纳入 CI。尚未验证多层联动或线上检索质量。

## 回滚与复查条件

停止预览或省略信念层即可保持原页。增加新信号或接入 Algorithm 前复查作用域、候选预算和每层独立位移。若更换排序或位置分配规则，用原始合规样本与越界诊断同时复查。
