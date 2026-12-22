---
name: orpc-contract
description: "设计与实现 oRPC v2 共享契约（contract-first, oc, implement）或发布类型安全 SDK。仅从现有路由推导客户端类型时无需另建契约。"
license: MIT
---

# oRPC v2 契约优先

适合独立发布 SDK、前后端分别交付或从已有规范生成接口。在同一代码库中只需推导客户端类型时，可直接从服务端路由导出类型。

## 先确定契约的消费方式

1. 在共享模块用 `@orpc/contract` 的 `oc` 定义输入、输出、错误和元数据，保留业务实现与环境依赖在服务端。缺失输出 Schema 时客户端只能推断为 `unknown`。
2. 在服务端用 `implement(contract)` 实现各过程，通过 `.router(...)` 组装。确认校验与中间件顺序，避免对同一请求重复执行昂贵的操作。
3. RPCLink 只需契约类型。OpenAPILink 在运行时还需要路由元数据，可传入共享契约或由本次构建生成的精简 JSON。检查客户端产物不含服务端代码。
4. 验证客户端类型、合法和无效输入、业务错误及实际传输值。发布 SDK 前用独立消费者检查打包后的公开入口与声明文件。

[Effect v4 集成](https://orpc.dev/docs/integrations/effect)可用 `Schema.toStandardSchemaV1`，或在定义契约前加载 `@orpc/effect/extensions/schema`。加载 `@orpc/effect/extensions/effect` 后，契约实现也可用 `.effect(...)`。

## 按任务查阅

- [完整示例与发布流程](references/v2.md)涵盖契约、实现、客户端、JSON 和 SDK。
- [契约实现](https://orpc.dev/docs/contract/implementation.md)与[从 OpenAPI 生成契约](https://orpc.dev/docs/contract/generate-from-openapi.md)以项目实际依赖为准。

Adapted from [middleapi/orpc at 79f3ed7](https://github.com/middleapi/orpc/blob/79f3ed7a22da11af8f0c4457142270c5fae6c3a0/skills/orpc-contract/SKILL.md) under the [MIT license](LICENSE).
