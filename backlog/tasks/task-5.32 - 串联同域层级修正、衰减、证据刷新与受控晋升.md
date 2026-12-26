---
id: TASK-5.32
title: 串联同域层级修正、衰减、证据刷新与受控晋升
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T17:01:37Z'
updated_date: '2026-12-26T17:16:12Z'
labels:
  - phase-4
  - maintenance
  - lifecycle
milestone: m-0
dependencies:
  - TASK-5.31
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L659-L725
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L970-L1034
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L78-L202
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/trust.rs#L12-L96
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L433-L503
documentation:
  - docs/adr/0062-maintenance-lifecycle.md
parent_task_id: TASK-5
priority: high
ordinal: 95000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
为 TASK-5.3 生成单域初始维护预演。组合现有纯计算，验证修级、衰减清边、邻居刷新、自动晋升与死亡归档的实际先后。只读输出幸存图和计数，不建立独立调度或宿主日志。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 普通快照的原版逐步阶段统计、存活记录、层级、浮点位值与删除名单零偏差。
- [x] #2 在真实修级、衰减和晋升次序中核实身份标签、固定记录、冲突和有效期保护。保留诊断并独立检查修正与无副作用。
- [x] #3 覆盖启停组合、u64 周期和零间隔、同域与畸形输入、连续多轮和构建后消费。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
使用临时归档桥接固定版 run_initial_phases 与 CognitiveStore。明确 u64 周期、修正间隔、标签覆盖与不可变输入。验证身份标签和非身份标签的治理承诺，保留原版跨阶段异常结果，先写业务反例，再复用既有层级与同域证据原语。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
对照固定 739081e6 的真实 run_initial_phases 与 CognitiveStore。1/4 线程一致，42 组 53 步 119 条次零偏差，另留 10 诊断。先锁原型读取和负零计数反例。首审发现首次导入默认标签与解码保护位风险后中断，锁失败、修复并由独立 High 重审 9c7b7013 Go，复算 53 步和异常证据。Node 26.15 与 Chromium 156 各 63 项，Phase 4 合计各 1358 项。独立 ESM 首次导入、类型和浏览器构建通过。pnpm peers check 无冲突，verify 13/13，150 文件 2950 项，89 个上游文件和 803 个声明起点核验通过。调用侧仍需完整同域授权快照。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
同域 previewMaintenanceLifecycle 串联修级、衰减清边、最新信号和受控晋升。UP-088 到 091 保护低层级身份，阻止临时标签升入身份，拒绝零间隔并清理归档残边。保留因果来源，未做写回。
<!-- SECTION:FINAL_SUMMARY:END -->
