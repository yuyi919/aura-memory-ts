// @aura-source src/experience.rs:L19-L50
import type {
  ClaimCertainty,
  ExperienceSource,
  GeneratedClaimAssessment,
  GeneratedClaimInput,
  MemoryRecord,
} from "./generated/memory.ts"
import { decodeGeneratedClaim, hasText } from "./model.ts"
import { SdrEncoder, tanimoto } from "./sdr.ts"

const f32 = Math.fround
export const ExperienceThresholds = Object.freeze({
  GENERATED_CONFIDENCE_CEILING: f32(0.7),
  ASSERTED_BASE_CONFIDENCE: f32(0.5),
  HEDGED_BASE_CONFIDENCE: f32(0.4),
  SPECULATIVE_BASE_CONFIDENCE: f32(0.3),
  CONFIRMATION_TANIMOTO_THRESHOLD: f32(0.65),
  CONTRADICTION_TANIMOTO_THRESHOLD: f32(0.5),
  DEFAULT_MAX_NEW_RECORDS: 3,
  HALLUCINATION_ALERT_THRESHOLD: 3,
  CONTRADICTION_VOLATILITY_DELTA: f32(0.15),
  CONFIRMATION_STRENGTH_DELTA: f32(0.02),
})

// @aura-source src/experience.rs:L54-L101
export function describeExperienceSource(source: ExperienceSource) {
  switch (source) {
    case "world_fact":
      return {
        sourceType: "recorded",
        baseConfidence: f32(0.9),
        metadataValue: "world_fact",
      } as const
    case "human_statement":
      return { sourceType: "recorded", baseConfidence: f32(0.9), metadataValue: "human" } as const
    case "model_inference":
      return {
        sourceType: "generated",
        baseConfidence: ExperienceThresholds.ASSERTED_BASE_CONFIDENCE,
        metadataValue: "model_inference",
      } as const
    case "internal_hypothesis":
      return {
        sourceType: "inferred",
        baseConfidence: f32(0.6),
        metadataValue: "internal",
      } as const
    default:
      throw new RangeError("Unknown experience source")
  }
}

// @aura-source src/experience.rs:L105-L128
const bases: Readonly<Record<ClaimCertainty, number>> = {
  asserted: ExperienceThresholds.ASSERTED_BASE_CONFIDENCE,
  hedged: ExperienceThresholds.HEDGED_BASE_CONFIDENCE,
  speculative: ExperienceThresholds.SPECULATIVE_BASE_CONFIDENCE,
  hearsay: ExperienceThresholds.SPECULATIVE_BASE_CONFIDENCE,
}

// @aura-source src/experience.rs:L596-L629
// @aura-source src/aura.rs:L12693-L12715
// @aura-issue UP-015 (docs/references/upstream-issues.md#up-015)
/** Preview the numeric guards. The caller decides contradiction independently of overlap. */
export function inspectGeneratedClaim(input: GeneratedClaimInput): GeneratedClaimAssessment {
  const claim = decodeGeneratedClaim(input)
  const baseConfidence = bases[claim.certainty]
  const confidence = Object.hasOwn(claim, "confidence") ? claim.confidence : undefined
  return {
    baseConfidence,
    confidence: Math.min(
      f32(confidence ?? baseConfidence),
      ExperienceThresholds.GENERATED_CONFIDENCE_CEILING,
    ),
    level: Math.min(claim.level, 3),
    passesContradictionGuard: !claim.contradictsRecordedBelief,
    volatilityDelta: claim.contradictsRecordedBelief
      ? ExperienceThresholds.CONTRADICTION_VOLATILITY_DELTA
      : 0,
  }
}

// @aura-source src/aura.rs:L12446-L12473
// @aura-source src/aura.rs:L12922-L12930
// @aura-issue UP-012 (docs/references/upstream-issues.md#up-012)
export function experienceBand(similarity: number): "low" | "moderate" | "high" {
  const score = f32(similarity)
  if (score >= ExperienceThresholds.CONFIRMATION_TANIMOTO_THRESHOLD) return "high"
  if (score >= ExperienceThresholds.CONTRADICTION_TANIMOTO_THRESHOLD) return "moderate"
  return "low"
}

// @aura-source src/aura.rs:L12337-L12370
// @aura-source src/aura.rs:L12429-L12453
/** Only compare a caller-authorized visible record. A score only measures overlap. */
export function compareExperienceClaim(
  namespace: string,
  text: string,
  reference: Pick<MemoryRecord, "namespace" | "content">,
) {
  // @aura-issue UP-013 (docs/references/upstream-issues.md#up-013)
  if (
    typeof namespace !== "string" ||
    !hasText(namespace) ||
    !Object.hasOwn(reference, "namespace") ||
    reference.namespace !== namespace
  ) {
    throw new RangeError("Expected a reference in the requested namespace")
  }
  const other = Object.hasOwn(reference, "content") ? reference.content : undefined
  if (typeof text !== "string" || !hasText(text) || typeof other !== "string" || !hasText(other)) {
    throw new RangeError("Expected nonblank Unicode texts")
  }

  // @aura-source src/sdr.rs:L217-L259
  // @aura-issue UP-014 (docs/references/upstream-issues.md#up-014)
  const sdr = new SdrEncoder()
  const similarity = tanimoto(sdr.encode(text), sdr.encode(other))
  return { similarity, band: experienceBand(similarity) }
}
