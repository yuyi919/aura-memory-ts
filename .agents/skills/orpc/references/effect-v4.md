# oRPC v2 与 Effect v4 的端到端调用

参考 [oRPC 官方 Effect 集成指南](https://orpc.dev/docs/integrations/effect) 和[对应源码](https://github.com/middleapi/orpc/tree/79f3ed7a22da11af8f0c4457142270c5fae6c3a0/packages/effect/src)。此例用真实的 RPCLink 和 RPCHandler 在内存中收发 Fetch 请求，无需启动 HTTP 服务器。

服务端通过 `handlerGen` 运行生成器，从请求上下文获取目录服务。客户端通过 `createEffectClient` 延迟发起调用，并区分业务失败与校验失败。`Schema.toStandardSchemaV1` 中的版本号指 Standard Schema 接口。

## 在临时目录复现

复现基线为 Node.js 24、Effect 4.2.1 和下列同版本的 oRPC v2 包。在空目录中运行。现有项目沿用锁文件，替换版本时先核对 `@orpc/effect` 的 peerDependencies 和各包导出，再同步调整示例依赖，重跑下方类型检查与运行断言。

```sh
npm init -y
npm pkg set type=module
npm install effect@4.2.1 @orpc/client@2.0.0-beta.55 @orpc/server@2.0.0-beta.55 @orpc/effect@2.0.0-beta.55
npm install -D typescript@5.9.3 @types/node@24
```

保存为 `example.ts`。

```ts
import assert from "node:assert/strict"
import { Context, Effect, Schema } from "effect"
import { os, type RouterClient } from "@orpc/server"
import { RPCHandler } from "@orpc/server/fetch"
import { createORPCClient } from "@orpc/client"
import { RPCLink } from "@orpc/client/fetch"
import {
  catchORPCErrorCodes, createEffectClient, handlerGen, type WithEffectContext
} from "@orpc/effect"

class Directory extends Context.Service<Directory, {
  find: (id: string) => Effect.Effect<string | undefined>
}>()("example/Directory") {}

const router = {
  find: os.$context<WithEffectContext<Directory>>()
    .input(Schema.toStandardSchemaV1(Schema.Struct({
      id: Schema.String.check(Schema.isMinLength(1))
    })))
    .output(Schema.toStandardSchemaV1(Schema.Struct({ name: Schema.String })))
    .errors({ NOT_FOUND: { message: "User not found" } })
    .handler(handlerGen(function* ({ input, errors }) {
      const directory = yield* Directory
      const name = yield* directory.find(input.id)
      if (name === undefined) return yield* Effect.fail(errors.NOT_FOUND())
      return { name }
    }))
}
export type Client = RouterClient<typeof router>

const services = Context.make(Directory, {
  find: id => Effect.succeed(id === "42" ? "Ada" : undefined)
})
const handler = new RPCHandler(router)
let requests = 0
const link = new RPCLink({
  origin: "https://example.test",
  url: "/rpc",
  fetch: async (url, init) => {
    const request = new Request(url, init)
    requests++
    const { response } = await handler.handle(request, {
      prefix: "/rpc",
      context: { "effect/context": services }
    })
    return response ?? new Response(null, { status: 404 })
  }
})
const client: Client = createORPCClient(link)
const api = createEffectClient(client)
const lookup = (id: string) => api.find({ id }).pipe(
  Effect.map(user => user.name),
  catchORPCErrorCodes({
    NOT_FOUND: () => Effect.succeed("missing"),
    BAD_REQUEST: () => Effect.succeed("invalid")
  })
)

const program = lookup("42")
assert.equal(requests, 0)
const name: string = await Effect.runPromise(program)
assert.equal(name, "Ada")
assert.equal(await Effect.runPromise(lookup("99")), "missing")
assert.equal(await Effect.runPromise(lookup("")), "invalid")
assert.equal(requests, 3)
if (false) {
  // @ts-expect-error 客户端必须在编译时拒绝数字 ID
  api.find({ id: 42 })
}
```

```sh
npx tsc --noEmit --strict --target es2022 --module nodenext example.ts
node example.ts
```

## 如何判断结果

两个命令均应成功。数字 ID 会触发编译错误，若输入类型意外放宽，TypeScript 会报告未使用的 `@ts-expect-error`。构造 Effect 时请求数为零，运行后三次调用分别得到用户名、找不到用户和输入无效。空字符串通过静态类型检查，由服务端 Schema 拒绝。

拆到实际项目时，仅向浏览器导出客户端类型，用 `import type` 引入。让服务端管理共享资源的生命周期，为每个请求提供对应的身份上下文。移除内存中的 Fetch 替身，使用实际部署地址，复核路由前缀、请求取消、权限和序列化。检查浏览器产物中没有服务端实现。
