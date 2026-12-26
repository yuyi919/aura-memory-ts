import { deepStrictEqual, equal } from "node:assert/strict"
import { readFileSync } from "node:fs"
import { reviewScheduledTasks } from "../../packages/service-memory/src/maintenance-schedule.ts"

const lines = readFileSync(0, "utf8").trimEnd().split("\n")
equal(lines.length, 19695)
const seen = new Set()
for (const line of lines) {
  const [dueDate, reminders, overdue] = JSON.parse(line)
  seen.add(dueDate)
  const result = reviewScheduledTasks({
    namespace: "lab",
    at: "2026-02-28T12:00:00Z",
    taskTag: "t",
    tasks: [
      {
        id: "a",
        namespace: "lab",
        content: "test",
        tags: ["t"],
        salience: 0.625,
        strength: 1,
        status: "active",
        dueDate,
        completed: null,
        description: null,
      },
    ],
  })
  deepStrictEqual(result.reminders, reminders, dueDate)
  equal(result.overdueCount, Number(overdue), dueDate)
  equal(result.blockers.length, Number(overdue), dueDate)
}
equal(seen.size, lines.length)
console.log(`checked ${seen.size} schedule dates`)
