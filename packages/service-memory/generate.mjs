import { mkdir, readFile, writeFile } from "node:fs/promises"
import { generateEffectProgram } from "@forma-language/forma/mechanics"

const sourceId = "spec/memory.lisp"
// The CLI validates the whole module. The single-program emitter rejects export forms.
const program = (await readFile(sourceId, "utf8")).trimEnd()
const exportsForm =
  "(export MemoryRecord RecallQuery StructuredQuery Hit ProvenanceHit ProvenanceKind CapsuleEntry Capsule StorageError AlgorithmError MemoryActivity MemoryDynamicsInput MemoryLevel RouteStateClass PromotionBlock MemoryDynamics WriteStamp EmbedKind EmbeddingError ClaimCertainty ClaimAssessment HypothesisEvidence HypothesisInput BeliefHypothesis ContradictionEdge PreviousWinner BeliefInput BeliefState BeliefResolution BeliefRecordTags BeliefObservation BeliefInspectionInput BeliefVolatilityBands BeliefInstabilitySummary ContradictionCluster BeliefInspection WorldVerdict ScopedVerdict ConsequencePolarity LinkedConsequence RefutationCorrection VerdictPreview ConsequencePreview ConceptBelief ConceptInput ConceptState ConceptCandidate ConceptDiscovery ConceptSurfaceMode ConceptSurfaceOptions SurfacedConcept TemporalResolution SemanticConfig SemanticExpansion Outcome OutcomeEvidence OutcomeSignals CausalEvidenceMode CausalEdgeKind CausalEvidence CausalAssessment CausalRecord CausalSupport CausalScoreInput CausalScore CausalLinks CausalWindow CausalEdge CausalExtraction CausalPattern CausalDiscovery CausalReference CausalInvalidation CausalRemoval PolicyActionKind PolicyPolarity PolicyEvidence PolicyAssessment PolicyOrigin PolicyInput PolicyHint PolicyDiscovery SurfacedPolicyHint PolicyReference PolicyRetraction InsightPhase InsightSeverity InsightEvidence Insight InsightRecord InsightWindow InsightBudget InsightReport MaintenanceMetrics MaintenanceTrendSnapshot MaintenanceTrendSummary ReflectionSeverity ReflectionFinding ReflectionJobReport ReflectionSummary ReflectionKindSummary ReflectionDigest MaintenanceCycle MaintenanceHistoryInput MaintenanceHistoryReport ScheduledTask ScheduleWindow ScheduledTaskReview ReflectionInput ReflectionReview EpistemicRecord EpistemicWindow EpistemicSignal EpistemicPhaseReport EpistemicReview LifecycleWindow LevelFixReport DecayReport ReflectReport LifecyclePreview ArchivalRule CompletedArchivalRule ArchivalRecord ArchivalWindow ArchivalPreview ConnectionWindow IndirectConnection ClaimWindow ClaimGroup FeedbackVolatility FeedbackBelief FeedbackEntry FeedbackReview ExperienceSource GeneratedClaimInput GeneratedClaimAssessment ClassificationError AuraClaimClassifier consultClaim AuraLLM AuraWriter AuraLexical AuraTimeline AuraProvenance AuraAlgorithm remember recall recallAsOf recallAt recallProvenanceRanked memoryActivity memoryWriteStamp contextCapsule endSession cleanupStaleSessions RelationCount RecallSessionStats StructuralRelation RelationEdge RelationDigest EntityDigest EntityRelationEdge EntityGraphNeighbor EntityGraphDigest FamilyRelationMember FamilyGraphSnapshot PersonDigest ProjectGraphSnapshot ProjectStatusSnapshot ProjectTimelineEntry ProjectTimelineSnapshot ProjectDigest GraphConnection GraphConnectionType GraphRecord ConsolidationFailure ConsolidationReport DecayRecord DecayPreview GraphMutationKind GraphMutation GraphFrame AuraGraphWriter appendGraphFrame SynonymPair SimilarMemoryPair MemoryFeedback AuraFeedback recordFeedback memoryFeedback)"
if (!program.endsWith(exportsForm)) throw new Error("Unexpected memory module exports")
const result = generateEffectProgram(program.slice(0, -exportsForm.length), { sourceId })
if (!result.ok || !result.code) throw new Error(JSON.stringify(result.diagnostics))

const output = "src/generated/memory.ts"
if (process.argv.includes("--check")) {
  if ((await readFile(output, "utf8")).replaceAll("\r\n", "\n") !== result.code)
    throw new Error("Generated memory.ts is stale. Run pnpm run generate in service-memory.")
} else {
  await mkdir("src/generated", { recursive: true })
  await writeFile(output, result.code)
}
