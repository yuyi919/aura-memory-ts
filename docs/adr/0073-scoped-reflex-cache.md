# ADR 0073 · 将锚点缓存限定为单域精确命中

状态：采纳

## 背景与约束

TASK-5.43 对应 doc-1 中 [cortex.rs:L40-L216](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/cortex.rs#L40-L216) 的 SELECTIVE 范围。[aura.rs:L1979-L1989](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L1979-L1989) 和 [aura.rs:L11401-L11410](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L11401-L11410) 向表写入固定或身份锚点。默认认知召回没有使用该表短路检索。[memory.rs:L855-L874](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/memory.rs#L855-L874) 的旧入口在未命中时才查冷索引，属于已排除的封装。需要保留可选钩子，避免缓存错误覆盖、越域或改变默认排序。

## 候选与取舍

- 只用 64 位签名作查找键最接近原表，但 [UP-116](../references/upstream-issues.md#up-116) 证明不同正文可以具有相同 SDR。选择分域创建实例，保留签名、分区、原文和来源 ID。代价是额外内存、严格大小写以及同文多来源检查。
- 每次满载时收集并排序全表会在并列项上引入遍历顺序。通用 LRU 包会引入新的运行时依赖。选择两个保序 Map 管理未命中项和最近访问项。避免 [UP-114](../references/upstream-issues.md#up-114) 和 [UP-115](../references/upstream-issues.md#up-115)，保留新增时的批量淘汰比例。
- 接入默认写入与召回需处理授权、撤回、重启和失效同步。选择由宿主按需显式使用，不为当前业务自动建立缓存。缓存缺失、过期或有歧义时回到正常检索。

## 决策与非目标

1. [领域数据](../../packages/service-memory/spec/memory.lisp) 复用 `MemoryRecord`。加载前检查授权域、正文、有效期、显式锚点资格、有限 f32 强度及三维坐标。文档号为十进制 u64 字符串。完整复制并冻结载荷。域内以记录 ID 更新，禁止把上游常量文档号当成唯一键。非身份且明确取消固定只使缓存失效，未知固定状态不会移除旧项。
2. [签名](../../packages/service-memory/src/cortex-signature.ts) 按 [UP-117](../references/upstream-issues.md#up-117) 固定 Rust 1.100.1 的 64 位小端 `DefaultHasher` 行为。对切片的八字节元素个数与有序小端 u32 值计算 SipHash-1-3，保留顺序、重复和所有 64 位。这里的键不用于长期身份、认证或权限判断。
3. [查询](../../packages/service-memory/src/cortex.ts) 复用默认 SDR 编码。域必须匹配，分区和原文严格相同，且在给定 Unix 秒只有一个左闭右开区间命中。未命中返回 `null`。按文本长度支付编码开销，同文多个 ID 时检查对应集合，最坏扫描一万个候选。管理删除按域与记录 ID 操作，管理方可取回原载荷。
4. 最多 10,000 条。满载新增时移除 1,000 条。重写为新的未命中项，第一次命中加入最近访问队列，此后每次命中移到队尾。只读探测不改统计。保留命中率 f64 和一位小数显示的中点取偶。实例只在单个 JS 运行环境内使用，返回载荷的记录为已冻结的无原型对象，缺失的字段不会从宿主原型得到值，不作跨线程或延迟承诺。未接入任何存储、默认召回或旧版接口。

5. 容量淘汰不表示宿主撤回。最初只保留幸存者，两个同文来源在部分淘汰后会从歧义变成误命中。保留所有已淘汰的正文会使内存失去上限。选择首次淘汰时分配 128 KiB 的 Bloom 过滤器，分别用签名的三个 20 位片段做索引。对任何曾被驱逐的签名和可能重合的签名，都保守回退到冷检索。即使重新插入也不视作完整恢复。过滤器随实例清空而重置，长期高周转可能逐渐失去加速效果。宿主应按完整授权快照重建，不能用分批写入的中间状态对外回答唯一性。

## 可重复证据

基线 `84801fb`，上游 `739081e6`。按[重放说明](../../scripts/fixtures/README.md#phase-4-锚点缓存)用 1、4 线程运行 Rust。对 [35 组常规样本](../../fixtures/golden/phase-4/cortex.json) 检查 19 组原始签名与 16 组真实 SDR、96 个缓存状态。`1/16` 与 `3/16` 分别显示 `6.2%` 和 `18.8%`。[满载新增](../../fixtures/golden/phase-4/cortex-issues.json) 另 1 组对齐，更新、首次命中及三组相同 SDR 仅计 5 组诊断。状态保留 `partial/temp`。

运行 `pnpm exec vp test run cortex sdr` 与 `pnpm run verify`。Node 26.15 与 Chromium 156 分别跑缓存 49 项。覆盖重放、时效相交和交界、作用域、未确认固定状态、无效更新、可变别名和原型字段。未验证其他 Rust 版本、32 位或大端目标、宿主缓存一致性与多线程。

独立 High 初审复现了同文部分淘汰和继承字段两项问题。[两项回归](../../packages/service-memory/tests/cortex-safety.test.ts) 原先错误返回了第二条记录和原型上的固定状态，修复后对部分重新载入与既有返回值也做检查。

`verify` 内的浏览器烟测只构建和检查脚本。额外在临时入口将两个缓存测试的导入切换到 `dist/index.mjs`，用本地断言逐项比较，运行 `node "$work/test.ts"` 和 `pnpm exec vp build "$work" --target es2023 --base ./ --outDir "$work/dist"`。通过本地 HTTP 服务和 Playwright 启动无头 Chromium，要求控制台输出 49 且无页面错误。实测 `PASS Chromium 156.0.8078.79 and Node output identical 49`。含测试及样本的临时 JS 产物 SHA-256 为 `15bd066295ba1187751ef9b5b5bd82dcc00304d3a3d040fa4501078ef9b1df27`，未纳入 CI。

## 回滚与复查条件

宿主可直接停止建立实例并清空已有缓存。引入自动加载、跨进程缓存、冷索引联动或变更目标 Rust 工具链前，复查命中授权、版本过期、签名与容量成本。
