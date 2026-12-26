---
id: TASK-5.42
title: 用 Forma 和 Effect 串联只读维护全周期与反思摘要
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T19:40:17Z'
updated_date: '2026-12-26T19:54:12Z'
labels:
  - phase-4
  - maintenance
  - forma
  - effect
milestone: m-0
dependencies:
  - TASK-5.41
  - TASK-5.32
  - TASK-5.30
  - TASK-5.28
  - TASK-5.27
  - TASK-5.23
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L6422-L6636
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L78-L202
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L314-L619
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L685-L1082
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs#L887-L1046
documentation:
  - docs/adr/0072-maintenance-cycle.md
parent_task_id: TASK-5
priority: high
ordinal: 105000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
完成 TASK-5.3 的单次维护编排。整合同一授权域的生命周期、洞察、四层发现与反馈、安全去重、归档、当前提示及反思摘要。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 通过同一 Forma 模块生成 Effect.gen，按 Initial、Discovery、PostDiscovery 和反思阶段调用纯 TS 算法，显式传入授权域、时点、周期及赢家判定。
- [x] #2 由同轮实际结果推导趋势并返回有界 ReflectionDigest。保留显式纠错，当前建议与反思不得借用失效来源，验证提示总数 10 和每域 3 限额。
- [x] #3 真实 Rust 全流程投影对齐。回归多次运行、并发隔离、时间和域约束、无效输入或阶段失败后的重试，无存储和后台副作用。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
核对三个原版维护入口和三类反思调用。以实际引擎、临时存储与固定时点产出多轮投影；用单一 Forma 模块生成 Effect.gen 顺序服务调用。TS 提供纯计算与每次运行隔离的 Layer，不读写宿主；对来源失效、无效裁决、时间和未授权历史、失败重试及展示限额进行独立验收。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Rust 双线程档独立重放、冷启动逐轮回读。全周期 21 组 66 步与时效 2 组对齐。另存 UP-078 一组两步、UP-113 四组。防非当前证据投票、晋升或占用保留名额。High 初审发现永久身份误报与继承标签，再追查因果父项和显著性，5 项反例先失败后通过，a71cf5d 独立复审 GO。双端各 1,957 项，verify 13/13、170 文件 3,552 项。无宿主写入。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
交付只读单域 previewMaintenance 和可复用 MaintenanceRun。Forma 生成四步 Effect.gen，派生 32 轮趋势和 8 轮反思摘要。末段移除时保留审计和显式纠错，重置活动发现。
<!-- SECTION:FINAL_SUMMARY:END -->
