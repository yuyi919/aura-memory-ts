---
id: TASK-6.2
title: 5.2 实现确定性 Loss-Aware 上下文胶囊打包
status: To Do
assignee: []
created_date: '2026-12-19T21:27:59Z'
labels:
  - phase-5
  - context-capsule
  - packing
milestone: m-0
dependencies:
  - TASK-5.5
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/context_capsule.rs#L23
documentation:
  - >-
    backlog/docs/plans/doc-1 -
    Aura-Memory-Pure-TS-Rewrite-Roadmap-and-Source-Position-Manifest.md
parent_task_id: TASK-6
priority: high
ordinal: 30000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
对照 context_capsule.rs:L23-L802 实现 Blocked/Superseded/过期过滤、9 级类别优先级打分（RefutationScar=1000 居首）、ActiveGoal/非自然文本保护、4 个固定废话前缀剥离、大小写敏感句级去重与 SHA-256 capsule_hash。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 打包过程严格只读，绝不修改原记录激活状态或内容
- [ ] #2 ActiveGoal 与 code/json 等非自然文本字节级原样保留；句切分不破坏 URL/版本号/小数
- [ ] #3 返回准确的 token 估算、omitted_count、selection_reasons、ContextCompactionReport 与规范化 SHA-256 哈希
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 补充紧预算截断（…）、防污染排除与哈希稳定性测试
<!-- DOD:END -->
