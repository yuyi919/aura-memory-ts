import { expect, test } from "vite-plus/test"
import gapsFixture from "../../../fixtures/golden/phase-4/learning-gaps.json" with { type: "json" }
import { previewLearningCandidates } from "../src/index.ts"
import { f32Hex, readF32 } from "./float-fixture.ts"

for (const { name, input, expected } of gapsFixture.cases) {
  test("Rust learner cycle discovery " + name, () => {
    const namespace = "examples"
    const { headers, maxSdrTanimotoForGap, ...config } = input
    const batch = {
      ...config,
      namespace,
      at: 1_000_000,
      maxSdrTanimotoForGap: readF32(maxSdrTanimotoForGap),
      headers: headers.map(({ id, text, ...header }) => ({
        ...header,
        record: { id, namespace, content: text },
      })),
    }
    const result = previewLearningCandidates(batch)
    const candidates = result.candidates.map(({ token, canonical, source, confidence }) => ({
      token,
      canonical,
      source,
      confidence: f32Hex(confidence),
    }))
    expect({
      cooccurrencePairs: result.cooccurrencePairs,
      gapsFound: result.gapsFound,
      candidates,
      active: result.candidates.filter((row) => row.confidence >= Math.fround(0.3)).length,
    }).toStrictEqual(expected)
    expect(result.ambiguous).toStrictEqual([])
    expect(
      previewLearningCandidates({ ...batch, headers: [...batch.headers].reverse() }),
    ).toStrictEqual(result)
  })
}
