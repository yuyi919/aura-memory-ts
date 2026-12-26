---
id: TASK-5.35
title: 按有效期与通用 SDR 稳定发现同域信念分组
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T17:46:06Z'
updated_date: '2026-12-26T18:01:56Z'
labels:
  - phase-4
  - maintenance
  - belief
  - sdr
milestone: m-0
dependencies:
  - TASK-5.34
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L6451-L6478
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs#L204-L243
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L626-L647
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L839-L1056
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs#L1363-L1544
documentation:
  - docs/adr/0065-maintenance-claim-groups.md
parent_task_id: TASK-5
priority: high
ordinal: 98000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
为 TASK-5.3 的发现阶段提供默认 Standard 键和单链连通分组。复用已核验的通用 SDR。对同 ID 正文变化、分隔符和簇编号建立真实回归。只给候选，不合并事实，不写回。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 按原版 Standard 路径对齐有效期、强度、字节长度、前三标签、语义类型、通用区 SDR 与 f32 Tanimoto 单链聚类，只输出至少两条记录的分组。
- [x] #2 身份用结构化字段和可复核成员标识，解决同 ID 修改正文仍用旧向量、文本分隔歧义与随机重排串组，记录对照反例和回退边界。
- [x] #3 覆盖阈值、传递性、输入顺序、授权与超出单块的批次，隔离产物和双端核对，不实现可选分组模式或宿主缓存。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 保留固定 Rust 双跑样本与 ADR，运行双端复测、完整 verify 与独立 High 审查。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
先固定 Aura::update 后重启前后的错误归组，验证默认 f32 0.15，重放实际 Standard 入口和分组。保留热缓存过期、分隔键碰撞和随机身份诊断。按授权快照、半开有效期和当前内容重算通用 SDR，按位倒排及连通分量限定内存。独立验证双端、重启等价性、重复与稀疏规模。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
固定 Rust 1/4 线程重放 50 组文本、10 组数值零偏差，另存 10 个诊断。扩展 129 批 14,718 条向量共 106 组。修正严格 JSON 可选字段读取。独立 High 首轮指出缺少 Standard 路径标签证据，已补三组 UP-067 与倒排阈值复测，4068921 复审 Go。Node 和 Chromium 各通过本轮 77、Phase 4 共 1,568 项。peers 无冲突，verify 13/13、156 文件 3,160 项。上游误分仍可能发生，禁止将分组当成等价性判断。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
按有效时点与当前正文重算同域通用 SDR，精确连通分组，成员结构键替代随机编号。只产候选，不改记录或提交信念。
<!-- SECTION:FINAL_SUMMARY:END -->
