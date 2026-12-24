---
id: TASK-3.4
title: 2.4 实现 RRF 融合、2 跳图扩散、因果遍历与信任时效打分
status: Done
assignee:
  - '@codex'
created_date: '2026-12-19T21:27:55Z'
updated_date: '2026-12-24T21:32:25Z'
labels:
  - phase-2
  - rrf
  - graph-walk
  - trust
milestone: m-0
dependencies:
  - TASK-3.1
  - TASK-3.2
  - TASK-3.3
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs#L29
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/trust.rs#L18
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/graph.rs#L14
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
  - docs/adr/0023-graph-mutations.md
parent_task_id: TASK-3
priority: high
ordinal: 15000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
对照 recall.rs:L29-L3926、recall_service.rs:L26-L319、trust.rs:L18-L430、credibility.rs:L11-L552、graph.rs:L14-L492、relation.rs:L9-L262 实现召回管线，通过 Effect Context 消费 Storage、Algorithm 与可选 LLM Context。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 支持 equal / family / embedding_only / bm25_embedding 四种 RRF 模式与可选 EmbeddingProvider 叠加
- [x] #2 graph_walk 2 跳扩散（damping=0.6, max=30）与 causal_walk 3 跳遍历严格遵守阈值约束
- [x] #3 effective_trust 精确实现整小时 floor(age_hours)、source_authority、source_type_factor 与不可信重复衰减 0.5^surplus
- [x] #4 recall_as_of 严格只读不触发激活，recall_at 按系统时间截断
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 基于 InMemoryStorageLayer + DefaultNoopLlmLayer + 注入 Clock 完成端到端确定性测试
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
逐个可用切片推进。TASK-3.9 先对齐标签与四路等权召回，再验证可选嵌入、四种融合、扩散与信任时效。未完成的管线和时态行为不勾选。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
TASK-3.9 与 TASK-3.10 已对齐原始标签和可选向量叠加的四种融合策略。AC1 按信任调整前的融合次序、分数及模式回退验收，图扩散、信任时效、激活与历史读仍开放。

TASK-3.11 已核两跳与三跳扩展，按记录强度过滤并排序。AC2 通过，来源时效、重复降权、历史读与激活留在后续切片。

TASK-3.12 已核有效信任与重复折减的 AC3，另用注入 Clock、InMemoryStorage 和 DefaultNoopLlmLayer 验证时间边界。保留 AC4 和完整时态链路的最终验收。

TASK-3.13 通过 InMemoryStorage、DefaultNoopLlmLayer 与 Clock 的确定性历史查询。业务时点只读，系统时点双重过滤后激活前十。32 步 Rust 查询、11 轮强化已复测，见 ADR 0016。四项 AC 和端到端测试满足，描述所列域名信誉、写入盖章、关系与图生命周期仍需分别对照，保持进行中。

TASK-3.14 至 3.16 已覆盖来源信誉重排、写入盖章和结构关系。TASK-3.18、3.19、3.21 已覆盖会话、共享标签、删除与合并，独立 High 核验 graph.rs 保留范围。图维护使用授权单域快照，提交原子性与跨实例协调由宿主实现。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
四类融合、可选向量、两跳图与三跳因果扩散、整小时信任时效、首次来源保护及双时态查询已按验收场景完成。默认 BM25 未变。verify 13/13 及 799 项通过，含注入 Clock 的 InMemoryStorage 与 DefaultNoopLlmLayer。该结论覆盖召回切片，recall.rs 和 recall_service.rs 继续按文件级未完成统计。阶段审查见 TASK-3.5。
<!-- SECTION:FINAL_SUMMARY:END -->
