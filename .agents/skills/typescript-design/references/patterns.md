# TypeScript 类型模式与反例

各代码块可作为独立的 TypeScript 模块检查。Schema 示例按当前包的既有依赖选择。

## 1. 判别联合与穷尽检查

```ts
type User = { readonly id: string; readonly name: string }

// 反例允许 loading 和 error 同时出现。只有业务上互斥时才改用下方联合。
export interface LooseRequestState {
  loading: boolean
  data?: User
  error?: string
}

type RequestState =
  | { readonly _tag: "Idle" }
  | { readonly _tag: "Loading" }
  | { readonly _tag: "Success"; readonly data: User }
  | { readonly _tag: "Failure"; readonly error: Error }

export function describe(state: RequestState): string {
  switch (state._tag) {
    case "Idle": return "idle"
    case "Loading": return "loading"
    case "Success": return state.data.name
    case "Failure": return state.error.message
    default: {
      const exhaustive: never = state
      return exhaustive
    }
  }
}
```

## 2. 只添加操作需要的约束

```ts
export const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0)

export function first<T>(xs: readonly [T, ...T[]]): T {
  return xs[0]
}
```

非空只能保证首项存在。若调用者需要最新一项，还要确认排序或显式比较时间。

## 3. 在构造时保证时间范围有效

用相对起点的非负整数毫秒。存储起止值，避免通过未经检查的加法推导终点。私有字段避免普通对象在结构上冒充经过校验的实例。

```ts
export class TimeRange {
  readonly #startMs: number
  readonly #endMs: number

  constructor(startMs: number, endMs: number) {
    if (!Number.isSafeInteger(startMs) || !Number.isSafeInteger(endMs)
        || startMs < 0 || endMs < startMs) {
      throw new RangeError("Expected 0 <= startMs <= endMs in safe integer milliseconds")
    }
    this.#startMs = startMs
    this.#endMs = endMs
  }

  get startMs() { return this.#startMs }
  get endMs() { return this.#endMs }
  get durationMs() { return this.#endMs - this.#startMs }
}
```

## 4. 边界解码

### 场景 A：Effect 项目 / 共享领域模型（优先 Effect v4 `Schema`）

```ts
import { Schema } from "effect"

const UserId = Schema.String.check(Schema.isMinLength(1)).pipe(Schema.brand("UserId"))
export const UserSchema = Schema.Struct({
  id: UserId,
  role: Schema.Literals(["admin", "member"]),
})

export type User = typeof UserSchema.Type
export const decodeUser = Schema.decodeUnknownEffect(UserSchema)
// 对接 Standard Schema 消费方（如 oRPC）时：Schema.toStandardSchemaV1(UserSchema)
```

### 场景 B：已有 Zod 契约或依赖 Zod 的插件

```ts
import * as z from "zod"

export const UserSchema = z.object({
  id: z.string().min(1),
  role: z.enum(["admin", "member"]),
})

export type User = z.infer<typeof UserSchema>
// 预期失败属于正常分支时用 UserSchema.safeParse(input)
```

当外部类型已先定义时，用类型注解锚定 Schema，防止校验漏字段：

```ts
import * as z from "zod"

export type User = { id: string; name: string }
export const userSchema: z.ZodType<User> = z.object({ id: z.string(), name: z.string() })
```

## 5. 守卫必须验证整个声明

```ts
type User = { id: string; name: string }

// 反例：{ id: 42 } 也会通过，调用者却以为可以读取 name。
export function unsafeIsUser(data: unknown): data is User {
  return typeof data === "object" && data !== null && "id" in data
}

export function isUser(data: unknown): data is User {
  return typeof data === "object" && data !== null
    && "id" in data && typeof data.id === "string"
    && "name" in data && typeof data.name === "string"
}
```

已有 Schema 时直接使用解码结果。若解码会转换值，成功只证明转换后的值满足目标类型，不能据此断言原始输入已经是目标类型。
