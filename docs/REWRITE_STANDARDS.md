# Aura Memory 重写工程规范

本规范补充 `backlog/decisions/` 的 decision-1 至 decision-4。[源码清单](../backlog/docs/plans/doc-1%20-%20Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md)记录范围和符号起点，实施时还需逐项核对上游函数体、结束行和边界行为。

## 1. 上游源码行号锚点语法（`decision-2`）

上游固定在 `teolex2020/aura-memory@739081e6d9c5ed3b1411f97ac27ea663be36e29f`。按 [ADR 0006](adr/0006-vertical-delivery.md)，每个移植模块、关键规则和替代上游行为的库适配器都要标明源码范围。允许同一段范围覆盖多个相关声明或辅助函数。使用相对上游仓库根目录的路径和从 1 开始、包含两端的行号。下例对应 [Level 枚举](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/levels.rs#L19-L29)的数值。

```ts
// @aura-source src/levels.rs:L19-L29
export type LevelValue = 1 | 2 | 3 | 4
```

- 实际标记为 `@aura-source`，早期讨论中的 `@upstream` 不参与校验。注释放在模块开头或相应规则上方，多段范围分行标注。Forma 生成代码在手写 TS 门面映射并对照 `spec/` 核验。生成物只能通过生成命令更新。
- `node scripts/check-anchors.mjs` 扫描 `packages/{algorithm,service-algorithm,service-memory}/src` 中的手写 `.ts` 和 `.mts`，跳过生成目录和 `index` 出口。用固定提交的清单链接与行数检查路径和范围，核对[校验脚本](../scripts/check-anchors.mjs)登记的 Golden JSON 的提交、锚点、版本和非空样本，拒绝未登记的文件。新增移植包时一并扩展扫描范围。`pnpm run verify` 包含空扫描、缺标、错误路径、倒置和越界反例。
- 本地具有固定上游 Git 提交时，可额外运行 `node scripts/check-anchors.mjs --upstream ../aura-memory`。脚本直接读取该提交，核对 89 个 Rust 文件的清单、行数和 803 处显式声明起点。缺少上游时显式检查失败。详见 [Phase 2 审查](references/phase-2-review.md)。
- 离线检查可判断范围是否合法。由开发者和独立审查者另行对照固定源码确认范围对应的语义、替代点以及遗漏的关键规则。

### 文件级移植快照

`pnpm run status:port` 复用锚点校验和 doc-1 的 89 行清单，仅汇总 44 个 PORT 和 14 个 SELECTIVE。未安装依赖时可直接运行 `node scripts/check-anchors.mjs --status`。`pnpm run status:port --files` 列出每个文件的状态与跨阶段归属。以清单首个 Phase 计数，后续 Phase 只作标注。创建或更新 PR 时，将 `pnpm --silent run status:port` 输出原样放在描述开头。

| 状态           | 依据                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------ |
| `todo`         | 扫描范围内尚无对应的源码锚点。                                                             |
| `partial/temp` | 已有合法锚点。部分实现、库适配、只覆盖部分规则的 Golden 验证均在此列。                     |
| `aligned`      | 纯 TS 实现已覆盖清单要求的完整保留范围，回归逐项重放上游真值，通过复核后在测试中明确标记。 |

要声明完整对齐，在 `tests/` 或 `packages/*/tests/` 的 `.test.ts` 文件首行写 `// @aura-aligned src/文件名.rs`，下一行用默认导入引用对应的 Golden JSON。脚本核对实现锚点、固定提交、主锚点归属、夹具版本和非空样本。语义完整性由审查确认，实际断言由 `pnpm run verify` 执行。新增移植包时同步扩展源码扫描范围，保持文件统计可见。

例如 `lexical.rs` 在单域评分、增量维护和独立 `local_stats` 均经 Rust 对照后才列为 `aligned`。`synonym.rs` 尚未覆盖词典文件加载，仍为 `partial/temp`。这份快照与按用户可用能力签收的任务进度分别记录。

## 2. Golden Fixtures 契约（`decision-2`）

统一存放在 `fixtures/golden/phase-<N>/<module>.json`。下例展示 [Level::from_value](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/levels.rs#L73-L81) 的夹具结构。实际夹具必须保留固定 Rust 提交的输出及可复现的生成命令。

```json
{
  "schemaVersion": 1,
  "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
  "sourceAnchor": "src/levels.rs:L73-L81",
  "cases": [
    {
      "name": "working-level",
      "input": { "value": 1 },
      "expected": "Working"
    }
  ]
}
```

- 浮点近似比较必须显式声明 `tolerance`。首轮 [Rust 夹具](../scripts/fixtures/README.md)保留原始数值，[纯 TS 回归](../packages/service-memory/tests/golden.test.ts)逐项严格比较得分与顺序。[对照测试](../packages/service-memory/tests/minisearch.test.ts)单独校验 MiniSearch 结果与 [ADR 0007](adr/0007-memory-slice-runtime.md) 已记录的偏差。64 位整数或哈希值用十进制或 `0x` 十六进制字符串表示，避免超过 `2^53 - 1` 后失真。
- 从 Phase 1 的实跑夹具起，每次实现门禁分别报告契约断言和 Rust 对照结果。[ADR 0005](adr/0005-algorithm-library-adoption-boundaries.md) 允许首个闭环存在经复核的计算差异，另记输入、算法或包版本、配置、原值、实测值、影响和替换条件。保留原始期望。未知偏移、违反不变量或未满足明确的一致性要求时，对应任务保持开放。

### 兼容性与业务正确性分开验收

依 [ADR 0029](adr/0029-fact-preservation.md)，BM25、MinHash、SDR、RRF、底层数值与时间边界继续零偏差，随机遍历对齐固定顺序。业务不变量须独立编写，不能从 Rust 的实际错误倒推期望。已实证的数据破坏或高层公式笔误保留原始输入输出，在[上游问题台账](references/upstream-issues.md)登记精确行号、现象、根因、处置和 ADR。各实现位置只加一行 `// @aura-issue UP-001 (docs/references/upstream-issues.md#up-001)`，不替代 `@aura-source`。除明确授权的合并策略外，不保留复刻缺陷的运行时分支。未知偏差仍阻断验收，诊断观察不计为已对齐。

## 3. 纯算法包跨运行时红线（`decision-1`）

- 纯算法包严格继承 `tsconfig.base.json`（`lib: ["ES2023"]`、`types: []`），禁止直接或间接依赖 Node 内置模块、`packages/infra-*-node`、Buffer 或 DOM 全局类型。
- UTF-8 字节编码与解码统一从 `@aura-memory/shared` 引入 `encodeUtf8` / `decodeUtf8`，禁止依赖 `Buffer` 或未在 `ES2023` lib 中声明的全局对象。
- 64 位无符号哈希、MinHash 与位图中的 64 位字运算统一使用 `BigInt` 并显式限制到 64 位（`& 0xffffffffffffffffn` 或等价的 `BigInt.asUintN(64, value)`），确保 Node 与浏览器行为完全一致。
