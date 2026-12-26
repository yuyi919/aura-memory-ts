# ADR 0076 · 用单域批学习证据预览词表候选

状态：采纳

## 背景与约束

TASK-5.46 延续 [ADR 0075](0075-learned-map-projection.md)，处理 doc-1 中 `learner.rs` 的 SELECTIVE 批学习。[learner.rs:L498-L540](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L498-L540) 依次计算共现、低 SDR 相似度缺口、差异词和置信度，再合并到词表。[storage.rs:L241-L254](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/storage.rs#L241-L254) 的头缓存只包含部分记录信息。调用方负责授权、记录版本与来源验证。阶段内不触及存储和默认检索。

## 候选与取舍

- [ADR 0074](0074-semantic-learning.md) 的共同激活统计没有链、DNA 分组和 SDR，无法给出此处的逐对来源与置信度。选择保留两个独立入口，复用现有 f32 对数、SDR 和学习词边界。
- 直接使用全部无向对的持久表会保留大量临时数据。逐条枚举所有记录会浪费比较。选择按时间和 ID 排序，建立相邻链索引、有限分组和每个起点的临时信号表。以完整可见语料计文档频率。
- 字典序直接打破冲突会生成缺少理由的映射。选择返回同分的所有不同目标及证据，留给调用方审核。仅预览。即使三个信号齐备，`credit` 和 `debit` 仍可能被推荐。

## 决策与非目标

1. [数据契约](../../packages/service-memory/spec/memory.lisp) 每个头绑定记录、分组、时间、下一个 ID 和有序稀疏 SDR。校验全批，拒绝重复 ID、跨域、异常字符和不合法的 u16 序列。按 Unix 秒排除未来记录，按左闭右开有效期选取当前记录。悬空、不可见和自指不计链路。宿主需确保原始 SDR 与记录版本对应，预览不重新编码。
2. [共现](../../packages/service-memory/src/learning-window.ts) 依据 [learner.rs:L560-L617](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L560-L617)。同层 100 条以内两两配对，超过 100 整层跳过该信号。按 [UP-126](../references/upstream-issues.md#up-126) 同时间用 UTF-8 ID 排序，每条最多 50 个后继。默认 300 秒且包含边界。[UP-129](../references/upstream-issues.md#up-129) 无向对的相同链路只计一次。支持数至少 2 才进入下一步，允许显式指定正 u32 门槛。
3. [UP-128](../references/upstream-issues.md#up-128) 空向量缺少差异证据。其余按 [sdr.rs:L217-L244](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/sdr.rs#L217-L244) 原始 Tanimoto 严格小于 f32 阈值（默认 0.15）判断。按支持数降序、两端 UTF-8 ID 升序保留前 500 对，累计到 1,000 对时先按相同顺序缩至 500。返回总缺口数以识别截断。候选和冲突仅针对已检查的部分。
4. [提词和选择](../../packages/service-memory/src/learning-gaps.ts) 复用 [learner.rs:L294-L369](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L294-L369) 的空白、ASCII 标点、小写、UTF-8 长度及 50 个停用词。额外排除无法成为映射键的空白和含 NUL 的词。默认至少 3 字节，先取至多 500 个合格出现位置再去重。差异词须两边各 1 至 10 个。[learner.rs:L681-L767](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L681-L767) 使用文档频率、逐步 f32 舍入与 `idfLog`。IDF 比值小于 f32 的 0.3 或分数小于 f32 的 0.1 时跳过。高频词作目标，同频由较小记录 ID 的词作目标。
5. [UP-127](../references/upstream-issues.md#up-127) 直接标记实际来源。批候选不可宣称为手动种子。[UP-130](../references/upstream-issues.md#up-130) 每个键保留最高分。同一目标并列保留最先检查的证据，不同目标并列返回冲突列表。词表合并与验证撤回留待独立审查。
6. 对 n 条可见记录，排序后全体时间边至多 50n，同组边至多 99n/2，链边至多 n。一个起点仍可能有许多入链。比较成本还取决于实际稀疏向量长度。分词需扫描输入并统计全局词频，候选比较至多 500 × 10 × 10。计数、头数据和词频占用随输入增长，不提供墙钟时限。

## 可重复证据

基线 `1052537`，上游 `739081e6`。执行[重放命令](../../scripts/fixtures/README.md#phase-4-批学习的候选与证据)，三份 JSON 均在 1、4 线程下逐字节一致。[51 组常规样本](../../fixtures/golden/phase-4/learning-gaps.json) 含 351 条头、6,271 对共现、37 个缺口。20 组产生 60 个时间链候选，单来源分数均为 f32 的 0.1，激活 0 条。核对公开计数、方向、来源、置信度位型和激活数，逆序重放相同，完整结果零偏差。Rust 内部缺口列表没有直接导出。

[10 组原版诊断](../../fixtures/golden/phase-4/learning-gap-issues.json) 和同分竞争另列。[64 组词频实验](../../fixtures/golden/phase-4/learning-gap-idf.json) 覆盖 2 至 257 条记录。42 组有候选、22 组过滤，逐位核对包括 `3dcccccd` 和 `3dccccce`，仅一组激活。由于来源标签的修正，这批仅报告数值对照。

`pnpm exec vp test run learning-gaps learned-map sdr lexical upstream-issues` 通过 204 项。1,001 条同时间记录产生 48,775 对，保留 500 对，倒序输入结果一致。`pnpm run verify` 包含业务回归、独立消费和浏览器打包。另将三个批学习测试的公开入口切换到 `dist/index.mjs`，临时入口执行 `node "$work/test.ts"` 和 `pnpm exec vp build "$work" --target es2023 --base ./ --outDir "$work/dist"`，用 HTTP、Playwright 和本地断言检查控制台与页面异常。实测 `PASS Chromium 156.0.8078.79 and Node output identical 133`。临时脚本含样本，SHA-256 为 `8792128801380a98d71e8cd2270d75ad7a0b3512319ce921b43b527ddf2cb0b9`。浏览器实跑未加入 CI。未验证自动采纳质量、存储一致性或外部调度。

## 回滚与复查条件

停用此预览即可回退。调整窗口、计数去重、最大缺口数或接入词表前，复查同分、数据撤回、工作量与来源正确性。只有经确认的建议才能用于派生文本。
