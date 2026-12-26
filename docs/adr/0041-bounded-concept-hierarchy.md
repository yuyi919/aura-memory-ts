# ADR 0041 · 保留概念层级的发现顺序并补齐深度范围

状态：采纳

## 背景与约束

TASK-5.11 移植 [semantic/concepts.rs:L16-L44](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/concepts.rs#L16-L44) 的上下位关系。它服务于语义查询，与 [ADR 0037](0037-scoped-concept-discovery.md) 从信念聚类发现的概念分开。上游直接父子关系按登记顺序去重。上下多跳扩展在多路径时既会[重复](../references/upstream-issues.md#up-034)也会[漏词](../references/upstream-issues.md#up-035)，默认图也受影响。

## 候选与取舍

- 单纯改成广度优先可得最短距离，却会改变无缺陷分支的输出顺序。只在原版结果上去重又无法补回遗漏。
- 每次碰到更短路径就从那里重走子图，在多条交汇路径上会反复扫描同一批边。选择显式栈保留深度优先顺序，发现捷径时最多再做一次有界广度优先补全。额外空间与访问节点数成正比，无递归栈或外部图依赖。
- 沿用 [ADR 0040](0040-semantic-synonyms.md) 的提取脚本，生成独立的 74 条层级链，复用固定小写表、空白处理及逐词拼接。自定义链与默认词表不共享可变对象。

## 决策与非目标

- [`ConceptHierarchy`](../../packages/service-memory/src/semantic-hierarchy.ts) 按 [semantic/concepts.rs:L139-L187](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/concepts.rs#L139-L187) 将链解释为从子到父的一系列直接关系。小写后双向维护邻接集合，重复添加不改顺序。少于两个词的链不建节点。登记前验证全部标签。沿用 ADR 0040 对空白词的约束，拒绝原版可登记的空标签和纯空白标签。自环可作为直接边，递推结果排除起点，`isA` 保留自反性。
- 深度为非负安全整数，零跳无扩展。逐词上限或层级深度为零时，仅校验文本并按空白分词，跳过小写映射和邻居查找。显式栈记住当前分支的邻居迭代位置。输出按首次发现去重，只有深度未到上限的节点才记录展开深度。一个节点首次在边界出现后，仍可经较短路径展开。
- 若遇到已展开节点且新深度更小，证明先前的遍历可能缺少后续路径。遍历完成后从起点按距离补查，用有序集合只在末尾追加缺项。若未发现这种捷径，则每个可达前缀都以不大于当前路径的深度展开，无需补查。单次查询对访问域内每个方向的边至多扫描两遍，时间 `O(V + E)`，空间 `O(V)`，另计文本和标签处理。
- 按 [semantic/concepts.rs:L263-L316](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/concepts.rs#L263-L316) 逐词上行或下行，大小写和重复原词保留。未自动启用查询扩展，不重写记录、概念发现、SDR 或召回。`semantic/concepts.rs` 保持 `partial/temp`。

## 可重复证据

- Linux、Rust 1.100.1，按[重放步骤](../../scripts/fixtures/README.md#phase-4-语义概念层级)调用 `739081e6` 公开 API，1 和 4 线程输出相同。13 组标准样本与默认 120 个节点、116 条有向边的直接父子顺序一致。7 组原版问题单列。
- 在默认图对全部起点、两个方向、深度 0 至 6 共跑 1,680 次。[独立路径检查](../../scripts/fixtures/semantic-paths.mjs)从直接边逐层求可达集合。TS 保留所有原始去重前缀，1,648 次输出完全一致，另外 32 次共去掉 33 个重复项、补回 13 个遗漏项。
- `pnpm exec vp test run semantic-hierarchy semantic-paths synonym` 与 `pnpm run verify`。Node 26.15 和 Chromium 156 实跑 [512 种三节点有向图](../../packages/service-memory/tests/semantic-paths.test.ts)的双向有界集合、含 16,384 个节点的闭环及原有词典回归。未测生产请求的减速、内存峰值或召回质量。

## 回滚与复查条件

停止使用显式层级扩展不会改变既有召回。更新层级链、默认深度、输出顺序或接入语义查询时，重放默认图和多路径矩阵。新增有效边后若矩阵计数变化，应先逐项核实覆盖变化。
