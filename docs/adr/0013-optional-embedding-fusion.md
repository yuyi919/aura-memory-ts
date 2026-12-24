# ADR 0013 · 显式装配向量钩子与四种 RRF 融合模式

状态：采纳

## 背景与约束

`0e9e7e8` 已能在可见记录中收集四路候选。TASK-3.10 对应 TASK-3.4 的第一项验收。按 [ADR 0004](0004-forma-effect-service-isolation.md) 和 [ADR 0006](0006-vertical-delivery.md)，首次需要模型调用时才在同一 Forma 模块引入 `LLM`。doc-1 仅保留 `embedding.rs` 的可选钩子，默认记忆流程仍须离线运行。使用原有 `Storage`、`Algorithm` 和客户端签名。

## 候选与取舍

| 选择                                 | 收益                                     | 代价与结论                                                 |
| ------------------------------------ | ---------------------------------------- | ---------------------------------------------------------- |
| 由调用方传入已排序的 ID              | 可直接复用外部服务                       | 无法校验向量精度、候选范围和同分顺序，暂缓                 |
| 读取时自动为全部记录计算             | 不必在写入时维护状态                     | 会把历史正文传给提供者，持续增加调用成本，放弃             |
| 把向量加进公开记录和数据库           | 重启后可直接查询                         | 需约定模型、维度、迁移、删除和重建，超出当前选择性移植范围 |
| 显式组合服务，在写入后维护实例内向量 | 保持原契约与下推优先，提供者可以单独替换 | 重开后只能用词法召回旧记录。选择此项                       |

## 决策与非目标

1. [Forma](../../packages/service-memory/spec/memory.lisp) 定义 `LLM.embed(text, kind)` 的 Effect 契约，区分 `document` 和 `query`。只有显式装配 [withEmbeddings](../../packages/service-memory/src/embedding-layer.ts) 才调用钩子。`DefaultNoopLlmLayer` 返回 `None`。宿主负责提供者的权限、资源、超时和模型版本。核心不接入模型 SDK。`Storage.search` 有完整排名权，启用下推时不向钩子发送正文或查询。
2. 成功保存后快照记录和标签。按域和 ID 标记本次提交，旧回调不能覆盖随后成功保存的记录。提供者无结果、抛错、返回失败或无效向量时保留已提交的记录，缺失信号走词法路径。提供者异常只记录固定警告，保留中断和存储错误。若调用方中断发生在提交之后，重试前先确认记录是否已存在。允许覆盖的自定义存储须保证 `save` 成功返回顺序符合提交顺序。
3. [向量索引](../../packages/service-memory/src/embedding.ts)按实例和命名空间隔离。沿用 [ADR 0010](0010-in-memory-multisignal.md) 的可见集，域、ID 与正文都匹配才进入候选。没有可见向量时不请求查询向量。每域内维度一致，数值转换为有限 `f32`，余弦逐步舍入，只留正分，同分按 ID 的 UTF-8 字节序。没有持久化、自动补算、模型下载或外部请求。切换模型须新建实例。
4. [列表安排](../../packages/service-memory/src/fusion.ts)按上游过滤空路。有向量命中时，`equal` 每路一票，`family` 将全部词法路先合成完整的未归一化列表再与向量各投一票，`embedding_only` 只用向量，`bm25_embedding` 只用非空 BM25 和向量。四种模式在向量列表为空时均使用全部非空词法路。最终 RRF 按名次、正文平局键和 ID 排名。未加入图扩散、信任时效或重排。

## 可重复证据

- 按[生成步骤](../../scripts/fixtures/README.md)在 Linux x64 用 Rust 1.100.1 对 `739081e6d9c5ed3b1411f97ac27ea663be36e29f` 各运行两次，原始输出逐字节相同。`pnpm run build:packages` 后运行 `pnpm exec vp test run packages/service-memory/tests/{embedding,embedding-layer,fusion}.test.ts packages/infra-storage-node/tests/embedding.test.ts` 和 `pnpm run test:packages`。
- 共 38 组输入。16 组直接比较向量写入及查询，8 组用真实 `Aura::set_embedder` 对照文档和查询调用顺序、已保存正文及命中正文。10 组四路查询与 4 组独立列表各重放 4 种模式，逐项比较原始向量命中、120 份待融合列表和 142 条最终命中。合计 80 次对照在 Node 26.15.0 与 Chromium 156 上均通过。钩子样本不比较随时间变化的信任分数。
- `[1,1]` 对自身的余弦为 `1.0000001192092896`，截到 1 会改变原始分数。`alpha` 的旧排名为 `a,b,c`，加入固定向量后 `equal` 返回 `b,a,c`，`family` 返回 `b,a,d`。模拟记录间的向量只验证算法，尚未评估实际模型的检索质量。
- [服务测试](../../packages/service-memory/tests/embedding-layer.test.ts)复现旧向量迟到覆盖新向量、异步期间适配器改动返回行、继承数组元素被误当坐标。改为保存完成时冻结、按提交占位、验证自有元素后通过。[SQLite 重开](../../packages/infra-storage-node/tests/embedding.test.ts)验证原记录保留且旧正文没有发送给提供者。

## 回滚与复查条件

移除 `withEmbeddings` 或使用 `DefaultNoopLlmLayer` 即可回到无向量路径，无数据库迁移。若出现跨域影响、过期向量、未解释的舍入差异或模型调用越界，停用该装配并保留失败输入。计划增加后台补算、跨进程向量持久化或跨域查询前重新评估。
