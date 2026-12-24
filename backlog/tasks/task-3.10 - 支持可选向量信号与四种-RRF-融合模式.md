---
id: TASK-3.10
title: 支持可选向量信号与四种 RRF 融合模式
status: Done
assignee:
  - '@codex'
created_date: '2026-12-24T18:38:12Z'
updated_date: '2026-12-24T18:52:47Z'
labels:
  - phase-2
  - recall
  - embedding
milestone: m-0
dependencies:
  - TASK-3.9
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L271-L398
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/embedding.rs#L15-L27
documentation:
  - docs/adr/0013-optional-embedding-fusion.md
parent_task_id: TASK-3
priority: high
type: feature
ordinal: 41000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
拆自 TASK-3.4 AC1。沿用单模块 Forma、内存算法和已有 Storage、Algorithm 服务，引入已规划的 LLM 可选钩子及离线无模型 Layer。只在显式装配时计算向量，默认检索和持久化格式不变。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 固定 739081e6 实跑 equal、family、embedding_only、bm25_embedding，逐项核验向量候选、进入融合的列表与最终 ID、顺序和分数，覆盖无向量和 BM25 为空的情况。
- [x] #2 纯 TS 按 f32 余弦及同分 ID 次序对齐。缺失、维度不符、空向量、非法数值和提供者预期失败不破坏既有写入与词法回退。
- [x] #3 公开可选 Layer 通过记忆、召回、胶囊与替换测试，验证跨域同 ID、时间与客户端隔离、下推优先，未引入模型 SDK 或宿主 API。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 记录 ADR、可复现样本及限制，本地 verify、隔离产物验证和独立 High 复核均通过。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
基线 0e9e7e8。先以 Rust EmbeddingStore、fusion_lists 和 rrf_fuse 固定多路合并及缺失回退，校验逐步 f32、同分 UTF-8 ID 与空路位置。仅新增可选 LLM 服务和 Layer，已提交的保存优先、模型缺失保留原排名。以可见集和客户端隔离内存向量。先跑反例，再做双端、严格回归、High 独立复核和 PR 双平台验证。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
先复现并修复自定义存储可变回执、异步旧结果复活及原型数组空洞。两轮独立 High 复核均无遗留阻塞。三份 Rust 输出各重放两次，38 组输入展开为 80 次对照，Node 26 与 Chromium 156 严格一致。隔离消费、pnpm peers check、verify 13/13 及 168 项测试通过。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
新增可选 LLM、DefaultNoopLlmLayer 和 withEmbeddings，按 739081e6 核对向量写入与余弦、回调及四种融合模式。未安装 SDK。模型只在显式装配时接收新正文与查询，向量不持久化，重开不补发。自定义存储须按提交次序返回有效记录，授权与超时归宿主。
<!-- SECTION:FINAL_SUMMARY:END -->
