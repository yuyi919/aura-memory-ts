---
id: TASK-2.6
title: 签收前补齐 Rust BM25 与 MiniSearch 双线检索
status: Done
assignee:
  - '@codex'
created_date: '2026-12-24T16:06:47Z'
updated_date: '2026-12-24T16:32:56Z'
labels:
  - phase-1
  - review-followup
milestone: m-0
dependencies:
  - TASK-2.4
references:
  - https://github.com/yuyi919/aura-memory-ts/pull/1
documentation:
  - docs/adr/0007-memory-slice-runtime.md
parent_task_id: TASK-2
priority: high
ordinal: 33000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
PR #1 审查收敛。在已有首轮 API 内增加按上游 lexical.rs 对齐的纯 TS 检索，测试默认使用对齐实现，保留 MiniSearch 和现有运行时选择。TASK-3.1 的同义词、规范化投影和下一轮评估仍单独验收。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 固定 Rust 样本逐项严格相等，覆盖 f32、分词、统计、同分 tie_key 与 ID、有效时间和限量。
- [x] #2 通过同一 Effect Algorithm 接口切换实现，常规回归默认走对齐版，MiniSearch 差异有独立测试。
- [x] #3 ADR 0007 记录双线边界、复现证据与局限，完成独立 High 复核。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 定向反例和全量验证通过，记录证据与未验证项。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
先重放既有 Rust 原始样本，补充排序、重复词和边界的真值及反例。独立验证 XXH3 和 Float32 精度。实现纯 TS 排名，用同一 Layer 接口提供两种算法，主流程保持不变。对照样本、全量验证并独立复核。

独立审查发现 Rust 1.100.1 与当前 Node 的 Unicode 版本差异。补足 Unicode 18 分词和上下文小写、UTF-8 查询词排序真值与同域替代存储重复 ID 反例，验证压缩后脚本可解析及 Chromium 实跑结果。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
固定 teolex2020/aura-memory@739081e6 重放。memory.json 未改变，原 3 个预算与 1 组排名、扩展 16 组查询、24 个 Record::tie_key 严格相等。Node 26 与 Chromium 156 经打包后的公开入口重放 20 组均通过。MiniSearch 的 aurora 双文档顺序反转用独立断言保留。只增加已有 shared 的工作区依赖。

High 独立审查指出 Unicode 18/17 分词差异、查询累加顺序的反例缺口、干净安装的构建顺序和替代存储重复 ID。修复并复查全部通过。进一步修复压缩器把 Unicode 18 字符键转成非法标识符的问题，入口检查加入压缩脚本解析。Rust 复核脚本重放 1112064 个标量和 524800 个 IDF 对数输入，零偏差。干净导出 pnpm peers check、pnpm run verify 12/12（64 项测试）与 demo:memory 通过。未评估大库或多文档质量，不提前变更无参运行时。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
通过 Effect Algorithm Layer 提供对齐 Rust 的 Bm25Memory，保留 MiniSearch 运行路径。严格重放原始和扩展 Rust 样本，补充 Unicode、对数舍入和同分排序的反例、许可证和 ADR 0007 取舍。独立复查与干净验证已通过，阶段签收仍由 TASK-2.5 负责。
<!-- SECTION:FINAL_SUMMARY:END -->
