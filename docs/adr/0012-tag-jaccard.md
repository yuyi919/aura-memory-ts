# ADR 0012 · 用可选标签补齐第四路召回

状态：采纳

## 背景与约束

`741f0d5` 的[多路内存召回](0010-in-memory-multisignal.md)只收到正文。上游 [collect_tags](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L215-L269) 能凭标签召回正文没有关键词的记录。TASK-3.9 从 TASK-3.4 拆出这一条信号，保留默认 BM25、下推优先、单模块 Forma 与旧记录形状。

## 候选与取舍

| 选择                                     | 结果                                                               |
| ---------------------------------------- | ------------------------------------------------------------------ |
| 把标签拼进正文                           | 污染分词、词频、平局键和胶囊，放弃                                 |
| 另建标签服务和持久化倒排                 | 节省部分重复计算，但要同时维护更新、有效期和分区规则，当前规模暂缓 |
| 随记录保存原始列表，在当前视图算 Jaccard | 只新增一个可选字段，标签单独投票，扫描成本与可见标签总数相关，选用 |
| 每次打开数据库都迁移                     | 写入逻辑简单，但普通读者也会失去旧版兼容性，放弃                   |
| 首次显式写入标签时升级                   | 升级与写入同成败，旧库可以继续无标签读写，需要逐事务识别版本，选用 |

## 决策与非目标

1. [Forma 记录](../../packages/service-memory/spec/memory.lisp)新增 `tags?: readonly string[]`。数组保持顺序、重复、大小写和空串。外部 `remember` 最多 50 项，按原值拒绝四种保留标签。错误原因保留 Rust 原文，其中的 `capture_consequence()` 指上游入口。内部已存记录允许携带保留标签。`remember`、`decodeRecord`、SQLite 回读和受检下推页均拒绝未配对代理码元和非字符串元素。自定义 `Storage.read` 直接向排名提供已验证的记录，适配器负责校验。内存保存时复制并冻结数组。
2. [多路排名](../../packages/service-memory/src/multisignal.ts)仅看本次同域有效记录。按 Unicode White_Space 切查询词，逐词小写并去重。上游[标签键](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L1934-L1943)保留大小写。分子是命中的原始标签去重数，分母是小写标签与查询词的并集大小。按 `f32` 评分，平局取正文键和 ID。按 SDR、BM25、MinHash、标签顺序丢弃空路后等权 RRF。无标签时维持三路结果。胶囊只装正文。
3. [SQLite](../../packages/infra-storage-node/src/sqlite.ts) 扩展 [ADR 0009](0009-node-sqlite-fts5.md) 的版本识别。在事务内校验库头和两张表的定义，仅支持本仓生成的专用格式。初始版本仍为 v1。首次显式写入 `tags`（含 `[]`）时，同一事务增加可空 `tags_json TEXT` 列，将版本置为 2，插入记录并维护 FTS。失败时一并回滚。两条读取路径都区分 SQL NULL 和 JSON 空数组，损坏数据报 `StorageError`。自定义存储须保留标签或在写入前明确拒绝。
4. BM25、MiniSearch 和 FTS5 仍只检索正文。`Storage.search` 继续优先。持久化四路使用 `sqliteStorage(path, { pushdown: false })` 搭配 `MultiSignalAlgorithm`。未增加嵌入、图、信任或标签持久化索引。

## 可重复证据

- Linux x64、Rust 1.100.1，按[复现步骤](../../scripts/fixtures/README.md)运行 `739081e6d9c5ed3b1411f97ac27ea663be36e29f`。双跑 18 组查询及 10 组真实外部写入，原始输出分别逐字节相等。既有 27 组三路样本也逐字节复现。`["OPS"]` 不会命中 `OPS`，`["ops","FOO"]` 查询 `ops foo` 得 `0.5`。Node 26.15.0 与 Chromium 156 逐项核对 29 条 SDR、20 条 BM25、22 条 MinHash、34 条标签和 44 条融合命中，以及写入结果。
- `pnpm run build:packages` 后运行 `pnpm exec vp test run packages/service-memory/tests/tags.test.ts packages/infra-storage-node/tests` 和 `pnpm run test:packages`。旧适配器能回传写入参数却在重开后丢失全部标签。修复后重开四路顺序及分数与上游一致，含相同 ID、异域、未来和过期干扰。另用 `741f0d5` 产物建立 v1 文件，在新适配器执行普通写入、重复 ID 失败、首次带标签写入，观察到版本依次为 1、1、2，原有行号不变。旧产物再开 v2 返回 `StorageError`。
- [存储反例](../../packages/infra-storage-node/tests/tags.test.ts)覆盖活动连接跨版本读取、延迟外键导致提交失败、伪造版本、无效 UTF-8 和非法 JSON。未验证多进程同时抢写、掉电恢复或外部存储对标签的实现。

## 回滚与复查条件

写入标签前备份需要保留旧版读取能力的库。升级后需使用支持 v2 的适配器，旧程序无法重新打开。回退检索可直接选 BM25。回退存储实现前先保留新写数据并从 v1 备份恢复，禁止只改版本号。若标签扫描成为热点、需要隐藏标签或准备扩展下推，先用同一批样本复查统计、权限和隔离。
