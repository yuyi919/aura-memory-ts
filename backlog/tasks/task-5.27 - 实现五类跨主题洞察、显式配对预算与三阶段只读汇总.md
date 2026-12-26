---
id: TASK-5.27
title: 实现五类跨主题洞察、显式配对预算与三阶段只读汇总
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T15:44:30Z'
updated_date: '2026-12-26T16:00:36Z'
labels:
  - phase-4
  - insights
  - cross-domain
milestone: m-0
dependencies:
  - TASK-5.26
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L51-L89
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs#L407-L786
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L265-L280
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L636-L642
documentation:
  - docs/adr/0057-cross-domain-insights.md
parent_task_id: TASK-5
priority: high
ordinal: 90000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
完成 TASK-5.3 的纯规则洞察。核实双向因果标记、不同连接权重、主题间弱桥计数、访问速度、偏好分组和决策冲突。保持单域，只读，不接入维护服务或改动公开存量契约。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 五项跨主题检测与三阶段汇总均可从固定的 Rust 真值重放；保留 f32 与时间边界、Unicode 文案与散列表变体的确定性顺序。
- [x] #2 因果边不得伪装成跨域巧合，连桥计数不依赖单向或双向存储，原始问题和 TS 纠正分开验收。
- [x] #3 无隐式宿主读取与写入；高成本配对有显式上限和完成标志。大窗口与倒序输入结果相同。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
固定同一上游快照和时钟重放 detect_phase2、detect_all 与五个独立检测器。保留散列顺序影响实际结果的原始反例。复用现有 f32 重要性和 Jaccard；按精确端点、确定顺序与独立配对上限处理高扇出窗口。加入千条以上压力、授权失败和只读验证。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
UP-072 至 UP-076 和补充 UP-067。56 组最后阶段、5 组三阶段对照共 207 条记录 59 项报告零偏差，另存 12 组原始诊断各 256 次。三种检查上限独立，双空标签决策沿用原版规则。1,100 条疏密与恰满 5,000 对通过。首审发现 u32 截断，完整 Rust 检测器 3 组原始大簇对照与 TS 修正均已验证。双端 Phase 4 各 1,048 项。verify 13/13、2,640 项，独立 High Go。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
完成五项跨主题检测和同域只读三阶段汇总。insights.rs 14 项与汇总均已覆盖，维护服务留在 TASK-5.3。
<!-- SECTION:FINAL_SUMMARY:END -->
