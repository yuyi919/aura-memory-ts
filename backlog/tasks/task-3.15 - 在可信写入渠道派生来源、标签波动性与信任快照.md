---
id: TASK-3.15
title: 在可信写入渠道派生来源、标签波动性与信任快照
status: Done
assignee:
  - '@codex'
created_date: '2026-12-24T20:01:46Z'
updated_date: '2026-12-24T20:12:42Z'
labels:
  - phase-2
  - trust
  - provenance
milestone: m-0
dependencies:
  - TASK-3.14
references:
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/trust.rs#L18-L346
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L1712-L1717
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs#L1870-L1885
  - >-
    https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/ingress.rs#L34-L38
documentation:
  - docs/adr/0018-trusted-write-provenance.md
parent_task_id: TASK-3
priority: high
type: feature
ordinal: 46000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
承接 TASK-3.4 的 trust.rs。补齐完整标签分类、来源别名、写入声明隔离、元数据盖章与原始信任解析。仅对显式配置写入渠道的时态内存开放可信来源派生。同域回看与来源重排共享写入结果。保留无渠道的 recorded 默认值及已有节点快照，不开放外部元数据或扩大存储契约。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 通过固定 Rust 直接导出的全量分类、渠道与元数据样本，精确核对来源、是否核验、可信度、时间、波动性和冲突声明。
- [x] #2 覆盖 f32 两位小数、原始字符串解析、未来时间与缺省值边界，复核原有时效与权威系数无漂移。
- [x] #3 以真实写入与读取验证有无渠道、显式来源类型、隔离、写入失败、快照以及原有多路和公开输入边界。
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 记录 ADR、可复现样本与限制，完成本地 verify、隔离产物验证和独立 High 复核。
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
先锁定无渠道和显式 agent、原样渠道与归一化渠道、0.125 偶数舍入等反例。固定源码直接导出受信元数据和原始权重样本，公开 Aura 写入后比对真实页面。独立实现 TS 纯计算，使用现有 Effect 时钟并在提交前封装不可伪造的配置。重放现有黄金样本，验证独立消费、浏览器、整仓 verify 和 High 审查。
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
三份固定 Rust 739081e6 导出逐一双跑，155 组在 Node 26.15.0 和 Chromium 156 零偏差。16 组真实写入的 48 条元数据与最终来源排名严格相等。独立 High 指出 18 个 i64 毫秒应改用十进制字符串，已修生成器、重生并验证其余内容逐项不变。另核对 6 万个有符号 f32 边界。13/13、567 项测试与隔离产物通过。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
完成标签分类、写入渠道和来源权重、冲突声明处理、f32 数字转换及时间边界。时态内存显式 write 可读回写入快照，保持未开启时的原语义，不接入外部元数据、授权或持久化。trust.rs 全量对齐。
<!-- SECTION:FINAL_SUMMARY:END -->
