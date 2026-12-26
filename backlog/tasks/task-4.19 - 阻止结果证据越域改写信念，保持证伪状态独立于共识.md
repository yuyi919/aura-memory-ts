---
id: TASK-4.19
title: 阻止结果证据越域改写信念，保持证伪状态独立于共识
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T10:38:34Z'
updated_date: '2026-12-26T10:47:50Z'
labels:
  - phase-3
  - belief
  - consequence
  - scope
milestone: m-0
dependencies:
  - TASK-4.3
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L168-L206
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L394-L451
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/consequence.rs#L37-L82
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L2022-L2098
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L2179-L2241
documentation:
  - docs/adr/0036-scoped-world-verdict.md
  - docs/references/upstream-issues.md
parent_task_id: TASK-4
priority: high
ordinal: 68000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Phase 3 收口前补齐 belief.rs 的外部事实判定。固定原版公开 capture_consequence 在合法域名间越域确认或证伪并持久化的反例。对授权的单个信念与外部结果做纯计算，严格校验域和信念标识，不解析自由链接或写回。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 同域合法事件的极性、状态、是否改变、是否待验证与原始 Rust 样本逐项一致。
- [x] #2 拒绝不同域、不同信念及明确结果与方向相反的信号，保留重开对照。
- [x] #3 不以重复支持、共识胜出或无结论清除既有证伪。只有明确撤销可将证伪恢复为待验证，不接入存储写入。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
保存真实临时库与同域控制样本，独立复核极性词和 trust 符号冲突。固定 Rust 验证初态、确认、证伪、普通支持不能清除证伪、显式撤销后须重新验证。用单独的产品套件验证授权边界及状态隔离。记录 ADR 和 UP-024/025，运行双端、本地及独立 High 审查。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
固定 Rust 1/4 线程双跑逐字节一致，36 个合法状态输入零偏差，另有 9 个临时库观察。UP-024 的 4 次越域写入在重启后保留，UP-025 两组冲突均被原版判为支持。产品只提供同域同信念的纯预览。High 初审发现 getter 自定义 call 可伪造目标，先红灯复现再改 Reflect.apply。6c250fb3 复审 Go，另验 6,150 个合法输入与 2,100 个冲突。Node 26 和 Chromium 156 双端 43 + 114 项通过。pnpm peers check 无冲突，verify 13/13，89 文件 1,593 项通过。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
同域外部结果与显式撤销分开处理，证伪不受共识、普通支持和重复反馈影响。保存跨域及信号冲突诊断，不引入自动持久化写入。
<!-- SECTION:FINAL_SUMMARY:END -->
