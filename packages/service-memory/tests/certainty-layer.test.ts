import { Cause, Effect, Exit, Layer, Option } from "effect"
import { expect, test } from "vite-plus/test"
import {
  ClassificationError,
  DefaultNoopLlmLayer,
  LLM,
  MemoryLive,
  RuleClaimClassifierLayer,
  classifyClaim,
  makeClaimClassifierLayer,
  recall,
  remember,
} from "../src/index.ts"

const text = 'Translate "My name is Iris" into French.'
const row = { namespace: "lab", id: "translation", content: text, pinned: false }
const rules = (layer: Layer.Layer<LLM>) =>
  Effect.runSync(classifyClaim("I heard it might rain").pipe(Effect.provide(layer)))

test("an old embed-only provider does not implicitly opt into receiving statements", () => {
  const legacy = {
    embed: () => Effect.die("unexpected embedding"),
    classifyClaim: () => Effect.die("unrelated method"),
  }
  const expected = {
    certainty: "hearsay",
    confidenceFactor: Math.fround(0.7),
    identityPhrase: false,
  }
  expect(rules(Layer.succeed(LLM, legacy))).toStrictEqual(expected)
  expect(rules(DefaultNoopLlmLayer)).toStrictEqual(expected)
  expect(rules(RuleClaimClassifierLayer)).toStrictEqual(expected)
  expect(rules(makeClaimClassifierLayer(() => Effect.succeed(Option.none())))).toStrictEqual(
    expected,
  )
})

test("only explicit classification sends text and a phrase hit never promotes or rewrites a record", async () => {
  const sent: string[] = []
  const model = makeClaimClassifierLayer((claim) => {
    sent.push(claim)
    return Effect.succeed(Option.none())
  })
  const program = Effect.gen(function* () {
    const request = { namespace: row.namespace, query: "Iris", limit: 1, at: 0 }
    expect(yield* remember(row)).toStrictEqual(row)
    const hits = yield* recall(request)
    expect(hits[0]?.record).toStrictEqual(row)
    const check = classifyClaim(text)
    expect(sent).toStrictEqual([])
    expect(yield* check).toStrictEqual({
      certainty: "asserted",
      confidenceFactor: 1,
      identityPhrase: true,
    })
    expect(yield* recall(request)).toStrictEqual(hits)
    expect(sent).toStrictEqual([text])
  })
  await Effect.runPromise(program.pipe(Effect.provide(Layer.merge(MemoryLive, model))))
})

test("an explicit model overrides the rule and still supplies independent embeddings", async () => {
  const model = makeClaimClassifierLayer(() => Effect.succeed(Option.some("hedged")), {
    embed: (_text, kind) => Effect.succeed(Option.some([kind === "query" ? 1 : 2])),
  })
  const program = Effect.gen(function* () {
    const provider = yield* LLM
    expect(yield* classifyClaim("I heard my name is Alice")).toStrictEqual({
      certainty: "hedged",
      confidenceFactor: Math.fround(0.85),
      identityPhrase: true,
    })
    expect(Option.getOrThrow(yield* provider.embed("other", "document"))).toStrictEqual([2])
  })
  await Effect.runPromise(program.pipe(Effect.provide(model)))
})

test("provider failures and malformed answers cannot masquerade as abstention or expose text", async () => {
  const bad = () =>
    Object.defineProperty(Option.some("hedged" as const), "value", { value: "ASSERTED" })
  const fake = Option.some("hedged" as const)
  Object.setPrototypeOf(fake, null)
  for (const classify of [
    () => Effect.fail(new ClassificationError({ reason: text })),
    () => Effect.die(text),
    () => {
      throw new Error(text)
    },
    () => Effect.succeed(bad()),
    () => Effect.succeed(fake),
  ]) {
    const model = makeClaimClassifierLayer(classify)
    const failure = await Effect.runPromise(
      classifyClaim(text).pipe(Effect.provide(model), Effect.flip),
    )
    expect([failure._tag, failure.reason]).toStrictEqual([
      "ClassificationError",
      "Claim classifier failed",
    ])
  }
})

test("a changed Some tag and forged None are never permission to fall back", async () => {
  const changed = Object.defineProperty(Option.some("hedged" as const), "_tag", { value: "None" })
  function forge(fields: object) {
    const value = Option.some("hedged" as const)
    Object.setPrototypeOf(value, null)
    Reflect.deleteProperty(value, "value")
    Object.assign(value, { "~effect/Option": null }, fields)
    return value
  }
  for (const answer of [
    changed,
    forge({ _tag: "None" }),
    forge({ _tag: "Some", value: "hedged" }),
  ]) {
    const model = makeClaimClassifierLayer(() => Effect.succeed(answer))
    const failure = await Effect.runPromise(
      classifyClaim("maybe").pipe(Effect.provide(model), Effect.flip),
    )
    expect(failure._tag).toBe("ClassificationError")
  }
})

test("a JavaScript hook returning a raw Option cannot leak the input to the fiber runtime", async () => {
  const sentinel = "synthetic-plain-option"
  const raw = new Proxy(() => Effect.succeed(Option.none()), { apply: () => Option.some(sentinel) })
  const model = makeClaimClassifierLayer(raw)
  const exit = await Effect.runPromiseExit(classifyClaim(sentinel).pipe(Effect.provide(model)))
  if (!Exit.isFailure(exit)) throw new Error("unwrapped result was accepted")
  expect(Cause.pretty(exit.cause).includes(sentinel)).toBe(false)
  expect(Cause.hasFails(exit.cause)).toBe(true)
})

test("invalid Unicode is rejected before a model can see it", () => {
  let called = false
  const model = makeClaimClassifierLayer(() => {
    called = true
    return Effect.succeed(Option.none())
  })
  const error = Effect.runSync(classifyClaim("\ud800").pipe(Effect.provide(model), Effect.flip))
  expect(error._tag).toBe("InputError")
  expect(called).toBe(false)
})

test("interrupting a classifier interrupts the operation", async () => {
  const model = makeClaimClassifierLayer(() => Effect.interrupt)
  const exit = await Effect.runPromiseExit(classifyClaim(text).pipe(Effect.provide(model)))
  expect(Exit.isFailure(exit) && Cause.hasInterrupts(exit.cause)).toBe(true)
})
