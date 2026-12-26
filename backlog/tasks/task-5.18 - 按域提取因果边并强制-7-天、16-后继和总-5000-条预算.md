---
id: TASK-5.18
title: 按域提取因果边并强制 7 天、16 后继和总 5000 条预算
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T13:25:24Z'
updated_date: '2026-12-26T13:37:00Z'
labels:
  - phase-4
  - causal
  - edges
milestone: m-0
dependencies:
  - TASK-5.14
  - TASK-5.17
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L26-L57
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L522-L532
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L794-L962
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L8655-L8710
documentation:
  - docs/adr/0048-causal-window.md
parent_task_id: TASK-5
priority: high
ordinal: 81000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-5.2 的边抽取切片，复用现有 CausalRecord 与图关系形状。保留声明和拓扑权重，限制向后检查，显式边优先，实际统计上限与遗漏。修正原版分隔符、同刻对称边反转、时间配额忽略显式边的风险。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 记录与关系必须同一命名空间。显式来源、权重和时间方向有原始样本，任一有向对只保留一次，不拼接 ID 去重。
- [x] #2 每个源只检查最近 16 个后继，7 天闭上限，合计上限 5,000。显式超限安全失败，准确报告被上限舍弃的时间边。
- [x] #3 覆盖同刻、倒序、关系缺失与跨域、拓扑覆盖零权重、输入乱序、批量饱和和原版配额偏差。未接入召回或写入。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
原版私有抽边函数按精确锚点重放，公开 discover 复现界限。以只读同域快照投影，优先直接因果来源，关系边仅在时间可定向时使用，固定时间与 ID 排序。重复对、方向歧义、边超预算、跨域、同刻、时间窗和拓扑差分各自验证。保留问题台账与 ADR，双端复跑，完整 verify 与 High 审查。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
固定 Rust 抽边 21 组逐字段相等，另存公开发现 11 组和权重随机性 1 组。独立 High 另验 180 组跨语言差分、3,024 组关系组合和 22 组无效输入。补齐时间边截断末位断言后再审 Go。Node 26.15 和 Chromium 156 分别通过本轮 41 项，Phase 4 累计各 599 项。完整 verify 13/13、119 文件 2,191 项。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
新增 extractCausalEdges，按同域快照保存显式来源、处理方向歧义和冲突权重。7 天窗口与 16 个后继生效，5,000 条为共享上限，准确报告舍弃量。UP-045 至 UP-048 记录四类上游偏差。TASK-5.2 尚待合成模式发现。
<!-- SECTION:FINAL_SUMMARY:END -->
