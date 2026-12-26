// @aura-source src/certainty.rs:L19-L21
import { Cause, Effect, Layer, Option, Schema } from "effect"
import { assess } from "./certainty.ts"
import {
  AuraClaimClassifier,
  AuraLLM,
  ClaimCertainty,
  ClassificationError,
  consultClaim,
} from "./generated/memory.ts"
import { InputError } from "./model.ts"

const classifier = Symbol.for("@aura-memory/service-memory/classifier")
type Provider = typeof AuraLLM.Service & {
  readonly [classifier]?: typeof AuraClaimClassifier.Service
}
const valid = Schema.is(ClaimCertainty)
const somePrototype: unknown = Object.getPrototypeOf(Option.some(null))

// @aura-source src/aura.rs:L6082-L6095
export function makeClaimClassifierLayer(
  classifyClaim: typeof AuraClaimClassifier.Service.classifyClaim,
  embeddings?: typeof AuraLLM.Service,
) {
  const provider: Provider = {
    [classifier]: { classifyClaim },
    embed: embeddings
      ? (text, kind) => embeddings.embed(text, kind)
      : () => Effect.succeed(Option.none()),
  }
  return Layer.succeed(AuraLLM, provider)
}

function decodeAnswer(answer: Option.Option<ClaimCertainty>): ClaimCertainty | undefined {
  if (Option.isOption(answer) && !Object.hasOwn(answer, "_tag")) {
    if (answer === Option.none() && Option.isNone(answer) && !("value" in answer)) return
    if (Option.isSome(answer) && Object.getPrototypeOf(answer) === somePrototype) {
      const value: unknown = Object.getOwnPropertyDescriptor(answer, "value")?.value
      if (valid(value)) return value
    }
  }
  throw new TypeError("Invalid classifier answer")
}

// @aura-source src/aura.rs:L6196-L6206
export function classifyClaim(text: string) {
  return Effect.gen(function* () {
    if (typeof text !== "string" || /[\ud800-\udfff]/u.test(text)) {
      return yield* Effect.fail(new InputError({ reason: "Invalid claim text" }))
    }
    const provider: Provider = yield* AuraLLM
    const answer = yield* Effect.suspend(() => {
      const hook = Object.hasOwn(provider, classifier) ? provider[classifier] : undefined
      if (!hook) return Effect.succeed(undefined)
      const safe = AuraClaimClassifier.of({
        classifyClaim: (input) =>
          Effect.suspend(() => {
            const operation = hook.classifyClaim(input)
            if (!Effect.isEffect(operation)) throw new TypeError("Expected classifier Effect")
            return operation
          }),
      })
      return consultClaim(text).pipe(
        Effect.provideService(AuraClaimClassifier, safe),
        Effect.map(decodeAnswer),
      )
    }).pipe(
      Effect.catchCause((cause) =>
        Cause.hasInterrupts(cause)
          ? Effect.interrupt
          : Effect.fail(new ClassificationError({ reason: "Claim classifier failed" })),
      ),
    )
    return assess(text, answer)
  })
}
