---
id: TASK-2.3
title: 1.3 首轮源码校验、隔离反例与 Rust 黄金样本
status: Done
assignee:
  - '@codex'
created_date: '2026-12-19T21:27:54Z'
updated_date: '2026-12-24T13:51:41Z'
labels:
  - phase-1
  - testing
  - anti-drift
milestone: m-0
dependencies:
  - TASK-1.3
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/experiments/memory_quality_eval/README.md
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
parent_task_id: TASK-2
priority: medium
ordinal: 8000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
先锁定跨包、源码和预算反例，再用固定上游生成小样本。只对已落地功能做对照，其他夹具随各自任务补齐。TASK-2.4 将通过实际服务重放样本。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 固定 SHA、文件和行号范围可在干净检出校验，虚构路径、倒置或越界、缺失模块锚点和空扫有反例。
- [x] #2 拒绝服务、契约或共享工具通过公开 workspace 入口引入 Node 基础设施，保留组合根合法装配。
- [x] #3 从固定 Rust 提交实跑导出第一组 JSON 夹具，保留原始期望、生成命令和校验。常规 verify 无需 Rust 或相邻源码目录。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 运行源码与隔离检查，复核夹具来源及可重复性。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
对照 739081e6，用独立工作树生成上游真实单条胶囊与词法样本。在现有检查中补非法范围、空扫与间接 Node 依赖反例，先复现再修复，验证干净检出无外部依赖。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
基线反例先得 3 failed，补齐源码与隔离检查后两项专项反例通过，集成模型后 11 项全部通过。按 scripts/fixtures/README.md 重新在全新归档运行两次 Cargo，cmp 与上游生成物及已提交样本一致。

补充双记录排名样本并重跑 scripts/fixtures/README.md。两轮 Rust 生成结果逐字节一致，格式化仅变更 JSON 空白。三组既有 cases 的输入与原值逐项未变。独立副本 pnpm run verify 通过，另已验证合同与共享包无法间接为 Web 引入服务。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
首轮源码范围和 Node 基础设施隔离已用失败反例验证。保留固定提交的原始词法与胶囊样本，普通测试离线读取。规则语义和后续样本仍逐轮复查。
<!-- SECTION:FINAL_SUMMARY:END -->
