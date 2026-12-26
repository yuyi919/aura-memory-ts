---
id: TASK-5.34
title: 用稳定两跳路径生成有向且可核对的间接连接提示
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T17:35:41Z'
updated_date: '2026-12-26T17:42:53Z'
labels:
  - phase-4
  - maintenance
  - connections
milestone: m-0
dependencies:
  - TASK-5.33
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L1036-L1099
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L557-L572
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs#L505-L519
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs#L2048-L2084
documentation:
  - docs/adr/0064-maintenance-connections.md
parent_task_id: TASK-5
priority: high
ordinal: 97000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-5.3 后置维护在合并后、提醒和归档前查找最多三条间接联系。仅遍历同一已授权域，不把候选写回图。保留能核对路径的三端 ID 和按字节截断的提示。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 原版稳定样本按完整文案多重集核对，无序抽样及方向反例保留原始诊断。
- [x] #2 按同域 UTF-8 ID 稳定扫描至多十个起点，默认最多三条，精确截断 50/30/50 字节，补足路径引用与单向边展示。
- [x] #3 独立验证输入顺序、上限、失活邻居、缺失或直接目标、跨域拒绝和不写回图，隔离包及浏览器能调用。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
先重放原生 discover_cross_connections 的 UTF-8 边界、有效起点及邻接排除，隔离随机首十与限额诊断。用单向连接实证第一支箭头的方向，保持双向模板，按真实边修复无法反向走的路径。逐层 UTF-8 ID 排序，覆盖重复显示、失活邻居、缺失目标、非法输入、独立产物与双端。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
1/4 线程重放，42 组 134 条次 45 条文案多重集零偏差，另有 6 组原始诊断。穷举 65,536 张含自环的四节点有向图共 196,608 条路径，纠正 98,304 条首箭头。High 独立复查同图及 500 个混合窗口，补足所有随机分支断言后复审 Go。Node 26.15 与 Chromium 156 各通过 1,491 项，verify 13/13 共 3,083 项。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
完成同域二跳连接发现。固定十个起点与每跳选择，返回三端 ID 和按实际方向展示的文案，不写图。历史快照授权仍由调用方负责。
<!-- SECTION:FINAL_SUMMARY:END -->
