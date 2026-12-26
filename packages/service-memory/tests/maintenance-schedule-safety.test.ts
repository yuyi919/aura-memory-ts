import { expect, test } from "vite-plus/test"
import { reviewScheduledTasks, type ScheduledTask, type ScheduleWindow } from "../src/index.ts"

function task(id: string, options: Partial<ScheduledTask> = {}): ScheduledTask {
  return {
    id,
    namespace: "lab",
    content: id,
    tags: ["scheduled-task"],
    status: "active",
    completed: null,
    salience: 0.5,
    strength: 1,
    dueDate: "2026-02-27T13:00:00Z",
    description: null,
    ...options,
  }
}
function schedule(...tasks: ScheduledTask[]): ScheduleWindow {
  return { namespace: "lab", at: "2026-02-28T12:00:00Z", taskTag: "scheduled-task", tasks }
}
function review(...tasks: ScheduledTask[]) {
  return reviewScheduledTasks(schedule(...tasks))
}

test("today and tomorrow never become overdue through a UTC conversion", () => {
  const r = review(
    task("future", { dueDate: "2026-02-28T23:59:59Z", salience: 1 }),
    task("earlier", { dueDate: "2026-02-28T00:00:00+09:00" }),
    task("tomorrow", { dueDate: "2026-03-01T03:00:00+09:00" }),
  )
  expect(r).toStrictEqual({
    reminders: ["Due today: future", "Due today: earlier", "Due tomorrow: tomorrow"],
    overdueCount: 0,
    blockers: [],
  })
})
test("UTC reference day and due day use the same valid calendar even across offsets", () => {
  const window = schedule(
    task("later", { dueDate: "2026-02-28T22:00:00-07:00" }),
    task("past", { dueDate: "2026-02-26T23:59:59-05:00" }),
  )
  const r = reviewScheduledTasks({ ...window, at: "2026-02-28T00:00:00+02:00" })
  expect(r.reminders).toStrictEqual(["Overdue: past (was due 2026-02-26)", "Due tomorrow: later"])
  expect(r.blockers[0]?.score).toBe(1.5)
})
test("only active unfinished tasks in the requested tag contribute evidence", () => {
  const closed = ["true", "yes", "1"].map((completed, i) => task("closed" + i, { completed }))
  const r = review(
    ...closed,
    task("done", { status: "completed" }),
    task("unrelated", { tags: ["scheduled-Task"] }),
    task("live", { completed: "false", strength: 0 }),
  )
  expect(r.overdueCount).toBe(1)
  expect(r.blockers[0]?.relatedIds).toStrictEqual(["live"])
})
test("chrono date fallback preserves signed years, short fields and whitespace but disallows rollover", () => {
  const valid = new Map([
    ["1-1-2", "0001-01-02"],
    ["0000-2-29", "0000-02-29"],
    ["-1-01-01", "-0001-01-01"],
    [" +00002024- 02-\t29", "2024-02-29"],
    ["-262143-1-1", "-262143-01-01"],
    ["2024-02-29T23:59:60z", "2024-02-29"],
  ])
  for (const [dueDate, day] of valid) {
    const r = review(task("x", { dueDate }))
    expect(r.reminders).toStrictEqual(["Overdue: x (was due " + day + ")"])
    expect(r.overdueCount).toBe(1)
  }
  for (const dueDate of [
    "-262144-1-1",
    "00001-02-03",
    "2026-2-29",
    "2026-00-01",
    "2026-02-27 ",
    "\ufeff2026-02-27",
    "2025-01-01T00:00:00",
    "2026-02-27T00:00:00+24:00",
    "2026-02-27T00:00:00Z\n",
  ]) {
    expect(review(task("x", { dueDate })).reminders).toHaveLength(0)
  }
})
test("calendar changes at UTC midnight, including the leap day and year boundary", () => {
  const examples = [
    ["2024-02-29", "2024-02-29T23:59:60.1Z", "2024-03-01T00:00:00Z"],
    ["2025-12-31", "2026-01-01T01:59:59+02:00", "2026-01-01T02:00:00+02:00"],
  ]
  for (const [dueDate, before, after] of examples) {
    if (!dueDate || !before || !after) throw new Error("Bad case")
    const input = schedule(task("x", { dueDate }))
    expect(reviewScheduledTasks({ ...input, at: before }).overdueCount).toBe(0)
    expect(reviewScheduledTasks({ ...input, at: after }).blockers[0]?.score).toBe(1.5)
  }
})
test("report the full overdue count while selecting two independently ranked blocker previews", () => {
  const r = review(
    task("late", { dueDate: "2026-02-25", salience: 0 }),
    task("low", { salience: 0.25 }),
    task("high", { salience: 1, dueDate: "2026-02-26" }),
  )
  expect(r.reminders.map((t) => t.split(" ")[1])).toStrictEqual(["high", "low", "late"])
  expect(r.blockers.map((f) => f.relatedIds[0])).toStrictEqual(["high", "late"])
  expect(r.overdueCount).toBe(3)
})
test("the same facts stay readable and unchanged across a dense tied deadline", () => {
  const tasks = Array.from({ length: 1200 }, (_, i) => task(String(i).padStart(4, "0")))
  const input = schedule(...tasks)
  const raw = JSON.stringify(input)
  const result = reviewScheduledTasks(input)
  expect(result.reminders).toHaveLength(1200)
  expect(result.overdueCount).toBe(1200)
  expect(result.blockers.map((f) => f.relatedIds[0])).toStrictEqual(["0000", "0001"])
  expect(review(...tasks.toReversed())).toStrictEqual(result)
  expect(JSON.stringify(input)).toBe(raw)
})
test("an excluded task cannot bypass domain, identity or data checks", () => {
  let reads = 0
  const getter = {
    enumerable: true,
    get() {
      reads++
      return "lab"
    },
  }
  const invalid = [
    schedule(task("a", { namespace: "outside", status: "done" })),
    schedule(task("a"), task("a", { status: null })),
    schedule(task("a", { content: "\ud800" })),
    schedule(task("a", { strength: NaN })),
    schedule(task("a", { salience: 1.01 })),
    schedule(Object.defineProperty(task("a"), "namespace", getter)),
    schedule(task("a", { tags: Object.defineProperty(["ok"], 0, getter) })),
    { ...schedule(), taskTag: " " },
    { ...schedule(), at: "2026-02-28" },
    { ...schedule(), at: "2026-02-29T00:00:00Z" },
  ]
  for (const window of invalid) expect(() => reviewScheduledTasks(window)).toThrow()
  expect(reads).toBe(0)
})
