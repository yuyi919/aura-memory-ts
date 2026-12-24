---
id: TASK-2.2
title: 1.2 用单模块编排访问存储与算法契约
status: Done
assignee:
  - '@codex'
created_date: '2026-12-19T21:27:53Z'
updated_date: '2026-12-24T13:36:30Z'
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
按需展开 Storage 和 Algorithm 的读写、排序、打包契约。预留 LLM 方向，离线调用无需 LLM。首轮只有一个实现包，尚未跨包共享的契约留在包内，服务协作通过 Effect v4 注入。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 单模块 Forma 编排真实使用 Storage 和 Algorithm，输入及可预期失败有类型。无额外顶层服务和外部模型调用。
- [x] #2 注入失败存储可验证读写错误传播，写入失败不报告成功。
- [x] #3 边界测试拒绝直接和间接 Node 依赖，生成源码只读、可重建，包出口无 Forma 运行时。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 通过生成物漂移检查、类型检查和替换层测试。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
由单个 Forma 模块生成无宿主实现的 Storage 和 Algorithm 服务。通过可替换 Layer 注入失败读写和排序错误，核查生成物漂移、运行依赖与 TS 7 严格类型。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
forma check 为 0 errors, 0 warnings。pnpm exec tsc --project packages/service-memory --noEmit 和 14 项模型、注入、隔离与源码测试通过。vp pack 的 dist 中没有 Forma 运行时引用。独立临时副本追加注释后 node generate.mjs --check 按预期报 Generated memory.ts is stale。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
单模块 Forma 生成两项服务及三步编排，入口统一验证参数。存储、排名与打包故障分别有失败用例。保留 LLM 扩展方向。
<!-- SECTION:FINAL_SUMMARY:END -->
