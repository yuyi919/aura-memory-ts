import { ManagedRuntime, type Layer } from "effect"
import { contextCapsule, recall, remember } from "./api.ts"
import type { Storage } from "./storage.ts"
import type { AuraAlgorithm } from "./generated/memory.ts"
import { MemoryLive } from "./layers.ts"
import type { MemoryRecord, RecallQuery } from "./model.ts"

// @aura-source src/api_groups.rs:L67-L124
/** One runtime per client. Await close() after the last operation. */
export function createMemory(layer: Layer.Layer<Storage | AuraAlgorithm> = MemoryLive) {
  const runtime = ManagedRuntime.make(layer)
  return {
    remember: (input: MemoryRecord) => runtime.runPromise(remember(input)),
    recall: (input: RecallQuery) => runtime.runPromise(recall(input)),
    contextCapsule: (input: RecallQuery, budget: number) =>
      runtime.runPromise(contextCapsule(input, budget)),
    close: () => runtime.dispose(),
  }
}
