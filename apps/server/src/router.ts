import { randomUUID } from "node:crypto"
import { Context, Effect } from "effect"
import { implement } from "@orpc/server"
import { handlerGen, type WithEffectContext } from "@orpc/effect"
import { contract, type Todo } from "@aura-memory/contract"
import { normalizeLabel } from "@aura-memory/shared"

interface Store {
  list: Effect.Effect<Todo[]>
  create: (title: string) => Effect.Effect<Todo>
  change: (
    id: string,
    patch: Partial<Pick<Todo, "title" | "completed">> | null,
  ) => Effect.Effect<Todo | undefined>
}
export class TodoStore extends Context.Service<TodoStore, Store>()("starter/TodoStore") {}

export function memoryStore(): Store {
  const rows = new Map<string, Todo>()
  function add(title: string, completed = false) {
    const row = { id: randomUUID(), title: normalizeLabel(title), completed }
    rows.set(row.id, row)
    return row
  }
  add("Water the plants", true)
  add("Plan the week ahead")
  add("Pick up fresh groceries")
  add("Take a walk after lunch")
  return {
    list: Effect.sync(() => Array.from(rows.values()).reverse()),
    create: (title) => Effect.sync(() => add(title)),
    change: (id, patch) =>
      Effect.sync(() => {
        const current = rows.get(id)
        if (!current) return undefined
        if (!patch) {
          rows.delete(id)
          return current
        }
        const updated = { ...current, ...patch }
        rows.set(id, updated)
        return updated
      }),
  }
}
const api = implement(contract).$context<WithEffectContext<TodoStore>>()
export const router = api.router({
  list: api.list.handler(
    handlerGen(function* () {
      return yield* (yield* TodoStore).list
    }),
  ),
  create: api.create.handler(
    handlerGen(function* ({ input }) {
      return yield* (yield* TodoStore).create(input.title)
    }),
  ),
  rename: api.rename.handler(
    handlerGen(function* ({ input, errors }) {
      const row = yield* (yield* TodoStore).change(input.id, { title: normalizeLabel(input.title) })
      if (!row) return yield* Effect.fail(errors.NOT_FOUND())
      return row
    }),
  ),
  setCompleted: api.setCompleted.handler(
    handlerGen(function* ({ input, errors }) {
      const row = yield* (yield* TodoStore).change(input.id, { completed: input.completed })
      if (!row) return yield* Effect.fail(errors.NOT_FOUND())
      return row
    }),
  ),
  remove: api.remove.handler(
    handlerGen(function* ({ input, errors }) {
      const row = yield* (yield* TodoStore).change(input.id, null)
      if (!row) return yield* Effect.fail(errors.NOT_FOUND())
      return row
    }),
  ),
})
