---
id: TASK-5.47
title: 按明确审批预览学习词表的确认、衰减与裁剪
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T20:55:01Z'
updated_date: '2026-12-26T21:04:36Z'
labels:
  - phase-4
  - learner
  - cycle
  - snapshot
milestone: m-0
dependencies:
  - TASK-5.45
  - TASK-5.46
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L498-L551
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L769-L875
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L880-L919
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs#L458-L490
documentation:
  - docs/adr/0077-approved-learning-cycle.md
parent_task_id: TASK-5
priority: high
ordinal: 110000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
闭合 learner.rs SELECTIVE 的可选批学习。按已授权输入重新计算候选，复用学习词表快照与显式批次时间。仅使用本轮明确批准的证据。保护手工种子并拦截冲突目标，默认路径不学习、不写盘。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 多周期普通状态中批准的词对、新增、确认、未确认衰减、活跃数与 f32 位型对照固定 Rust 输出，错误样本另外归档。
- [x] #2 不接受跨域、陈旧、伪造或歧义批准，不以相反目标增加旧映射置信度。手动种子始终受保护。
- [x] #3 明确周期、时钟、容量与同分顺序，拒绝越界输入并保留旧快照。候选审批与归并只产生新的不可变预览。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
先用同一 Rust 公共入口和真实临时目录核对多周期新增、重复确认、衰减、低分移除、容量及启用门槛。对不同目标也增加旧置信度、手动种子失去保护和并列回收不稳定另留诊断。单轮纯预览返回审核与建议的下一状态，保留分数与时间边界。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
固定 Rust 1/4 线程常规 34 组 124 轮重开词表后计数、映射及 f32 位型零偏差。发现 1 组容量为 0 时仍保留种子的样本，按已有 UP-125 单独归档，另 4 组诊断和同分实验。verify 13/13、181 文件 3886 项、双端本轮 45 项累计 2291 项通过，14/31/13。独立 High 7ffc545a GO 无 blocker，隔离测试 234 项并独立 Rust 双跑、满 5 万种子及 u64 边界。审批可信性、版本和提交由宿主保证。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
完成显式审批的单批学习周期预览，逐轮确认与衰减、冲突和种子保护、确定性裁剪，新增 ADR 0077 和 UP-131 至 UP-134。无隐式学习及存储写入。
<!-- SECTION:FINAL_SUMMARY:END -->
