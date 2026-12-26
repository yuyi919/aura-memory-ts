import { Schema } from "effect"
import { validId } from "./belief-input.ts"
import {
  ScheduleWindow,
  type ScheduledTask,
  type ScheduledTaskReview,
  type ReflectionFinding,
} from "./generated/memory.ts"
import { compareUtf8 } from "./lexical.ts"
import { dataFields, dataList } from "./list-input.ts"
import { textOf, truncateScalars } from "./semantic-words.ts"
import { parseTimestamp } from "./trust.ts"
import { formatTrustScore } from "./trust-decimal.ts"

const decode = Schema.decodeUnknownSync(ScheduleWindow, { onExcessProperty: "error" })
const f32 = Math.fround

// @aura-source src/background_brain.rs:L1122-L1135
// @aura-source src/aura.rs:L8171-L8180
// @aura-issue UP-079 (docs/references/upstream-issues.md#up-079)
const shortDate =
  /^\p{White_Space}*([+-]\d+|\d{1,4})-\p{White_Space}*(\d{1,2})-\p{White_Space}*(\d{1,2})$/u
function dueDay(input: string) {
  // @aura-issue UP-080 (docs/references/upstream-issues.md#up-080)
  const value = parseTimestamp(input) === undefined ? input : input.slice(0, 10)
  const match = shortDate.exec(value)
  if (!match) return
  const year = Number(match[1]),
    month = Number(match[2]),
    day = Number(match[3])
  if (year < -262143 || year > 262142 || month < 1 || month > 12 || day < 1 || day > 31) return
  const date = new Date(0)
  const midnight = date.setUTCFullYear(year, month - 1, day)
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return
  const prefix = year < 0 ? "-" : year > 9999 ? "+" : ""
  const label =
    prefix +
    String(Math.abs(year)).padStart(4, "0") +
    "-" +
    String(month).padStart(2, "0") +
    "-" +
    String(day).padStart(2, "0")
  return { ordinal: midnight / 86400000, label }
}

// @aura-source src/aura.rs:L8159-L8169
// @aura-issue UP-081 (docs/references/upstream-issues.md#up-081)
function active(t: ScheduledTask) {
  return (
    t.status === "active" && t.completed !== "true" && t.completed !== "1" && t.completed !== "yes"
  )
}

// @aura-source src/record.rs:L35-L114
export function captureSchedule(input: unknown) {
  const fields = dataFields(input)
  fields.tasks = dataList(fields.tasks).map((value) => {
    const row = dataFields(value)
    row.tags = dataList(row.tags)
    return row
  })
  return fields
}

function readSchedule({ namespace, at, taskTag, tasks }: ScheduleWindow) {
  const instant = parseTimestamp(textOf(at))
  if (!validId(namespace) || !validId(taskTag) || instant === undefined)
    throw new TypeError("Invalid scheduled task window")
  const ids = new Set<string>()
  for (const t of tasks) {
    if (t.namespace !== namespace || !validId(t.id) || ids.has(t.id))
      throw new TypeError("Invalid scheduled task identity")
    ids.add(t.id)
    for (const text of [t.content, t.description, t.dueDate, t.status, t.completed])
      if (text !== null) textOf(text)
    for (const tag of t.tags) textOf(tag)
  }
  return { tasks, taskTag, today: Math.floor(instant / 86400) }
}

// @aura-source src/maintenance_service.rs:L804-L837
function blocker(t: ScheduledTask, days: number): ReflectionFinding {
  const salience = f32(t.salience),
    strength = f32(t.strength)
  return {
    kind: "repeated_blocker",
    namespace: t.namespace,
    relatedIds: [t.id],
    title: "Overdue task remains active: " + truncateScalars(t.content, 56),
    detail:
      "Task is overdue by " +
      days +
      " day(s), salience " +
      formatTrustScore(salience) +
      ", strength " +
      formatTrustScore(strength) +
      ".",
    score: f32(f32(f32(days) + salience) + f32(1 - strength)),
    severity: days >= 3 || salience >= f32(0.7) ? "high" : "medium",
  }
}

type Reminder = { id: string; tomorrow: boolean; priority: number; message: string }

// @aura-source src/background_brain.rs:L1101-L1162
// @aura-source src/maintenance_service.rs:L788-L839
// @aura-source src/aura.rs:L9268-L9281
export function reviewScheduledTasks(input: ScheduleWindow): ScheduledTaskReview {
  return reviewDecodedSchedule(decode(captureSchedule(input)))
}

export function reviewDecodedSchedule(input: ScheduleWindow): ScheduledTaskReview {
  const { tasks, taskTag, today } = readSchedule(input)
  const queue: Reminder[] = [],
    blockers: ReflectionFinding[] = []
  let overdueCount = 0
  for (const task of tasks) {
    if (!active(task) || !task.tags.includes(taskTag) || task.dueDate === null) continue
    const due = dueDay(task.dueDate)
    if (!due || due.ordinal > today + 1) continue
    const days = today - due.ordinal
    const description = task.description ?? task.content
    const message =
      days > 0
        ? "Overdue: " + description + " (was due " + due.label + ")"
        : (days === 0 ? "Due today: " : "Due tomorrow: ") + description
    const salience = f32(task.salience)
    queue.push({
      id: task.id,
      tomorrow: days < 0,
      priority: days > 0 ? f32(salience + 0.25) : salience,
      message,
    })
    // @aura-issue UP-078 (docs/references/upstream-issues.md#up-078)
    if (days <= 0) continue
    overdueCount++
    blockers.push(blocker(task, days))
    // @aura-issue UP-082 (docs/references/upstream-issues.md#up-082)
    blockers.sort(
      (a, b) => b.score - a.score || compareUtf8(a.relatedIds[0] ?? "", b.relatedIds[0] ?? ""),
    )
    if (blockers.length > 2) blockers.pop()
  }
  queue.sort(
    (a, b) =>
      Number(a.tomorrow) - Number(b.tomorrow) || b.priority - a.priority || compareUtf8(a.id, b.id),
  )
  return { reminders: queue.map((item) => item.message), blockers, overdueCount }
}
