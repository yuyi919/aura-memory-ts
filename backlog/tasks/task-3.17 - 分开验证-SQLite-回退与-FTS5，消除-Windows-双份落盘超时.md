---
id: TASK-3.17
title: 分开验证 SQLite 回退与 FTS5，消除 Windows 双份落盘超时
status: Done
assignee:
  - '@codex'
created_date: '2026-12-24T20:25:53Z'
updated_date: '2026-12-24T20:37:02Z'
labels:
  - phase-2
  - sqlite
  - regression
  - ci
milestone: m-0
dependencies:
  - TASK-8
references:
  - >-
    https://github.com/yuyi919/aura-memory-ts/actions/runs/51661496393/job/159691583048
  - >-
    https://github.com/yuyi919/aura-memory-ts/actions/runs/51661505243/job/159691612154
  - >-
    https://github.com/yuyi919/aura-memory-ts/actions/runs/51662197161/job/159693917209
parent_task_id: TASK-3
priority: high
type: bug
ordinal: 48000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
PR #13 分支工作流 51660999472 的 Windows 作业 159689926536 在同一用例执行两组独立的 SQLite 落盘和对照，5111 ms 超过 5000 ms。相同提交的 PR 作业 159690160338 仅 2489 ms。拆分两个场景，保留真实文件、完整输入、断言及每项原超时上限。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 用真实 Windows 日志与本地慢提交探针对照同一超时场景。
- [x] #2 保留 40 条记录、21 条查询、干扰数据、两份临时 SQLite 文件、Rust 精确对照、FTS5 已知差异和胶囊门禁，不增加超时或重试。
- [x] #3 独立复核切分前后的断言与隔离性，整仓验证和双平台检查通过后合并。
- [x] #4 同一文件库经真实写入后，在线与重新打开两次检索逐项一致。检索仍采用默认 5 秒上限，慢磁盘夹具准备与检索分开计时。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 记录作业链接和复现结果，独立 High 审查无遗留阻塞。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
先核对作业日志，使用临时探针为真实落盘提交增加固定延迟并保留失败输出。分离回退与下推两项场景，各自对照原内存基准。复测慢提交、本地整仓及双平台工作流，保留 5 秒预算。

第一次拆分后两套 Windows CI 通过，但 main 475233e 再现两项分别为 5441 ms、5380 ms。第二次修复前把探针提升到每条已提交记录 150 ms。分开计量每组 40 或 43 条逐笔落盘准备与查询，保留原 5 秒检索、全部业务断言和生产事务，增加重启全量比对。测试构建再次阻塞则暂停。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
bb5cccc Windows 同一测试 5111 ms 超时，PR 作业仅 2489 ms。用临时 Node 探针在文件库 INSERT INTO records 的实际 COMMIT 返回后增加固定 64 ms 延迟。pnpm exec vp test run packages/infra-storage-node/tests/quality.test.ts --execArgv=--import=<探针路径> --reporter=verbose 复现 5726 ms 超时，拆开后分别为 2985 和 2808 ms。未改生产代码、断言、超时或重试。普通运行 146 和 142 ms。独立 High 对照前后断言无变更，本地 verify 13/13、661 项测试通过。

ecbb7ce 分支与 PR 两套 Ubuntu/Windows 均为绿色。Windows 落盘回退与 FTS5 分别为 1181/1067 ms 和 2633/1602 ms，661 项测试通过。

第二次修复。Windows 合并后作业 159693917209 报 5441/5380 ms。本地延迟探针在每笔真实文件写入 COMMIT 后增加 150 ms，首次复现 6722/6346 ms 超时。每组的 43、40、19 条真实写入均移到独立 beforeAll，夹具准备单设 60 秒。AC #2 的 5 秒测试上限和无重试保持不变，词法结果加入同文件重启全量比较。相同延迟下最终测试体 129/118/48 ms，计入准备的总耗时 16.49→17.40 秒。Rust lexical-quality 与 tags 各两遍，21+18 组一致。独立 High 复核断言、隔离与关闭清理无阻塞，本地 verify 13/13、661 项通过。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
第一轮分开两条路径，合并后再度遇到 Windows 慢提交。第二轮把持久化夹具准备与检索计时分开，单组准备上限 60 秒，在线与重开验证共用原 5 秒，保留真实事务和断言。未更改运行时。合并仍需最终提交两平台 Verify 均通过。
<!-- SECTION:FINAL_SUMMARY:END -->
