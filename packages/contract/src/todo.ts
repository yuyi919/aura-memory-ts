import { oc } from "@orpc/contract"
import { Schema } from "effect"

export const healthPath = "/api/health"
export const rpcPath = "/api/rpc"
export const Title = Schema.String.check(Schema.isPattern(/\S/u), Schema.isMaxLength(120))
export const Todo = Schema.Struct({ id: Schema.String, title: Title, completed: Schema.Boolean })
export type Todo = typeof Todo.Type
export const Todos = Schema.Array(Todo)
const standard = Schema.toStandardSchemaV1
const existing = oc.errors({ NOT_FOUND: { message: "Task no longer exists" } })
export const contract = {
  list: oc.output(standard(Todos)),
  create: oc.input(standard(Schema.Struct({ title: Title }))).output(standard(Todo)),
  rename: existing
    .input(standard(Schema.Struct({ id: Schema.String, title: Title })))
    .output(standard(Todo)),
  setCompleted: existing
    .input(standard(Schema.Struct({ id: Schema.String, completed: Schema.Boolean })))
    .output(standard(Todo)),
  remove: existing.input(standard(Schema.Struct({ id: Schema.String }))).output(standard(Todo)),
}
