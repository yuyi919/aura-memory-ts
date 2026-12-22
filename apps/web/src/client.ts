import { createORPCClient } from "@orpc/client"
import { RPCLink } from "@orpc/client/fetch"
import type { RouterContractClient } from "@orpc/contract"
import { createEffectClient } from "@orpc/effect"
import { Effect, Layer, Schema } from "effect"
import { Command, Query, UiSchema } from "effect/ui"
import { type contract, rpcPath, Todos } from "@aura-memory/contract"

export const Action = UiSchema.TaggedEnum({
  Add: { title: Schema.String },
  Rename: { id: Schema.String, title: Schema.String },
  Complete: { id: Schema.String, completed: Schema.Boolean },
  Remove: { id: Schema.String },
  Refresh: {},
})
const tag = Query.Tag("todos")
export class List extends Query.Service<List>()("todos/list", {
  success: Todos,
  staleTime: "30 seconds",
  error: Schema.String,
  tags: [tag],
}) {}
export class Write extends Command.Service<Write>()("todos/write", {
  args: { action: Action },
  success: Schema.Void,
  error: Schema.String,
  invalidates: () => [tag],
}) {}

export function apiLayer(origin: string) {
  const client: RouterContractClient<typeof contract> = createORPCClient(
    new RPCLink({ origin, url: rpcPath }),
  )
  const api = createEffectClient(client)
  function run(action: typeof Action.Type) {
    switch (action._tag) {
      case "Refresh":
        return Effect.void
      case "Add":
        return api.create({ title: action.title })
      case "Rename":
        return api.rename({ id: action.id, title: action.title })
      case "Complete":
        return api.setCompleted({ id: action.id, completed: action.completed })
      case "Remove":
        return api.remove({ id: action.id })
    }
  }
  return Layer.merge(
    List.toLayer(() =>
      api.list().pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(Todos)),
        Effect.mapError(() => "Could not load tasks."),
      ),
    ),
    Write.toLayer(({ action }) =>
      run(action).pipe(
        Effect.asVoid,
        Effect.mapError(() => "Could not save. Refresh to check your tasks."),
      ),
    ),
  )
}
