---
id: TASK-3.1
title: 2.1 实现 BM25 词法索引、同义词环与规范化投影
status: Done
assignee:
  - '@codex'
created_date: '2026-12-19T21:27:54Z'
updated_date: '2026-12-24T18:23:13Z'
labels:
  - phase-2
  - bm25
  - lexical
milestone: m-0
dependencies:
  - TASK-2.5
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/lexical.rs#L22
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/synonym.rs#L12
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/canonical.rs#L27
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
  - docs/adr/0011-scoped-lexical-index.md
parent_task_id: TASK-3
priority: high
ordinal: 12000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
对照 lexical.rs:L22-L304、synonym.rs:L12-L162、canonical.rs:L27-L366 实现 Algorithm Context 词法子模块：确定性分词、去重排序查询词累加（k1=1.2, b=0.75）、local_stats 命名空间统计及 tie_key 平局排序。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 BM25 IDF 与词频长度归一化公式与 lexical.rs 完全一致
- [x] #2 查询词先去重并按字典序排序后累加，消除浮点顺序漂移
- [x] #3 支持 namespace 隔离与 local_stats 模式，平局按 tie_key 升序 -> id 升序
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 补充单元测试与 Golden Fixture 对拍
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
在 feat/lexical-scope 内对照 739081e6，先锁定可变 BM25、全域与 local_stats 的范围、空覆盖删除和并列反例。同步核对纯内存投影和同义词环，只接入上游已启用的默认路径。复用原服务接口，比较 Rust 原始输出并独立 High 审查。对无序集合记录原始迭代输入，禁止改写真值或擅自启用可选扩展。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
PR #3 和 #4 用户签收后，用户授权在原始样本零偏差、verify 与 Ubuntu/Windows 验证、独立 High 无阻塞、PR 顶部最新快照四项均通过后，逐分支自主合并。分类/计算对齐、依赖与平台、公共契约及拆包或已采纳架构约束遇到越界、同一测试或构建阻塞连续修复两次未解决时，保留现场暂停。

独立 High 审查发现拒绝重复 ID 时残留半份缓存及空词短路回归。修复后二次压力验证 1200 次失败不再增长，新增对读取失败、错误恢复和已替换正文的断言，最终 High 无阻塞。739081e6 实跑新增 26 组索引、7 组投影、7 组同义词，双跑 cmp 一致，Node 26 / Chromium 156 对应样本零偏差。pnpm peers check 无问题，pnpm run verify 13/13，137 项测试。词典文件加载和跨线程计数未覆盖，两个文件仍计为 partial/temp。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
以可见记录维护每个算法实例的 BM25 倒排索引，低层区分全域与局部统计。保持既有调用方、下推优先级和三路排名。新增内存词典，按实测 Rust 邻居枚举重放展开原串。仅 lexical.rs 确认完整对齐。
<!-- SECTION:FINAL_SUMMARY:END -->
