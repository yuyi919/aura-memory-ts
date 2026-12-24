# ADR 0020 · 在时态内存中显式跟踪召回会话

状态：采纳

## 背景与约束

[时态查询](0016-temporal-recall.md)已有单页激活，[来源重排](0017-provenance-credibility.md)会改变返回次序。TASK-3.18 要让分次查询激活的记录也能互相关联。上游在[激活时](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L857-L899)跟踪原始页面的前十条，再在[会话结束或清理时](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/graph.rs#L14-L159)强化同域连接。公开查询、宿主授权和存储契约各有边界。

## 候选与取舍

| 选择                                                | 收益                                                   | 代价与结论                                                                       |
| --------------------------------------------------- | ------------------------------------------------------ | -------------------------------------------------------------------------------- |
| 由普通查询携带会话 ID                               | 调用点少                                               | 透传请求可混入其他用户的会话，所有查询解码器都要考虑副作用。放弃                 |
| 每个会话对象单独保存成员，并启动定时器              | 容易按对象释放                                         | 同一对象跨实例会泄漏成员，不同对象也无法共享同一实例的进度。定时器需要宿主。放弃 |
| 宿主显式绑定 ID，时态实例持有缓冲区，显式结束或清理 | 可复用现有提交点和 Effect 时钟，支持多次查询及只读回看 | 需要宿主划分权限、控制规模并安排清理。选择此项                                   |

## 决策与非目标

1. [makeRecallSession](../../packages/service-memory/src/api.ts) 只绑定字符串，实例内精确匹配，不去空格。空串是有效的上游键。宿主要分配相互隔离的会话键，不能把外部传入的值直接当作授权。每次获取 [makeTemporalMemory](../../packages/service-memory/src/temporal.ts) 都从空缓冲区开始，释放后不恢复。普通调用不入会，`recallAsOf` 保持只读。
2. [Forma](../../packages/service-memory/spec/memory.lisp) 将可选键传给原有激活步骤。仅在提交激活时并入前十个 ID，来源调整在此之后。空命中仍创建或刷新会话。读失败或激活前中断不登记，提交后中断不回滚。若查询尚在等待模型时结束会话，随后提交的激活会开启同键的新会话。结束和清理都在同步内存操作中完成。
3. [SessionTracker](../../packages/service-memory/src/session.ts) 按命名空间与 ID 去重。结束时移除缓冲区，`None` 对应上游的空映射。已跟踪但为空的会话返回两项均为 0 的 `Some`。`sessionRecords` 计入已跟踪的缺失 ID，`pairsStrengthened` 只计仍有两个端点的同域无序对。统计覆盖该键下所有域，不能按单域向外披露。
4. 单页与会话各自执行一次 `f32` 递减增益。每对边由先访问端点的当前值计算，两端写入同一结果，每个方向独立保留已有类型，缺失时写入 `coactivation`。外部节点配置只含权重，不推断类型。Rust 的 `HashSet` 在非对称输入上两种方向均可出现。TS 固定按第一次激活顺序访问，清理时按会话建立顺序执行。回放分别核对两个实际输出，不保证与某一次随机遍历相同。
5. `cleanupStaleSessions()` 将 Effect 时钟读数按上游 `Duration::as_secs_f64` 分别转为整秒加小数部分，再判断两次**浮点秒差**是否严格大于 1800。恰好相距 1800000 毫秒时，舍入可能使会话过期。直接比较原始毫秒会改变上游结果。没有后台计时器，查询也不会隐式触发清理。上游此路径没有 50 条自动关联上限，同域 `n` 条记录最多处理 `n(n−1)/2` 对。宿主应限制会话跨度和规模，避免长时间占用执行线程。标签自动关联、删除、合并与图持久化另行处理，`graph.rs` 仍计部分实现。

## 可重复证据

- 基于 `f0e2489`，在 Linux x64 使用 Rust 1.100.1 和固定上游 `739081e6d9c5ed3b1411f97ac27ea663be36e29f`，按[重放说明](../../scripts/fixtures/README.md)核对原始输出。执行 `pnpm --filter @aura-memory/service-memory run generate`、`pnpm run build:packages`、`pnpm exec vp test run packages/service-memory/tests/session.test.ts packages/service-memory/tests/session-page.test.ts packages/service-memory/tests/session-clock.test.ts` 和 `pnpm run test:packages`。
- Node 26.15.0 与 Chromium 156 各回放 18 组[跟踪器样本](../../packages/service-memory/tests/session.test.ts)和 3 组[公开流程](../../packages/service-memory/tests/session-page.test.ts)，严格比较边权位模式、关系类型、统计、命中、顺序、分数及激活次数。公开流程共有 31 步、59 条命中。`draft` 由第十降至第十一，仍参加原页的 45 对强化。单独查到 `post` 后，同一会话有 11 个成员和 55 对。
- [27 组时钟对照](../../packages/service-memory/tests/session-clock.test.ts)向原样摘取的跟踪器注入标准库时间。9 组精确半小时中，起点 `1000001` 与 `2147483000004` 毫秒的秒差为 `1800.0000000000002` 与 `1800.0000002384186`，Rust 均清理。起点 `1118` 与 `1128` 毫秒直接除以 1000 时有 6 组时间戳相差一个浮点单位，改为先分解整秒和余数后逐项相等。测试针对 Effect 的毫秒精度，未覆盖亚毫秒宿主。
- `quartz` 与 `pine` 分次各命中一条。第一次结束后仍各自命中，第二次结束后两侧均多命中对方，分数为 `0.02486249804496765`。没有评估大规模会话的延迟或多用户权限系统。
- [真实时间清理](../../scripts/fixtures/session-expiry.rs)使用未经替换的上游时钟。两个进程分别等待 1801 秒，原始输出逐字节一致。旧会话移除且只新增一对 `coactivation`，空页刷新的会话及新建会话仍可结束。两端另回放这一组，共计 49 组。

## 回滚与复查条件

停用会话门面，重新获取无历史的时态实例可清除已形成的内存连接。仅结束会话会继续强化连接。若引入持久化、跨实例会话、删除或并行写入，先复核键的归属、时间来源、边覆盖与原子提交。出现跨域连边、重复结算或排序偏移时，保留操作次序和原始边权，暂停对应装配。
