# Phase 1 记忆样本

在本仓根目录用 Bash 运行。假设 `../aura-memory` 含指定提交，Rust 和 Cargo 已安装。先按仓库说明安装锁定的依赖。示例只写入临时副本。首次缺依赖缓存时去掉 `--frozen` 允许下载，保留 `--locked`。常规验证直接读取已提交的 JSON。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git -C ../aura-memory archive "$commit" | tar -x -C "$work"
cp scripts/fixtures/memory.rs "$work/examples/memory.rs"
for run in 1 2; do
  CARGO_PROFILE_DEV_DEBUG=0 cargo run --manifest-path "$work/Cargo.toml" \
    --frozen --locked --no-default-features --example memory > "$work/$run.json"
done
cmp "$work/1.json" "$work/2.json"
fixture=fixtures/golden/phase-1/memory.json
pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/1.json" > "$work/formatted.json"
cmp "$work/formatted.json" "$fixture"
```

先逐字节比较两轮 Rust 输出，再通过仓库格式化器统一 JSON 空白并与提交版本比较。每例固定一条 `Working` 记录的 ID 和时间，使用 `LexicalIndex::search` 在同一命名空间取首条命中，再将命中交给 `build_context_capsule_at`。对照 ID、胶囊条目、估算总量和遗漏数。预算 24 时遗漏一条，25 时保留第 35 个标量 🌌 并追加省略号，26 时恰好装下 40 个标量。

另用 `ranking` 保存同域两条记录的 Rust 词法排名。查询 `aurora` 时，上游把单词条排在重复词条前。`scores` 保留 Rust BM25 原值。[对照测试](../../packages/service-memory/tests/golden.test.ts)单独检查 [ADR 0007](../../docs/adr/0007-memory-slice-runtime.md) 中记录的 MiniSearch 分差与顺序反转。未对照类别优先级、哈希、四路召回或压缩胶囊。

源码范围为 `src/record.rs:L214-L252`、`src/lexical.rs:L31-L75`、`L109-L232`、`src/context_capsule.rs:L172-L188`、`L241-L333`、`L568-L589`。
