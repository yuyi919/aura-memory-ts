# Forma 与 `forma:effect` 速查参考

基于 `@forma-language/forma`（`bjacobso/forma` `docs/cheatsheet.md` 与 `docs/effect/reference.md`）精简整理，面向本仓 Effect v4 编排。

## 1. 声明映射到 Effect v4 TypeScript

| Forma 写法 | 生成的 Effect v4 TS |
| --- | --- |
| `(type MemoryId (Brand String))` | `Schema.String.pipe(Schema.brand("MemoryId"))`；构造 `(MemoryId "m-1")` |
| `(type Role (Union :system :user))` | `Schema.Literals(["system", "user"])` |
| `(type Entry {:id MemoryId :note (Optional String)})` | `Schema.Struct({ id: MemoryId, note: Schema.optionalKey(Schema.String) })` + `export type Entry` |
| `(type Event (Tagged :tag kind (Stored {:id MemoryId}) (Skipped {})))` | 按 `kind` 判别的联合类型 |
| `(error StorageError {:reason String})` | `class StorageError extends Schema.TaggedError<StorageError>()("StorageError", { ... })` |
| `(service Storage (: save (-> Entry (Effect Unit [StorageError]))))` | `Context.Service` 接口（方法本身不带 requirements） |
| `(: remember (-> Entry (Effect MemoryId [StorageError] [Storage.save])))` | 显式 `(Effect A [Errors] [Requirements])` 签名，生成 `Effect.gen` |
| `(layer StorageLive :provides Storage (define save [e] ...))` | `Layer` 实现；组合用 `(layer-provide A (layer-merge B C))` |

支持常用约束：`(String :pattern "..." :min-length 1 :max-length 200)`、`(Int :min 0 :max 100)`、`(Float :finite true)`、`(List T :max-length 64)`。

## 2. Effect 函数体常用形式

- **直写风格（Direct-style）**：在 Effect 操作内 `(let [x (Storage.save entry)] ...)` 会自动把 Effect 调用提升为 `yield*`，纯表达式保持普通 JS。
- **显式序列**：`(do! [x eff _ eff2] body)` 或引入 `(import "forma:effect" [do bind pure])` 使用 `(do (bind x eff) (pure x))`。
- **失败与捕获**：`(fail (StorageError {:reason "io"}))`；`(catch eff (StorageError e) fallback)` 降为 `Effect.catchTag`；`(handle expr (Storage.save [e] (resume nil)) (fail StorageError [err] fallback))` 统一降为 `Effect.provideService` + `Effect.catchTag`。
- **控制流与匹配**：`(if c a b)`、`(cond c1 a1 :else z)`、`(match opt (Some x) a None b)`、`(match res (Ok v) a (Err e) b)`、`(match err (StorageError e) a (ValidationError v) b)`。
- **并发、资源与编排**：`(all [e1 e2])` / `(all {:a e1 :b e2} :concurrency :unbounded)`、`(for-each xs op :concurrency 4)`、`(acquire-release acq (fn [r] rel))`、`(scoped eff)`、`(retry eff :times 3 :schedule (exponential 10))`、`(timeout eff 50)`、`(decode Entry input)`、`(provide eff AppLive)`。

## 3. 常见诊断码速查

| 诊断码 | 常见原因与修法 |
| --- | --- |
| `reader/unexpected-eof` | 括号、方括号、花括号或引号未闭合 |
| `surface/invalid-form` | 形式结构不对或用了废弃类型名（如 `Number`/`Num`） |
| `typecheck/unbound-symbol` | 符号未定义或未 `(import ...)` |
| `typecheck/unknown-type` | 类型未声明或未从来源模块 `(export ...)` |
| `typecheck/type-mismatch` | 期望与实参类型不匹配（重点查 `Int` vs `Float`、`Option` vs `Optional`） |
| `typecheck/pattern` | `match` 漏分支或分支不可达 |
| `module/private-export` / `module/private-type` | 被引用符号或其签名中的类型未导出 |
| `mechanics/undeclared-error` | 函数体可能抛出未在签名 `[Errors]` 中声明的错误 |

## 4. 当前已知限制

- 不支持穿过 `Brand`/`class`/`error` 的递归 Schema，也不支持 `Schema.TaggedClass` 与 Schema 转换。
- 不支持泛型普通函数与泛型 service 成员；带集合变量的泛型 Effect 暂不支持 `without` 行减法。
- 无 JS 互操作（如 `Effect.promise`），宿主异步能力一律通过 `service` + TS `Layer` 注入。
