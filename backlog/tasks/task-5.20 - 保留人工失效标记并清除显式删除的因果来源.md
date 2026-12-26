---
id: TASK-5.20
title: 保留人工失效标记并清除显式删除的因果来源
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T13:56:26Z'
updated_date: '2026-12-26T14:10:04Z'
labels:
  - phase-4
  - causal
  - provenance
milestone: m-0
dependencies:
  - TASK-5.19
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L60-L73
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L469-L503
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L533-L552
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs#L651-L755
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L5042-L5062
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L9593-L9619
documentation:
  - docs/adr/0050-causal-history.md
parent_task_id: TASK-5
priority: high
ordinal: 83000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
在只读发现与策略提示之间提供按域的内存生命周期。上游零边重建会让已撤销的稳定模式复活，同样的空语料再次发现还会报出旧边数。把人工失效同短暂缺边、显式删除分开。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 手动失效与撤销按同域、完整键及 ID 查找并保留原因和调用方时间。没有记录或暂时无边不会抹去失效标记。
- [x] #2 失效模式不进入有效报告，普通发现、重建、未知目标和明确删除记录或信念来源均有原始对照。
- [x] #3 验证无跨域改动、失败原子性、旧快照不能反写、零边报告不重放旧计数。暂不接入宿主持久化或召回。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
先以原版公开接口复现零边、重建与删除。让同域历史对象按完整键和 ID 保留失效原因、来源与显式时间，按当前快照过滤失效模式并重算报告。只有明确清除来源时删除相关标记。覆盖多轮、删除、域隔离、无效输入与快照不可反写，记录台账和 ADR。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
固定上游 22 组 77 步、6 组同键换来源均相符，5 个原版问题观测另计。原始时间只对比是否写入，显式秒数另测。High 首审发现删除旧来源后撤销错误解除。先锁三项红灯，再分开初始审计与最近匹配来源，复审 Go。Node 与 Chromium 分别验证 Phase 4 的 682 项，完整 verify 13/13，125 文件 2,274 项。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
CausalHistory 按域保留失效标记、时间和原因，临时无边不清除撤销。明确删除清理最新来源或擦除旧引用。UP-053 和 UP-054 对照原版丢失标记与均值稀释。宿主重启及事务仍待持久化阶段。
<!-- SECTION:FINAL_SUMMARY:END -->
