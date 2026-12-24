---
id: TASK-3.16
title: 将家庭与项目结构关系投影为可检查的同域召回图
status: Done
assignee:
  - '@codex'
created_date: '2026-12-24T20:15:00Z'
updated_date: '2026-12-24T20:23:44Z'
labels:
  - phase-2
  - graph
  - relation
milestone: m-0
dependencies:
  - TASK-3.15
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/relation.rs#L9-L262
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L7665-L7800
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L7801-L7999
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L8976-L9050
documentation:
  - docs/adr/0019-structural-relations.md
parent_task_id: TASK-3
priority: high
type: feature
ordinal: 47000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
承接 TASK-3.4 的 relation.rs。保留确定性文本规则、权重与检查用数据结构，按上游两次关系刷新在同域预存记录上构造双向关系。宿主可把结果直接交给既有多路召回 Layer。仅处理显式选择的本地快照，不推测缺失证据，不自动修改写入存储。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Rust 公开函数严格对齐逐标量小写、ASCII 字母数字保留、12 种短语顺序、子串误判、类型谓词与两个 f32 权重，覆盖上游检查结构。
- [x] #2 用实际 Aura 关系读取对照可信快照中的家庭、项目、无锚点和冲突，保留覆盖顺序、双向权重与逻辑边方向，校验命名空间和不可变性。
- [x] #3 通过原有多路 Layer 验证结构边可影响召回、隐藏关系不可作中继，默认写入和召回不变。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 记录 ADR、可复现样本与限制，完成本地 verify、隔离产物验证和独立 High 复核。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
先锁定 my song、my mom 与 my sister 同现等反例，直接导出 Rust 函数、结构体及公开 Aura 插入和查询。分清无序集合与有序成员，增加同域静态投影，复用既有 RecallNode。严格对照样本、隔离产物、双端、verify、独立 High。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
四份固定 Rust 导出各双跑逐字节一致，公开召回额外 25 轮一致。Node 26.15.0 和 Chromium 156 对齐 102 组行为样本和 1 组嵌套序列化。覆盖 18 条实际写入、10 条结构边、20 个有向权重和 21 组查询的 63 个命中。独立 High 复核通过，额外覆盖隐藏中继、随机 ID 平分和越域拒绝。13/13 验证、660 个测试与隔离产物通过。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
完整覆盖 relation.rs 的短语、类型、权重与 15 种检查结构。提供可信宿主单域快照构图及可选召回装配，无自动写回。identity.rs 只使用资料标签。未实现实体及项目业务计算、动态刷新与授权。
<!-- SECTION:FINAL_SUMMARY:END -->
