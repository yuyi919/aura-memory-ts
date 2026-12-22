# ADR 0003 · 使用 Effect UI 和 oRPC v2 实现 Todo

状态：分支试用

## 背景与约束

模板要展示从浏览器到 Node 的读写、校验和失败恢复。Web 不能导入 Server，生产环境只复制两份 dist。

## 候选与取舍

原生 DOM 的依赖少，需手写请求状态和刷新逻辑。Effect UI 复用同一套 Schema 和 Effect 运行时，代价是浏览器包变大，维护者还需理解 Query 和 Command。选共享契约让两个应用都从公开入口获得类型，避免前端依赖服务端实现。

## 决策与非目标

- contract 用 Effect Schema 定义 Todo，经 Standard Schema 接入 oRPC。服务端验证输入，客户端在列表进入 Query 前再次解码。
- Web 用 BrowserHost 挂载组件。组件管理草稿、筛选和操作状态。写入成功后按标签刷新列表，失败时保留草稿。手动刷新只触发重新查询。
- Node 用 handlerGen 执行处理器，通过 Effect Context 提供实例级 TodoStore。完成操作显式提交目标值，重复请求不会反转状态。当前不提供跨实例同步、持久化和身份隔离。

## 可重复证据

在 Node 26 下运行 pnpm run verify。HTTP 测试覆盖写入、重复完成、空白标题和已删除记录，生产检查从隔离目录启动。浏览器操作与断网重试见根目录 README，需单独执行。

## 回滚与复查条件

若体积或维护成本超出项目需求，可保留 RPC 和契约，仅替换 Web 视图与查询层。若整套示例不采用，保留原主分支或回退该提交，恢复锁文件后重新验证。
