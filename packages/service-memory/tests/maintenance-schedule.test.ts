import { expect, test } from "vite-plus/test"
import { reviewScheduledTasks, type ScheduleWindow } from "../src/index.ts"
import raw from "../../../fixtures/golden/phase-4/maintenance-schedule.json" with { type: "json" }
import { readF32, f32Hex } from "./float-fixture.ts"

type RawWindow = (typeof raw.cases)[number]["input"] | (typeof raw.observations)[number]["input"]
function scheduledInput(input: RawWindow): ScheduleWindow {
  return {
    ...input,
    tasks: input.tasks.map((t) => ({
      ...t,
      strength: readF32(t.strength),
      salience: readF32(t.salience),
    })),
  }
}
for (const { name, input, expected } of raw.cases) {
  test("Rust scheduled task " + name, () => {
    const snapshot = scheduledInput(input)
    const review = reviewScheduledTasks(snapshot)
    expect(reviewScheduledTasks({ ...snapshot, tasks: snapshot.tasks.toReversed() })).toStrictEqual(
      review,
    )
    expect(review.overdueCount).toBe(
      expected.reminders.filter((text) => text.startsWith("Overdue: ")).length,
    )
    expect({
      reminders: review.reminders,
      blockers: review.blockers.map((b) => ({ ...b, score: f32Hex(b.score) })),
    }).toStrictEqual(expected)
  })
}
for (const { name, issue, input, expected } of raw.observations) {
  test(issue + " scheduled evidence " + name, () => {
    const snapshot = scheduledInput(input)
    const review = reviewScheduledTasks(snapshot)
    const source = expected[0]
    if (!source) throw new Error("Missing source observation")
    expect(review.overdueCount).toBe(source.timeline.filter((e) => e.overdue).length)
    if (issue === "UP-082") {
      expect(expected).toHaveLength(6)
      expect(expected.every((v) => !v.capped && v.totalFindings === 2)).toBe(true)
      expect(review.overdueCount).toBe(3)
      expect(review.blockers.map((b) => b.relatedIds[0])).toStrictEqual(["z", "\ue000"])
      const match = expected.find(
        (v) => v.blockers[0]?.relatedIds[0] === "z" && v.blockers[1]?.relatedIds[0] === "\ue000",
      )
      expect(review.reminders).toStrictEqual(match?.reminders)
      expect(
        reviewScheduledTasks({ ...snapshot, tasks: snapshot.tasks.toReversed() }),
      ).toStrictEqual(review)
      return
    }
    expect(expected).toHaveLength(1)
    if (issue === "UP-081") {
      expect(source.blockers).toHaveLength(1)
      expect(source.reminders).toHaveLength(1)
      expect(review).toStrictEqual({ reminders: [], blockers: [], overdueCount: 0 })
      return
    }
    expect(review.reminders).toStrictEqual(source.reminders)
    if (issue === "UP-079") {
      expect(source.blockers).toHaveLength(0)
      const days = name === "past-date" ? 1 : name === "past-short-date" ? 21 : 740405
      expect(review.blockers[0]?.score).toBe(days + 1)
      expect(review.blockers[0]?.detail).toBe(
        "Task is overdue by " + days + " day(s), salience 0.50, strength 0.50.",
      )
      return
    }
    expect(source.blockers).toHaveLength(1)
    if (issue === "UP-078" || name === "tomorrow-in-offset") {
      expect(source.timeline[0]?.upcoming).toBe(true)
      expect(source.blockers[0]?.detail.includes("overdue by 0 day")).toBe(true)
      if (name === "today-future-high") expect(source.blockers[0]?.severity).toBe("high")
      expect(review.blockers).toHaveLength(0)
      return
    }
    expect(issue).toBe("UP-080")
    const days = name === "yesterday-in-offset" ? 1 : 2
    expect(readF32(source.blockers[0]?.score ?? "")).toBe(days)
    expect(review.blockers[0]?.score).toBe(days + 1)
  })
}
