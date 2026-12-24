---
id: TASK-2.2
title: 1.2 设计 Effect v4 三个顶层 Context.Service 契约（Storage / Algorithm / LLM）
status: To Do
assignee: []
created_date: '2026-12-19T21:27:53Z'
updated_date: '2026-12-24T12:51:56Z'
labels:
  - phase-1
  - effect-context
  - interfaces
milestone: m-0
dependencies:
  - TASK-2.1
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/api_groups.rs#L38
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/embedding.rs#L17
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/ingress.rs#L27
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
parent_task_id: TASK-2
priority: high
ordinal: 7000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
遵循 workflow-skills/effect-ts（Effect v4）规范，初期仅定义 3 个粗粒度 Context.Service 与类型化 Error（不提前拆碎，后续改路线再细分组合）：(1) Storage（记录、衍生认知状态、快照存取，仅面向业务查询）；(2) Algorithm（BM25/MinHash/SDR/RRF 重排/认知治理与确定性哈希/时钟）；(3) LLM（可选 Embedding 与 Claim 分类钩子，默认提供 DefaultNoopLlmLayer）；同步定义 api_groups.rs:L38-L637 公开门面与 ingress.rs:L27-L132 守卫。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 初期严格收敛为 Storage / Algorithm / LLM 三个 Effect v4 Context.Service，不产生多余微接口
- [ ] #2 LLM Context 默认提供零依赖 DefaultNoopLlmLayer（空向量 + 规则分类回退）
- [ ] #3 api_groups.rs 公开 API 签名前后一致且已剔除 Operator/Crypto 参数
- [ ] #4 工作区边界测试拒绝纯算法包直接导入 Node 内置模块，或经 workspace:* 公开入口依赖 infra-*-node（含经 contract/shared 的间接路径）。保留 apps/server 合法装配的正例。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 通过 vp check 与工作区模块边界 AST 测试
<!-- DOD:END -->
