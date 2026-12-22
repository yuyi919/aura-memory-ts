# Aura Memory 重写工程规范

本规范补充 `backlog/decisions/`（`decision-1` 至 `decision-4`）的机器可执行细则，面向所有参与重写的多 Agent worktree 统一生效。

## 1. 上游源码行号锚点语法（`decision-2`）

- 固定上游基线：`teolex2020/aura-memory@739081e6d9c5ed3b1411f97ac27ea663be36e29f`。
- 所有移植自上游 Rust 的 TypeScript 模块与导出函数/类，必须在对应声明正上方标注锚点注释：

```ts
// @aura-source src/retrieval/bm25.rs:L42-L118
export function scoreBm25(...) { ... }
```

- 单个导出对应多段上游代码时，连续写多行 `// @aura-source ...`。
- 配套校验脚本：`node scripts/check-anchors.mjs`（扫描纯算法包 `src/` 中的非生成、非 barrel 文件，校验导出声明是否带合法 `@aura-source` 锚点）。

## 2. Golden Fixtures 契约（`decision-2`）

- 存放路径：`fixtures/golden/phase-<N>/<module>.json`（例如 `fixtures/golden/phase-2/minhash-lsh.json`）。
- 顶层结构固定包含：

```json
{
  "schemaVersion": 1,
  "upstreamCommit": "739081e6d9c5ed3b1411f97ac27ea663be36e29f",
  "sourceAnchor": "src/retrieval/minhash.rs:L1-L210",
  "cases": [
    {
      "name": "utf8-cjk-3gram",
      "input": {},
      "expected": {},
      "tolerance": 1e-9
    }
  ]
}
```

- 浮点比较必须显式声明 `tolerance`；64 位整数或哈希值在 JSON 中统一使用十进制或 `0x` 十六进制字符串表示，避免 JS `number` 超过 `2^53 - 1` 失真。

## 3. 纯算法包跨运行时红线（`decision-1`）

- 45 个核心算法模块严格继承 `tsconfig.base.json`（`lib: ["ES2023"]`、`types: []`），严禁引入 `node:*` 内置模块、`node:buffer` 或 DOM 全局类型。
- UTF-8 字节编码与解码统一从 `@aura-memory/shared` 引入 `encodeUtf8` / `decodeUtf8`，禁止依赖 `Buffer` 或未在 `ES2023` lib 中声明的全局对象。
- 64 位无符号哈希、MinHash 与位图运算统一使用 `BigInt` 并显式掩码（`& 0xffffffffffffffffn`），确保 Node 与浏览器行为完全一致。
