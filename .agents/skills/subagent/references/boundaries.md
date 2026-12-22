# 准入与红旗

## L2 写入前逐项核对

- [ ] 输入、输出、错误与不允许改变的行为均已确定。指出对应 Schema、源实现或已批准的规格段落。
- [ ] 文件白名单与只读清单互斥。标明上下游调用点，排除生成物、无关包和其他执行者的文件。
- [ ] [验证器](checks.md)能在当前检出运行并实际收集目标用例。已知哪一个错误输出会使哪条断言失败。
- [ ] 非法输入及边界期望已固定。高风险变更已有独立锁定的反例，已记录基线失败与缺失覆盖。
- [ ] 下列红旗均未命中，或 L1 已完成裁决并缩小为可机械验证的实现范围。

例如修复 `packages/shared/src/utf8.ts` 的非法字节替换时，先核对
`packages/shared/tests/utf8.test.ts` 对 `[0xff, 0x41]` 的期望为 `"\uFFFDA"`，
锁定测试后仅开放实现文件。若需决定源语言究竟应报错还是替换，立即交 L1。

## L1 专属红旗

- **源语义。** [重写规范](../../../../docs/REWRITE_STANDARDS.md)固定 Rust 基线
  `739081e6d9c5ed3b1411f97ac27ea663be36e29f`。核对实际源区间、空值、异常、排序平局、
  UTF-8 字节与孤立代理项。移动分支、合法锚点或 TS 自产期望均不能证明行为一致。
- **数值与样本。** 改变无符号 64 位溢出、BigInt 掩码、超过安全整数的 JSON 字符串表示、
  浮点容差或 Golden Fixtures 来源时，先核对边界输入和独立源输出。替换算法库也须复核。
- **纯算法与服务。** 引入 Node、Buffer、DOM，放宽 `tsconfig.base.json` 的可见类型，
  或改变 Storage、Algorithm、LLM 的依赖方向均须裁决。按
  [ADR 0004](../../../../docs/adr/0004-forma-effect-service-isolation.md)区分拟议的 Forma 编排、
  纯 TS 算法与宿主 Layer。服务相互导入、I/O 泄漏或生成契约变更都需要审查。
- **协议。** 沿 `packages/contract/src/todo.ts` → `apps/server/src/router.ts` →
  `apps/web/src/client.ts` 核对全空白、120 与 121 长度边界、规范化顺序和 `NOT_FOUND`。
  改变 Schema 到运行时校验的转换、失败分支或响应形状时，类型正确也须复核。
- **发布边界。** 改变公开入口、包依赖方向、打包声明或验证任务图时，检查
  [架构](../../../../docs/ARCHITECTURE.md)与隔离制品。源码可导入不保证消费者能解析导出。
