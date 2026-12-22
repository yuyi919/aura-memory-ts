import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { normalizeLabel } from "@aura-memory/shared"
import { Action, List, Write } from "./client.ts"

const filters = ["All", "Active", "Completed"] as const
const Filter = Schema.Literals(filters)
const Msg = UiSchema.TaggedEnum({
  Draft: { value: Schema.String },
  Filter: { value: Filter },
  Edit: { id: Schema.String, title: Schema.String },
  Cancel: {},
  Save: {},
  Run: { action: Action },
  Saved: { action: Action },
  Failed: { error: Schema.String },
})
const model = Schema.Struct({
  draft: Schema.String,
  editId: Schema.NullOr(Schema.String),
  filter: Filter,
  error: Schema.String,
  busy: Schema.Boolean,
})
const submit = (action: typeof Action.Type) =>
  Write.make({ action }).pipe(
    Command.match({
      onSuccess: () => Msg.Saved({ action }),
      onFailure: (error) => Msg.Failed({ error }),
    }),
  )
export const Board = Html.component({
  name: "Board",
  props: Schema.Struct({ date: Schema.String }),
  model,
  message: Msg,
  queries: { rows: { query: List, args: () => ({}) } },
}).make({
  init: () => ({ draft: "", editId: null, filter: "All", error: "", busy: false }),
  update: {
    Draft: ($, { value }) => $.evolve({ draft: value }),
    Filter: ($, { value }) => $.evolve({ filter: value }),
    Edit: ($, { id, title }) => $.evolve({ editId: id, draft: title, error: "" }),
    Cancel: ($) => $.evolve({ editId: null, draft: "", error: "" }),
    Save: ($) => {
      const title = normalizeLabel($.model.draft)
      if ($.model.busy || !title) return $.model
      const action =
        $.model.editId === null
          ? Action.Add({ title })
          : Action.Rename({ id: $.model.editId, title })
      return $.evolve({ busy: true, error: "" }).run(submit(action))
    },
    Run: ($, { action }) =>
      $.model.busy ? $.model : $.evolve({ busy: true, error: "" }).run(submit(action)),
    Saved: ($, { action }) => {
      if (action._tag === "Add" || action._tag === "Rename")
        return $.evolve({
          busy: false,
          draft: "",
          editId: null,
          filter: action._tag === "Add" ? "All" : $.model.filter,
        })
      return $.evolve({ busy: false })
    },
    Failed: ($, { error }) => $.evolve({ busy: false, error }),
  },
  view: (h, m) => {
    const result = h.queries.rows
    const rows = AsyncResult.isSuccess(result) ? result.value : []
    const count = rows.filter((row) => row.completed).length
    const visible = rows.filter(
      (row) => m.filter === "All" || row.completed === (m.filter === "Completed"),
    )
    const editing = m.editId !== null
    const locked = m.busy || editing
    const refresh = Msg.Run({ action: Action.Refresh() })
    return h.main(
      h.header(
        h.div.class("brand").children(h.span.class("mark").children(""), "Daymark"),
        h.button.class("refresh").disabled(m.busy).on("click", refresh).children("↻ Refresh"),
      ),
      h.section.class("hero").children(
        h.p.class("date").children(h.props.date),
        h.h1("My tasks"),
        h.div.class("progress").children(
          h.progress.attrs({
            max: String(rows.length || 1),
            value: String(count),
            "aria-label": "Completed tasks",
          }),
          h.span(`${count} of ${rows.length} done`),
        ),
      ),
      h.form.on("submit", Msg.Save()).children(
        h.input
          .attrs({
            "aria-label": editing ? "Edit task" : "New task",
            maxlength: "120",
            placeholder: "What needs to get done?",
            autocomplete: "off",
          })
          .disabled(m.busy)
          .value(m.draft)
          .on("input", ({ value }) => Msg.Draft({ value })),
        editing
          ? h.button
              .attr("type", "button")
              .disabled(m.busy)
              .on("click", Msg.Cancel())
              .children("Cancel")
          : null,
        h.button
          .class("primary")
          .attr("type", "submit")
          .disabled(m.busy || !normalizeLabel(m.draft))
          .children(editing ? "Save" : "+ Add task"),
      ),
      m.error ? h.p.attr("role", "alert").children(m.error) : null,
      h.section.class("panel").children(
        h.nav.attr("aria-label", "Filter tasks").children(
          filters.map((value, i) =>
            h.button
              .key(value)
              .attr("aria-pressed", value === m.filter ? "true" : "false")
              .on("click", Msg.Filter({ value }))
              .children(value, h.span(String([rows.length, rows.length - count, count][i]))),
          ),
        ),
        AsyncResult.match(result, {
          onInitial: () => h.p.class("empty").children("Loading tasks…"),
          onFailure: () =>
            h.div
              .class("empty")
              .children(
                "Could not load tasks. ",
                h.button.on("click", refresh).children("Try again"),
              ),
          onSuccess: () =>
            visible.length === 0
              ? h.p
                  .class("empty")
                  .children(
                    m.filter === "All"
                      ? "No tasks yet. Add your first task above."
                      : m.filter === "Active"
                        ? "All caught up!"
                        : "No completed tasks yet.",
                  )
              : h.ul(
                  visible.map((row) =>
                    h.li
                      .key(row.id)
                      .class(row.completed ? "done" : "active")
                      .children(
                        h.button
                          .class("toggle")
                          .attr("aria-pressed", row.completed ? "true" : "false")
                          .disabled(locked)
                          .on(
                            "click",
                            Msg.Run({
                              action: Action.Complete({ id: row.id, completed: !row.completed }),
                            }),
                          )
                          .children(h.span.class("circle").children(""), h.span(row.title)),
                        h.button
                          .class("icon edit")
                          .attrs({ "aria-label": "Edit " + row.title, title: "Edit" })
                          .disabled(locked || !!m.draft)
                          .on("click", Msg.Edit({ id: row.id, title: row.title }))
                          .children(""),
                        h.button
                          .class("icon delete")
                          .attrs({ "aria-label": "Delete " + row.title, title: "Delete" })
                          .disabled(locked)
                          .on("click", Msg.Run({ action: Action.Remove({ id: row.id }) }))
                          .children(""),
                      ),
                  ),
                ),
        }),
      ),
    )
  },
})
