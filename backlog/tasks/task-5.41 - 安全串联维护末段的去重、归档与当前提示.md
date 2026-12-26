---
id: TASK-5.41
title: 安全串联维护末段的去重、归档与当前提示
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T19:20:35Z'
updated_date: '2026-12-26T19:35:15Z'
labels:
  - phase-4
  - maintenance
  - post-discovery
  - archival
milestone: m-0
dependencies:
  - TASK-5.40
  - TASK-5.33
  - TASK-5.34
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L518-L619
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L6522-L6542
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L1048-L1260
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/consolidation.rs#L16-L151
documentation:
  - docs/adr/0071-post-discovery.md
parent_task_id: TASK-5
priority: high
ordinal: 104000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
落实 TASK-5.3 的 PostDiscovery。复用已有图合并、存档规则、两跳关系和任务日历，在同一完整授权域上只读计算。保护发现所用的事实、显式冲突与扩展元数据，检查报告中的失效来源。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 默认只做安全合并。除已有正文、标签、来源和图引用约束，完整保留显式冲突、生命周期保护、任务身份以及有差异的扩展证据。
- [x] #2 按单域同一时点串联合并、归档、任务提醒和两跳关系，输出移除原因和完整幸存投影，禁止在提示中混入失效或已归档端点。
- [x] #3 复现上游末段及存储回读，按常规投影和原版问题分开核验。覆盖开关、截止时刻、确定性次序、篡改和中途失败。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
临时归档仅开放 Rust 维护函数可见性、固定时钟，真实执行末段与日志回读。先留原版反例并锁住事实保留、失效与归档引用，再串联现有纯 TS 算法。保留完整幸存记录、不同移除理由和可供下一轮使用的证据，不写宿主存储。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
33 组 139 条原版记录加 1 组时点对照零偏差，另留 5 组诊断。High 首审发现原型属性误合并，复查又发现写入副本字段风险。增补 6 项回归均先失败后通过，1bd0a6c 最终 GO。Node 26.15 与 Chromium 156 各 1,913＋100 项。本地 pnpm peers check 和 verify 13/13、3,508 项通过。仍由宿主确认未投影元数据与提交授权。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
完成只读维护末段。按安全合并和独立年龄与完成规则生成幸存记录、任务与两跳提示。UP-112 隔离过期、未生效与归档内容。共享图路径仅用自有字段，隔离日志和快照。
<!-- SECTION:FINAL_SUMMARY:END -->
