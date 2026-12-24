---
id: TASK-3.8
title: 集成三路内存候选与 RRF，复测多文档召回
status: Done
assignee:
  - '@codex'
created_date: '2026-12-24T17:35:17Z'
updated_date: '2026-12-24T18:08:54Z'
labels:
  - phase-2
  - rrf
milestone: m-0
dependencies:
  - TASK-3.2
  - TASK-3.3
  - TASK-3.7
documentation:
  - docs/adr/0008-lexical-default-and-storage-search.md
  - docs/adr/0010-in-memory-multisignal.md
parent_task_id: TASK-3
priority: high
type: feature
ordinal: 39000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
复用现有 Algorithm.rank 契约，显式提供 SDR、BM25、3-gram 三路融合的内存 Layer。在 TASK-3.4 前先验证无标签和无 embedding 的直达 RRF 结果，不提前接图扩散、信任、因果或持久化。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 按上游的候选顺序、空路过滤、k=60、归一化、浮点舍入、平分排序与限量精确重放 Rust 真值。
- [x] #2 基于原有 Algorithm 与内存 Storage 接入公开调用流程，保持默认 BM25，不改既有公共契约或依赖宿主。
- [x] #3 保留冻结的 40 条记忆和 21 个查询，对照同一批样本的中文整句、总体质量、负例、顺序与胶囊差异。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 独立 High 审查、单独 PR 和双平台 CI 并等待用户签收。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
先从 739081e6 的公开 collect_*、fusion_lists 和 rrf_fuse 实跑两轮，锁定三路和融合的原始样本。复用现有 Algorithm 与内存 Storage，显式选择多路 Layer。用冻结题集对照 BM25 并复核可见性、客户端隔离、打包双端与胶囊。记录 ADR、独立复审后提交单独 PR 等待签收。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
采用显式 MultiSignalMemory，保持默认 BM25 与 Storage.search 优先。固定 Rust 输出两次逐字节一致，21 题三路及融合共 239 项无偏差，另核 6 个边界查询，Node 与 Chromium 严格重放 27 组。独立 High 对照 1360 组多限量查询，5440 个列表一致。补充 21 条同文的顺序敏感反例。首位直答 15 → 17，中文 q05、q12 找回直答，q07、q10 首位退化。pnpm peers check、verify 12/12（99 测试）、eval:lexical 和 eval:multisignal 通过。只覆盖内存直达三路，TASK-3.4 其余范围保持开放，等独立 PR、双平台 CI 与用户签收。

用户已签收 PR #4（1c66bbe）。独立 High 审查通过，Ubuntu 与 Windows 验证成功，进度快照及相对链接已复核。与另一分支组合验证 113 项通过。https://github.com/yuyi919/aura-memory-ts/actions/runs/51639360829
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
接入可选 MultiSignalMemory，保留默认 BM25。27 组融合样本在 Node 和 Chromium 严格一致，冻结题集首位直答 15/21 提升到 17/21。详见 ADR 0010。 用户授权合并 PR #4，本任务已签收。
<!-- SECTION:FINAL_SUMMARY:END -->
