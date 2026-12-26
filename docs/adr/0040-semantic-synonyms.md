# ADR 0040 · 按输入词扩展有序的直接同义词

状态：采纳

## 背景与约束

TASK-5.10 处理 [semantic/synonym.rs:L13-L43](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/synonym.rs#L13-L43) 的语义词典。[synonym.rs:L10-L67](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/synonym.rs#L10-L67) 是已用于 MinHash 的另一条路径。前者对每个原词分别限制追加数量，后者保留全部原词后再追加整段未出现过的词。直接复用后者会改变输出顺序、重复项和数量。

## 候选与取舍

- 将新词典直接放入旧词环会改变默认检索，且旧词环跳过只有一个词的组。选择独立的 [`SemanticSynonyms`](../../packages/service-memory/src/semantic-synonyms.ts)，只复用已验证的 Unicode 小写、UTF-8 比较和普通数组复制规则。
- 原版 [semantic/synonym.rs:L156-L180](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/synonym.rs#L156-L180) 为每个成员复制同组其他成员。构造一个含 `k` 个词的组会写入 `k × (k − 1)` 个有向邻接项，且重复边占用名额。维护有序邻接集合能去重但仍需两两建边。选择每组仅保留一份去重成员表，各词按登记顺序引用所属组。
- 使用外部同义词库会改变词义、顺序和重叠分组。由[提取脚本](../../scripts/fixtures/semantic-lexicon.mjs)从固定提交直接生成默认组，附[原版 MIT 声明](../../packages/service-memory/THIRD-PARTY-NOTICES.md#aura-memory)。

## 决策与非目标

- 默认载入 93 个英文组，`new SemanticSynonyms([])` 建空词典，也可用自定义数组替换整份词典。每次登记先校验全部成员，再按固定小写归一，成员须有非空白内容。普通数组不得稀疏或带索引访问器。空组无操作，单词组保留词头。双向词对等价于两词组。每个实例独立。
- 对同一组使用排序后的成员数组生成无歧义的身份，成员顺序仍按首次登记保留。组内去重与身份排序的成本为线性存储、至多按组内不同词数排序，另计字符处理。按词查询时遍历相邻组，可能扫描多个重叠组。配额限制输出数，不保证扫描量。
- [UP-033](../references/upstream-issues.md#up-033) 只把不同且非自身的邻居计入配额，保留原词重复。[semantic/synonym.rs:L182-L228](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/synonym.rs#L182-L228) 使用 Rust 空白分词，保留原词拼写，紧随其后按序展开，显式提供非负安全整数上限。允许同一性判断，不递归，不自动去标点或拼接多词。`not ever` 可整键查询，但输入文本中这两个词分开处理。
- [semantic/synonym.rs:L230-L244](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/synonym.rs#L230-L244) 词头枚举固定为 UTF-8 升序。返回列表与内部数据隔离。统一语义查询、上下位关系另行处理。未改变 MinHash、BM25、召回或已有服务契约。原版重复和大小写自映射的行为留作对照，故 `semantic/synonym.rs` 记为 `partial/temp`。

## 可重复证据

- 依[重放步骤](../../scripts/fixtures/README.md#phase-4-语义同义词)在 Linux 从 `739081e6` 同步默认词组，用未修改的公开 Rust API 各跑 1 和 4 线程。全部 316 个词头、818 个有序邻接和 18 组行为逐项一致。另保留 [6 个原始反例](../../fixtures/golden/phase-4/semantic-duplicates.json)。
- `pnpm exec vp test run synonym concept inspection hypothesis resolution`、`pnpm run verify`。Node 26.15 和 Chromium 156 复测同义词、原有词环与列表读取路径，含 8,192 个词的组及逆序重复登记。该例验证顺序和输出上限，未测真实语料的召回增益、峰值内存或延迟。

## 回滚与复查条件

调用方可停止显式展开，原检索路径继续可用。更新词表或 Unicode 数据、调整逐词配额、接入组合扩展时，先重放完整有序邻接表和原词环样本，再核实多词、重叠与自映射边界。
