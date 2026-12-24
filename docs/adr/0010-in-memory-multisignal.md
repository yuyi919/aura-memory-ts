# ADR 0010 · 显式选择三路内存召回

状态：采纳

## 背景与约束

`aa03d9d` 的纯 TS BM25 在[冻结题集](../../fixtures/evaluation/README.md)上漏掉两条连续中文查询。TASK-3.2、TASK-3.3 和 TASK-3.8 需要先复现固定上游的候选列表和直达 RRF，单独衡量相关性。按 [ADR 0004](0004-forma-effect-service-isolation.md)、[ADR 0006](0006-vertical-delivery.md) 和 [ADR 0008](0008-lexical-default-and-storage-search.md) 保留一个 Forma 编排入口、既有服务契约、纯 ES2023 与跨端默认 BM25。

## 候选与取舍

| 方案                                         | 取舍                                                                                                 |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 增加分词、模糊匹配或改用第三方 MinHash       | 能扩展匹配，但无法直接复用上游的字节窗口、固定系数、投票和逐路真值。暂不引入第二套分词或随机数生成器 |
| 每次查询都重新编码所有记录                   | 实现简单，连续 `recall` 和 `contextCapsule` 要重复生成稀疏位和签名                                   |
| 每个算法实例只保留最近一组可见记录的内存索引 | 选用。可复用成本较高的编码，保留一次线性比对和集合变化时的重建开销。无需改变写入接口或持久化结构     |
| 立即将三路融合设为默认                       | 样本总体相关性提高，但两个原有首位直答退化，分数语义和资源成本也变化。只做显式选项                   |

## 决策与非目标

1. [MultiSignalMemory](../../packages/service-memory/src/layers.ts) 组合 `InMemoryStorage` 与 `MultiSignalAlgorithm`。`createMemory()` 仍用 BM25。`Storage.search` 存在时权威返回完整页面，未提供时才走 `read → Algorithm.rank`。不拿下推页补算其他信号。无需修改 `Storage`、`Algorithm`、Forma 或共享契约。
2. [内存索引](../../packages/service-memory/src/multisignal.ts) 先按命名空间和 `[validFrom, validUntil)` 选择记录，再建索引。只比较有序 ID 和正文，命中从本次可见记录取回，避免复用旧的时间或分区。拒绝重复可见 ID。可见集合变化时重建，不保留多份分区缓存。BM25 仍按请求统计，词频和倒排复用见 [ADR 0011](0011-scoped-lexical-index.md)。与上游先搜索再放宽候选池的差异仅在多域或不可见数据混杂时出现，本轮真值范围是同一可见集。
3. [MinHash](../../packages/service-memory/src/ngram.ts) 按整句小写、非字母数字分隔、单空格拼接，切 UTF-8 **字节**三元组，短串整体取哈希。复用 XXH3，导出上游锁定的 128 对系数，按 u64 回绕和模素数运算。每个签名位置单独投票。重复 ID 必须先删除再添加，防止上游重复投票。分词与整句小写共用 Unicode 18 数据，Sigma 上下文也覆盖标点和组合符。
4. [SDR](../../packages/service-memory/src/sdr.ts) 在 Unicode **标量**上编码。Full 共 65536 位，前 4096 位为保护区。Lite 共 16384 位，前 1024 位为保护区。密度上限为各区的 1/8。超限先按哈希的确定性排名采样，再按位置去重。当前记录只有普通区，查询编码两区。倒排按 `2 × limit` 选稀有位和候选池，再用稀疏 Tanimoto 排名。等长桶跨过截断点时，稳定排序会改变重叠计数，按固定 Rust 版本复现[选择顺序](../../packages/service-memory/src/inverted-index.ts)，保留 [MIT 许可](../../packages/service-memory/THIRD-PARTY-NOTICES.md)。
5. [上游直达融合](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L1661-L1705) 按 SDR、BM25、MinHash 的顺序移除空路。各路最多 `limit` 条。按从 1 开始的名次累加 `1 / (60 + rank)`，除以 `非空路数 / 61`，每步舍入到 `f32`。最终按分数降序、正文 XXH3-64 升序和 ID 的 UTF-8 字节序截断。三路都居首时，原值为 `0.9999999403953552`。
6. 不含自定义哈希数、同义词、全量配对、历史编码、文件索引、标签、嵌入、图扩散、信任时效或认知重排。完整的多路召回任务仍开放。按[文件级进度口径](../REWRITE_STANDARDS.md)将四个新触及的 Rust 文件列为 `partial/temp`。

## 可重复证据

- 从 `teolex2020/aura-memory@739081e6d9c5ed3b1411f97ac27ea663be36e29f` 按[复现步骤](../../scripts/fixtures/README.md)在 Linux x64、Rust 1.100.1 各运行两次，原始输出逐字节相同。`pnpm run verify` 严格核对 15 组 MinHash、14 组双区 SDR、11 组倒排、21 题与 6 个额外融合用例。21 题的 SDR 63、BM25 53、MinHash 60、融合 63 条 ID 和分数逐项相等。
- [截断反例](../../packages/service-memory/tests/multisignal.test.ts)按 `z` 至 `f` 写入 21 条相同正文，限量 1。SDR 初选前 20 条，再按 ID 选出 `g`，其余两路选出 `f`。倒序时三路均选 `f`。两次融合首位都是 `f`，分数分别为 `0.6666666269302368` 和 `0.9999999403953552`，均与 Rust 一致。
- Node 26.15.0、pnpm 12.29.0、TS 7.1.2、Vite+ 1.10.0、Effect 4.2.1 下运行 `pnpm run eval:multisignal`。40 条记忆上，BM25 和三路的首位直答分别为 15/21、17/21，Recall@3 为 0.7222、0.8571，nDCG@3 为 0.7263、0.8464。`q05`、`q12` 首位均找回中文直答，也都在预算 64 的胶囊里带入一条无关记录。`q07` 和 `q10` 首位退化。详见[逐题分析](../../fixtures/evaluation/README.md)。
- 按[独立消费步骤](../../packages/service-memory/README.md)运行 Node 和 Chromium 156.0.8078.79，原 41 组回归通过，新增 27 组三路查询的 70 条融合命中与 Rust 相等。示例业务脚本 gzip 后默认 51.82 kB，显式三路 56.63 kB，均另有入口 1.17 kB。默认构建的源映射不含 MinHash、SDR、倒排和融合模块。常规 CI 只构建浏览器产物并检查语法。未验证其他浏览器、大库吞吐或长时间内存占用。

## 回滚与复查条件

切回 `Bm25Memory` 或无参客户端即可，无数据迁移。更换 Rust 工具链、字符表、随机系数或索引结构前，重跑真值和截断反例。扩大语料、校准误召回、评估索引重建和内存成本后再讨论默认值。若需要组合持久化下推与其他召回路，先评审候选完整性和契约变更。
