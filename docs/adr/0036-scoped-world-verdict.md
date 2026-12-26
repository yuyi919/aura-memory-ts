# ADR 0036 · 把外部事实判定绑定到单域中的明确目标

状态：采纳

## 背景与约束

TASK-4.19 核对 [belief.rs:L168-L206](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L168-L206) 的事实判定和 [ADR 0034](0034-belief-resolution.md) 的内部共识。共识决定哪种解释占优，外部证据决定信念是否被证伪。上游公开写入可越域改变事实判定并跨重启保留。结果词与信任方向相反时又总是优先确认。

## 候选与取舍

- 继续解析记录 ID、原始或带前缀的信念 ID 会把授权责任交给全局反查和图连接。按 [UP-024](../references/upstream-issues.md#up-024) 的实验，即使图连接失败也会改写另一域。
- 只按结果词或只按信任值都要任意丢弃一个明确的相反信号。按 [UP-025](../references/upstream-issues.md#up-025) 保留原始样本，冲突时拒绝计算。未识别的词仍可由有符号的信任值定向。
- 选择无副作用的单目标预览。域、信念 ID 分开传递，结果和撤销都要与目标逐项相等。宿主能在授权、核实来源、处理并发后再决定是否应用。数据快照直接调用描述符中的访问器，避免它自己的 `call` 属性改变读取结果。这不能隔离任意代理或执行不受信任的脚本。

## 决策与非目标

- [`previewConsequence`](../../packages/service-memory/src/verdict.ts) 使用 [consequence.rs:L37-L82](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/consequence.rs#L37-L82) 的 14 个整词和有符号 32 位整数。按 Rust 空白去除两端空格，仅折叠 ASCII 大小写。未知词且信任为零时无结论。沿用服务的 `hasText` 输入约束，拒绝只有空白或 BOM 的文本、非法 Unicode、冲突、错误目标和多余的可枚举字段。
- 保留 [belief.rs:L394-L451](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L394-L451) 的转移。支持只能确认 `EvidenceDebt`，反驳可以推翻已确认状态。重复支持、无结论及内部共识都不能解除 `Refuted`。`previewRefutationClear` 需要非空理由，明确撤销只能让证伪回到待验证。`needsVerification` 对应 `should_abstain()`，仅对待验证状态为真。为假时仍要区分证伪和确认。
- 调用方提供已授权的当前快照和可信来源。本轮不做身份认证、自然语言推理、反查、存储、清除记录级反驳标签或修改召回。`belief.rs` 仍有未实现的引擎路径。

## 可重复证据

- [复现命令与固定提交](../../scripts/fixtures/README.md#phase-3-信念事实判定)在 Linux x86-64 用单线程和四线程分别生成 36 组状态样本、9 组新增诊断。后者只说明上游行为。
- `pnpm exec vp test run verdict` 在 Node 26.15.0 覆盖原始样本及 7 组独立业务反例。相同断言也在 Chromium 156 对打包导出运行。`node scripts/smoke-packages.mjs` 验证隔离消费方、声明和浏览器构建。
- 未模拟跨进程写入竞争，未对外部证据真实性提供保证。

## 回滚与复查条件

宿主无法证明域、目标或证据来源时，停止提供判定预览，不用自由链接回退。引入持久化判定前复查目标授权、版本比较、跨域拒绝和撤销审计。上游修订极性优先级时重新回放两组冲突样本。
