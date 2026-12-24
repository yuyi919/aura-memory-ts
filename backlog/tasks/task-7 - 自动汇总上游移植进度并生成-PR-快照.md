---
id: TASK-7
title: 自动汇总上游移植进度并生成 PR 快照
status: Done
assignee:
  - '@codex'
created_date: '2026-12-24T16:42:35Z'
updated_date: '2026-12-24T16:48:56Z'
labels: []
milestone: m-0
dependencies:
  - TASK-2.5
references:
  - scripts/check-anchors.mjs
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
priority: high
type: chore
ordinal: 35000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
复用源码锚点和 doc-1 清单，提供离线、只读的 status:port 命令。生成可放在每个 PR 描述开头的 Markdown 快照，按上游源文件区分完整对齐、部分或临时替代、待做。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 89 个文件仅统计 44 PORT 与 14 SELECTIVE，跨阶段只计一次，按 Phase 分组且可追溯到文件。
- [x] #2 有锚点只算部分。完整对齐需要显式的纯 TS 完整范围声明和固定提交的非空 Rust 样本，清单或证据不合法时失败。
- [x] #3 PR 顶部快照可直接复制，有命令说明、未来 PR 使用约定及状态转移反例。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 验证通过，记录命令结果与统计边界。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
先固定清单完整性、双阶段去重和带反例的状态判定，再给现有 check-anchors 增加只读 Markdown 输出。将命令加入 PR 流程，验证 doc-1 来源、Golden 证据与不合规输入。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
复用 doc-1 文件矩阵和现有源码扫描，完整范围由测试文件头显式声明并关联固定提交的 Golden JSON。跨阶段按首个 Phase 计一次，--files 列出其他阶段。独立 High 复核了清单逐行计数和正反例，补上跨阶段非法标签与块注释误报。输出为 aligned 0、partial/temp 4、todo 54，其中已验证的单域 BM25 仍属于整文件部分实现。pnpm run verify 12/12（69 项测试），评审修正后锚点反例 4/4、vp check 无警告。未安装依赖可直接调用 node scripts/check-anchors.mjs --status。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
新增 status:port、按 Phase 和逐文件输出，PR 模板及协作约定要求将快照放在顶部。脚本只校验清单与证据链，数值由回归重放，完整保留范围由复核确认。
<!-- SECTION:FINAL_SUMMARY:END -->
