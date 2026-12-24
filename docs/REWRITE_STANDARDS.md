# Aura Memory 重写工程规范

本规范补充 `backlog/decisions/` 的 decision-1 至 decision-4。[源码清单](../backlog/docs/plans/doc-1%20-%20Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md)记录范围和符号起点，实施时还需逐项核对上游函数体、结束行和边界行为。

## 1. 上游源码行号锚点语法（`decision-2`）

上游固定在 `teolex2020/aura-memory@739081e6d9c5ed3b1411f97ac27ea663be36e29f`。每个移植模块、函数（含未导出的辅助函数）、方法、导出声明（含类型、常量）和替代上游行为的库适配器都必须标明源码范围。使用相对上游仓库根目录的路径和从 1 开始、包含两端的行号。下例对应 [Level 枚举](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/levels.rs#L19-L29)的数值。

```ts
// @aura-source src/levels.rs:L19-L29
export type LevelValue = 1 | 2 | 3 | 4
```

- 注释放在声明正上方。对应多段上游代码时逐行连续标注。Forma 生成的声明在手写 TS 门面逐项映射并对照 `spec/` 核验，不手改 `src/generated/`。
- 现有 `node scripts/check-anchors.mjs` 只检查指定算法目录内部分导出声明的注释格式，无目标时跳过。它尚不能核验提交、文件、行号或类型导出。TASK-2.3 负责补齐校验和反例，并接入 `pnpm run verify`。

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

- 浮点比较必须显式声明 `tolerance`。64 位整数或哈希值用十进制或 `0x` 十六进制字符串表示，避免超过 `2^53 - 1` 后失真。
- 从 Phase 1 的示例夹具起，每次实现门禁分别报告契约断言和 Rust 对照结果。[ADR 0005](adr/0005-algorithm-library-adoption-boundaries.md) 允许首个闭环存在经复核的计算差异，另记输入、算法或包版本、配置、原值、实测值、影响和替换条件。保留原始期望。未知偏移、违反不变量或未满足明确的一致性要求时，对应任务保持开放。

## 3. 纯算法包跨运行时红线（`decision-1`）

- 纯算法包严格继承 `tsconfig.base.json`（`lib: ["ES2023"]`、`types: []`），禁止直接或间接依赖 Node 内置模块、`packages/infra-*-node`、Buffer 或 DOM 全局类型。
- UTF-8 字节编码与解码统一从 `@aura-memory/shared` 引入 `encodeUtf8` / `decodeUtf8`，禁止依赖 `Buffer` 或未在 `ES2023` lib 中声明的全局对象。
- 64 位无符号哈希、MinHash 与位图中的 64 位字运算统一使用 `BigInt` 并显式掩码（`& 0xffffffffffffffffn`），确保 Node 与浏览器行为完全一致。
