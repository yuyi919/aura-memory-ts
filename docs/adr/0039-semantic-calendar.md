# ADR 0039 · 基于一次时钟采样解析语义日期

状态：采纳

## 背景与约束

TASK-5.9 为 TASK-5.1 补齐 [semantic/temporal.rs:L20-L51](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/temporal.rs#L20-L51) 的时间辅助能力。原版解析、展开区间和计算日权重时分别读取宿主本地日期。跨午夜或时区会导致同一请求内的参照日不同。遵守 [ADR 0029](0029-fact-preservation.md)，保留固定日的原始真值和数值边界，并单独验证高层文本修正。

## 候选与取舍

- 跟随机器本地日期会让浏览器与服务端各自推断时区。选择读取一次 Effect Clock，默认 UTC，允许显式给出业务时点的 UTC 偏移分钟数。地区、夏令时和历史偏移由宿主确定，核心只处理公历日期。
- 逐个替换模式会再次改写替换结果。引入自然语言日期库会改变语法及滚动窗口。沿用固定版 38 个英文模式，按词界和完整短语单次解析，复用已有的 Unicode 16.0 词字符与数字表。英文大小写及开尔文符号只在模式字面量内展开。整条表达式启用忽略大小写会让 Unicode 17 宿主把 U+A7D2 和 U+A7D4 带入旧词表。
- 直接用 `2 ** x` 在本地默认 Node 符合参考，但更换 V8 幂运算路径会出现末位差异。选择复用[已有指数表及融合乘加](../../packages/service-memory/src/belief-exp.ts)，为固定底数 2 保留 `ln(2)` 尾数和极小值舍入。参考已有 MIT 授权的 [Arm v23.01](../../packages/service-memory/THIRD-PARTY-NOTICES.md)，无新增依赖。

## 决策与非目标

- [`resolveTemporal(text, offsetMinutes)`](../../packages/service-memory/src/semantic-temporal.ts) 每次运行 Effect 只取一次毫秒数。偏移是东正西负、绝对值小于 1,440 的整数。采样先向下取整到毫秒，再按偏移确定业务日。日期及展开结果支持 `0000-01-01` 至 `9999-12-31`。越界、无效时钟、偏移或非法 Unicode 返回 `InputError`。
- [semantic/temporal.rs:L57-L118](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/temporal.rs#L57-L118) 定义滚动、首尾均含的日区间。`last week` 为前 7 天，`past week` 加上今天，`this month` 为含今天的 30 天，`last year` 为前 365 天。[semantic/temporal.rs:L204-L220](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/temporal.rs#L204-L220) 的上次、下次同星期都严格跨 7 天。`resolved` 解析全部匹配，`dates` 只展开首个范围，`date` 尝试从结果提取首个形似日期的片段。按 [semantic/temporal.rs:L242-L252](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/temporal.rs#L242-L252) 首次匹配无效就返回 `null`，不向后猜测。
- [UP-029](../references/upstream-issues.md#up-029) 保护标识符、名称和未支持的部分短语。[UP-030](../references/upstream-issues.md#up-030) 将单日与后续时段作为整体，保留其间的水平空白，昨晚归前一天。换行开始新片段，多词模式内部仍用单个空格。[UP-031](../references/upstream-issues.md#up-031) 多范围按原文顺序，不随散列表变化。这些修正只有一套产品实现。
- `temporalRecencyWeight(date, today, halfLifeDays)` 接收解析时返回的 `today`，不再次读取时钟。严格四位年份与有效公历日期，只接受有限正半衰期，非法输入同步抛出 `RangeError`（[UP-032](../references/upstream-issues.md#up-032)）。未来为 1，其余按 [semantic/temporal.rs:L254-L268](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/temporal.rs#L254-L268) 计算 `2^(-日差/半衰期)`。不截断到单精度，不复用按秒计算的信任衰减。
- 当前是显式调用的查询辅助函数，不自动改写记忆或召回，不承诺解析所有语言、自然周月或复合时间语法，也不实现上游未注册的 `Month` 分支。由于上述修正，`semantic/temporal.rs` 记为 `partial/temp`。

## 可重复证据

- 按[夹具步骤](../../scripts/fixtures/README.md#phase-4-语义日期与权重)复现 `739081e6`，仅替换本地日期读取。Linux x86-64、rustc 1.100.1、glibc 2.41，1 和 4 线程原始结果一致。57 组文本、894 个展开日期及 51 组权重（包括 64 位字样）与原版一致。14 个原版异常观察和 128 次多范围实验另计。
- `pnpm exec vp test run semantic-t hypothesis`、`pnpm run verify`。Node 26.15 与 Chromium 156 运行相同 118 项日期检查。覆盖 1900、2000 和 2100 年、同星期、月年滚动、无效日期、跨午夜、非整毫秒、超出日历及非正半衰期。
- 对 2,905,112 个二进制双精度指数输入，TS 在 Node 默认与 `--no-use-std-math-pow` 下均零偏差。直接对照宿主幂运算分别差 0 和 200,712 项。后者是切换 V8 算法的实测，不能推断某一操作系统的偏差数。重放 [ADR 0033](0033-hypothesis-scoring.md) 的 3,175,116 个信念指数输入零偏差。未对所有二进制双精度输入或其他 Rust 数学库作等价证明。

## 回滚与复查条件

宿主可停止调用日期解析并继续使用原始查询。更换参考数学库、正则表、日历范围或接入语义扩展时重跑日期及信念两组数值扫描、跨时区用例和问题观察。不得通过恢复重复替换或放宽数值断言消除失败。
