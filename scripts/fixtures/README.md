# 记忆与检索样本

在本仓根目录用 Bash 运行。假设 `../aura-memory` 含指定提交，Rust 和 Cargo 已安装。先按仓库说明安装锁定的依赖。示例只写入临时副本。首次缺依赖缓存时去掉 `--frozen` 允许下载，保留 `--locked`。常规验证直接读取已提交的 JSON。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
for example in memory lexical; do
  cp "scripts/fixtures/$example.rs" "$work/examples/$example.rs"
  for run in 1 2; do
    CARGO_PROFILE_DEV_DEBUG=0 cargo run --manifest-path "$work/Cargo.toml" \
      --frozen --locked --no-default-features --example "$example" > "$work/$run.json"
  done
  cmp "$work/1.json" "$work/2.json"
  fixture="fixtures/golden/phase-1/$example.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
```

先逐字节比较两轮 Rust 输出，再通过仓库格式化器统一 JSON 空白并与提交版本比较。基线为 Linux x64、glibc 2.41、Rust 1.100.1。若其他环境输出不同，保留原值并查明差异。

- [memory.rs](memory.rs) 固定 `Working` 记录的 ID 和时间，使用 `LexicalIndex::search` 在同一命名空间取首条命中，再交给 `build_context_capsule_at`。预算 24 时遗漏一条，25 时保留第 35 个标量 🌌 并追加省略号，26 时恰好装下 40 个标量。`ranking` 另存同域两条记录的排名和分数。源码范围为 `src/record.rs:L214-L252`、`src/lexical.rs:L31-L75`、`L109-L232`、`src/context_capsule.rs:L172-L188`、`L241-L333`、`L568-L589`。
- [lexical.rs](lexical.rs) 调用固定提交的 `LexicalIndex::from_records`、`search` 生成 16 组词法真值，调用 `Record::tie_key` 生成 24 个十进制字符串。对应 `src/lexical.rs:L10-L244` 和 `src/record.rs:L255-L260`。时间可见性在服务外层单独测试。
- [原始样本](../../packages/service-memory/tests/golden.test.ts)和[补充查询](../../packages/service-memory/tests/bm25.test.ts)用纯 TS 比较原始得分和顺序，不设容差。[MiniSearch 测试](../../packages/service-memory/tests/minisearch.test.ts)单独跟踪 [ADR 0007](../../docs/adr/0007-memory-slice-runtime.md) 中的分差与顺序反转。

## Phase 2 多文档检索

沿用上面的 `work` 和上游提交。[lexical-quality.rs](lexical-quality.rs) 从[冻结题集](../../fixtures/evaluation/README.md)只读记录 ID、正文和查询，统一设为 `lab` 命名空间。Rust `LexicalIndex::from_records` 和 `search` 负责生成前三项及分数。相关性标签与打分互不参与。此组不包含时间过滤和胶囊计算，两者由服务另测。

```bash
cp scripts/fixtures/lexical-quality.rs "$work/examples/"
for run in 1 2; do
  CARGO_PROFILE_DEV_DEBUG=0 cargo run --manifest-path "$work/Cargo.toml" \
    --frozen --locked --no-default-features --example lexical-quality \
    < fixtures/evaluation/lexical-quality.json > "$work/quality-$run.json"
done
cmp "$work/quality-1.json" "$work/quality-2.json"
fixture=fixtures/golden/phase-2/lexical-quality.json
pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/quality-1.json" > "$work/formatted.json"
cmp "$work/formatted.json" "$fixture"
```

## 复核分词和小写表

[生成器](lexical-unicode.rs)遍历 Rust 1.100.1 的 Unicode 18 标量，导出 `src/lexical.rs:L239-L244` 所用的词字符、小写映射和希腊大写 Sigma 的上下文条件。沿用上一步的 `work`。生成器与编译期 Forma 生成步骤相互独立。日常构建使用已提交的 TS 数据，无需 Rust。

```bash
rustc --edition 2021 -O scripts/fixtures/lexical-unicode.rs -o "$work/unicode"
"$work/unicode" > "$work/lexical-unicode.ts"
cmp "$work/lexical-unicode.ts" packages/service-memory/src/generated/lexical-unicode.ts
"$work/unicode" --audit > "$work/words"
node --input-type=module - "$work/words" <<'JS'
import { readFileSync } from "node:fs"
import { tokenize } from "./packages/service-memory/src/lexical.ts"
const words = new Map(readFileSync(process.argv[2], "utf8").trimEnd().split("\n").map(line => {
  const space = line.indexOf(" ")
  return [Number(line.slice(0, space)), line.slice(space + 1)]
}))
let checked = 0
let hostMisses = 0
for (let n = 0; n <= 0x10ffff; n++) {
  if (n >= 0xd800 && n <= 0xdfff) continue
  const c = String.fromCodePoint(n)
  const probe = words.has(n) ? [c, c+"Σ", "A"+c+"Σ", "AΣ"+c, "AΣ"+c+"A"].join(" ") : c
  if (tokenize(probe).join(" ") !== (words.get(n) ?? "")) throw new Error("U+" + n.toString(16))
  if (words.has(n) && !/[\p{Alphabetic}\p{Number}_]/u.test(c)) hostMisses++
  checked++
}
console.log({ checked, wordScalars: words.size, hostMisses })
JS
```

核对全部 1112064 个标量。对 161940 个有效词字符，另查单字符小写和前后各两种 Sigma 上下文。Node 26.15.0 内建字符类少识别 12833 个码点。`hostMisses` 仅描述 JS 引擎，TS 与 Rust 的偏差会直接抛错。

## 可选的 IDF 对数诊断

在同一 Bash 会话继续运行。示例单独计算 `src/lexical.rs:L194-L196` 的 `f32` 表达式，输出对数输入及 Rust 结果的位模式。分别比较 TS 实现与直接对 `Math.log` 舍入的结果。这个诊断只覆盖对数步骤，整条查询的真值仍由上游搜索生成。

```bash
CARGO_PROFILE_DEV_DEBUG=0 cargo run --manifest-path "$work/Cargo.toml" \
  --frozen --locked --no-default-features --example lexical -- --idf > "$work/inputs"
node --input-type=module - "$work/inputs" <<'JS'
import { readFileSync } from "node:fs"
import { idfLog } from "./packages/service-memory/src/idf-log.ts"
const bits = new DataView(new ArrayBuffer(4))
const lines = readFileSync(process.argv[2], "utf8").trim().split("\n")
let aligned = 0
let direct = 0
for (const line of lines) {
  const [input, expected] = line.split(" ").map(Number)
  bits.setUint32(0, input)
  const x = bits.getFloat32(0)
  bits.setFloat32(0, idfLog(x))
  if (bits.getUint32(0) !== expected) aligned++
  bits.setFloat32(0, Math.log(x))
  if (bits.getUint32(0) !== expected) direct++
}
console.log({ total: lines.length, alignedMismatches: aligned, directMismatches: direct })
JS
```

## Phase 2 字节 3-gram 和 MinHash

[ngram.rs](ngram.rs) 直接调用 `NGramIndex::new(None, None)`。只在临时副本附加[只读探针](ngram-probe.rs)，取出私有的分词、签名和 `rand 0.8.6` 的 `StdRng` 以 `0x415552414E47524D` 为种子生成的 128 对系数。TS 读取固定系数，以 `BigInt` 按 u64 回绕并对 `2^31 − 1` 取模。换锁文件或种子需重新验证。每个签名分量占 8 位十六进制字符，保留前导零。空集合不入桶。

```bash
git --no-replace-objects -C ../aura-memory show "$commit:src/ngram.rs" > "$work/src/ngram.rs"
cat scripts/fixtures/ngram-probe.rs >> "$work/src/ngram.rs"
cp scripts/fixtures/ngram.rs "$work/examples/"
for run in 1 2; do
  CARGO_PROFILE_DEV_DEBUG=0 cargo run --manifest-path "$work/Cargo.toml" \
    --frozen --locked --no-default-features --example ngram > "$work/ngram-$run.json"
  CARGO_PROFILE_DEV_DEBUG=0 cargo run --manifest-path "$work/Cargo.toml" \
    --frozen --locked --no-default-features --example ngram -- --coefficients > "$work/coeffs-$run.ts"
done
cmp "$work/ngram-1.json" "$work/ngram-2.json"
cmp "$work/coeffs-1.ts" "$work/coeffs-2.ts"
fixture=fixtures/golden/phase-2/ngram.json
pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/ngram-1.json" > "$work/formatted.json"
cmp "$work/formatted.json" "$fixture"
cmp "$work/coeffs-1.ts" packages/service-memory/src/generated/minhash.ts
git --no-replace-objects -C ../aura-memory show "$commit:src/ngram.rs" > "$work/src/ngram.rs"
```

[回归测试](../../packages/service-memory/tests/ngram.test.ts)逐项比较 15 组字节窗口哈希、签名、投票、顺序和增删维护。上游重复添加同一 ID 可能重复计票。TS 要求在用的 ID 唯一，更新前先删除。本轮只覆盖默认 128 个单行桶和在线查询，不覆盖自定义参数或全量配对。小写表也覆盖整句 Sigma 上下文中的标点与组合符。

## Phase 2 稀疏编码与倒排索引

[sdr.rs](sdr.rs) 直接调用 `SDRInterpreter` 和 `InvertedIndex`，覆盖 Full 和 Lite、两区查询、Tanimoto、超密度采样、稀有位截断与增删。长向量按分区起点打包为十六进制，每个字符的最低位对应该组最小位置。Rust 1.100.1 x86_64 的 `sort_unstable_by_key` 在同长倒排表上会改变进入截断范围的桶。测试中的 270 个位置保留前 128 个桶时，两条候选的重叠为 65、63，换成稳定排序则为 64、64。升级 Rust 前要重测[排序实现](../../packages/service-memory/src/inverted-index.ts)和[许可](../../packages/service-memory/THIRD-PARTY-NOTICES.md)。

```bash
cp scripts/fixtures/sdr.rs "$work/examples/"
for run in 1 2; do
  CARGO_PROFILE_DEV_DEBUG=0 cargo run --manifest-path "$work/Cargo.toml" \
    --frozen --locked --no-default-features --example sdr > "$work/sdr-$run.json"
done
cmp "$work/sdr-1.json" "$work/sdr-2.json"
fixture=fixtures/golden/phase-2/sdr.json
pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/sdr-1.json" > "$work/formatted.json"
cmp "$work/formatted.json" "$fixture"
```

## Phase 2 三路直达召回

[multisignal.rs](multisignal.rs) 用本页开头的固定提交，直接加载[冻结题集](../../fixtures/evaluation/lexical-quality.json)。只读取 ID、正文和查询。所有记录属于 `lab` 的 `Working`，用 `SDRInterpreter::default()` 编码到普通区，再用 `StoredHeader::from_record` 和 `AuraStorage::update_header` 填充 Rust 的临时头缓存。`InvertedIndex` 按题集顺序写入。上游 `src/recall.rs:L100-L213` 的 `collect_sdr`、`collect_bm25`、`collect_ngram` 各自产生列表，`fusion_lists` 移除空路，`rrf_fuse` 输出结果。`equal` 模式，无标签、无向量模型，强度下限为 0。此处停在 `L1705`，未进入图扩散或重排。

```bash
git --no-replace-objects -C ../aura-memory show "$commit:src/ngram.rs" > "$work/src/ngram.rs"
mkdir -p "$work/examples/signals"
cp scripts/fixtures/signals/mod.rs "$work/examples/signals/"
cp scripts/fixtures/multisignal.rs "$work/examples/"
for run in 1 2; do
  CARGO_PROFILE_DEV_DEBUG=0 cargo run --manifest-path "$work/Cargo.toml" \
    --frozen --locked --no-default-features --example multisignal \
    < fixtures/evaluation/lexical-quality.json > "$work/multi-$run.json"
done
cmp "$work/multi-1.json" "$work/multi-2.json"
fixture=fixtures/golden/phase-2/multisignal.json
pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/multi-1.json" > "$work/formatted.json"
cmp "$work/formatted.json" "$fixture"
```

[逐路测试](../../packages/service-memory/tests/multisignal.test.ts)用严格相等检查 21 题的 239 对 ID 和分数。另有四个边界查询和两种写入顺序下的小候选池，均不计入题集指标。[打包回归](../../packages/service-memory/tests/multisignal-quality.test.ts)校验最终命中、跨客户端隔离、下推优先和胶囊。有效时间、非法数据和干扰记录在 TS 层单测。

## Phase 2 词法范围与词典

在本页开头准备的固定提交副本中，直接调用 [LexicalIndex](lexical-scope.rs)、[CanonicalProjector](canonical.rs) 和 [SynonymRing](synonym.rs)。

```bash
for example in lexical-scope canonical synonym; do
  cp "scripts/fixtures/$example.rs" "$work/examples/"
  for run in 1 2; do
    CARGO_PROFILE_DEV_DEBUG=0 cargo run --manifest-path "$work/Cargo.toml" \
      --frozen --locked --no-default-features --example "$example" > "$work/$example-$run.json"
  done
  cmp "$work/$example-1.json" "$work/$example-2.json"
  fixture="fixtures/golden/phase-2/$example.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$example-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
```

词法样本独立指定建库、更新、可见记录和统计模式。投影样本含折叠表与计数回绕。Rust 同义词展开依赖 `HashSet` 的实例顺序。对同一组 `BIG, large, huge` 最多各构造 256 次，分别取得两种 `BIG` 邻居顺序，采不到即失败。只对无序成员集合做规范化序列化，`iterationOrder` 和 `expand` 保留原值。[回归](../../packages/service-memory/tests/synonym.test.ts)先用原始组比较成员，再用实测顺序重放展开，禁止对展开文本排序。

## Phase 2 标签和四路等权融合

[标签真值](tags.rs)和三路基准使用同一份[候选收集代码](signals/mod.rs)。它按上游原样标签建键，直接调用 `collect_tags`、`fusion_lists` 和 `rrf_fuse`。[外部写入](tag-ingress.rs)通过隔离临时库的 `Aura::store_temporal` 取得原始标签或错误，固定 `Working` 等级。构建临时副本后执行下列命令，三路样本需按本页“三路直达召回”一节一同重放。

```bash
mkdir -p "$work/examples/signals"
cp scripts/fixtures/signals/mod.rs "$work/examples/signals/"
for example in tags tag-ingress; do
  cp "scripts/fixtures/$example.rs" "$work/examples/"
  for run in 1 2; do
    CARGO_PROFILE_DEV_DEBUG=0 cargo run --manifest-path "$work/Cargo.toml" \
      --frozen --locked --no-default-features --example "$example" > "$work/$example-$run.json"
  done
  cmp "$work/$example-1.json" "$work/$example-2.json"
  fixture="fixtures/golden/phase-2/$example.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$example-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
```

[四路回归](../../packages/service-memory/tests/tags.test.ts)同时检查各路、融合结果与外部写入。10 组写入包括 50 与 51 个重复标签、4 种保留值、大小写变体、空串和 NUL。18 组查询含同分截断、U+0085、U+FEFF 和空路。无外部模型或联网调用。

## Phase 2 可选向量和四种融合模式

[向量原语](embedding.rs)将原始数值转为 `f32` 后调用 `EmbeddingStore::insert/query`。[钩子](embedding-hook.rs)在临时库装配原生 `Embedder`，调用 `store_temporal` 和 `recall_as_of`，记录调用次序、已提交正文及命中正文。[融合](fusion.rs)复用四路候选收集，读取相同文档的确定性向量，按上游 `FUSION_MODES` 遍历 `fusion_lists` 与 `rrf_fuse`，保留所有中间列表。另有 4 组固定候选输入单独测试空路与全长合并。

```bash
mkdir -p "$work/examples/signals"
cp scripts/fixtures/signals/mod.rs "$work/examples/signals/"
for example in embedding embedding-hook fusion; do
  cp "scripts/fixtures/$example.rs" "$work/examples/"
  for run in 1 2; do
    CARGO_PROFILE_DEV_DEBUG=0 cargo run --manifest-path "$work/Cargo.toml" \
      --frozen --locked --no-default-features --example "$example" > "$work/$example-$run.json"
  done
  cmp "$work/$example-1.json" "$work/$example-2.json"
  fixture="fixtures/golden/phase-2/$example.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$example-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
```

[融合断言](../../packages/service-memory/tests/fusion.test.ts)从原始向量重新计算候选，核对分数后再参与排名。[公开入口](../../packages/service-memory/tests/embedding-layer.test.ts)从写入到胶囊使用相同模型输入。38 组输入包括 16 组原语、8 组回调、10 组查询和 4 组固定列表。后两类各跑 4 种模式，共 80 次对照。

## Phase 2 关联扩散和因果追溯

沿用上方固定提交的 `work`。`walk` 直接运行 `graph_walk` 和 `causal_walk`，保留原始种子及两阶段的追加顺序。`expansion` 用真实四路收集器、`fusion_lists`、`rrf_fuse` 和两次遍历，再调用 `apply_recency_scoring`。记录来源使用 `agent-interactive`、`recorded`，信任值为 1，时效加成为 0，单独验证强度乘数和排序。未把该数据当作时效样本。

```bash
mkdir -p "$work/examples/signals"
cp scripts/fixtures/signals/mod.rs "$work/examples/signals/"
for example in walk expansion; do
  cp "scripts/fixtures/$example.rs" "$work/examples/"
  for run in 1 2; do
    CARGO_PROFILE_DEV_DEBUG=0 cargo run --manifest-path "$work/Cargo.toml" \
      --frozen --locked --no-default-features --example "$example" > "$work/$run.json"
  done
  cmp "$work/1.json" "$work/2.json"
  fixture="fixtures/golden/phase-2/$example.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
```

## Phase 2 信任时效与重复来源

沿用上方固定提交的 `work`。`trust` 使用固定 Unix 秒和 Chrono，已解析的 `trustScore` 以可回读的 `f32` 文本传给 Rust。`guard` 调用 `effective_source_type` 与 `discount_repeated_untrusted`。`trust-pipeline` 在同一份 35 条记录的索引上运行 `recall_pipeline_with_trace` 和 `recall_pipeline`。前者仅导出候选，后者给出实际最终 ID、次序和分数。完整查询只用缺省、久远及远期时间，避免实时时钟改变预期。整小时边界单独用固定时钟核验。

```bash
mkdir -p "$work/examples/signals"
cp scripts/fixtures/signals/mod.rs "$work/examples/signals/"
for example in trust guard trust-pipeline; do
  cp "scripts/fixtures/$example.rs" "$work/examples/"
  for run in 1 2; do
    CARGO_PROFILE_DEV_DEBUG=0 cargo run --manifest-path "$work/Cargo.toml" \
      --frozen --locked --no-default-features --example "$example" \
      > "$work/$run.json" 2> "$work/$run.log" || { cat "$work/$run.log"; exit 1; }
    if grep -F 'failed to close on drop' "$work/$run.log"; then exit 1; fi
  done
  cmp "$work/1.json" "$work/2.json"
  fixture="fixtures/golden/phase-2/$example.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
```

## Phase 2 历史查询与激活

沿用上方固定提交的 `work`。`temporal` 在每组的临时库中调用 `Aura::store_temporal`、`recall_as_of`、`recall_at` 与 `get`。以稳定别名表示随机 ID 和精确写入时点，以字符串表示非有限时间。关闭扩散与时效加成，保留实际信任乘数。`hits` 中的激活次数来自当次返回的记录，`activationCounts` 来自操作后的库内状态。

`activation` 直接调用 `activate_and_strengthen`，不传会话。每轮对比上次的记录副本，保留激活补丁的强度、次数、速度和边权。远期和远古的上次激活时间使速率上限及未封顶速率在墙钟变化时保持稳定。生成器检查实际激活时间落在调用前后两个时刻之间，TS 侧另外注入确定时钟。激活样本使用上游发布配置。`u32::MAX + 1` 在此配置下回到零，默认调试构建会因溢出检查而中止。

```bash
for example in temporal activation; do
  options=()
  if [[ $example == activation ]]; then options+=(--release); fi
  cp "scripts/fixtures/$example.rs" "$work/examples/"
  for run in 1 2; do
    CARGO_PROFILE_DEV_DEBUG=0 cargo run "${options[@]}" --manifest-path "$work/Cargo.toml" \
      --frozen --locked --no-default-features --example "$example" \
      > "$work/$run.json" 2> "$work/$run.log" || { cat "$work/$run.log"; exit 1; }
    if grep -F 'failed to close on drop' "$work/$run.log"; then exit 1; fi
  done
  cmp "$work/1.json" "$work/2.json"
  fixture="fixtures/golden/phase-2/$example.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
```

### 记录时钟与等号边界

[固定时钟](clocks/mod.rs)只在独立归档中替换三个文件对 `SystemTime` 的导入。它返回标准库的时间点。换算秒、写入、两类历史读、结构化查询与激活均执行原函数。[样本](temporal-clock.rs)使用 7 个毫秒时点，其中 3 个还各测起点含等号和终点排除等号。每组依次使用精确秒的前一浮点数、精确秒、直接除法的结果及后一浮点数。`written` 与 `read` 是十进制毫秒字符串。以实时内存读数生成期望值。另在两个反例上独立断言 `serde_json` 及 `CognitiveStore` 写入重开产生的差异。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
clock=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$clock"
cp scripts/fixtures/clocks/mod.rs "$clock/src/clocks.rs"
printf '\npub mod clocks;\n' >> "$clock/src/lib.rs"
for file in record consequence recall; do
  path="$clock/src/$file.rs"
  sed 's/^use std::time::{SystemTime, UNIX_EPOCH};$/use crate::clocks::SystemTime; use std::time::UNIX_EPOCH;/' "$path" > "$path.new"
  grep -q '^use crate::clocks::SystemTime;' "$path.new"
  mv "$path.new" "$path"
done
cp scripts/fixtures/temporal-clock.rs "$clock/examples/"
for run in 1 2; do
  CARGO_PROFILE_DEV_DEBUG=0 cargo run --manifest-path "$clock/Cargo.toml" \
    --frozen --locked --no-default-features --example temporal-clock \
    > "$clock/$run.json" 2> "$clock/$run.log" || { cat "$clock/$run.log"; exit 1; }
  if grep -F 'failed to close on drop' "$clock/$run.log"; then exit 1; fi
done
cmp "$clock/1.json" "$clock/2.json"
fixture=fixtures/golden/phase-2/temporal-clock.json
pnpm exec vp fmt --stdin-filepath="$fixture" < "$clock/1.json" > "$clock/formatted.json"
cmp "$clock/formatted.json" "$fixture"
```

## Phase 2 域名信誉与证据重排

沿用开头的固定提交和 `work`。[域名与来源](credibility.rs)直接调用上游的 `SourceCredibility`、`ProvenanceKind` 和 `effective_credibility`。将覆盖表按键排序，评分、记录标签与分行规则均由 Rust 产生。

[原页与调整页](credibility-page.rs)在每组临时库中调用 `store` 或 `capture_consequence`，读回实际正文、标签和来源。再以相同参数依次调用 `recall_structured` 和 `recall_provenance_ranked`。无会话，第二次调用复用原始页面。生成端逐个核实两页的 ID 集与基准分，只用固定别名替换随机 ID。公开请求均传 K，`candidateLimit` 记录结构化管线的内部候选数。关闭扩散、时效加成和向量，设置最低强度 0。

```bash
for example in credibility credibility-page; do
  cp "scripts/fixtures/$example.rs" "$work/examples/"
  for run in 1 2; do
    CARGO_PROFILE_DEV_DEBUG=0 cargo run --manifest-path "$work/Cargo.toml" \
      --frozen --locked --no-default-features --example "$example" \
      > "$work/$run.json" 2> "$work/$run.log" || { cat "$work/$run.log"; exit 1; }
    if grep -F 'failed to close on drop' "$work/$run.log"; then exit 1; fi
  done
  cmp "$work/1.json" "$work/2.json"
  fixture="fixtures/golden/phase-2/$example.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
```

## Phase 2 写入渠道与来源信任

沿用页首固定提交的 `work`。[写入原语](stamp.rs)直接调用 `get_provenance`、`infer_volatility`、`source_type_for_channel` 与 `stamp_provenance`。对 7 组集合排序，墙钟值在调用前后核验并用 `@write` 表示。附加的 18 组时点把 `i64` 毫秒保存为十进制字符串，仅在确认可安全转换后使用。上游对照使用与上游相同的 chrono 解析、比较及默认 RFC 3339 输出。

[原始数字](trust-decimal.rs)比较 Rust 的 `parse::<f32>()`、`compute_effective_trust` 与写入时的两位小数。负零和非有限值以文本保存。[真实提交](stamp-page.rs)每组在临时库调用 `store_with_channel`，经 `get` 回读后调用 `recall_provenance_ranked`。固定 Working、同域、无向量、无扩散，时效加成和最低强度均为 0。随机 ID 替换为别名，写入时间独立检查。

```bash
for example in stamp trust-decimal stamp-page; do
  cp "scripts/fixtures/$example.rs" "$work/examples/"
  for run in 1 2; do
    CARGO_PROFILE_DEV_DEBUG=0 cargo run --manifest-path "$work/Cargo.toml" \
      --frozen --locked --no-default-features --example "$example" \
      > "$work/$run.json" 2> "$work/$run.log" || { cat "$work/$run.log"; exit 1; }
    if grep -F 'failed to close on drop' "$work/$run.log"; then exit 1; fi
  done
  cmp "$work/1.json" "$work/2.json"
  fixture="fixtures/golden/phase-2/$example.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
```

## Phase 2 结构关系与图召回

沿用页首固定提交的 `work`。[文本和类型](relation.rs)直接调用 `relation.rs` 四个公开函数。[关系投影](relation-graph.rs)在同一临时库写入五个命名空间，通过 `get`、`get_structural_relations`、`get_family_graph` 和 `get_person_digest` 读回两端连接和检查结果。只比较结构边，验证权重对称与命名空间隔离。无序集合以别名稳定排序，家庭成员保留上游次序。

[召回](relation-recall.rs)另建真实库，在最低强度和时效加成均为 0、无向量时调用 `recall_as_of`。五份正文具有互异的并列排序键，不依赖随机 ID。[检查结构](relation-shapes.rs)直接序列化合成 Rust 结构体，并保留原始字段和投影后的字段。`usize` 样本经 `u32` 检查，字段名转为 camelCase，动态键不变，缺省日期省略。仅检查序列化，独立于行为样本。

```bash
for example in relation relation-graph relation-recall relation-shapes; do
  cp "scripts/fixtures/$example.rs" "$work/examples/"
  for run in 1 2; do
    CARGO_PROFILE_DEV_DEBUG=0 cargo run --manifest-path "$work/Cargo.toml" \
      --frozen --locked --no-default-features --example "$example" \
      > "$work/$run.json" 2> "$work/$run.log" || { cat "$work/$run.log"; exit 1; }
    if grep -F 'failed to close on drop' "$work/$run.log"; then exit 1; fi
  done
  cmp "$work/1.json" "$work/2.json"
  fixture="fixtures/golden/phase-2/$example.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
```

## Phase 2 会话共激活

沿用页首固定提交与 `work`。[跟踪器](session.rs)直接调用 `SessionTracker`，以原始 `f32` 位模式比较全部边。[公开流程](session-page.rs)在各自的临时库里调用 `store`、`recall_at`、`recall_as_of`、`recall_provenance_ranked`、`end_session` 和 `get`，只用别名替换随机 ID。[计数转换](sessions/mod.rs)把上游 `usize` 逐个检查到 `u32`。非对称边在两个输入次序下都要求观察到两种实际结果，每组最多尝试 256 次。按第一次激活的方向选择对应样本，两种方向都参与测试。

[时钟边界](session-clock.rs)把 `graph.rs` 中原始导入、跟踪器和 `now_secs` 逐行截取到临时目录。只在这个样本内提供固定的 `SystemTime::now()`，返回标准库 `UNIX_EPOCH + Duration::from_millis`。秒换算、减法、阈值和清理均运行上游代码。9 个起点分别测试 1799999、1800000 与 1800001 毫秒。相距精确 1800000 毫秒时，两个样本的浮点秒差超过 1800。起点以十进制字符串写入。

[超时清理](session-expiry.rs)使用上游内部的真实系统时间。两个互相独立的进程各等待 1801 秒，约需半小时。清理前用空页刷新一个会话，另建一个新会话。检查旧会话强化与移除，保留已刷新和新建会话。常规 CI 直接重放 JSON。额外用 Effect 时钟回放上述边界，检查清理后的会话统计。

```bash
mkdir -p "$work/examples/sessions"
cp scripts/fixtures/sessions/mod.rs "$work/examples/sessions/"
sed -n '6,7p;11,159p;407,412p' "$work/src/graph.rs" > "$work/examples/sessions/tracker.rs"
for example in session session-page session-clock session-expiry; do
  cp "scripts/fixtures/$example.rs" "$work/examples/"
  CARGO_PROFILE_DEV_DEBUG=0 cargo build --manifest-path "$work/Cargo.toml" \
    --frozen --locked --no-default-features --example "$example"
  exe="${CARGO_TARGET_DIR:-$work/target}/debug/examples/$example"
  "$exe" > "$work/1.json" 2> "$work/1.log" & first=$!
  "$exe" > "$work/2.json" 2> "$work/2.log" & second=$!
  wait "$first"
  wait "$second"
  if grep -F 'failed to close on drop' "$work/1.log" "$work/2.log"; then exit 1; fi
  cmp "$work/1.json" "$work/2.json"
  fixture="fixtures/golden/phase-2/$example.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
```

## Phase 2 共享标签自动关联

沿用本页开头的固定提交和 `work`。[原语](associative.rs)直接调用 `graph::auto_connect`，记录新旧两端的类型、`f32` 位模式及返回计数。补足记录总数的无标签行只影响分母。对于竞争最后一个槽位的两个候选，两种输入顺序均要求在 256 次以内实测到两种结果，按首个输入候选选取相应结果。[公开写入](associative-page.rs)通过真实的 `Aura::store`、`get` 和 `recall_as_of` 读取最终图与查询页。短正文避免触发长文本去重。用命名空间及别名替换随机记录 ID，无相等分数。直接页禁用扩散，扩散页使用实际写入生成的图。

```bash
for example in associative associative-page; do
  cp "scripts/fixtures/$example.rs" "$work/examples/"
  for run in 1 2; do
    CARGO_PROFILE_DEV_DEBUG=0 cargo run --manifest-path "$work/Cargo.toml" \
      --frozen --locked --no-default-features --example "$example" \
      > "$work/$run.json" 2> "$work/$run.log" || { cat "$work/$run.log"; exit 1; }
    if grep -F 'failed to close on drop' "$work/$run.log"; then exit 1; fi
  done
  cmp "$work/1.json" "$work/2.json"
  fixture="fixtures/golden/phase-2/$example.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
```

## Phase 2 MinHash 全量配对

沿用本页开头的 `work` 和固定提交。[导出器](ngram-pairs.rs)使用真实 `NGramIndex::new(None, ring)`，重放增删与成员检查，记录 `query`、`jaccard` 和 `find_similar_pairs`。只对无序配对的端点及行按 UTF-8 排序，保留每条真实分数，查询不重排。两个多邻居样本分别在至多 256 个新建的 Rust 词环中要求实际观察到两种展开次序，再将与该输入次序相同的实例传给索引。展开文本与最终结果一并断言。

```bash
cp scripts/fixtures/ngram-pairs.rs "$work/examples/"
for run in 1 2; do
  CARGO_PROFILE_DEV_DEBUG=0 cargo run --manifest-path "$work/Cargo.toml" \
    --frozen --locked --no-default-features --example ngram-pairs \
    > "$work/$run.json"
done
cmp "$work/1.json" "$work/2.json"
fixture=fixtures/golden/phase-2/ngram-pairs.json
pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/1.json" > "$work/formatted.json"
cmp "$work/formatted.json" "$fixture"
```

## Phase 2 图生命周期

沿用本页开头的固定提交与 `work`。[graph-mutations.rs](graph-mutations.rs)为每个样本新建临时 `CognitiveStore`，写入初始记录，直接调用 `graph::remove_record` 或 `graph::merge_records`。记录操作前后完整相关字段、真实标签桶、别名和 MinHash 成员。关闭写句柄构造实际错误。截取追加的日志帧，检查长度与校验值，核对删除 ID、更新记录及重开结果。记录使用 12 字节 ASCII ID，避免上游单独删除帧截断。日志只在 Rust 取证时使用。

12 组中有两组在 49 条边时传入一个新目标和一个已有目标，要求 256 个实例内同时观察到两种 Rust 遍历顺序。`transferOrder` 来自实际输入映射，输出没有改写。无序集合按键统一展示，标签列表保留原顺序。

```bash
cp scripts/fixtures/graph-mutations.rs "$work/examples/"
for run in 1 2; do
  CARGO_PROFILE_DEV_DEBUG=0 cargo run --manifest-path "$work/Cargo.toml" \
    --frozen --locked --no-default-features --example graph-mutations \
    > "$work/$run.json"
done
cmp "$work/1.json" "$work/2.json"
fixture=fixtures/golden/phase-2/graph-mutations.json
pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/1.json" > "$work/formatted.json"
cmp "$work/formatted.json" "$fixture"
```

## Phase 3 级别与记录动力学

[级别](levels.rs)直接使用 `Level::from_value` 及其公开方法，另核验默认值和显示名。[记录](dynamics.rs)读取 `Record::importance`、存活、路由类别及晋升方法。两条强度序列分别从原记录的副本开始，按顺序调用 `apply_decay` 或 `apply_route_state_decay`。记录 ID 和时钟不参与比较。用相邻 `f32` 值区分强度 0.05、0.7、0.9 与波动率 0.20 的等号。生成器另核验无条件 `Record::promote` 的返回值和新等级。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
for example in levels dynamics; do
  cp "scripts/fixtures/$example.rs" "$work/examples/"
  for run in 1 2; do
    CARGO_PROFILE_DEV_DEBUG=0 cargo run --manifest-path "$work/Cargo.toml" \
      --frozen --locked --no-default-features --example "$example" > "$work/$run.json"
  done
  cmp "$work/1.json" "$work/2.json"
  fixture="fixtures/golden/phase-3/$example.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
```

## Phase 3 单域维护衰减

[生成器](maintenance-decay.rs)在独立归档里直接包含固定提交的衰减段。它用原生 `guards::is_archive_protected` 产生宿主输入，以 ID 排序消除散列表枚举差异。每步比较计数、删除名单和保留图，下一步沿用上一步的状态。以配置开关和相邻 `f32` 输入覆盖归档、保护与边清理顺序。[Phase 3 审查](../../docs/references/phase-3-review.md)增加 `refuted-through-toggles`，未固定的证伪记录在启用、暂停及再次启用后仍保留。当前 12 组共 22 步，累计处理 45 条，归档 16 条。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
cp scripts/fixtures/maintenance-decay.rs "$work/examples/"
mkdir -p "$work/examples/decay"
{ echo '{'; sed -n '98,144p' "$work/src/maintenance_service.rs"; echo 'decay }'; } > "$work/examples/decay/body.rs"
run_decay() {
  CARGO_PROFILE_DEV_DEBUG=0 cargo run --manifest-path "$work/Cargo.toml" \
    --frozen --locked --no-default-features --example maintenance-decay
}
run_decay > "$work/1.json"
run_decay > "$work/2.json"
cmp "$work/1.json" "$work/2.json"
fixture=fixtures/golden/phase-3/maintenance-decay.json
pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/1.json" > "$work/formatted.json"
cmp "$work/formatted.json" "$fixture"
```

交叉验证沿用上面的临时目录。仅在该归档加入[可见性桥接](decay/replay.rs)，调原始 `run_initial_phases`。每步使用新的 `CognitiveStore` 并读回，周期为 1，不触发级别修正，关闭反思和洞察。`epistemic` 的诊断输出只用于识别投影之外的变化。

```bash
cat scripts/fixtures/decay/replay.rs >> "$work/src/lib.rs"
cat > "$work/examples/decay/body.rs" <<'RS'
{
    let dir = tempfile::tempdir().unwrap();
    let store = aura::cognitive_store::CognitiveStore::new(dir.path()).unwrap();
    store.append_atomic_upserts(&records.values().cloned().collect::<Vec<_>>()).unwrap();
    let report = aura::run_fixture_initial(records, config, taxonomy, &store);
    assert_eq!(snapshot(&store.load_all().unwrap(), taxonomy), snapshot(records, taxonomy));
    report
}
RS
run_decay > "$work/full.json"
cmp "$work/1.json" "$work/full.json"
```

## Phase 3 反馈与激活

[反馈生成器](feedback.rs)先调用 `store_temporal` 和 `update`，再交错调用 `feedback`、`feedback_stats`、`recall_at` 和 `recall_as_of`。输入为毫秒数，临时归档的[测试时钟](clocks/mod.rs)改用微秒以支持 62.5 和 187.5 毫秒。除时钟来源外使用固定提交原始代码。`last` 来自 `feedback_last` 元数据。每步读取真实强度、速度、次数、时间和反馈统计，查询步另比较完整分数列表。固定单域单条记录、关闭图扩展和额外时效加分。跨域隔离和双记录共召回另由 TS 边界测试覆盖。

时钟注入会改变同名 crate 的根模块。并发回放其他归档时，共用构建目录可能复用无 `clocks` 的库，引发 `E0432`。此处为两次运行共用一个独立目标目录。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
sed 's/Duration::from_millis/Duration::from_micros/' scripts/fixtures/clocks/mod.rs > "$work/src/clocks.rs"
printf '\npub mod clocks;\n' >> "$work/src/lib.rs"
for file in record consequence recall; do
  path="$work/src/$file.rs"
  sed 's/^use std::time::{SystemTime, UNIX_EPOCH};$/use crate::clocks::SystemTime; use std::time::UNIX_EPOCH;/' "$path" > "$path.new"
  grep -q '^use crate::clocks::SystemTime;' "$path.new"
  mv "$path.new" "$path"
done
path="$work/src/aura.rs"
sed '11100s/std::time::SystemTime::now()/crate::clocks::SystemTime::now()/' "$path" > "$path.new"
sed -n '11100p' "$path.new" | grep -F 'crate::clocks::SystemTime::now()'
mv "$path.new" "$path"
cp scripts/fixtures/feedback.rs "$work/examples/"
for run in 1 2; do
  CARGO_TARGET_DIR="$work/target" CARGO_PROFILE_DEV_DEBUG=0 cargo run --manifest-path "$work/Cargo.toml" \
    --frozen --locked --no-default-features --example feedback \
    > "$work/$run.json" 2> "$work/$run.log" || { cat "$work/$run.log"; exit 1; }
  if grep -F 'failed to close on drop' "$work/$run.log"; then exit 1; fi
done
cmp "$work/1.json" "$work/2.json"
fixture=fixtures/golden/phase-3/feedback.json
pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/1.json" > "$work/formatted.json"
cmp "$work/formatted.json" "$fixture"
```

## Phase 3 受控去重合并

[生成器](consolidation.rs)使用固定提交的原始 `consolidation::consolidate`、`NGramIndex` 与 `CognitiveStore`。每例至多三条有效签名。先按 `find_similar_pairs(0.0)` 第一行的左端和前 `n−1` 对右端还原真实签名遍历次序。最多新建 256 个实例，命中事先指定的顺序就直接在该实例上执行原始合并，否则报错。没有有效对时无需筛选。正反平票用例给出不同幸存者，不能把候选展示排序作为合并输入。

46 组中后 16 组补充金额、角色、有效期、固定指令、来源、关系和正向对照。按 `compat` 逐帧核验，产品默认另用[事实不变量](../../packages/service-memory/tests/fact-preservation.test.ts)判定。

每次提交核验 CRC、解析删除与更新项，并截取相应长度的真实日志，在临时目录重开。Golden 保留每一帧的更新 ID、删除 ID 与重放记录，以及最终的记录、标签倒排、别名和签名成员。记录、边和集合仅在比较无序输出时排序，保留候选输入、删除序列、提交和标签的原始顺序。另用关闭的存储验证失败路径。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
cp scripts/fixtures/consolidation.rs "$work/examples/"
for threads in 1 4; do
  RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
    --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
    --example consolidation > "$work/$threads.json"
done
cmp "$work/1.json" "$work/4.json"
fixture=fixtures/golden/phase-3/consolidation.json
pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/1.json" > "$work/formatted.json"
cmp "$work/formatted.json" "$fixture"
```

## Phase 3 上游问题观察

[生成器](upstream-issues.rs)仅用上游公开接口和临时库。51 个确定性观察分别记录四级显式取消固定后两次重开、两个有效期边界、两种其他域标签分布、两种事实在启用或禁用合并时的维护结果，5 次显式规则与身份块观察，[11 次经验观察](#phase-3-经验置信度与重合度)、[5 次信念观察](#phase-3-信念假设)、[6 次裁决观察](#phase-3-信念裁决)、[6 次矛盾簇观察](#phase-3-信念检查)及 [9 次外部结果观察](#phase-3-信念事实判定)。`expected` 是原版的观察值。见[问题台账](../../docs/references/upstream-issues.md)和[产品侧重开测试](../../packages/infra-storage-node/tests/fact-preservation.test.ts)。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
cp scripts/fixtures/upstream-issues.rs "$work/examples/"
for threads in 1 4; do
  RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
    --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
    --example upstream-issues > "$work/$threads.json"
done
cmp "$work/1.json" "$work/4.json"
fixture=fixtures/golden/phase-3/upstream-issues.json
pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/1.json" > "$work/formatted.json"
cmp "$work/formatted.json" "$fixture"
```

若要观察随机次序，在同一 shell 继续运行以下命令。每次执行独立进程并记录实际幸存者和两次时点查询。只比较各次保留的事实，比例不作为验收条件。

```bash
for i in $(seq 1 64); do
  CARGO_PROFILE_DEV_DEBUG=0 cargo run -q --manifest-path "$work/Cargo.toml" \
    --frozen --locked --no-default-features --example upstream-issues -- --observe
done > "$work/observations.jsonl"
```

## Phase 3 稳定性阈值与保留策略

[阈值生成器](gates.rs)逐一读取上游的 22 个常量，把 `f32` 扩为 `f64` 后再输出。[策略生成器](retention.rs)直接调用 `RetentionPolicy::default` 与 `is_active`。输入采用十进制文本，能无损携带 64 位计数、半个最小正 `f32` 两侧的 `f64`，以及 JSON 数值无法表达的非有限值。下列命令需要 64 位 Rust 宿主和已缓存的锁定依赖。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
for example in gates retention; do
  cp "scripts/fixtures/$example.rs" "$work/examples/"
  for run in 1 2; do
    CARGO_PROFILE_DEV_DEBUG=0 cargo run --manifest-path "$work/Cargo.toml" \
      --frozen --locked --no-default-features --example "$example" > "$work/$run.json"
  done
  cmp "$work/1.json" "$work/2.json"
  fixture="fixtures/golden/phase-3/$example.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
```

## Phase 3 显著性

[生成器](salience.rs)用 `#[path]` 装入固定的原版私有模块。82 个 `cases` 的无上下文公式、旧分、安全词及原版独立共鸣分别比较。每例的空白词最多两种或各词等频，避免随机遍历改变浮点加法。5 个 `observations` 只保留旧行为。UP-008 对原公式调用 256 次，按熵位模式去重，缺少任一结果即停止。

[字符生成器](salience-unicode.rs)按锁定的 `regex 1.12.4` 与 `regex-syntax 0.8.11` 扫描 Unicode 标量，输出词字符、十进制数字和实际模式所需的简单大小写等价类。与词法索引的 Unicode 18 表独立。Rust 仅用于再生成，日常测试从仓库读取固定样本。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
cp scripts/fixtures/{salience,salience-unicode}.rs "$work/examples/"
for n in 1 4; do
  for name in salience salience-unicode; do
    RAYON_NUM_THREADS=$n CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$n"
  done
done
cmp "$work/salience-1" "$work/salience-4"
cmp "$work/salience-unicode-1" "$work/salience-unicode-4"
cmp "$work/salience-unicode-1" packages/service-memory/src/generated/salience-unicode.ts
fixture=fixtures/golden/phase-3/salience.json
pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/salience-1" > "$work/formatted.json"
cmp "$work/formatted.json" "$fixture"
```

### 融合乘加的宿主差异

`fma-reciprocal-86` 在参考 Linux x86-64、glibc 2.41 的 FMA 路径上取 `0x3f1991bd`。要核对另一条路径，在上方显著性双跑的 `work` 仍指向原版归档时执行下列命令。两次必须使用相同二进制和不同进程。第二次仅用于归因，不能用它覆盖 Golden。此开关只针对支持相应硬件能力的 GNU libc 环境。

```bash
for features in '' 'glibc.cpu.hwcaps=-FMA,-AVX2'; do
  GLIBC_TUNABLES="$features" CARGO_PROFILE_DEV_DEBUG=0 cargo run \
    --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
    --example salience > "$work/variant.json"
  node -e 'const data = require(process.argv[1]); const v = data.cases.find(c => c.name === "fma-reciprocal-86").expected.standaloneResonance; console.log(v, new Uint32Array(new Float32Array([v]).buffer)[0].toString(16))' "$work/variant.json"
done
```

### 熵的累加次序

可选地只在临时副本打印每次熵累加的频数，观察顺序与输出位模式。此探针不生成 Golden。不比较出现次数。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
sed '/for count in freq.values() {/a\            print!("{} ", count);' "$work/src/salience.rs" > "$work/examples/observed.rs"
cat >> "$work/examples/observed.rs" <<'RS'
fn main() {
    let scorer = SalienceScorer::new();
    for _ in 0..128 {
        println!("{:08x}", scorer.compute_entropy("a b c d d").to_bits());
    }
}
RS
CARGO_PROFILE_DEV_DEBUG=0 cargo run --manifest-path "$work/Cargo.toml" \
  --frozen --locked --no-default-features --example observed | sort | uniq -c
```

[数值生成器](salience-float.rs)与 [Node 核对脚本](salience-float.mjs)用管道检查参考 `f32::log2` 和 `f32::powf`。最后的 `log` 模式会流式传输约 8 GiB，不保存大文件，未纳入日常 `verify`。Linux x86-64、glibc 2.41、Rust 1.100.1 下穷举 2,139,095,039 个正有限单精度对数输入，另对阈值邻域、次正规与固定种子样本检查 23,553,770 对幂输入。遇到任何差异或不完整输出均失败。

```bash
set -euo pipefail
work=$(mktemp -d)
rustc --edition 2021 -O scripts/fixtures/salience-float.rs -o "$work/float-check"
for mode in fusion thresholds subnormals random log; do
  "$work/float-check" "$mode" | node scripts/fixtures/salience-float.mjs "$mode"
done
```

## Phase 3 陈述分类

[生成器](certainty.rs) 从固定源码的六个数组读取输入词组和代词，实际结果全部调用 Rust 公开函数。242 条分类含 32 种来源组合，另有 16 条名称解析。`identityFact` 对照 TS 的 `identityPhrase`。上游自动晋升的 5 条诊断见[上游问题观察](#phase-3-上游问题观察)，不计入 258 条分类对照。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
cp scripts/fixtures/certainty.rs "$work/examples/"
for threads in 1 4; do
  RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
    --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
    --example certainty > "$work/$threads.json"
done
cmp "$work/1.json" "$work/4.json"
fixture=fixtures/golden/phase-3/certainty.json
pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/1.json" > "$work/formatted.json"
cmp "$work/formatted.json" "$fixture"
pnpm exec vp test run certainty
```

## Phase 3 经验置信度与重合度

[数值样本](experience.rs)直接调用 Rust 的来源、置信、等级、矛盾和 SDR 函数，比较 19 组输出及 10 个常量。8 条区间标签按 `aura.rs:L12447`、`L12464` 和 `L12929` 比较派生，只检查阈值边界。原始 `f32` 转 `f64` 再写 JSON。

[诊断](upstream-issues.rs)与上述输出独立。先在 `lab` 写入同一果园的两条说明，禁用合并，完成一次维护。`Limited` 模式调用 `capture_experience_in_namespace` 七次，比较原始事件及其是否命中原信念，未入队。`cachedPair` 和 `normalizedPair` 是按同一对文本分别复算的数值，不是捕获器内部跟踪日志。另用四个新库对 `default` 和 `lab` 分别设置冻结对照，无会话地入队、维护、关闭并重开。见 [UP-012 至 UP-015](../../docs/references/upstream-issues.md#up-012)。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
for name in experience upstream-issues; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-3/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
for i in $(seq 1 64); do
  RAYON_NUM_THREADS=$((1+i%4)) CARGO_PROFILE_DEV_DEBUG=0 cargo run -q \
    --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
    --example upstream-issues > "$work/repeat.json"
  cmp "$work/repeat.json" "$work/upstream-issues-1.json"
done
pnpm exec vp test run experience
```

## Phase 3 信念假设

[生成器](hypothesis.rs)从固定提交逐行提取 `Hypothesis`、实现和常量，仅在外围注入时钟。输入记录按 Rust 字符串顺序排序。26 组、87 条记录。再用完整 crate 校验 ID 和分数，对仍有时效的记录先把系统时钟路径的 `recency` 换成注入时钟得到的值，再调用 `refresh_score`。单精度字段以等值双精度数写入 JSON。以下命令从仓库根执行，需先备好固定 Rust 依赖缓存。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
mkdir -p "$work/examples/fixed"
sed -n '40,44p;209,329p' "$work/src/belief.rs" > "$work/examples/fixed/hypothesis.rs"
for name in hypothesis upstream-issues; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-3/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
for i in $(seq 1 64); do
  CARGO_PROFILE_DEV_DEBUG=0 cargo run -q --manifest-path "$work/Cargo.toml" \
    --frozen --locked --no-default-features --example upstream-issues -- --observe-belief
done | sort | uniq -c
pnpm exec vp test run hypothesis upstream-issues
```

[5 个上游诊断](upstream-issues.rs)保留两个异常有效期、两种单精度累加顺序和一次 NUL 编码歧义。额外的 `--observe-belief` 实验先从 `BeliefEngine::update` 取实际原型顺序，再固定 `recency=1` 重算分数，仅观察顺序差异。出现次数随机，不作为固定期望。见 [UP-016 至 UP-018](../../docs/references/upstream-issues.md#up-016)。

[数值扫描](hypothesis-float.rs)对已知舍入中点及其邻点、指数区间边界和固定种子样本做逐位比较。`log` 穷举 `[1, 2^56]` 内表示整数的每个 `f32`。单次质量增量最多为 `2^32`，累加至 `2^56` 时下一格宽 `2^33`，向偶数舍入使增量不再生效。`1 + mass` 同样不会越界。约 1.06 GiB 的对数结果经管道传输，仅供复查。

```bash
set -euo pipefail
work=$(mktemp -d)
rustc --edition 2021 -O scripts/fixtures/hypothesis-float.rs -o "$work/probe"
for mode in midpoint exp log; do
  "$work/probe" "$mode" | node scripts/fixtures/hypothesis-float.mjs "$mode"
done
```

## Phase 3 信念裁决

[生成器](resolution.rs)逐行提取私有二染色分组、固定时钟假设及强制未决条件。对完整 crate 的 `Hypothesis` 对齐时效并重算，调用公开 `Belief::resolve`。按 UTF-8 顺序分区，32 组包含 76 条证据、65 个假设。输入为调用方已划定的组，单条和空组直接测试裁决函数。未经过完整维护链的候选过滤和自动选组。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
mkdir -p "$work/examples/fixed"
sed -n '40,44p;209,329p' "$work/src/belief.rs" > "$work/examples/fixed/hypothesis.rs"
{
  sed -n '29,36p' "$work/src/belief.rs"
  echo 'struct Partition; impl Partition {'
  sed -n '1641,1817p' "$work/src/belief.rs"
  echo '}'
  echo 'fn resolve(belief: &mut Belief, hyps: Vec<&LiveHypothesis>, partition: &ContradictionPartition) -> Option<String> {'
  sed -n '1578,1583p' "$work/src/belief.rs"
  echo 'prev_winner }'
} > "$work/examples/fixed/partition.rs"
for name in resolution hypothesis upstream-issues; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-3/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
pnpm exec vp test run hypothesis resolution upstream-issues
pnpm run build:packages
CARGO_PROFILE_DEV_DEBUG=0 cargo run --manifest-path "$work/Cargo.toml" \
  --frozen --locked --no-default-features --example resolution -- --scan |
  node scripts/fixtures/resolution-scan.mjs
```

最后的[流式扫描](resolution-scan.mjs)单独复查 0 到 5 个标号顶点的无向简单图。每个顶点有两种语义标记，每对不同顶点有连边或无边两种选择。第 `n` 层有 `2^(n(n+1)/2)` 种，按层分别比较 1、2、8、64、1024、32768 个 Rust 结果，合计 33,867。只穷举该范围内的图和语义标志，证据分值由顶点下标决定，历史为空。日常 `verify` 仅保留固定样本和独立业务检查。

[原始观察](upstream-issues.rs)通过公开的 `BeliefEngine::update` 比较五种关系名称，再对同一信念调用三次 `resolve` 观察空组残留。见 [UP-019 和 UP-020](../../docs/references/upstream-issues.md#up-019)。

## Phase 3 信念检查

[原函数样本](inspection.rs)仅将外层信念表改为 `BTreeMap`，固定遍历的起始 ID 顺序。两个方法逐行取自固定源码，返回值按原顺序写入。31 组标准输入全部断言 ID 与键一一对应。对其中 25 个不超过两个信念的样本，另调用完整 `EpistemicRuntime`，对多成员簇允许键数组按集合核对，其余逐字段比较。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
mkdir -p "$work/examples/fixed"
{
  echo 'impl Ordered {'
  sed -n '240,469p' "$work/src/epistemic_runtime.rs"
  echo '}'
} > "$work/examples/fixed/inspection.rs"
for name in inspection upstream-issues; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-3/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
pnpm exec vp test run inspection upstream-issues
pnpm run build:packages
CARGO_PROFILE_DEV_DEBUG=0 cargo run --manifest-path "$work/Cargo.toml" \
  --frozen --locked --no-default-features --example inspection -- --scan |
  node scripts/fixtures/inspection-scan.mjs
for i in $(seq 1 64); do
  CARGO_PROFILE_DEV_DEBUG=0 cargo run -q --manifest-path "$work/Cargo.toml" \
    --frozen --locked --no-default-features --example upstream-issues -- --observe-clusters
done | sort | uniq -c
```

[扩展扫描](inspection-scan.mjs)分别用共享标签、共享记录、混合关联和含健康信念筛选的混合关联构造输入，每种枚举五节点间 1,024 种连边。保留 Rust 的原始键数组，核对键集合，再以原始输入验证 TS 结果按 ID 对应。其余字段严格相等。4,096 组输入观察到 3,144 个原始键数组错位，单独诊断，不计入固定零偏差样本。

[公开 API 实验](upstream-issues.rs)还原总量截断与手工域名反例。`--observe-clusters` 在三个信念中加入相同标签，按排序后的 ID 找出实际键的下标。一次 64 进程复测中，排列 `012/021/102/120/201/210` 依次出现 11、10、14、11、7、11 次。只有 `012` 可以直接配对，出现次数随机。见 [UP-021 至 UP-023](../../docs/references/upstream-issues.md#up-021)。

## Phase 3 信念事实判定

[verdict.rs](verdict.rs) 从上游 `Belief::new` 出发，通过公开方法到达三个初始状态，调用 `ConsequencePolarity::from_consequence`、确认、证伪、撤销及 `should_abstain`。36 组覆盖三种状态与四种操作的完整矩阵、14 个关键词、i32 两端及 Unicode 边界。`reason` 是 TS 要求的撤销输入，上游无理由参数。结果只比较两端共享的语义。

[upstream-issues.rs](upstream-issues.rs) 的 `linked_verdict` 每次用新的临时库，在 `lab` 写两条同标签事实，关闭合并并维护得到信念。经公开 `capture_consequence` 写入后查询该信念、结果所在域和连接，再关闭、重开、复查判定。三次同域控制、四次跨域和两次冲突观察单列于 [UP-024](../../docs/references/upstream-issues.md#up-024) 与 [UP-025](../../docs/references/upstream-issues.md#up-025)。不把诊断计为 TS 对齐样本。

从仓库根目录执行。先按本文件的通用说明准备 Rust 依赖缓存。

```sh
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
for name in verdict upstream-issues; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-3/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
pnpm exec vp test run verdict
```

## Phase 4 概念发现

[发现](concept.rs)向原始 `ConceptEngine::new().discover` 传入显式投影、原型记录和由 `SDRInterpreter::default().text_to_sdr(content, false)` 得到的位。31 组仅对照发现接口，共 227 个信念、66 条记录与 24 个候选。省略运行时间，候选按键排序、来源 ID 按 UTF-8 升序，`f32` 展开到 `f64`。数据避免依赖散列表顺序，81 个信念时还核对实际截断的排序和舍入次序。TS 单独验证未确认来源 ID，另将每组输入反序重放。

[词项](concept-terms.rs)有 12 组共 57 篇文档，含 46 次相邻 Jaccard。直接调用公开规范词项与相似度，按固定行截取原版私有展示词逻辑。两套词项对长度阈值和标点的处理顺序不同。

[问题观察](concept-issues.rs)走公开分组和发现路径。四次分别比较未核实、已确认、一个来源被证伪、全部来源被证伪。原始信念 ID 每次随机生成，输入用稳定信念键代指。另加 `--collision` 从 20 条同文记录形成独立的两组链，样本由公开 `Record` 显式构造，未通过持久化写入。两侧各有五个信念，分别依赖 `0-1` 至 `4-5` 相邻标签。两侧都获得同一概念键，每次重建返回的来源不固定。两组诊断见 [UP-026 和 UP-027](../../docs/references/upstream-issues.md#up-026)，不并入 43 组兼容性样本。

```sh
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
mkdir -p "$work/examples/fixed"
sed -n '29p;33p;1311,1350p;1453,1530p' "$work/src/concept.rs" > "$work/examples/fixed/concept-terms.rs"
for name in concept concept-terms concept-issues; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
exe="${CARGO_TARGET_DIR:-$work/target}/debug/examples/concept-issues"
for i in $(seq 1 32); do
  "$exe" | cmp "$work/concept-issues-1.json" -
done
for i in $(seq 1 64); do "$exe" --collision; done | sort | uniq -c
pnpm exec vp test run concept
```

## Phase 4 概念展示

[concept-surface.rs](concept-surface.rs) 和 [concept-window.rs](concept-window.rs) 直接向固定版 `ConceptEngine` 注入构造的候选，调用公开 `EpistemicRuntime`，不依赖真实存储或聚类。前者 16 组作兼容对照，后者 5 组保留 [UP-028](../../docs/references/upstream-issues.md#up-028) 的原始结果。运行前准备好锁定的 Cargo 缓存，在仓库根目录执行。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
for name in concept-surface concept-window; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
pnpm exec vp test run concept-surface concept-window
```

## Phase 4 语义日期与权重

[日期脚本](semantic-temporal.rs)通过线程内参照日控制时钟，[权重脚本](semantic-recency.rs)固定在 2024-02-29。以下步骤仅在临时副本替换 4 处读取（含原版测试中的一处），不改变方法体的其他部分。需要预热锁定的 Cargo 缓存，在仓库根目录执行。57 组解析与 51 组权重用作对照。另存 14 个问题观察，见 [ADR 0039](../../docs/adr/0039-semantic-calendar.md)。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
mkdir -p "$work/examples/fixed"
source_file="$work/src/semantic/temporal.rs"
test "$(grep -Fc 'Local::now().date_naive()' "$source_file")" = 4
sed 's/Local::now()\.date_naive()/super::today()/g' "$source_file" > "$work/examples/fixed/semantic-temporal.rs"
for name in semantic-temporal semantic-recency; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
for i in {1..128}; do
  "${CARGO_TARGET_DIR:-$work/target}/debug/examples/semantic-recency" --range
done | sort | uniq -c
pnpm exec vp test run semantic-t hypothesis
```

[UP-031](../../docs/references/upstream-issues.md#up-031) 一次实测为 `59 2024-02-22..2024-02-28` 和 `69 2024-03-01..2024-03-07`，两种区间出现次数会变。可另设 `TZ=Pacific/Kiritimati`、`TZ=America/Los_Angeles` 复测，TS 使用显式偏移和注入日。

[底层指数扫描](recency-float.rs)固定 Rust `powf` 基数，通过管道逐对发送输入与结果。依次覆盖 498,733 个日差和半衰期组合、1,500,000 个固定种子点和 906,379 个边界输入。[逐位检查](recency-float.mjs)同时报告宿主直接求幂的差异数，第二次运行使用 Node 26.15 的 V8 选项。信念指数复测另见[信念假设](#phase-3-信念假设)。

```bash
set -euo pipefail
work=$(mktemp -d)
rustc --edition 2021 -O scripts/fixtures/recency-float.rs -o "$work/probe"
"$work/probe" | node scripts/fixtures/recency-float.mjs
"$work/probe" | node --no-use-std-math-pow scripts/fixtures/recency-float.mjs
```

## Phase 4 语义同义词

先核对从固定 Git 对象提取的 93 个默认组。再用未修改的 `aura::semantic::SynonymExpander` 独立导出[完整词表与行为](semantic-synonym.rs)及 [UP-033](semantic-duplicates.rs) 的 6 组原始输出。仅对 Rust 散列表的词头排序，同义词列表保持原有次序。依赖已缓存的锁定 Cargo 环境。

```bash
set -euo pipefail
lexicon=packages/service-memory/src/semantic-lexicon.ts
node scripts/fixtures/semantic-lexicon.mjs ../aura-memory | pnpm exec vp fmt --stdin-filepath="$lexicon" | cmp - "$lexicon"
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
for name in semantic-synonym semantic-duplicates; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
pnpm exec vp test run synonym
```

## Phase 4 语义概念层级

从原版 [74 条链](../../packages/service-memory/src/semantic-chains.ts)重新生成数据，与当前文件比对。[标准生成器](semantic-hierarchy.rs)记录直接邻接和 13 组无歧义查询，[多路径生成器](semantic-paths.rs)保留 7 个问题样本。两者只使用固定提交的公开查询接口。需要锁定的 Cargo 缓存。

```bash
set -euo pipefail
chains=packages/service-memory/src/semantic-chains.ts
node scripts/fixtures/semantic-lexicon.mjs ../aura-memory concepts | pnpm exec vp fmt --stdin-filepath="$chains" | cmp - "$chains"
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
for name in semantic-hierarchy semantic-paths; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
pnpm run build:packages
"${CARGO_TARGET_DIR:-$work/target}/debug/examples/semantic-paths" --scan | node scripts/fixtures/semantic-paths.mjs
pnpm exec vp test run semantic-hierarchy semantic-paths synonym
```

`--scan` 为全部 120 个起点、两个方向、深度 0 到 6 分别输出原始序列。[检查脚本](semantic-paths.mjs)独立用直接边迭代得到可达集合，并核对 TS 的范围、顺序和数量。1,648 项与原版逐项一致，32 项有意改变，见 [UP-034](../../docs/references/upstream-issues.md#up-034) 和 [UP-035](../../docs/references/upstream-issues.md#up-035)。

## Phase 4 统一语义查询

从仓库根目录重放。仅在示例副本中固定 4 处本地日期为 2024-02-29，语义模块、词表和 SDR 算法均来自固定提交。7 条不开启日期解析的输入同时与未改动的公开库交叉核对。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
mkdir -p "$work/examples/fixed"
cp -R "$work/src/semantic" "$work/examples/fixed/semantic"
source_file="$work/src/semantic/temporal.rs"
test "$(grep -Fc 'Local::now().date_naive()' "$source_file")" = 4
sed 's/Local::now()\.date_naive()/crate::today()/g' "$source_file" > "$work/examples/fixed/semantic/temporal.rs"
for name in semantic-query; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
pnpm run build:packages
pnpm exec vp test run semantic-query
```

8 条 `cases` 验证完整组合的正常结果。14 条 `observations` 保留 [UP-036](../../docs/references/upstream-issues.md#up-036) 的拼接结果。两类都按原始文本核对普通区活跃位数和 Tanimoto 的 f32 十六进制位值，业务断言另测去重后的增量。

另用[原有语料](../../fixtures/evaluation/lexical-quality.json)比较原始查询和显式扩展查询。关闭日期解析，保持 40 条记录不变。每个检索方案分别输出变动查询的两行排名和汇总。0 为原文，1 为扩展。汇总按直答数、Recall@3、nDCG@3 排列。

```bash
(cd packages/service-memory && node --input-type=module <<'NODE'
import corpus from "../../fixtures/evaluation/lexical-quality.json" with { type: "json" }
import { Effect } from "effect"
import { Bm25Memory, createMemory, MultiSignalMemory, SemanticEnhancer } from "./dist/index.mjs"
import { scoreTop3 } from "./evaluation/metrics.ts"
const engine = new SemanticEnhancer({ resolveTemporal: false })
const namespace = "lab", at = 100
for (const layer of [Bm25Memory, MultiSignalMemory]) {
  const client = createMemory(layer)
  const sum = [[0,0,0], [0,0,0]]
  try {
    for (const doc of corpus.documents)
      await client.remember({ ...doc, namespace, validFrom: at, validUntil: 200 })
    for (const labels of corpus.queries) {
      const { text } = Effect.runSync(engine.expandQuery(labels.query))
      for (const [i,query] of [labels.query, text].entries()) {
        const hits = await client.recall({ namespace, at, query, limit:3 })
        const ids = hits.map(hit => hit.record.id)
        const { top1, recall, ndcg } = scoreTop3(ids,labels)
        if (text !== labels.query) console.log(labels.id, i, ids.join(), top1, ndcg)
        sum[i][0] += top1
        sum[i][1] += recall / corpus.queries.length
        sum[i][2] += ndcg / corpus.queries.length
      }
    }
    console.log(sum)
  } finally { await client.close() }
}
NODE
)
```

## Phase 4 拓扑节点 ID 与邻域足迹

使用固定提交公开的 `node_id_for`、`NeighborMassFootprint` 和 `neighbor_mass_role_similarity`。通过原始 `Serialize` 读取 8 个字，u64 使用带 `0x` 前缀的 16 位十六进制，f32 用 8 位十六进制记录位值。只在压缩包的 `examples` 目录添加示例。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
for name in topology-id neighbor-mass; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
pnpm run build:packages
pnpm exec vp test run topology-id neighbor
```

20 个字符串覆盖 1 至 4 字节编码、组合形式、空输入、内嵌零和 UTF-16 代理区两侧。邻域文件有 18 组明确输入，另含两种各 11 组的 `series`，每组在两种语言中先验证两侧共 `2 × count` 个不同 ID。`sequence` 使用 `[0, count)` 和 `[2000, 2000 + count)`。`record` 对同一范围的 i 分别映射 `lab-a-i`、`lab-b-i`。这些均为可比样本，近似重叠的限制见 [UP-037](../../docs/references/upstream-issues.md#up-037)。

## Phase 4 内存拓扑

`topology-graph` 直接调用未改动的公开 `Topology`。20 组共 116 步，30 步返回错误。`a`、`b` 是节点 ID，`x` 表示权重、增减量或衰减率，`y` 为剪枝阈值。未使用的槽为零。权重和分数为原始 f32 的 8 位十六进制，节点为带 `0x` 的 16 位十六进制。按数值排序源 ID 和去重邻居，保留原始边顺序。

`topology-order` 另取固定源码内存部分的前 585 行，唯一变动是将第 389 行用于加权累加的 `HashSet` 换成 `BTreeSet`。宽度、权重处理和舍入不变。7 组为该顺序下的期望，1 组另存未修改公开库重复执行观察到的两种位值。[UP-038](../../docs/references/upstream-issues.md#up-038) 的探针每次执行同一张图 256 次，JSON 按位值汇总，频次不作常量断言。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
test "$(sed -n '389p' "$work/src/topology.rs")" = '        let mut union_keys: HashSet<NodeId> = HashSet::new();'
sed -n '1,585p' "$work/src/topology.rs" | sed \
  '389s/HashSet/std::collections::BTreeSet/g' > "$work/examples/ordered-topology.rs"
for name in topology-graph topology-order; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
for run in $(seq 1 64); do
  "${CARGO_TARGET_DIR:-$work/target}/debug/examples/topology-order" --probe
done
pnpm run build:packages
pnpm exec vp test run topology neighbor
```

## Phase 1 结果信号

[生成器](outcome.rs) 在固定版 Rust 上调用 `Outcome::parse`、`Outcome::as_str`、`record_signals` 和 `signal_counts`。`OutcomeClassifier` 使用解析函数作为示例。批次按下标取原始记录，故意保留重复引用。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
for name in outcome; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-1/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
```

## Phase 4 因果证据

[生成器](causal-evidence.rs) 对两种公开分类入口分别传入归一化值和对应的原始值。为测试私有判断，只把固定提交的常量、门控、测试模式构造器、决策片段原样摘到临时示例内，不改上游库。合成输入从打分后开始，单独检查每个 f32 边界。观察项用同值异单位对比、零支持分类反例和 10 次真正的 `CausalEngine::discover`。后者还与摘录的原始状态、三个门槛计数交叉核验。运行环境需 Rust 1.86 以上的 `next_up` 与 `next_down`，以仓库固定源码的构建要求为准。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
src="$work/src/causal.rs"
{
  echo 'use aura::causal::{CausalPattern, CausalEvidenceMode, CausalState};'
  sed -n '32,38p;48,50p;1284,1403p;1521,1553p' "$src"
  echo 'struct Decision { evidence_mode: CausalEvidenceMode }'
  echo 'impl Decision { fn decide(&self, mut pattern: CausalPattern) -> CausalState {'
  sed -n '686,687p;704,705p;715,729p' "$src"
  echo 'pattern.state } }'
} > "$work/examples/causal-conditions.rs"
for name in causal-evidence; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
```

## Phase 4 因果强度

[评分](causal-score.rs)从固定提交提取完整 `score_pattern`、常量与配套函数。`crate::outcome` 指向原库，记录 ID 以 UTF-8 升序装入模式。38 组对照只测试评分，6 组观察另外调用原版 `discover` 交叉核验。[顺序观测](causal-order.rs)不指定随机种子，每进程重新发现 256 次，按实际效果 ID 顺序保留六组结果。若没有收齐则生成失败。只比较整套结果，不比较各次出现频率。Rust 已有的 `fetch_update` 弃用提示与生成器无关。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
src="$work/src/causal.rs"
{
  echo 'use aura::{causal::{CausalEvidenceMode, CausalPattern}, Record};'
  echo 'use aura::outcome;'
  echo 'use std::collections::{HashMap, HashSet};'
  sed -n '32p;43,46p;1405,1434p;1521,1553p' "$src"
  echo 'struct Scorer { evidence_mode: CausalEvidenceMode }'
  echo 'impl Scorer {'
  sed -n '1155,1278p' "$src"
} > "$work/examples/causal-metrics.rs"
for name in causal-score causal-order; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
for run in {1..64}; do
  CARGO_PROFILE_DEV_DEBUG=0 cargo run --manifest-path "$work/Cargo.toml" \
    --frozen --locked --no-default-features --example causal-order > "$work/order.json"
  cmp "$work/causal-order-1.json" "$work/order.json"
done
```

UP-042 的修复值用独立的 Rust f32 表达式交叉计算，分别得到 `3f31b254`、`3f355338`。以下只复核修正后的数值，不生成上游样本。

```rust
for n in 2..=3 {
    let score = 0.35 * 0.4_f32 + 0.30 * 1.0 + 0.20 * 1.0
        + 0.15 * ((n as f32 + 1.0).log2() / 21_f32.log2());
    println!("{:08x}", score.to_bits());
}
```

## Phase 4 因果边

[原始抽边](causal-edges.rs)在示例中使用固定提交的私有方法、常量和数据结构，传入 `NearbySuccessors`。边列表只按两端 ID 排序，权重、时间和计数均来自原版。另用 256 个重建的记录表观察非对称静态权重。[问题观测](causal-window.rs)直接调用原版 `discover`。大输入按记录数量和显式边数量重建，记录 `ri` 时间为 `i`，按原因下标、效果下标递增依次加入显式连接。两组全扫描只作诊断。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
src="$work/src/causal.rs"
{
  echo 'use aura::{Record, topology, causal::TemporalEdgeBudgetMode};'
  echo 'use std::collections::HashMap;'
  sed -n '28p;54,57p;387,412p' "$src"
  echo 'struct Extractor { learned_topology: Option<topology::Topology>, temporal_budget_mode: TemporalEdgeBudgetMode }'
  echo 'impl Extractor {'
  sed -n '522,531p;794,962p' "$src"
  echo '}'
} > "$work/examples/causal-extractor.rs"
for name in causal-edges causal-window; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
```

## Phase 4 因果发现

[端到端发现](causal-discovery.rs)使用公开 `CausalEngine::discover` 和 `NearbySuccessors`，每组使用新引擎。为消除墙钟对分组的影响，先指定假设得分，再调用 `Belief::resolve`。只对模式和成员列表排序，报告、ID、计数和原始 f32 位值均出自 Rust。TS 接收同一分组，先核验假设 ID、状态与胜者，再比较 25 份报告及其中 30 个模式。

[身份与状态观测](causal-identity.rs)保留十个反例。每组十条记录，前若干对分别位于第 0 秒和第 800,000 秒，剩余记录全部放在第 1,600,000 秒。每对都有直接声明，不生成额外时间边。以 1 和 0.1 固定相反假设的分数，身份碰撞使用合成 ID。缓存反例比较同引擎第二次发现与新引擎。平均强度重复 256 次只保留观测到的位值集合。详见 [UP-049 至 UP-052](../../docs/references/upstream-issues.md#up-049)。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
for name in causal-discovery causal-identity; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
```

## Phase 4 因果失效

[生命周期生成器](causal-history.rs)在固定版 `CausalEngine` 上依次调用 34 次发现、12 次失效、12 次撤销和 19 次来源删除，保留每步结果，共 22 组。每个配对的原因 ID 与效果 ID 为 `c` 和 `e` 加上配对名，时间为基准秒数及 800,000 秒后。`grouped` 启用时将两侧各归入一个单例信念。每次发现都核验实际重建。只比较原版时钟是否写入，TS 的固定时间和乱序防护另测。

[同键换来源](causal-renewal.rs)为同一信念对先后提供两组完全不同的证据。6 组分别删除旧记录、现有记录或连同相关信念一起删除。仅删除旧记录时，继续重放新证据，核验原版仍为失效。上面的 77 步对照将删除的 ID 在输出时排序再比对。

[失效观测](causal-gap.rs)独立调用公开引擎，记录先撤销再经过无边快照，以及等分的两种模式撤销其一后的重算与缓存结果。共 5 组，见 [UP-053](../../docs/references/upstream-issues.md#up-053) 与 [UP-054](../../docs/references/upstream-issues.md#up-054)。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
for name in causal-history causal-gap causal-renewal; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
```

## Phase 4 策略证据

[单模式对照](policy-evidence.rs)将单个已评分模式交给原版 `PolicyEngine::discover`，效果信号来自真实标签和元数据。单独控制强度、支持、极性与竞争，观察策略门槛。因果状态按强度设置，不用下层门控提前丢掉反例。50 组按位核对置信、效用、风险与策略分，同时核对有无提示、行动类别与状态。[三组端到端观测](policy-gates.rs)由记录、信念和关系先生成因果模式，再经过完整策略发现，见 [UP-055](../../docs/references/upstream-issues.md#up-055) 和 [UP-056](../../docs/references/upstream-issues.md#up-056)。

[数值扫描](policy-scan.mjs)使用同一个单模式构造器。三组各 4,096 个相邻 f32 输入，分别改变强度 0.65、置信度 0.95 和 0.8 附近的位值，后两组将策略分推到 0.5 和 0.75 附近。输出 2,048 个未生成、6,139 个候选、2,048 个拒绝、2,053 个稳定。不提交扫描数据。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
for name in policy-evidence policy-gates; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
for threads in 1 4; do
  RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
    --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
    --example policy-evidence -- scan > "$work/scan-$threads.json"
done
cmp "$work/scan-1.json" "$work/scan-4.json"
pnpm run build:packages
node scripts/fixtures/policy-scan.mjs < "$work/scan-1.json"
```

## Phase 4 策略提示

[policy-hints.rs](policy-hints.rs) 从实际记录、单例信念及关系运行未修改的 `CausalEngine::discover` 和 `PolicyEngine::discover`。30 组逐项比对包含键、标识、文案、来源、f32 分数、冲突及报告。来源与原因记录 ID 是集合，两侧按 UTF-8 排序。原版的系统时钟不参与字节比较，TS 另验显式时间。原版概念引擎为空，稳定概念关联由[独立测试](../../packages/service-memory/tests/policy-hint-safety.test.ts)验证。

[policy-ambiguity.rs](policy-ambiguity.rs) 单独观察 [UP-057 至 UP-060](../../docs/references/upstream-issues.md#up-057)。`tags`、`conflict` 各重建引擎 64 次，按规范 JSON 文本排序保留去重结果。每次频次不同，极低概率只见一种结果。`trust`、`member` 各保留一次。追加 `trace` 可观察每次实际输出。四组都不计为等价样本。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
for name in policy-hints policy-ambiguity; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
RAYON_NUM_THREADS=1 CARGO_PROFILE_DEV_DEBUG=0 cargo run \
  --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
  --example policy-ambiguity -- trace > "$work/result.json" 2> "$work/trace.log"
grep -E '^(tags|conflict) ' "$work/trace.log" | sort | uniq -c
```

## Phase 4 策略浮现

[policy-surface.rs](policy-surface.rs) 按上游单测形状注入评分已知的提示，调用公开 `surface_policy_hints_filtered`。32 组共 80 条输入和 55 条输出，覆盖 f32 候选双阈值相邻值、零置信度稳定项、缺失证据、异域、去重、配额、短名及排序。输入只测展示原语，不经过信念和策略生成。

[policy-presentation.rs](policy-presentation.rs) 从实际记录和已解析信念顺序运行因果、策略、展示三个公开入口。9 组比对原始输出，另在 `observations` 保留 [UP-062](../../docs/references/upstream-issues.md#up-062) 与 [UP-063](../../docs/references/upstream-issues.md#up-063)。各组同一时刻写入原因，800000 秒后登记显式效果，隔开时间抽边窗口。只对记录 ID 集合排序，保留提示顺序、信念顺序、动作和 f32 位值。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
for name in policy-surface policy-presentation; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
pnpm exec vp test run policy-surface policy-presentation
```

## Phase 4 策略撤回

`policy-retraction` 用原始 `PolicyEngine::retract_hint` 依次删除初始完整键排序后的指定下标。重复下标仍引用原提示，越界尝试未知 ID。逐步导出审计身份和公开展示顺序，最终保存至独立临时目录再重开。`policy-rebuild` 在撤回重开后额外执行一次相同证据的发现，部分样本先经过空轮。两者直接调用未改动的 Rust，后者保留 [UP-065](../../docs/references/upstream-issues.md#up-065) 观测。TS 只比对内存行为。

```sh
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
for name in policy-retraction policy-rebuild; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
pnpm exec vp test run policy-retraction
```

## Phase 4 记录健康洞察

[生成器](insight-health.rs) 直接调用原始 `detect_phase0`。只对来自散列表的成员 ID 和证据键排序，证据转键值对。保留 `strength` 的 f32 位串。`cases` 覆盖原始阈值及晋升候选，`observations` 单列 [UP-066](../../docs/references/upstream-issues.md#up-066)。后者用实际 `TagTaxonomy::default`、`apply_route_state_decay`、`is_alive`、`is_lifecycle_protected` 复核单步归档判定，不启动完整维护服务。

```sh
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
for name in insight-health; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
pnpm exec vp test run insight-health
```

## Phase 4 关系洞察

[正常对照](insight-relationships.rs)与[问题观测](insight-relationship-issues.rs)在同一个临时归档里使用[公共投影](insight_common/mod.rs)。只替换 `record.rs` 对 `SystemTime` 的导入，在示例中将时钟固定为 1,800,000,000 秒。上游 `days_since_activation`、七个检测器、枚举与文案保持原样。时间用可往返的 f64 秒数，强度、速度、显著性和边权保留 f32 位串。

`detect_phase1` 保留检测器顺序，按 UTF-8 稳定化成员集合、证据键与同类报告。因果链保持实际路径顺序。问题文件 `cases` 中的 11 组和 `branches` 中的分叉均为诊断。分叉在 256 次新建原版映射后按观察到的子节点保存不同路径，不依赖频次，未观察到两种结果时生成失败。

```sh
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
cp scripts/fixtures/clocks/mod.rs "$work/src/clocks.rs"
printf '\npub mod clocks;\n' >> "$work/src/lib.rs"
path="$work/src/record.rs"
sed 's/^use std::time::{SystemTime, UNIX_EPOCH};$/use crate::clocks::SystemTime; use std::time::UNIX_EPOCH;/' "$path" > "$path.new"
grep -q '^use crate::clocks::SystemTime;' "$path.new"
mv "$path.new" "$path"
export CARGO_TARGET_DIR="$work/target"
cp -R scripts/fixtures/insight_common "$work/examples/"
for name in insight-relationships insight-relationship-issues; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
pnpm exec vp test run insight-relationships
```

## Phase 4 跨主题洞察

[正常样本](insight-cross.rs)沿用上节的时钟及公共投影。分别调用原版 `detect_phase2` 与五个检测器、`detect_all` 与三个阶段，投影结果逐项断言一致。集合成员、证据键及同类报告按标签、领域或 ID 的 UTF-8 顺序整理。趋势只稳定同速项，因果链保留路径顺序。

每例至多一对可交换端点。每次最多重建 256 次映射，保留原版实际输出的小 ID 在前的等价双向边或决策、按标签升序的主题簇对。单向边保留实际起点。未观察到约定顺序即失败，不改写文案、共享标签或权重。[问题观测](insight-cross-issues.rs)每例另建 256 次映射，保留所有实际观察到的不同输出，不按频率断言，不计入零偏差样本。

```sh
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
cp scripts/fixtures/clocks/mod.rs "$work/src/clocks.rs"
printf '\npub mod clocks;\n' >> "$work/src/lib.rs"
path="$work/src/record.rs"
sed 's/^use std::time::{SystemTime, UNIX_EPOCH};$/use crate::clocks::SystemTime; use std::time::UNIX_EPOCH;/' "$path" > "$path.new"
grep -q '^use crate::clocks::SystemTime;' "$path.new"
mv "$path.new" "$path"
export CARGO_TARGET_DIR="$work/target"
cp -R scripts/fixtures/insight_common "$work/examples/"
for name in insight-cross insight-cross-issues; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
pnpm exec vp test run insight-cross
```

### 断开簇的成员数边界

[UP-076](../../docs/references/upstream-issues.md#up-076) 另用 64 位宿主的 release 构建。运行完整 `detect_knowledge_gaps`，不替换时钟，无需生成 130,000 多行记录的静态文件。每侧分别以标签 `a`、`b` 拼接从 0 开始的十进制编号生成独立的存活节点，无边。三个规模都走原始两层循环。仅记录规模和实际报告数，全部归入原始诊断。

```sh
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
for name in insight-gap-overflow; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run --release \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
```

## Phase 4 维护历史

[生成器](maintenance-history.rs)直接包含 `maintenance_service.rs` 私有常量、构建趋势、追加两类历史和汇总的原始函数。`aura.rs` 的读取逻辑只略去运行时锁，直接传入同一切片。首轮的上次累计纠正数按 `aura.rs:L6565-L6568` 使用本轮值。发现和计数为合成输入，不用 TS 生成期望值。

所有 f32 以八位小写十六进制位串保存，毫秒数为 f64。正常样本只在三项统计完全并列且不跨第十二名时按类别名字节序整理。诊断各从同一输入重算 256 次，保留并列组的全部实测顺序或末位入选者。没有得到两种变体时生成失败。

```sh
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
mkdir -p "$work/examples/history"
src="$work/src/maintenance_service.rs"
sed -n '69,76p;685,773p;983,1082p' "$src" > "$work/examples/history/methods.rs"
src="$work/src/aura.rs"
{ echo '{'; sed -n '6672p;6674,6675p' "$src"; echo '}'; } > "$work/examples/history/digest.rs"
{ echo '{'; sed -n '6657p;6659p' "$src"; echo '}'; } > "$work/examples/history/recent.rs"
for name in maintenance-history; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
pnpm exec vp test run maintenance-history
```

## Phase 4 计划任务

[固定时钟生成器](maintenance-schedule.rs)在临时目录提取完整任务提醒、反思摘要和项目时间线里的日期判定。以 `2026-02-28T12:00:00Z` 代替三个路径中的 `Utc::now()`。时间线只对已选中的单条任务调用完成标记与日期逻辑，不构造项目图。反思传入空矛盾与默认趋势，所以仅产生阻塞项。所有输入和输出里的 f32 用 8 位十六进制位串。

每个样本以独立哈希映射运行 256 次。正常样本只接受唯一结果。`observations` 保留所有不同的视图，各视图内的顺序原样保留。三条同分任务要求实测出六种变体。[日期扫描](schedule-dates.rs)另输出 19,695 组不重复的输入、真实提醒与项目时间线的逾期标志，[TS 比对脚本](schedule-dates.mjs)校验提示全文和是否逾期。扫描不计入 Golden 数量。

```sh
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
mkdir -p "$work/examples/schedule"
{ sed -n '69,71p;74p;774,981p' "$work/src/maintenance_service.rs" | sed 's/chrono::Utc::now()/fixed_now()/g'; echo '}'; } > "$work/examples/schedule/reflection.rs"
sed -n '1101,1162p' "$work/src/background_brain.rs" | sed 's/chrono::Utc::now()/fixed_now()/g' > "$work/examples/schedule/reminders.rs"
{ echo 'impl MaintenanceService {'; sed -n '8159,8180p' "$work/src/aura.rs"; echo 'fn timeline(rec: &Record) -> (bool,bool) {'
  sed -n '9235,9236p;9268,9281p' "$work/src/aura.rs" | sed 's/chrono::Utc::now()/fixed_now()/g'
  echo '(overdue, upcoming) } }'
} > "$work/examples/schedule/timeline.rs"
for name in maintenance-schedule; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
cp scripts/fixtures/schedule-dates.rs "$work/examples/"
for threads in 1 4; do
  RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
    --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
    --example schedule-dates > "$work/dates-$threads.jsonl"
done
cmp "$work/dates-1.jsonl" "$work/dates-4.jsonl"
node scripts/fixtures/schedule-dates.mjs < "$work/dates-1.jsonl"
pnpm exec vp test run maintenance-schedule
```

## Phase 4 单轮反思

[生成器](maintenance-reflection.rs)在临时归档中提取趋势与反思原方法，只将反思使用的墙上时钟固定为 `2026-02-28T12:00:00Z`。输入簇采用上游选择后的结构，断言顺序与四簇上限。按写入顺序构建快照和趋势，再调用完整 `build_reflection_summary`。任务仅使用上游行为无歧义的过期日，其他日历证据见前一节。

f32 用 8 位十六进制位串，f64 毫秒用数值，唯独负零以字符串 `"-0"` 存放，避免 JSON 装载丢失符号。两组 `observations` 保留原版趋势写入 `default` 的结果。诊断仅验证单域适配所需的差异，不计入正常对照。提取的 `REFLECTION_SUMMARY_LIMIT` 在本示例未使用。

```sh
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
mkdir -p "$work/examples/reflection"
{ sed -n '69,74p;685,981p' "$work/src/maintenance_service.rs" | sed 's/chrono::Utc::now()/fixed_now()/g'; echo '}'; } > "$work/examples/reflection/methods.rs"
for name in maintenance-reflection; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
pnpm exec vp test run maintenance-reflection
```

## Phase 4 晋升前信号

[普通样本](epistemic-signals.rs)直接调用 `update_epistemic_state` 与 `epistemic_health`，多轮沿用 Rust 的原始状态。9 组 `observations` 另调 `guarded_reflect` 保存实际晋升。置信度翻转先做一轮预热。所有 f32 用原始位串。输入连接类型和连接权重独立构造。

[批量样本](epistemic-batches.rs) 以六种角色生成多份副本，每个副本有局部标签，角色另有全局标签和同副本关系。Rust 对每个副本的输出逐项断言相同后才按角色存储，TS 测试展开并验证全部 5,280 条记录。[额外扫描](epistemic-scan.rs) 以 254 到 349 为种子覆盖 96 个带重复标签、权重和类型缺失、双向冲突的混合图。扫描文件只存临时目录，Node [逐轮比对](epistemic-scan.mjs)。上游 `memory.rs:825` 有弃用警告。

```sh
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
for name in epistemic-signals epistemic-batches; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
cp scripts/fixtures/epistemic-scan.rs "$work/examples/"
for threads in 1 4; do
  RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
    --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
    --example epistemic-scan > "$work/signals-$threads.jsonl"
done
cmp "$work/signals-1.jsonl" "$work/signals-4.jsonl"
node scripts/fixtures/epistemic-scan.mjs < "$work/signals-1.jsonl"
pnpm exec vp test run epistemic
```

## Phase 4 初始维护

[生成器](maintenance-lifecycle.rs) 调用原版 `run_initial_phases`。在上游临时归档末尾增加[可见性桥接](lifecycle/replay.rs)，不改方法体。每组独立使用 `CognitiveStore`，每步重新加载并断言存储、内存和投影相同。关闭洞察以隔离时钟。原入口丢弃修级计数，触发修级时另外把原函数用于步骤开始前的副本。

默认仅按 ID 对投影排序，u64 周期与间隔为十进制文本，f32 为位串。诊断 `zero-interval` 在 `src/maintenance_service.rs:92:12` 的 panic 由示例捕获，标准错误会显示 `attempt to calculate the remainder with a divisor of zero`。这条原始输出保存在 `observations`。上游 `memory.rs:825` 的弃用警告不影响结果。

```sh
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
cat scripts/fixtures/lifecycle/replay.rs >> "$work/src/lib.rs"
for name in maintenance-lifecycle; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
pnpm exec vp test run maintenance-lifecycle
```

## Phase 4 归档

在工作区根目录执行。固定 [Rust 上游](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L1164-L1260) 的归档函数和回退时钟，原样保留判断与排序。日期溢出场景捕获 6 次 panic，标准错误输出中的 `overflowed` 属于诊断证据。[真实更新实验](archival-transition.rs) 使用未替换时钟的完整存储 API，在 2020 年 1 月后至少 30 天运行，比较遗漏、无效和当前完成时刻。仅使用临时合成数据。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
mkdir -p "$work/examples/archival"
sed -n '1164,1260p' "$work/src/background_brain.rs" | sed 's/chrono::Utc::now/fixture_now/g' > "$work/examples/archival/methods.rs"
for name in maintenance-archival; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
cp scripts/fixtures/{archival-transition,archival-scan}.rs "$work/examples/"
for name in archival-transition archival-scan; do
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.txt"
  done
  cmp "$work/$name-1.txt" "$work/$name-4.txt"
done
cat "$work/archival-transition-1.txt"
node scripts/fixtures/archival-scan.mjs < "$work/archival-scan-1.txt"
```

[固定样本](../../fixtures/golden/phase-4/maintenance-archival.json) 常规 50 组与原始诊断 15 组分开比较。真实更新实验依次得到 `completed=1 retained=false`、`completed=1 retained=false`、`completed=0 retained=true`。混合复测使用固定种子 1337，512 批 24,576 条，归档 6,886 条，逐条比较幸存内容。运行 `pnpm exec vp test run maintenance-archival` 验证 TS 的常规结果和[保护不变量](../../packages/service-memory/tests/maintenance-archival-safety.test.ts)。

## Phase 4 间接连接

固定版本的 [Rust 公共方法](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L1036-L1099) 不需要时钟或可见性改动。[生成器](maintenance-connections.rs) 对每个输入重建 512 次内外层哈希表，普通场景只对完整文案排序，保留重复次数。诊断保留所有实测向量。若某次未覆盖随机结果集，生成器报错，不手填缺失样本。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
for name in maintenance-connections; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
cp scripts/fixtures/connections-scan.rs "$work/examples/"
for threads in 1 4; do
  RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
    --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
    --example connections-scan > "$work/scan-$threads.txt"
done
cmp "$work/scan-1.txt" "$work/scan-4.txt"
node scripts/fixtures/connections-scan.mjs < "$work/scan-1.txt"
```

运行 `pnpm exec vp test run maintenance-connections` 检查[固定对照](../../fixtures/golden/phase-4/maintenance-connections.json)与独立业务用例。[额外扫描](connections-scan.mjs) 以 16 位掩码覆盖含自环的全部四节点有向图。先按实际边校验 TS 文案，再用三端 ID 和原版模板重建同一投影，比较 196,608 条路径的顺序和完整性。没有反向边的 98,304 条路径单独计数。

## Phase 4 信念分组

[常规输入](claim-groups.rs) 在业务时点过滤记录，用实际通用区编码和 `BeliefEngine::update_with_sdr`，按原始信念 ID 收集成员后丢弃随机 ID。`cluster-key-order` 用同一引擎连续运行 128 轮，未采集到两种键或多个 ID 时拒绝生成。[数值与热更新](claim-diagnostics.rs) 用位集合检查 f32 门槛，并在临时 `CognitiveStore` 中实跑正文更新前、更新后和关闭重开后的维护。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
for name in claim-groups claim-diagnostics; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
cp scripts/fixtures/claim-scan.rs "$work/examples/"
for threads in 1 4; do
  RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
    --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
    --example claim-scan > "$work/scan-$threads.txt"
done
cmp "$work/scan-1.txt" "$work/scan-4.txt"
node scripts/fixtures/claim-scan.mjs < "$work/scan-1.txt"
pnpm run build:packages
node scripts/fixtures/claim-load.mjs
```

`pnpm exec vp test run claim-groups` 核对 50 组文本、10 组数值和 10 组诊断。扩展扫描用种子 427 重放 128 个小批次与 1 个跨块批次，14,718 条向量共发现 106 组。打包产物脚本覆盖完全重复、近似文本和两种话题混合三类输入。只断言成员和分组，耗时仅供比较。

## Phase 4 分层信念反馈

在仓库根运行以下命令，需要同级固定上游、已缓存 Rust 依赖及已构建的工作区。`layer-feedback` 调用真实 `BeliefEngine::apply_layer_feedback`，每组重建引擎 32 次。只对输出顺序做归一化。`feedback-order` 另重建 8,192 次，要求五个来源的 120 种排列齐全，取实际按 ID 排序的一次为固定分支。另存中间除法溢出的 f32 位型。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
for name in layer-feedback feedback-order; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
cp scripts/fixtures/feedback-scan.rs "$work/examples/"
for threads in 1 4; do
  RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
    --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
    --example feedback-scan > "$work/scan-$threads.txt"
done
cmp "$work/scan-1.txt" "$work/scan-4.txt"
node scripts/fixtures/feedback-scan.mjs < "$work/scan-1.txt"
```

`pnpm exec vp test run layer-feedback` 对照 65 组常规引擎输入、1 组固定顺序与 8 组诊断，并单独检查授权、纠错、波动和确定性。扩展脚本按种子 429 每次组合一个策略与一个因果模式，4,096 组共 8,192 条审计明细。脚本直连内部纯函数，公开入口另有针对同域证据与撤回状态的回归。

## Phase 4 信念裁决轮次

`belief-version` 在原样归档中对改写前后的同一对记录重新计算 SDR，每轮都重建证据。仅第二轮额外调用 `confirm_by_world`。比较身份是否延续、稳定次数、修订数及判定。这里不核对分数，保持真实时钟。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
for name in belief-version; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
```

`belief-round` 使用另一份同版本归档。仅替换 `belief.rs` 的时钟导入，保留真实 `update_with_sdr`、记录有效期、正文编码、分区、评分、赢家与信念清理。随机 UUID 不直接比较，按假设的实际成员投影赢家和竞争集合，输出排序在计算结束后进行。每组新建引擎重放八次，组内跨轮保留状态。以下命令要求已构建工作区。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
cp scripts/fixtures/clocks/mod.rs "$work/src/clocks.rs"
printf '\npub mod clocks;\n' >> "$work/src/lib.rs"
path="$work/src/belief.rs"
sed 's/^use std::time::{SystemTime, UNIX_EPOCH};$/use crate::clocks::SystemTime; use std::time::UNIX_EPOCH;/' "$path" > "$path.new"
grep -q '^use crate::clocks::SystemTime;' "$path.new"
mv "$path.new" "$path"
export CARGO_TARGET_DIR="$work/target"
for name in belief-round; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
cp scripts/fixtures/belief-round-scan.rs "$work/examples/"
for threads in 1 4; do
  RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
    --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
    --example belief-round-scan > "$work/scan-$threads.txt"
done
cmp "$work/scan-1.txt" "$work/scan-4.txt"
node scripts/fixtures/belief-round-scan.mjs < "$work/scan-1.txt"
```

`pnpm exec vp test run belief-round` 覆盖 41 组 106 步、1 组四轮不变对照及 5 组改写后诊断。扩展脚本枚举四条记录间六条无向边的所有组合，再枚举任意前后两组，检查 4,096 种转换的计数、修订率、赢家成员、得分、状态和连续次数。

## Phase 4 赢家概念证据

`winner-concepts` 和 `winner-issues` 在同一份固定归档中仅替换 `belief.rs` 的时钟。以 Unix 秒 100 更新信念，再执行标准概念发现。前者对 33 组输入各以 8 个独立引擎复测，仅在输出时将 UUID 投影为实际赢家成员。后者对落败文本、落败支持量及记录证伪各保留一对原始诊断，每例以 16 个独立引擎复测。两类样本分开计数。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
cp scripts/fixtures/clocks/mod.rs "$work/src/clocks.rs"
printf '\npub mod clocks;\n' >> "$work/src/lib.rs"
path="$work/src/belief.rs"
sed 's/^use std::time::{SystemTime, UNIX_EPOCH};$/use crate::clocks::SystemTime; use std::time::UNIX_EPOCH;/' "$path" > "$path.new"
grep -q '^use crate::clocks::SystemTime;' "$path.new"
mv "$path.new" "$path"
export CARGO_TARGET_DIR="$work/target"
for name in winner-concepts winner-issues; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
```

`pnpm exec vp test run winner-concepts` 在 TS 侧重放 80 轮，对正常样本核对最后一轮完整输出，原版问题按 [ADR 0068](../../docs/adr/0068-winner-concepts.md) 单独检验。

## Phase 4 策略与世界判定

`policy-verdicts` 与 `policy-verdict-issues` 使用同一固定归档，只替换信念时钟。单轮真实信念、因果、策略引擎与反馈，无人工分数。首次胜出还不能生成概念，使用空概念引擎。正常样本每例用八个独立引擎，含三组先证伪再显式清除。诊断每例用十六个独立引擎。按真实成员、提示和模式验证 UUID 关联后，按端点角色与来源类型排序。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
cp scripts/fixtures/clocks/mod.rs "$work/src/clocks.rs"
printf '\npub mod clocks;\n' >> "$work/src/lib.rs"
path="$work/src/belief.rs"
sed 's/^use std::time::{SystemTime, UNIX_EPOCH};$/use crate::clocks::SystemTime; use std::time::UNIX_EPOCH;/' "$path" > "$path.new"
grep -q '^use crate::clocks::SystemTime;' "$path.new"
mv "$path.new" "$path"
export CARGO_TARGET_DIR="$work/target"
for name in policy-verdicts policy-verdict-issues; do
cp "scripts/fixtures/$name.rs" "$work/examples/"
for threads in 1 4; do
RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
--manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
--example "$name" > "$work/$name-$threads.json"
done
cmp "$work/$name-1.json" "$work/$name-4.json"
fixture="fixtures/golden/phase-4/$name.json"
pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
cmp "$work/formatted.json" "$fixture"
done
```

`pnpm exec vp test run policy-verdict` 重放 41 组正常样本和 8 组原版对照。反馈逐项核对请求值、实际分摊、前后值及原因，业务验收见 [ADR 0069](../../docs/adr/0069-policy-verdicts.md)。

## Phase 4 维护发现轮次

在临时归档中注入与信念轮次相同的时钟，固定为 Unix 秒 1,000,000。按原行提取维护服务的报告、方法和必要声明，末尾只闭合 `impl`。运行真实四层引擎、四个临时存储和上游稳定性函数。使用通用 SDR、相邻后继时间边与严格重复窗口，未注入拓扑。新建引擎逐组运行 4 次，逐步回读存储文件，审计键与反馈后数值。原版随机 ID 不作相等断言，核对报告计数、当前身份增减和 f32 位型。单独的 `discovery-volatility` 用真实信念、因果和策略引擎各重放 16 次。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
cp scripts/fixtures/clocks/mod.rs "$work/src/clocks.rs"
printf '\npub mod clocks;\n' >> "$work/src/lib.rs"
path="$work/src/belief.rs"
sed 's/^use std::time::{SystemTime, UNIX_EPOCH};$/use crate::clocks::SystemTime; use std::time::UNIX_EPOCH;/' "$path" > "$path.new"
grep -q '^use crate::clocks::SystemTime;' "$path.new"
mv "$path.new" "$path"
export CARGO_TARGET_DIR="$work/target"
mkdir -p "$work/examples/discovery"
{ sed -n '30p;34p;45,51p;69,71p;244,516p' "$work/src/maintenance_service.rs"; echo '}'; } > "$work/examples/discovery/methods.rs"
for name in discovery-round discovery-volatility; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
```

## Phase 4 维护末段

[常规样本生成器](post-discovery.rs) 和[当前提示对照](post-discovery-issues.rs) 在临时归档中仅调整维护入口可见性和三个读时钟的位置。所有时钟指向 `2026-02-28T12:00:00Z`。调用完整 `run_post_discovery_phases`，包含真实内存索引和临时 `CognitiveStore`，每次刷新后回读，与内存记录表逐条比对。测试单域 `ops`、Working、`fact`、`recorded`、创建与最后激活时间 10，不通过宿主写入入口。每组常规输入从空存储重建 4 次，对照组 8 次。常规比较存活记录、合并归档数量、移除 ID、两跳数量与提醒原文。上游两跳取样和方向的单独边界见 [ADR 0064](../../docs/adr/0064-maintenance-connections.md)。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
export CARGO_TARGET_DIR="$work/target"
sed -i 's/^mod maintenance_service;$/pub mod maintenance_service;/' "$work/src/lib.rs"
sed -i '53,59s/pub(crate)/pub/;69s/pub(crate)/pub/;518s/pub(crate)/pub/' "$work/src/maintenance_service.rs"
sed -i '1103s/chrono::Utc::now()/fixture_clock()/;1179s/chrono::Utc::now/fixture_clock/;1188s/chrono::Utc::now()/fixture_clock()/' "$work/src/background_brain.rs"
printf '\nfn fixture_clock() -> chrono::DateTime<chrono::Utc> {\n  chrono::DateTime::parse_from_rfc3339("2026-02-28T12:00:00Z").unwrap().to_utc()\n}\n' >> "$work/src/background_brain.rs"
test "$(grep -c fixture_clock "$work/src/background_brain.rs")" -eq 4
for name in post-discovery post-discovery-issues; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
```

## Phase 4 维护全周期

[全周期生成器](maintenance-cycle.rs) 固定单域 `ops` 和 2026-02-28 12:00 UTC，使用真实维护服务、四个发现引擎、临时日志和索引。入口按[上游维护顺序](../../docs/adr/0072-maintenance-cycle.md)调用，省去宿主注入、外部嵌入和学习拓扑。临时归档仅公开维护入口并固定读取时点。以 `unmeasured` 和 0 毫秒代替墙钟观测，纠错累计值为 0。判定为待核实。每组独立重建 4 次，组内滚动执行，不用 Rust 的期望输出回填 TS 状态。

22 组共 68 步。`switches-off` 的 2 步保留 [UP-078](../../docs/references/upstream-issues.md#up-078) 原始当日阻塞项，仅按产品约定检查差异，另 21 组对齐完整投影。[有效期重放](maintenance-cycle-issues.rs) 每组独立重建 8 次，两组正常，四组为 [UP-113](../../docs/references/upstream-issues.md#up-113)。f32 用大端十六进制位型，移除 ID、存留记录按 ID 排序。输入均为 `fact`（显式矛盾行除外）、`recorded`、未固定、零初始冲突与波动，常规组初始支持量 2，时效组为 0。激活速度为 0，最后激活时点等于创建时点。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
export CARGO_TARGET_DIR="$work/target"
sed -i 's/^mod maintenance_service;$/pub mod maintenance_service;/' "$work/src/lib.rs"
sed -i '36,59s/pub(crate)/pub/;69s/pub(crate)/pub/;78s/pub(crate)/pub/;204s/pub(crate)/pub/;244s/pub(crate)/pub/;314s/pub(crate)/pub/;518s/pub(crate)/pub/;685,1000s/pub(crate)/pub/;786s/chrono::Utc::now()/crate::background_brain::fixture_clock()/' "$work/src/maintenance_service.rs"
sed -i '1103s/chrono::Utc::now()/fixture_clock()/;1179s/chrono::Utc::now/fixture_clock/;1188s/chrono::Utc::now()/fixture_clock()/' "$work/src/background_brain.rs"
printf '\npub(crate) fn fixture_clock() -> chrono::DateTime<chrono::Utc> {\n  chrono::DateTime::parse_from_rfc3339("2026-02-28T12:00:00Z").unwrap().to_utc()\n}\n' >> "$work/src/background_brain.rs"
test "$(grep -c fixture_clock "$work/src/background_brain.rs")" -eq 4
cp scripts/fixtures/clocks/mod.rs "$work/src/clocks.rs"
printf '\npub mod clocks;\n' >> "$work/src/lib.rs"
for name in belief record; do
  path="$work/src/$name.rs"
  sed -i 's/^use std::time::{SystemTime, UNIX_EPOCH};$/use crate::clocks::SystemTime; use std::time::UNIX_EPOCH;/' "$path"
  grep -q '^use crate::clocks::SystemTime;' "$path"
done
for name in maintenance-cycle maintenance-cycle-issues; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
```

## Phase 4 锚点缓存

[常规生成器](cortex.rs) 和[容量与投影对照](cortex-issues.rs) 以 `#[path = "../src/cortex.rs"]` 直接编译上游模块。使用固定的 64 位小端 Rust 目标和默认 SDR 分区。签名是带 `0x` 前缀的 64 位小写十六进制，文档号是十进制字符串，f32、f64 为 8、16 位原始十六进制位型。常规组的 16 条文本分别检查冷启动、插入、查询、更新、移除和清空。未命中查询固定为 `absent key sentinel`。容量组按 `0000` 至 `9999` 顺序插入并各读一次，访问次序唯一。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
for name in cortex cortex-issues; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
CORTEX_DIAGNOSTICS=1 CARGO_PROFILE_DEV_DEBUG=0 cargo run \
  --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
  --example cortex-issues > "$work/repeat.json"
cmp "$work/repeat.json" "$work/cortex-issues-1.json"
```

末条诊断另用 `[0]` 至 `[9999]` 的 u32 切片填满新实例，只读取第一个，再新增一项。64 次重建中第一次命中被淘汰的次数写到标准错误，不作为稳定期望。标准输出必须仍与上面的确定性重放一致。详见 [ADR 0073](../../docs/adr/0073-scoped-reflex-cache.md)。

## Phase 4 词对共现

[ADR 0074](../../docs/adr/0074-semantic-learning.md) 的常规样本调用原始 `observe` 和 `extract_and_inject`。用 `get` 枚举输入词与先验词的邻接集合，检查覆盖词数后只规范无序边集。31 组 67 步保留实际注入次数、周期、跟踪数、词数和完整无向边。另 9 组上游诊断不计入对齐数。争用同一左端的 64 次实验只向标准错误输出胜出次数，不要求随机比例重复。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
for name in semantic-learning semantic-learning-issues; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
pnpm exec vp test run semantic-learning
```

## Phase 4 学习词表投影

[ADR 0075](../../docs/adr/0075-learned-map-projection.md) 重放 `SemanticLearner` 的公开接口。每组单独使用 Rust 临时目录，记录种子新增数、按 token 排序的词表和投影表、精确键查找和全文投影。保存后重开并读取 `LearnedCanonicalMap`。确认种子两处时间相等且在调用区间内，机器时间不写进 JSON。35 组常规用例不含子串或级联歧义。另 8 组原版诊断与链式替换实验单列。每批 64 次随机顺序只向标准错误报告，重放时不固定胜出次数。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
for name in learned-map learned-map-issues; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
pnpm exec vp test run learned-map
```

## Phase 4 批学习的候选与证据

[ADR 0076](../../docs/adr/0076-learning-gap-evidence.md) 的三份 Rust 示例均创建独立临时目录，通过 `AuraStorage::update_header` 装入合成记录，再调用 `SemanticLearner::run_cycle` 并读回 `LearnedCanonicalMap`。常规样本中，51 组有 20 组产生仅由时间链支持的候选，其余无候选。仅对有序的公开结果与持久化词对做完整比较，缺口中间状态另测。原版问题用 10 组固定诊断和每批 64 次无序选优实验复现。另有 64 组词频对照，分别比较实际 f32 位型、方向、过滤与激活结果，另查上游误标来源，不合并计数。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
for name in learning-gaps learning-gap-issues learning-gap-idf; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
pnpm exec vp test run learning-gaps
```

## Phase 4 批学习的审批与衰减

在同级固定 Rust 检出并已有 Cargo 缓存的情况下执行。每一组用新的临时目录和真实 `SemanticLearner::run_cycle`，每一轮重设头缓存。常规样本运行后重新打开词表，检查墙钟范围、报告、项数与 f32 原始位型。TS 侧以递增的显式秒数验证周期边界，绝对墙钟不写入样本。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
for name in learning-cycle learning-cycle-issues; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
```

[常规组](../../fixtures/golden/phase-4/learning-cycle.json) 的 `cases` 为 34 组、124 轮。`diagnostics` 单列一个零容量仍留两条种子的三轮实验（UP-125）。[问题组](../../fixtures/golden/phase-4/learning-cycle-issues.json) 的 4 条分别展示相反目标、种子和阈值行为。UP-134 每次额外执行 64 遍同分限容实验，只把观测次数写入 stderr，绝不固定这项频数。见 [ADR 0077](../../docs/adr/0077-approved-learning-cycle.md)。

## Phase 4 信念重排与位移保护

[信念生成器](belief-rerank.rs) 使用固定 `739081e6`，用 `Hypothesis::from_records` 和 `Belief::resolve` 检查归属，再调用 `apply_belief_rerank`。输出报告去掉墙钟耗时，保留每项 f32 位型和 ID 次序。43 组普通结果与 6 组 UP-135 越界诊断分开。后者也逐条检查调整后的分数。

[短页生成器](bounded-order.rs) 引用前一脚本，在同一原版入口枚举 4 至 8 项的全部目标排列。原位置 ID 是从 0 起的数字，全部是单项信念，每条记录分值为页长减去目标下标，因此得到任意指定的排序。每种长度的目标按字典序排列。每行存放 12 个实际输出，空格分隔，每个数字表示该位置上记录的原下标。保留越界原始结果。下列命令需已有同级检出与 Cargo 缓存。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
for name in belief-rerank bounded-order; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
```

`pnpm exec vp test run belief-rerank bounded-order` 同时检查当前普通语义、原始失败诊断、形状完整性与大页位移。见 [ADR 0078](../../docs/adr/0078-bounded-belief-rerank.md)。

## Phase 4 四层重排

[常规样本生成器](rerank-signals.rs) 为原版引擎填入合成的单域成员关系和候选页。按服务调用顺序执行未改动的四个 `apply_*_rerank`，导出各层报告和最终次序。[反例生成器](rerank-issues.rs) 覆盖 UP-135 至 UP-138。需要同级源码检出和已填充的 Cargo 缓存。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
cp scripts/fixtures/{belief-rerank,layer-feedback}.rs "$work/examples/"
for name in rerank-signals rerank-issues; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
```

`pnpm exec vp test run rerank-signals rerank-discovery` 检查 81 组正常输入、10 组诊断，以及真实发现输出驱动全部可选层。UP-137 运行 64 次，stderr 的次数会变，JSON 按位型保留两种不同结果。见 [ADR 0079](../../docs/adr/0079-cognitive-rerank-signals.md)。

## Phase 4 召回准入与激活

[召回栈生成器](recall-stack.rs) 复用 `signals::index`、合成信念和投影。调用真实 `recall_pipeline` 与已启用的逐层重排、排除失利者后截断。显式用原版 `TrustConfig` 将时效加分置零，来源为 `agent-interactive` 且信任值为 1。时钟仅用于给同一批假设设置相近的创建时间，角色由原版裁决校验。普通全关沿用 Phase 2 请求预算，结构化或开启任意层时使用加倍且封顶 100 的预算。组合顺序见 `aura.rs:L3733-L3784` 和 `recall_service.rs:L179-L199`。私有编排由脚本按源码顺序调用公开函数。

[证伪诊断](admission-verdicts.rs) 给定初始候选页，单独执行 Rust 的裁决、外部判定、重排、过滤和激活。只输出激活次数差值，保留不利结果。使用同级固定检出和已填充的 Cargo 缓存。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
cp scripts/fixtures/{belief-rerank,layer-feedback}.rs "$work/examples/"
cp -R scripts/fixtures/signals "$work/examples/"
for name in recall-stack admission-verdicts; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
```

`pnpm exec vp test run recall-stack recall-admission recall-verdicts` 对照 36 组正常样本，另验证 6 组 UP-139、27 组已有 Phase 2 页面及独立反例。见 [ADR 0080](../../docs/adr/0080-cognitive-recall-admission.md)。

## Phase 4 维护候选计数

[maintenance-pairs.rs](maintenance-pairs.rs) 在固定上游用默认 128 项 `NGramIndex` 和原始 `CONSOLIDATION_THRESHOLD` 生成 33 组真实计数。阈值两侧的正文用 `jaccard` 搜出，判定与其他样本一样用 `find_similar_pairs`。另有 3 组 UP-140 原始对数。Rust 不指定遍历次序，计数与方向无关。只检验同域索引及计数，后续合并按 [ADR 0081](../../docs/adr/0081-bounded-maintenance-pairs.md) 单独检查。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
for name in maintenance-pairs; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
pnpm exec vp test run maintenance-pairs post-discovery maintenance-cycle
```

可在同一临时目录额外运行规模对照。在仓库根执行，Node 26 沿用工作区依赖。四行结果依次为 `1024 21425`、`2048 37184`、`4096 72665`、`8192 135285`。原始输出仅取计数，压力样本不计入常规 Golden。

```bash
RAYON_NUM_THREADS=4 CARGO_PROFILE_DEV_DEBUG=0 cargo run \
  --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
  --example maintenance-pairs -- --stress > "$work/rust-counts"
node --input-type=module > "$work/ts-counts" <<'JS'
import { maintenancePairs } from "./packages/service-memory/src/maintenance-pairs.ts"
for (const n of [1024, 2048, 4096, 8192]) {
  const texts = Array.from({ length: n }, (_, i) => "Pilot records " + String(i).padStart(6, "0"))
  console.log(n, maintenancePairs(texts).checked)
}
JS
cmp "$work/rust-counts" "$work/ts-counts"
```

以下为额外的产品预算反例。过期记录也要计入同域 `checked`，不同签名仍可能过度重叠。先在仓库根运行 `pnpm run build:packages`，再用实际产物检查两种失败和关闭合并时的正常路径。此例需要对同批高重叠记录重复计算，独立于日常小规模门禁。

```bash
(
  cd packages/service-memory
  node --input-type=module <<'JS'
import assert from "node:assert/strict"
import { Effect } from "effect"
import { previewPostDiscovery, previewMaintenance } from "./dist/index.mjs"
import { maintenanceRow, withGraph, postWindow } from "./tests/post-input.ts"

const input = postWindow(...Array.from({length: 4096}, (_, i) => {
  const content = "Pilot records with a unique item code " + String(i).padStart(6, "0")
  return withGraph(maintenanceRow(String(i), content), g => ({
    ...g, record: {...g.record, validUntil: 12}
  }))
}))
const before = JSON.stringify(input)
assert.throws(() => previewPostDiscovery(input), {
  name: "RangeError", message: "Too many distinct overlapping maintenance signatures"
})
const disabled = previewPostDiscovery({...input, consolidationEnabled: false})
assert.equal(disabled.consolidation.checked, 0)
assert.equal(disabled.records.length, 4096)
const request = {window: input, cycle: "0", insightsEnabled: false}
const failure = await Effect.runPromise(Effect.flip(previewMaintenance(request, () => [])))
assert.equal(failure._tag, "AlgorithmError")
assert.equal(failure.reason, "Maintenance failed during post-discovery")
assert.equal(JSON.stringify(input), before)
console.log("Both limits rejected the full batch, input intact")
JS
)
```

## Phase 4 信念分组压力

[claim-pressure.rs](claim-pressure.rs) 生成 24 组正文分量及 3 组 UP-141 观测。另有两组 `bridges`，直接传入首段、4,096 条单位置位向量与末段，检查原始分量在 3/20 与 3/21 两个相似度下的区别。输入规则固定为六位十进制 ID，前缀依序为 A、B 等单字母重复 12 次，其余按英文模板或中英文交替。每位按先前出现次数累计无向配对，等于严格递增 SDR 在原版分块循环中需要的交集累加次数。成员按实际信念 ID 收集后只比较分量，详见 [ADR 0082](../../docs/adr/0082-bounded-claim-postings.md)。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
for name in claim-pressure; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
pnpm exec vp test run claim-pressure claim-groups
```

另按[信念分组](#phase-4-信念分组)重放 129 批对照。用 `pnpm run build:packages` 构建后，以下 Node 26 压力反例检查超过倒排上限时的两个实际出口，不使用墙钟断言。

```bash
(
cd packages/service-memory
node --input-type=module <<'JS'
import assert from "node:assert/strict"
import { Effect } from "effect"
import { groupMaintenanceClaims, previewMaintenance } from "./dist/index.mjs"
import { maintenanceRow, postWindow, withGraph } from "./tests/post-input.ts"
let seed = 0x13572468
function word(n) {
  let out = ""
  for (let i = 0; i < n; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    out += String.fromCharCode(97 + ((seed >>> 12) % 26))
  }
  return out
}
const rows = Array.from({length: 3072}, (_, i) => {
  const id = String(i).padStart(6, "0")
  return withGraph(maintenanceRow(id, "common " + word(18)), g =>
    ({...g, record: {...g.record, tags: ["topic"]}}))
})
const claims = {namespace: "ops", at: 100, records: rows.map(r => r.evidence.record)}
const before = JSON.stringify(rows)
assert.throws(() => groupMaintenanceClaims(claims), {
  name: "RangeError", message: "Too many overlapping claim postings"
})
const input = {window: postWindow(...rows), cycle: "0", insightsEnabled: false}
let decisions = 0
const failure = await Effect.runPromise(Effect.flip(previewMaintenance(input, () => {
  decisions++
  return []
})))
assert.equal(failure._tag, "AlgorithmError")
assert.equal(failure.reason, "Maintenance failed during discovery")
assert.equal(decisions, 0)
assert.equal(before, JSON.stringify(rows))
console.log("Both budgets rejected the full batch, no verdict requested")
JS
)
```

## Phase 4 重叠归档规则

沿用[归档实验](#phase-4-归档)的取时方式，仅替换当前时钟。先在本地备好锁定依赖。[生成器](archival-pressure.rs) 调用原版归档，检验保留行的完整内容，给出 24 组 ID 对照和 3 组 [UP-142](../../docs/references/upstream-issues.md#up-142) 观察。观察中的 `recordVisits` 由两类完整遍历次数乘以各轮不变的行数推导。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
mkdir -p "$work/examples/archival"
sed -n '1164,1260p' "$work/src/background_brain.rs" | sed 's/chrono::Utc::now/fixture_now/g' > "$work/examples/archival/methods.rs"
cp scripts/fixtures/maintenance-archival.rs "$work/examples/"
for name in archival-pressure; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
pnpm exec vp test run archival-pressure maintenance-archival post-discovery maintenance-cycle
```

[压力测试](../../packages/service-memory/tests/archival-pressure.test.ts) 在同步调用内只统计参数为 `stress-` 前缀 ID 的 `Set.has`，退出时还原。1,024 行在 `eca4026` 为 2,097,152 次，当前为 1,024 次。不把墙钟时间作为门禁。

## Phase 4 批量撤回

[生成器](policy-batch.rs) 复用[单轮撤回](#phase-4-策略撤回)的有序提示和输入，依序调用 `PolicyEngine::retract_hint`。所有请求均为有效、互异的目标。输出撤回顺序、保留身份、行动、状态、因果来源和展示 ID，额外验证 Rust 保存重开后的视图相同。TS 测试只核对内存终态。重复、过时及跨域目标的整批保护见 [ADR 0084](../../docs/adr/0084-atomic-policy-retractions.md)。

```bash
set -euo pipefail
commit=739081e6d9c5ed3b1411f97ac27ea663be36e29f
work=$(mktemp -d)
git --no-replace-objects -C ../aura-memory archive "$commit" | tar -x -C "$work"
cp scripts/fixtures/policy-retraction.rs "$work/examples/"
for name in policy-batch; do
  cp "scripts/fixtures/$name.rs" "$work/examples/"
  for threads in 1 4; do
    RAYON_NUM_THREADS=$threads CARGO_PROFILE_DEV_DEBUG=0 cargo run \
      --manifest-path "$work/Cargo.toml" --frozen --locked --no-default-features \
      --example "$name" > "$work/$name-$threads.json"
  done
  cmp "$work/$name-1.json" "$work/$name-4.json"
  fixture="fixtures/golden/phase-4/$name.json"
  pnpm exec vp fmt --stdin-filepath="$fixture" < "$work/$name-1.json" > "$work/formatted.json"
  cmp "$work/formatted.json" "$fixture"
done
pnpm exec vp test run policy-batch discovery-work policy-retraction
```

放大[发现轮次输入](../../packages/service-memory/tests/discovery-work.test.ts)时，将 32 个原因改为 512 个，保持每两个同标签组成一个原因、全部结果同一标签。分别提交前 1、8、16 个不同目标，保留原版两次本轮投影。使用测试中的 `vi.spyOn` 对 `readPolicyInput` 计数，旧版分别是 3、10、18 次，当前均为 3 次。
