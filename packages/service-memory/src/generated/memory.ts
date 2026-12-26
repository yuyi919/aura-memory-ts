import { Context, Effect, Option, Schema } from "effect";

export const MemoryRecord = Schema.Struct({
  id: Schema.String,
  namespace: Schema.String,
  content: Schema.String,
  tags: Schema.optionalKey(Schema.Array(Schema.String)),
  pinned: Schema.optionalKey(Schema.Boolean),
  validFrom: Schema.optionalKey(Schema.Number.check(Schema.isFinite())),
  validUntil: Schema.optionalKey(Schema.Number.check(Schema.isFinite())),
});
export type MemoryRecord = typeof MemoryRecord.Type;

export const RecallQuery = Schema.Struct({
  namespace: Schema.String,
  query: Schema.String,
  at: Schema.Number.check(Schema.isFinite()),
  limit: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)).check(Schema.isLessThanOrEqualTo(100)),
});
export type RecallQuery = typeof RecallQuery.Type;

export const StructuredQuery = Schema.Struct({
  namespace: Schema.String,
  query: Schema.String,
  limit: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)).check(Schema.isLessThanOrEqualTo(100)),
});
export type StructuredQuery = typeof StructuredQuery.Type;

export const ProvenanceKind = Schema.Literals(["model_generated", "external_source", "lived_consequence"]);
export type ProvenanceKind = typeof ProvenanceKind.Type;

export const ProvenanceHit = Schema.Struct({
  record: MemoryRecord,
  baseScore: Schema.Number,
  score: Schema.Number,
  kind: ProvenanceKind,
});
export type ProvenanceHit = typeof ProvenanceHit.Type;

export const Hit = Schema.Struct({
  record: MemoryRecord,
  score: Schema.Number,
});
export type Hit = typeof Hit.Type;

export const CapsuleEntry = Schema.Struct({
  id: Schema.String,
  content: Schema.String,
  estimatedTokens: Schema.Int,
  truncated: Schema.Boolean,
});
export type CapsuleEntry = typeof CapsuleEntry.Type;

export const Capsule = Schema.Struct({
  namespace: Schema.String,
  tokenBudget: Schema.Int,
  estimatedTokens: Schema.Int,
  entries: Schema.Array(CapsuleEntry),
  omittedCount: Schema.Int,
});
export type Capsule = typeof Capsule.Type;

export const MemoryActivity = Schema.Struct({
  createdAt: Schema.Number.check(Schema.isFinite()),
  lastActivated: Schema.Number.check(Schema.isFinite()),
  activationCount: Schema.Int,
  activationVelocity: Schema.Number,
  strength: Schema.Number,
});
export type MemoryActivity = typeof MemoryActivity.Type;

export const MemoryFeedback = Schema.Struct({
  positive: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(4294967295)),
  negative: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(4294967295)),
  net: Schema.Int.check(Schema.isGreaterThanOrEqualTo(-2147483648)).check(Schema.isLessThanOrEqualTo(2147483647)),
  last: Schema.Union([Schema.String, Schema.Null]),
});
export type MemoryFeedback = typeof MemoryFeedback.Type;

export const MemoryDynamicsInput = Schema.Struct({
  level: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)).check(Schema.isLessThanOrEqualTo(4)),
  pinned: Schema.Boolean,
  strength: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(1)),
  activationCount: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(4294967295)),
  connectionCount: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(9007199254740991)),
  tags: Schema.Array(Schema.String),
  salience: Schema.Number.check(Schema.isFinite()),
  semanticType: Schema.String,
  conflictMass: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(4294967295)),
  volatility: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(1)),
});
export type MemoryDynamicsInput = typeof MemoryDynamicsInput.Type;

export const MemoryLevel = Schema.Struct({
  value: Schema.Int,
  name: Schema.String,
  decayRate: Schema.Number,
  dna: Schema.String,
  identitySdr: Schema.Boolean,
  next: Schema.Union([Schema.Int, Schema.Null]),
  tier: Schema.String,
  cognitive: Schema.Boolean,
  core: Schema.Boolean,
});
export type MemoryLevel = typeof MemoryLevel.Type;

export const RouteStateClass = Schema.Literals(["Candidate", "EvidenceDebt", "Confirmed", "Refuted"]);
export type RouteStateClass = typeof RouteStateClass.Type;

export const PromotionBlock = Schema.Literals(["insufficient_activation", "insufficient_strength", "already_identity", "contradiction_record", "conflicting_evidence", "high_volatility", "identity_evidence_threshold"]);
export type PromotionBlock = typeof PromotionBlock.Type;

export const MemoryDynamics = Schema.Struct({
  level: MemoryLevel,
  importance: Schema.Number,
  alive: Schema.Boolean,
  routeState: RouteStateClass,
  canPromote: Schema.Boolean,
  epistemicBlock: Schema.Union([PromotionBlock, Schema.Null]),
  autoPromotionBlock: Schema.Union([PromotionBlock, Schema.Null]),
  canAutoPromote: Schema.Boolean,
  legacyStrength: Schema.Number,
  routeStrength: Schema.Number,
});
export type MemoryDynamics = typeof MemoryDynamics.Type;

export const WriteStamp = Schema.Struct({
  source: Schema.String,
  sourceType: Schema.String,
  verified: Schema.Boolean,
  trustScoreText: Schema.String,
  volatility: Schema.String,
  timestamp: Schema.String,
  channel: Schema.optionalKey(Schema.String),
});
export type WriteStamp = typeof WriteStamp.Type;

export const RelationCount = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(9007199254740991));
export type RelationCount = typeof RelationCount.Type;

export const RecallSessionStats = Schema.Struct({
  pairsStrengthened: RelationCount,
  sessionRecords: RelationCount,
});
export type RecallSessionStats = typeof RecallSessionStats.Type;

export const StructuralRelation = Schema.Struct({
  sourceRecordId: Schema.String,
  targetRecordId: Schema.String,
  relationType: Schema.String,
  weight: Schema.Number.check(Schema.isFinite()),
  namespace: Schema.String,
  evidenceRecordIds: Schema.Array(Schema.String),
});
export type StructuralRelation = typeof StructuralRelation.Type;

export const RelationEdge = Schema.Struct({
  sourceRecordId: Schema.String,
  targetRecordId: Schema.String,
  relationType: Schema.String,
  weight: Schema.Number.check(Schema.isFinite()),
  namespace: Schema.String,
  structural: Schema.Boolean,
});
export type RelationEdge = typeof RelationEdge.Type;

export const RelationDigest = Schema.Struct({
  anchorRecordId: Schema.String,
  namespace: Schema.String,
  anchorTags: Schema.Array(Schema.String),
  anchorContent: Schema.String,
  relationCount: RelationCount,
  structuralRelations: RelationCount,
  nonStructuralRelations: RelationCount,
  relationTypes: Schema.Record(Schema.String, RelationCount),
  linkedRecordIds: Schema.Array(Schema.String),
  edges: Schema.Array(RelationEdge),
});
export type RelationDigest = typeof RelationDigest.Type;

export const EntityDigest = Schema.Struct({
  entityId: Schema.String,
  namespace: Schema.String,
  recordIds: Schema.Array(Schema.String),
  relationCount: RelationCount,
  tags: Schema.Record(Schema.String, RelationCount),
  levels: Schema.Record(Schema.String, RelationCount),
});
export type EntityDigest = typeof EntityDigest.Type;

export const EntityRelationEdge = Schema.Struct({
  sourceEntityId: Schema.String,
  targetEntityId: Schema.String,
  relationType: Schema.String,
  weight: Schema.Number.check(Schema.isFinite()),
  namespace: Schema.String,
  sourceRecordId: Schema.String,
  targetRecordId: Schema.String,
});
export type EntityRelationEdge = typeof EntityRelationEdge.Type;

export const EntityGraphNeighbor = Schema.Struct({
  entityId: Schema.String,
  anchorRecordId: Schema.String,
  recordCount: RelationCount,
  relationCount: RelationCount,
  relationTypes: Schema.Record(Schema.String, RelationCount),
  strongestWeight: Schema.Number.check(Schema.isFinite()),
});
export type EntityGraphNeighbor = typeof EntityGraphNeighbor.Type;

export const EntityGraphDigest = Schema.Struct({
  entity: EntityDigest,
  anchorRecordId: Schema.String,
  neighborCount: RelationCount,
  relationTypes: Schema.Record(Schema.String, RelationCount),
  neighbors: Schema.Array(EntityGraphNeighbor),
  edges: Schema.Array(EntityRelationEdge),
});
export type EntityGraphDigest = typeof EntityGraphDigest.Type;

export const FamilyRelationMember = Schema.Struct({
  recordId: Schema.String,
  relationType: Schema.String,
  weight: Schema.Number.check(Schema.isFinite()),
  tags: Schema.Array(Schema.String),
  content: Schema.String,
});
export type FamilyRelationMember = typeof FamilyRelationMember.Type;

export const FamilyGraphSnapshot = Schema.Struct({
  namespace: Schema.String,
  profileRecordId: Schema.String,
  relationCount: RelationCount,
  relationTypes: Schema.Record(Schema.String, RelationCount),
  members: Schema.Array(FamilyRelationMember),
});
export type FamilyGraphSnapshot = typeof FamilyGraphSnapshot.Type;

export const PersonDigest = Schema.Struct({
  namespace: Schema.String,
  profileRecordId: Schema.String,
  personRecordId: Schema.String,
  relationType: Schema.String,
  weight: Schema.Number.check(Schema.isFinite()),
  personTags: Schema.Array(Schema.String),
  personContent: Schema.String,
});
export type PersonDigest = typeof PersonDigest.Type;

export const ProjectGraphSnapshot = Schema.Struct({
  projectId: Schema.String,
  projectRecordId: Schema.String,
  projectTopic: Schema.String,
  namespace: Schema.String,
  memberRecordIds: Schema.Array(Schema.String),
  memberTags: Schema.Record(Schema.String, RelationCount),
  relationCount: RelationCount,
});
export type ProjectGraphSnapshot = typeof ProjectGraphSnapshot.Type;

export const ProjectStatusSnapshot = Schema.Struct({
  projectId: Schema.String,
  projectRecordId: Schema.String,
  projectTopic: Schema.String,
  namespace: Schema.String,
  projectStatus: Schema.String,
  totalMembers: RelationCount,
  reports: RelationCount,
  scheduledTasks: RelationCount,
  openTasks: RelationCount,
  completedTasks: RelationCount,
  todos: RelationCount,
  openTodos: RelationCount,
  completedTodos: RelationCount,
  notes: RelationCount,
  dueTasks: RelationCount,
  highPriorityTodos: RelationCount,
});
export type ProjectStatusSnapshot = typeof ProjectStatusSnapshot.Type;

export const ProjectTimelineEntry = Schema.Struct({
  recordId: Schema.String,
  content: Schema.String,
  kind: Schema.String,
  status: Schema.String,
  createdAt: Schema.Number.check(Schema.isFinite()),
  dueDate: Schema.optionalKey(Schema.String),
  overdue: Schema.Boolean,
  tags: Schema.Array(Schema.String),
});
export type ProjectTimelineEntry = typeof ProjectTimelineEntry.Type;

export const ProjectTimelineSnapshot = Schema.Struct({
  projectId: Schema.String,
  projectRecordId: Schema.String,
  projectTopic: Schema.String,
  namespace: Schema.String,
  totalEntries: RelationCount,
  overdueEntries: RelationCount,
  upcomingEntries: RelationCount,
  openEntries: RelationCount,
  entries: Schema.Array(ProjectTimelineEntry),
});
export type ProjectTimelineSnapshot = typeof ProjectTimelineSnapshot.Type;

export const ProjectDigest = Schema.Struct({
  graph: ProjectGraphSnapshot,
  status: ProjectStatusSnapshot,
  timeline: ProjectTimelineSnapshot,
});
export type ProjectDigest = typeof ProjectDigest.Type;

export const SynonymPair = Schema.Struct({
  left: Schema.String,
  right: Schema.String,
});
export type SynonymPair = typeof SynonymPair.Type;

export const SimilarMemoryPair = Schema.Struct({
  left: Schema.String,
  right: Schema.String,
  score: Schema.Number.check(Schema.isFinite()),
});
export type SimilarMemoryPair = typeof SimilarMemoryPair.Type;

export const GraphConnection = Schema.Struct({
  id: Schema.String,
  weight: Schema.Number.check(Schema.isFinite()),
});
export type GraphConnection = typeof GraphConnection.Type;

export const GraphConnectionType = Schema.Struct({
  id: Schema.String,
  kind: Schema.String,
});
export type GraphConnectionType = typeof GraphConnectionType.Type;

export const GraphRecord = Schema.Struct({
  record: MemoryRecord,
  level: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)).check(Schema.isLessThanOrEqualTo(4)),
  sourceType: Schema.String,
  strength: Schema.Number.check(Schema.isFinite()),
  activationCount: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(4294967295)),
  auraId: Schema.optionalKey(Schema.String),
  causedById: Schema.optionalKey(Schema.String),
  salience: Schema.optionalKey(Schema.Number.check(Schema.isFinite())),
  connections: Schema.Array(GraphConnection),
  connectionTypes: Schema.Array(GraphConnectionType),
});
export type GraphRecord = typeof GraphRecord.Type;

export const DecayRecord = Schema.Struct({
  graph: GraphRecord,
  pinned: Schema.Boolean,
  supersededAt: Schema.Union([Schema.Number.check(Schema.isFinite()), Schema.Null]),
  archiveProtected: Schema.Boolean,
});
export type DecayRecord = typeof DecayRecord.Type;

export const DecayPreview = Schema.Struct({
  decayed: RelationCount,
  archived: RelationCount,
  archivedIds: Schema.Array(Schema.String),
  records: Schema.Array(DecayRecord),
});
export type DecayPreview = typeof DecayPreview.Type;

export const ConsolidationFailure = Schema.Struct({
  keepId: Schema.String,
  removeId: Schema.String,
  reason: Schema.String,
});
export type ConsolidationFailure = typeof ConsolidationFailure.Type;

export const ConsolidationReport = Schema.Struct({
  checked: RelationCount,
  merged: RelationCount,
  mergedIds: Schema.Array(Schema.String),
  failures: Schema.Array(ConsolidationFailure),
});
export type ConsolidationReport = typeof ConsolidationReport.Type;

export const GraphMutationKind = Schema.Literals(["remove", "merge"]);
export type GraphMutationKind = typeof GraphMutationKind.Type;

export const GraphMutation = Schema.Struct({
  kind: GraphMutationKind,
  removeId: Schema.String,
  keepId: Schema.optionalKey(Schema.String),
});
export type GraphMutation = typeof GraphMutation.Type;

export const GraphFrame = Schema.Struct({
  namespace: Schema.String,
  upserts: Schema.Array(GraphRecord),
  deletes: Schema.Array(Schema.String),
});
export type GraphFrame = typeof GraphFrame.Type;

export const EmbedKind = Schema.Literals(["document", "query"]);
export type EmbedKind = typeof EmbedKind.Type;

export const ClaimCertainty = Schema.Literals(["asserted", "hedged", "speculative", "hearsay"]);
export type ClaimCertainty = typeof ClaimCertainty.Type;

export const ClaimAssessment = Schema.Struct({
  certainty: ClaimCertainty,
  confidenceFactor: Schema.Number.check(Schema.isFinite()),
  identityPhrase: Schema.Boolean,
});
export type ClaimAssessment = typeof ClaimAssessment.Type;

export const HypothesisEvidence = Schema.Struct({
  namespace: Schema.String,
  id: Schema.String,
  createdAt: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)),
  lastActivated: Schema.optionalKey(Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0))),
  validFrom: Schema.optionalKey(Schema.Number.check(Schema.isFinite())),
  validUntil: Schema.optionalKey(Schema.Number.check(Schema.isFinite())),
  confidence: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(1)),
  supportMass: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(4294967295)),
  conflictMass: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(4294967295)),
});
export type HypothesisEvidence = typeof HypothesisEvidence.Type;

export const HypothesisInput = Schema.Struct({
  namespace: Schema.String,
  beliefId: Schema.String,
  at: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)),
  evidence: Schema.Array(HypothesisEvidence),
});
export type HypothesisInput = typeof HypothesisInput.Type;

export const BeliefHypothesis = Schema.Struct({
  id: Schema.String,
  beliefId: Schema.String,
  prototypeRecordIds: Schema.Array(Schema.String),
  score: Schema.Number,
  confidence: Schema.Number,
  supportMass: Schema.Number,
  conflictMass: Schema.Number,
  recency: Schema.Number,
  consistency: Schema.Number,
});
export type BeliefHypothesis = typeof BeliefHypothesis.Type;

export const ContradictionEdge = Schema.Struct({
  left: Schema.String,
  right: Schema.String,
});
export type ContradictionEdge = typeof ContradictionEdge.Type;

export const PreviousWinner = Schema.Struct({
  namespace: Schema.String,
  beliefId: Schema.String,
  winnerId: Schema.String,
  stability: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)).check(Schema.isLessThanOrEqualTo(16777216)),
});
export type PreviousWinner = typeof PreviousWinner.Type;

export const BeliefInput = Schema.Struct({
  group: HypothesisInput,
  contradictions: Schema.Array(ContradictionEdge),
  opposingIds: Schema.Array(Schema.String),
  previous: Schema.Union([PreviousWinner, Schema.Null]),
});
export type BeliefInput = typeof BeliefInput.Type;

export const BeliefState = Schema.Literals(["empty", "singleton", "unresolved", "resolved"]);
export type BeliefState = typeof BeliefState.Type;

export const BeliefResolution = Schema.Struct({
  namespace: Schema.String,
  beliefId: Schema.String,
  at: Schema.Number,
  hypotheses: Schema.Array(BeliefHypothesis),
  state: BeliefState,
  winnerId: Schema.Union([Schema.String, Schema.Null]),
  score: Schema.Number,
  confidence: Schema.Number,
  supportMass: Schema.Number,
  conflictMass: Schema.Number,
  stability: Schema.Number,
});
export type BeliefResolution = typeof BeliefResolution.Type;

export const BeliefRecordTags = Schema.Struct({
  namespace: Schema.String,
  id: Schema.String,
  tags: Schema.Array(Schema.String),
});
export type BeliefRecordTags = typeof BeliefRecordTags.Type;

export const BeliefObservation = Schema.Struct({
  namespace: Schema.String,
  beliefId: Schema.String,
  key: Schema.String,
  state: BeliefState,
  stability: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(16777216)),
  volatility: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(1)),
  conflictMass: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)),
  recordIds: Schema.Array(Schema.String),
});
export type BeliefObservation = typeof BeliefObservation.Type;

export const BeliefInspectionInput = Schema.Struct({
  namespace: Schema.String,
  beliefs: Schema.Array(BeliefObservation),
  records: Schema.Array(BeliefRecordTags),
  limit: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(9007199254740991))),
});
export type BeliefInspectionInput = typeof BeliefInspectionInput.Type;

export const BeliefVolatilityBands = Schema.Struct({
  low: Schema.Int,
  medium: Schema.Int,
  high: Schema.Int,
});
export type BeliefVolatilityBands = typeof BeliefVolatilityBands.Type;

export const BeliefInstabilitySummary = Schema.Struct({
  totalBeliefs: Schema.Int,
  resolved: Schema.Int,
  unresolved: Schema.Int,
  singleton: Schema.Int,
  empty: Schema.Int,
  contradictionClusterCount: Schema.Int,
  highVolatilityCount: Schema.Int,
  lowStabilityCount: Schema.Int,
  avgVolatility: Schema.Number,
  avgStability: Schema.Number,
  volatilityBands: BeliefVolatilityBands,
});
export type BeliefInstabilitySummary = typeof BeliefInstabilitySummary.Type;

export const ContradictionCluster = Schema.Struct({
  id: Schema.String,
  namespace: Schema.String,
  beliefIds: Schema.Array(Schema.String),
  beliefKeys: Schema.Array(Schema.String),
  recordIds: Schema.Array(Schema.String),
  sharedTags: Schema.Array(Schema.String),
  unresolvedBeliefCount: Schema.Int,
  highVolatilityBeliefCount: Schema.Int,
  avgVolatility: Schema.Number,
  avgStability: Schema.Number,
  totalConflictMass: Schema.Number,
  maxConflictMass: Schema.Number,
});
export type ContradictionCluster = typeof ContradictionCluster.Type;

export const BeliefInspection = Schema.Struct({
  summary: BeliefInstabilitySummary,
  clusters: Schema.Array(ContradictionCluster),
});
export type BeliefInspection = typeof BeliefInspection.Type;

export const WorldVerdict = Schema.Literals(["EvidenceDebt", "Confirmed", "Refuted"]);
export type WorldVerdict = typeof WorldVerdict.Type;

export const ScopedVerdict = Schema.Struct({
  namespace: Schema.String,
  beliefId: Schema.String,
  worldVerdict: WorldVerdict,
});
export type ScopedVerdict = typeof ScopedVerdict.Type;

export const ConsequencePolarity = Schema.Literals(["supports", "refutes", "inconclusive"]);
export type ConsequencePolarity = typeof ConsequencePolarity.Type;

export const LinkedConsequence = Schema.Struct({
  namespace: Schema.String,
  beliefId: Schema.String,
  consequence: Schema.String,
  trust: Schema.Int.check(Schema.isGreaterThanOrEqualTo(-2147483648)).check(Schema.isLessThanOrEqualTo(2147483647)),
});
export type LinkedConsequence = typeof LinkedConsequence.Type;

export const RefutationCorrection = Schema.Struct({
  namespace: Schema.String,
  beliefId: Schema.String,
  reason: Schema.String,
});
export type RefutationCorrection = typeof RefutationCorrection.Type;

export const VerdictPreview = Schema.Struct({
  next: ScopedVerdict,
  changed: Schema.Boolean,
  needsVerification: Schema.Boolean,
});
export type VerdictPreview = typeof VerdictPreview.Type;

export const ConsequencePreview = Schema.Struct({
  next: ScopedVerdict,
  changed: Schema.Boolean,
  needsVerification: Schema.Boolean,
  polarity: ConsequencePolarity,
});
export type ConsequencePreview = typeof ConsequencePreview.Type;

export const ConceptBelief = Schema.Struct({
  namespace: Schema.String,
  beliefId: Schema.String,
  semanticType: Schema.String,
  tags: Schema.Array(Schema.String),
  state: BeliefState,
  worldVerdict: WorldVerdict,
  stability: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(16777216)),
  confidence: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(1)),
  supportMass: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)),
  recordIds: Schema.Array(Schema.String),
});
export type ConceptBelief = typeof ConceptBelief.Type;

export const ConceptInput = Schema.Struct({
  namespace: Schema.String,
  at: Schema.Number.check(Schema.isFinite()),
  beliefs: Schema.Array(ConceptBelief),
  records: Schema.Array(MemoryRecord),
});
export type ConceptInput = typeof ConceptInput.Type;

export const ConceptState = Schema.Literals(["stable", "candidate", "rejected"]);
export type ConceptState = typeof ConceptState.Type;

export const ConceptCandidate = Schema.Struct({
  id: Schema.String,
  key: Schema.String,
  namespace: Schema.String,
  semanticType: Schema.String,
  beliefIds: Schema.Array(Schema.String),
  recordIds: Schema.Array(Schema.String),
  unverifiedBeliefIds: Schema.Array(Schema.String),
  coreTerms: Schema.Array(Schema.String),
  shellTerms: Schema.Array(Schema.String),
  tags: Schema.Array(Schema.String),
  supportMass: Schema.Number,
  confidence: Schema.Number,
  stability: Schema.Number,
  cohesion: Schema.Number,
  abstractionScore: Schema.Number,
  state: ConceptState,
});
export type ConceptCandidate = typeof ConceptCandidate.Type;

export const ConceptDiscovery = Schema.Struct({
  seedsFound: Schema.Int,
  seedsCapped: Schema.Int,
  pairwiseComparisons: Schema.Int,
  pairwiseAboveThreshold: Schema.Int,
  candidates: Schema.Array(ConceptCandidate),
});
export type ConceptDiscovery = typeof ConceptDiscovery.Type;

export const ConceptSurfaceMode = Schema.Literals(["off", "inspect", "limited"]);
export type ConceptSurfaceMode = typeof ConceptSurfaceMode.Type;

export const ConceptSurfaceOptions = Schema.Struct({
  namespace: Schema.Union([Schema.String, Schema.Null]),
  mode: Schema.optionalKey(ConceptSurfaceMode),
  recordId: Schema.optionalKey(Schema.String),
  limit: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(9007199254740991))),
});
export type ConceptSurfaceOptions = typeof ConceptSurfaceOptions.Type;

export const SurfacedConcept = Schema.Struct({
  id: Schema.String,
  key: Schema.String,
  namespace: Schema.String,
  semanticType: Schema.String,
  state: Schema.Literals(["stable", "candidate"]),
  clusterSize: Schema.Int,
  coreTerms: Schema.Array(Schema.String),
  shellTerms: Schema.Array(Schema.String),
  tags: Schema.Array(Schema.String),
  abstractionScore: Schema.Number,
  confidence: Schema.Number,
  supportMass: Schema.Number,
  beliefIds: Schema.Array(Schema.String),
  recordIds: Schema.Array(Schema.String),
  unverifiedBeliefIds: Schema.Array(Schema.String),
});
export type SurfacedConcept = typeof SurfacedConcept.Type;

export const TemporalResolution = Schema.Struct({
  today: Schema.String,
  resolved: Schema.String,
  dates: Schema.Array(Schema.String),
  date: Schema.Union([Schema.String, Schema.Null]),
});
export type TemporalResolution = typeof TemporalResolution.Type;

export const SemanticConfig = Schema.Struct({
  expandSynonyms: Schema.optionalKey(Schema.Boolean),
  useConcepts: Schema.optionalKey(Schema.Boolean),
  resolveTemporal: Schema.optionalKey(Schema.Boolean),
  maxConceptDepth: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(9007199254740991))),
  maxSynonymsPerWord: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(9007199254740991))),
});
export type SemanticConfig = typeof SemanticConfig.Type;

export const SemanticExpansion = Schema.Struct({
  resolved: Schema.String,
  additions: Schema.Array(Schema.String),
  text: Schema.String,
});
export type SemanticExpansion = typeof SemanticExpansion.Type;

export const Outcome = Schema.Literals(["positive", "negative"]);
export type Outcome = typeof Outcome.Type;

export const OutcomeEvidence = Schema.Struct({
  tags: Schema.Array(Schema.String),
  semanticType: Schema.String,
  metadataOutcome: Schema.optionalKey(Schema.String),
});
export type OutcomeEvidence = typeof OutcomeEvidence.Type;

export const OutcomeSignals = Schema.Struct({
  positive: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(9007199254740991)),
  negative: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(9007199254740991)),
});
export type OutcomeSignals = typeof OutcomeSignals.Type;

export const CausalEvidenceMode = Schema.Literals(["StrictRepeatedWindows", "TemporalClusterRecovery", "ExplicitTrusted"]);
export type CausalEvidenceMode = typeof CausalEvidenceMode.Type;

export const CausalEdgeKind = Schema.Literals(["precedes", "causes", "enables", "refutes"]);
export type CausalEdgeKind = typeof CausalEdgeKind.Type;

export const CausalEvidence = Schema.Struct({
  explicitSupport: RelationCount,
  temporalSupport: RelationCount,
  temporalWindows: RelationCount,
  competingSupport: RelationCount,
  competingOutcomes: RelationCount,
  effectSignatures: RelationCount,
  signals: OutcomeSignals,
  normalizedLift: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(1)),
  strength: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(1)),
});
export type CausalEvidence = typeof CausalEvidence.Type;

export const CausalAssessment = Schema.Struct({
  support: RelationCount,
  competitionRatio: Schema.Number,
  explicitDominance: Schema.Number,
  supportMet: Schema.Boolean,
  repeated: Schema.Boolean,
  competitionMet: Schema.Boolean,
  state: Schema.Literals(["Rejected", "Candidate", "Stable"]),
  kind: Schema.Union([CausalEdgeKind, Schema.Null]),
});
export type CausalAssessment = typeof CausalAssessment.Type;

export const CausalRecord = Schema.Struct({
  namespace: Schema.String,
  id: Schema.String,
  createdAt: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)),
  strength: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(1)),
  content: Schema.String,
  tags: Schema.Array(Schema.String),
  semanticType: Schema.String,
  metadataOutcome: Schema.optionalKey(Schema.String),
});
export type CausalRecord = typeof CausalRecord.Type;

export const CausalSupport = Schema.Struct({
  causeId: Schema.String,
  effectId: Schema.String,
  explicit: Schema.Boolean,
});
export type CausalSupport = typeof CausalSupport.Type;

export const CausalScoreInput = Schema.Struct({
  namespace: Schema.String,
  records: Schema.Array(CausalRecord),
  edges: Schema.Array(CausalSupport),
  competingSupport: RelationCount,
  competingOutcomes: RelationCount,
});
export type CausalScoreInput = typeof CausalScoreInput.Type;

export const CausalScore = Schema.Struct({
  evidence: CausalEvidence,
  assessment: CausalAssessment,
  temporalConsistency: Schema.Number,
  outcomeStability: Schema.Number,
});
export type CausalScore = typeof CausalScore.Type;

export const CausalLinks = Schema.Struct({
  namespace: Schema.String,
  recordId: Schema.String,
  causedById: Schema.optionalKey(Schema.String),
  connections: Schema.Array(GraphConnection),
  connectionTypes: Schema.Array(GraphConnectionType),
});
export type CausalLinks = typeof CausalLinks.Type;

export const CausalWindow = Schema.Struct({
  namespace: Schema.String,
  records: Schema.Array(CausalRecord),
  links: Schema.Array(CausalLinks),
});
export type CausalWindow = typeof CausalWindow.Type;

export const CausalEdge = Schema.Struct({
  support: CausalSupport,
  weight: Schema.Number,
  timeGap: Schema.Number,
  eventTime: Schema.Number,
});
export type CausalEdge = typeof CausalEdge.Type;

export const CausalExtraction = Schema.Struct({
  namespace: Schema.String,
  edges: Schema.Array(CausalEdge),
  explicitCount: RelationCount,
  temporalCount: RelationCount,
  pairsConsidered: RelationCount,
  pairsSkippedByBudget: RelationCount,
  omittedTemporalEdges: RelationCount,
  ambiguousPairs: RelationCount,
});
export type CausalExtraction = typeof CausalExtraction.Type;

export const CausalPattern = Schema.Struct({
  id: Schema.String,
  key: Schema.String,
  namespace: Schema.String,
  causeBeliefId: Schema.Union([Schema.String, Schema.Null]),
  effectBeliefId: Schema.Union([Schema.String, Schema.Null]),
  causeRecordIds: Schema.Array(Schema.String),
  effectRecordIds: Schema.Array(Schema.String),
  score: CausalScore,
});
export type CausalPattern = typeof CausalPattern.Type;

export const CausalDiscovery = Schema.Struct({
  mode: CausalEvidenceMode,
  extraction: CausalExtraction,
  patterns: Schema.Array(CausalPattern),
  supportMet: RelationCount,
  repeated: RelationCount,
  competitionMet: RelationCount,
  blockedEvidence: RelationCount,
  blockedCompetition: RelationCount,
  stable: RelationCount,
  rejected: RelationCount,
  averageStrength: Schema.Number,
});
export type CausalDiscovery = typeof CausalDiscovery.Type;

export const CausalReference = Schema.Struct({
  namespace: Schema.String,
  id: Schema.String,
  key: Schema.String,
});
export type CausalReference = typeof CausalReference.Type;

export const CausalInvalidation = Schema.Struct({
  namespace: Schema.String,
  id: Schema.String,
  key: Schema.String,
  reason: Schema.String,
  invalidatedAt: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)),
  causeBeliefId: Schema.Union([Schema.String, Schema.Null]),
  effectBeliefId: Schema.Union([Schema.String, Schema.Null]),
  causeRecordIds: Schema.Array(Schema.String),
  effectRecordIds: Schema.Array(Schema.String),
});
export type CausalInvalidation = typeof CausalInvalidation.Type;

export const CausalRemoval = Schema.Struct({
  namespace: Schema.String,
  recordId: Schema.String,
  beliefIds: Schema.Array(Schema.String),
});
export type CausalRemoval = typeof CausalRemoval.Type;

export const PolicyActionKind = Schema.Literals(["Prefer", "Recommend", "VerifyFirst", "Avoid", "Warn"]);
export type PolicyActionKind = typeof PolicyActionKind.Type;

export const PolicyPolarity = Schema.Literals(["Positive", "Neutral", "Negative"]);
export type PolicyPolarity = typeof PolicyPolarity.Type;

export const PolicyEvidence = Schema.Struct({
  causal: CausalEvidence,
  temporalConsistency: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(1)),
  outcomeStability: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(1)),
  causeConfidence: Schema.Union([Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(1)), Schema.Null]),
  effectConfidence: Schema.Union([Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(1)), Schema.Null]),
  recordConfidence: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(1)),
  evidenceSourceFloor: Schema.String,
});
export type PolicyEvidence = typeof PolicyEvidence.Type;

export const PolicyAssessment = Schema.Struct({
  polarity: PolicyPolarity,
  actionKind: PolicyActionKind,
  confidence: Schema.Number,
  utilityScore: Schema.Number,
  riskScore: Schema.Number,
  policyStrength: Schema.Number,
  state: Schema.Literals(["Stable", "Candidate", "Rejected"]),
});
export type PolicyAssessment = typeof PolicyAssessment.Type;

export const PolicyOrigin = Schema.Struct({
  namespace: Schema.String,
  id: Schema.String,
  sourceType: Schema.String,
  confidence: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(1)),
  claimCertainty: Schema.optionalKey(Schema.String),
  relayedByModel: Schema.optionalKey(Schema.Boolean),
});
export type PolicyOrigin = typeof PolicyOrigin.Type;

export const WinnerVerdict = Schema.Struct({
  namespace: Schema.String,
  beliefId: Schema.String,
  winnerId: Schema.String,
  worldVerdict: WorldVerdict,
});
export type WinnerVerdict = typeof WinnerVerdict.Type;

export const PolicyInput = Schema.Struct({
  window: CausalWindow,
  at: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)),
  origins: Schema.Array(PolicyOrigin),
  beliefs: Schema.Array(BeliefResolution),
  concepts: Schema.Array(ConceptCandidate),
  verdicts: Schema.optionalKey(Schema.Array(WinnerVerdict)),
});
export type PolicyInput = typeof PolicyInput.Type;

export const PolicyHint = Schema.Struct({
  id: Schema.String,
  key: Schema.String,
  namespace: Schema.String,
  domain: Schema.String,
  actionKind: PolicyActionKind,
  recommendation: Schema.String,
  triggerCausalIds: Schema.Array(Schema.String),
  triggerConceptIds: Schema.Array(Schema.String),
  triggerBeliefIds: Schema.Array(Schema.String),
  supportingRecordIds: Schema.Array(Schema.String),
  causeRecordIds: Schema.Array(Schema.String),
  evidenceSourceFloor: Schema.String,
  confidence: Schema.Number,
  utilityScore: Schema.Number,
  riskScore: Schema.Number,
  policyStrength: Schema.Number,
  state: Schema.Literals(["Candidate", "Stable", "Rejected", "Suppressed"]),
  lastUpdated: Schema.Number,
});
export type PolicyHint = typeof PolicyHint.Type;

export const PolicyDiscovery = Schema.Struct({
  hints: Schema.Array(PolicyHint),
  stable: Schema.Int,
  suppressed: Schema.Int,
  rejected: Schema.Int,
  averageStrength: Schema.Number,
});
export type PolicyDiscovery = typeof PolicyDiscovery.Type;

export const SurfacedPolicyHint = Schema.Struct({
  id: Schema.String,
  namespace: Schema.String,
  domain: Schema.String,
  state: Schema.Literals(["stable", "candidate"]),
  actionKind: Schema.Literals(["prefer", "recommend", "warn", "avoid", "verify"]),
  recommendation: Schema.String,
  policyStrength: Schema.Number,
  confidence: Schema.Number,
  riskScore: Schema.Number,
  triggerCausalIds: Schema.Array(Schema.String),
  triggerBeliefIds: Schema.Array(Schema.String),
  triggerConceptIds: Schema.Array(Schema.String),
  supportingRecordIds: Schema.Array(Schema.String),
  evidenceSourceFloor: Schema.String,
  untrustedEvidence: Schema.Boolean,
});
export type SurfacedPolicyHint = typeof SurfacedPolicyHint.Type;

export const PolicyReference = Schema.Struct({
  namespace: Schema.String,
  id: Schema.String,
  key: Schema.String,
  lastUpdated: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)),
});
export type PolicyReference = typeof PolicyReference.Type;

export const PolicyRetraction = Schema.Struct({
  namespace: Schema.String,
  id: Schema.String,
  key: Schema.String,
  causalId: Schema.String,
  actionKind: PolicyActionKind,
  retractedAt: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)),
  reason: Schema.String,
});
export type PolicyRetraction = typeof PolicyRetraction.Type;

export const InsightPhase = Schema.Literals(["RecordHealth", "Relationships", "CrossDomain"]);
export type InsightPhase = typeof InsightPhase.Type;

export const InsightSeverity = Schema.Literals(["Low", "Medium", "High", "Critical"]);
export type InsightSeverity = typeof InsightSeverity.Type;

export const InsightEvidence = Schema.Struct({
  key: Schema.String,
  value: Schema.String,
});
export type InsightEvidence = typeof InsightEvidence.Type;

export const Insight = Schema.Struct({
  insightType: Schema.String,
  severity: InsightSeverity,
  phase: InsightPhase,
  recordIds: Schema.Array(Schema.String),
  description: Schema.String,
  evidence: Schema.Array(InsightEvidence),
});
export type Insight = typeof Insight.Type;

export const InsightRecord = Schema.Struct({
  row: DecayRecord,
  semanticType: Schema.String,
  lastActivated: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)),
  activationVelocity: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)),
});
export type InsightRecord = typeof InsightRecord.Type;

export const InsightWindow = Schema.Struct({
  namespace: Schema.String,
  at: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)),
  records: Schema.Array(InsightRecord),
});
export type InsightWindow = typeof InsightWindow.Type;

export const InsightBudget = Schema.Struct({
  checked: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(5000)),
  complete: Schema.Boolean,
});
export type InsightBudget = typeof InsightBudget.Type;

export const InsightReport = Schema.Struct({
  insights: Schema.Array(Insight),
  serendipity: InsightBudget,
  knowledgeGaps: InsightBudget,
  decisions: InsightBudget,
});
export type InsightReport = typeof InsightReport.Type;

export const MaintenanceMetrics = Schema.Struct({
  timestamp: Schema.String,
  dominantPhase: Schema.String,
  totalRecords: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(9007199254740991)),
  recordsArchived: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(9007199254740991)),
  insightsFound: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(9007199254740991)),
  volatileRecords: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(9007199254740991)),
  beliefChurn: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)),
  stableCauses: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(9007199254740991)),
  rejectedCauses: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(9007199254740991)),
  stableHints: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(9007199254740991)),
  suppressedHints: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(9007199254740991)),
  rejectedHints: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(9007199254740991)),
  feedbackBeliefsTouched: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(9007199254740991)),
  feedbackNetConfidenceDelta: Schema.Number.check(Schema.isFinite()),
  feedbackNetVolatilityDelta: Schema.Number.check(Schema.isFinite()),
  cumulativeCorrections: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(9007199254740991)),
  cycleTimeMs: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)),
});
export type MaintenanceMetrics = typeof MaintenanceMetrics.Type;

export const MaintenanceTrendSnapshot = Schema.Struct({
  timestamp: Schema.String,
  dominantPhase: Schema.String,
  totalRecords: Schema.Int,
  recordsArchived: Schema.Int,
  insightsFound: Schema.Int,
  volatileRecords: Schema.Int,
  beliefChurn: Schema.Number,
  causalRejectionRate: Schema.Number,
  policySuppressionRate: Schema.Number,
  feedbackBeliefsTouched: Schema.Int,
  feedbackNetConfidenceDelta: Schema.Number,
  feedbackNetVolatilityDelta: Schema.Number,
  correctionEvents: Schema.Int,
  cumulativeCorrections: Schema.Int,
  cycleTimeMs: Schema.Number,
});
export type MaintenanceTrendSnapshot = typeof MaintenanceTrendSnapshot.Type;

export const MaintenanceTrendSummary = Schema.Struct({
  snapshotCount: Schema.Int,
  recent: Schema.Array(MaintenanceTrendSnapshot),
  avgBeliefChurn: Schema.Number,
  avgCausalRejectionRate: Schema.Number,
  avgPolicySuppressionRate: Schema.Number,
  avgCycleTimeMs: Schema.Number,
  avgCorrectionEvents: Schema.Number,
  totalCorrectionsInWindow: Schema.Int,
  latestDominantPhase: Schema.String,
});
export type MaintenanceTrendSummary = typeof MaintenanceTrendSummary.Type;

export const ReflectionSeverity = Schema.Literals(["low", "medium", "high"]);
export type ReflectionSeverity = typeof ReflectionSeverity.Type;

export const ReflectionFinding = Schema.Struct({
  kind: Schema.String,
  namespace: Schema.String,
  title: Schema.String,
  detail: Schema.String,
  relatedIds: Schema.Array(Schema.String),
  score: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)),
  severity: ReflectionSeverity,
});
export type ReflectionFinding = typeof ReflectionFinding.Type;

export const ReflectionJobReport = Schema.Struct({
  jobsRun: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(9007199254740991)),
  blockerFindings: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(9007199254740991)),
  contradictionFindings: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(9007199254740991)),
  trendFindings: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(9007199254740991)),
  totalFindings: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(9007199254740991)),
  capped: Schema.Boolean,
});
export type ReflectionJobReport = typeof ReflectionJobReport.Type;

export const ReflectionSummary = Schema.Struct({
  timestamp: Schema.String,
  digest: Schema.String,
  dominantPhase: Schema.String,
  report: ReflectionJobReport,
  findings: Schema.Array(ReflectionFinding),
});
export type ReflectionSummary = typeof ReflectionSummary.Type;

export const ReflectionKindSummary = Schema.Struct({
  kind: Schema.String,
  count: Schema.Int,
  highSeverityCount: Schema.Int,
  avgScore: Schema.Number,
});
export type ReflectionKindSummary = typeof ReflectionKindSummary.Type;

export const ReflectionDigest = Schema.Struct({
  summaryCount: Schema.Int,
  totalFindings: Schema.Int,
  highSeverityFindings: Schema.Int,
  latestTimestamp: Schema.String,
  latestDominantPhase: Schema.String,
  kinds: Schema.Array(ReflectionKindSummary),
  namespaces: Schema.Array(Schema.String),
  topFindings: Schema.Array(ReflectionFinding),
});
export type ReflectionDigest = typeof ReflectionDigest.Type;

export const MaintenanceCycle = Schema.Struct({
  metrics: MaintenanceMetrics,
  reflection: ReflectionSummary,
});
export type MaintenanceCycle = typeof MaintenanceCycle.Type;

export const MaintenanceHistoryInput = Schema.Struct({
  namespaces: Schema.Array(Schema.String),
  cycles: Schema.Array(MaintenanceCycle),
  limit: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(9007199254740991))),
});
export type MaintenanceHistoryInput = typeof MaintenanceHistoryInput.Type;

export const MaintenanceHistoryReport = Schema.Struct({
  trends: MaintenanceTrendSummary,
  recent: Schema.Array(ReflectionSummary),
  digest: ReflectionDigest,
});
export type MaintenanceHistoryReport = typeof MaintenanceHistoryReport.Type;

export const ScheduledTask = Schema.Struct({
  id: Schema.String,
  namespace: Schema.String,
  content: Schema.String,
  tags: Schema.Array(Schema.String),
  status: Schema.Union([Schema.String, Schema.Null]),
  dueDate: Schema.Union([Schema.String, Schema.Null]),
  completed: Schema.Union([Schema.String, Schema.Null]),
  description: Schema.Union([Schema.String, Schema.Null]),
  salience: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(1)),
  strength: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(1)),
});
export type ScheduledTask = typeof ScheduledTask.Type;

export const ScheduleWindow = Schema.Struct({
  namespace: Schema.String,
  at: Schema.String,
  taskTag: Schema.String,
  tasks: Schema.Array(ScheduledTask),
});
export type ScheduleWindow = typeof ScheduleWindow.Type;

export const ScheduledTaskReview = Schema.Struct({
  reminders: Schema.Array(Schema.String),
  blockers: Schema.Array(ReflectionFinding),
  overdueCount: Schema.Int,
});
export type ScheduledTaskReview = typeof ScheduledTaskReview.Type;

export const ReflectionInput = Schema.Struct({
  schedule: ScheduleWindow,
  clusters: Schema.Array(ContradictionCluster),
  metrics: Schema.Array(MaintenanceMetrics),
});
export type ReflectionInput = typeof ReflectionInput.Type;

export const ReflectionReview = Schema.Struct({
  summary: ReflectionSummary,
  reminders: Schema.Array(Schema.String),
  overdueCount: Schema.Int,
  contradictionCount: Schema.Int,
});
export type ReflectionReview = typeof ReflectionReview.Type;

export const EpistemicRecord = Schema.Struct({
  row: DecayRecord,
  semanticType: Schema.String,
  confidence: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(1)),
  previousConfidence: Schema.optionalKey(Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(1))),
  supportMass: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(4294967295)),
  conflictMass: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(4294967295)),
  volatility: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(1)),
});
export type EpistemicRecord = typeof EpistemicRecord.Type;

export const EpistemicWindow = Schema.Struct({
  namespace: Schema.String,
  records: Schema.Array(EpistemicRecord),
});
export type EpistemicWindow = typeof EpistemicWindow.Type;

export const EpistemicSignal = Schema.Struct({
  id: Schema.String,
  supportMass: RelationCount,
  conflictMass: RelationCount,
  volatility: Schema.Number,
  health: Schema.Number,
});
export type EpistemicSignal = typeof EpistemicSignal.Type;

export const EpistemicPhaseReport = Schema.Struct({
  updatedRecords: RelationCount,
  volatileRecords: RelationCount,
  totalSupportLinks: RelationCount,
  totalConflictLinks: RelationCount,
});
export type EpistemicPhaseReport = typeof EpistemicPhaseReport.Type;

export const EpistemicReview = Schema.Struct({
  report: EpistemicPhaseReport,
  records: Schema.Array(EpistemicSignal),
});
export type EpistemicReview = typeof EpistemicReview.Type;

export const LifecycleWindow = Schema.Struct({
  namespace: Schema.String,
  records: Schema.Array(EpistemicRecord),
  cycle: Schema.String,
  levelFixInterval: Schema.optionalKey(Schema.String),
  decayEnabled: Schema.optionalKey(Schema.Boolean),
  reflectEnabled: Schema.optionalKey(Schema.Boolean),
  identityTags: Schema.optionalKey(Schema.Array(Schema.String)),
  nonIdentityTags: Schema.optionalKey(Schema.Array(Schema.String)),
});
export type LifecycleWindow = typeof LifecycleWindow.Type;

export const LevelFixReport = Schema.Struct({
  totalIdentity: RelationCount,
  downgraded: RelationCount,
  kept: RelationCount,
});
export type LevelFixReport = typeof LevelFixReport.Type;

export const DecayReport = Schema.Struct({
  decayed: RelationCount,
  archived: RelationCount,
});
export type DecayReport = typeof DecayReport.Type;

export const ReflectReport = Schema.Struct({
  promoted: RelationCount,
  archived: RelationCount,
  blockedConflict: RelationCount,
  blockedVolatility: RelationCount,
  blockedIdentityThreshold: RelationCount,
  blockedNonIdentity: RelationCount,
});
export type ReflectReport = typeof ReflectReport.Type;

export const LifecyclePreview = Schema.Struct({
  totalRecords: RelationCount,
  levelFix: Schema.Union([LevelFixReport, Schema.Null]),
  decay: DecayReport,
  epistemic: EpistemicPhaseReport,
  reflect: ReflectReport,
  removedIds: Schema.Array(Schema.String),
  records: Schema.Array(EpistemicRecord),
});
export type LifecyclePreview = typeof LifecyclePreview.Type;

export const ArchivalRule = Schema.Struct({
  tag: Schema.String,
  maxAgeDays: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(4294967295)),
  keepRecent: RelationCount,
});
export type ArchivalRule = typeof ArchivalRule.Type;

export const CompletedArchivalRule = Schema.Struct({
  tag: Schema.String,
  maxAgeDays: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(4294967295)),
});
export type CompletedArchivalRule = typeof CompletedArchivalRule.Type;

export const ArchivalRecord = Schema.Struct({
  row: DecayRecord,
  createdAt: Schema.Number.check(Schema.isFinite()),
  status: Schema.Union([Schema.String, Schema.Null]),
  timestamp: Schema.Union([Schema.String, Schema.Null]),
  createdAtMetadata: Schema.Union([Schema.String, Schema.Null]),
  completedAt: Schema.Union([Schema.String, Schema.Null]),
});
export type ArchivalRecord = typeof ArchivalRecord.Type;

export const ArchivalWindow = Schema.Struct({
  namespace: Schema.String,
  at: Schema.String,
  records: Schema.Array(ArchivalRecord),
  rules: Schema.optionalKey(Schema.Array(ArchivalRule)),
  completedRules: Schema.optionalKey(Schema.Array(CompletedArchivalRule)),
  identityTags: Schema.optionalKey(Schema.Array(Schema.String)),
});
export type ArchivalWindow = typeof ArchivalWindow.Type;

export const ArchivalPreview = Schema.Struct({
  archived: RelationCount,
  removedIds: Schema.Array(Schema.String),
  missingCompletionIds: Schema.Array(Schema.String),
  records: Schema.Array(ArchivalRecord),
});
export type ArchivalPreview = typeof ArchivalPreview.Type;

export const ConnectionWindow = Schema.Struct({
  namespace: Schema.String,
  records: Schema.Array(GraphRecord),
  limit: Schema.optionalKey(RelationCount),
});
export type ConnectionWindow = typeof ConnectionWindow.Type;

export const IndirectConnection = Schema.Struct({
  sourceId: Schema.String,
  viaId: Schema.String,
  targetId: Schema.String,
  message: Schema.String,
});
export type IndirectConnection = typeof IndirectConnection.Type;

export const ClaimWindow = Schema.Struct({
  namespace: Schema.String,
  at: Schema.Number.check(Schema.isFinite()),
  records: Schema.Array(EpistemicRecord),
});
export type ClaimWindow = typeof ClaimWindow.Type;

export const ClaimGroup = Schema.Struct({
  key: Schema.String,
  namespace: Schema.String,
  tags: Schema.Array(Schema.String),
  semanticType: Schema.String,
  recordIds: Schema.Array(Schema.String),
});
export type ClaimGroup = typeof ClaimGroup.Type;

export const FeedbackVolatility = Schema.Struct({
  namespace: Schema.String,
  beliefId: Schema.String,
  volatility: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(1)),
});
export type FeedbackVolatility = typeof FeedbackVolatility.Type;

export const FeedbackBelief = Schema.Struct({
  beliefId: Schema.String,
  confidence: Schema.Number,
  score: Schema.Number,
  volatility: Schema.Number,
  stability: Schema.Number,
});
export type FeedbackBelief = typeof FeedbackBelief.Type;

export const FeedbackEntry = Schema.Struct({
  beliefId: Schema.String,
  sourceKind: Schema.Literals(["policy", "causal"]),
  sourceId: Schema.String,
  reason: Schema.String,
  deltaRequested: Schema.Number,
  deltaApplied: Schema.Number,
  confidenceBefore: Schema.Number,
  confidenceAfter: Schema.Number,
  volatilityBefore: Schema.Number,
  volatilityAfter: Schema.Number,
  volatilityDeltaApplied: Schema.Number,
  stabilityBefore: Schema.Number,
  stabilityAfter: Schema.Number,
  stabilityDeltaApplied: Schema.Number,
});
export type FeedbackEntry = typeof FeedbackEntry.Type;

export const FeedbackReview = Schema.Struct({
  namespace: Schema.String,
  at: Schema.Number,
  beliefs: Schema.Array(FeedbackBelief),
  beliefsTouched: Schema.Int,
  beliefsBoosted: Schema.Int,
  beliefsDampened: Schema.Int,
  netConfidenceDelta: Schema.Number,
  netVolatilityDelta: Schema.Number,
  entries: Schema.Array(FeedbackEntry),
});
export type FeedbackReview = typeof FeedbackReview.Type;

export const BeliefEvidenceRecord = Schema.Struct({
  record: EpistemicRecord,
  createdAt: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)),
});
export type BeliefEvidenceRecord = typeof BeliefEvidenceRecord.Type;

export const BeliefRoundInput = Schema.Struct({
  namespace: Schema.String,
  at: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)),
  records: Schema.Array(BeliefEvidenceRecord),
  contradictions: Schema.Array(ContradictionEdge),
});
export type BeliefRoundInput = typeof BeliefRoundInput.Type;

export const BeliefRoundReport = Schema.Struct({
  beliefsCreated: Schema.Int,
  beliefsPruned: Schema.Int,
  revisions: Schema.Int,
  resolved: Schema.Int,
  unresolved: Schema.Int,
  totalBeliefs: Schema.Int,
  totalHypotheses: Schema.Int,
  churnRate: Schema.Number,
});
export type BeliefRoundReport = typeof BeliefRoundReport.Type;

export const ConceptSeedExclusion = Schema.Struct({
  beliefId: Schema.String,
  reason: Schema.Literals(["refutedBelief", "refutedRecord", "ambiguousLabel"]),
});
export type ConceptSeedExclusion = typeof ConceptSeedExclusion.Type;

export const WinnerConceptReport = Schema.Struct({
  discovery: ConceptDiscovery,
  excluded: Schema.Array(ConceptSeedExclusion),
});
export type WinnerConceptReport = typeof WinnerConceptReport.Type;

export const DiscoveryRecord = Schema.Struct({
  record: EpistemicRecord,
  createdAt: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)),
  metadataOutcome: Schema.optionalKey(Schema.String),
  claimCertainty: Schema.optionalKey(Schema.String),
  relayedByModel: Schema.optionalKey(Schema.Boolean),
});
export type DiscoveryRecord = typeof DiscoveryRecord.Type;

export const DiscoveryInvalidation = Schema.Struct({
  target: CausalReference,
  reason: Schema.String,
});
export type DiscoveryInvalidation = typeof DiscoveryInvalidation.Type;

export const DiscoveryRetraction = Schema.Struct({
  target: PolicyReference,
  reason: Schema.String,
});
export type DiscoveryRetraction = typeof DiscoveryRetraction.Type;

export const DiscoveryInput = Schema.Struct({
  namespace: Schema.String,
  at: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)),
  records: Schema.Array(DiscoveryRecord),
  contradictions: Schema.Array(ContradictionEdge),
  invalidations: Schema.optionalKey(Schema.Array(DiscoveryInvalidation)),
  retractions: Schema.optionalKey(Schema.Array(DiscoveryRetraction)),
});
export type DiscoveryInput = typeof DiscoveryInput.Type;

export const LayerDelta = Schema.Struct({
  retained: RelationCount,
  added: RelationCount,
  dropped: RelationCount,
  churn: Schema.Number,
});
export type LayerDelta = typeof LayerDelta.Type;

export const LayerStability = Schema.Struct({
  belief: LayerDelta,
  concept: LayerDelta,
  causal: LayerDelta,
  policy: LayerDelta,
});
export type LayerStability = typeof LayerStability.Type;

export const MaintenanceRecord = Schema.Struct({
  evidence: DiscoveryRecord,
  lastActivated: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)),
  activationVelocity: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)),
  status: Schema.Union([Schema.String, Schema.Null]),
  timestamp: Schema.Union([Schema.String, Schema.Null]),
  createdAtMetadata: Schema.Union([Schema.String, Schema.Null]),
  completedAt: Schema.Union([Schema.String, Schema.Null]),
  dueDate: Schema.Union([Schema.String, Schema.Null]),
  description: Schema.Union([Schema.String, Schema.Null]),
  completed: Schema.Union([Schema.String, Schema.Null]),
});
export type MaintenanceRecord = typeof MaintenanceRecord.Type;

export const PostDiscoveryWindow = Schema.Struct({
  namespace: Schema.String,
  at: Schema.String,
  records: Schema.Array(MaintenanceRecord),
  contradictions: Schema.Array(ContradictionEdge),
  taskTag: Schema.optionalKey(Schema.String),
  consolidationEnabled: Schema.optionalKey(Schema.Boolean),
  synthesisEnabled: Schema.optionalKey(Schema.Boolean),
  archivalEnabled: Schema.optionalKey(Schema.Boolean),
  identityTags: Schema.optionalKey(Schema.Array(Schema.String)),
  rules: Schema.optionalKey(Schema.Array(ArchivalRule)),
  completedRules: Schema.optionalKey(Schema.Array(CompletedArchivalRule)),
});
export type PostDiscoveryWindow = typeof PostDiscoveryWindow.Type;

export const PostDiscoveryPreview = Schema.Struct({
  consolidation: ConsolidationReport,
  archived: RelationCount,
  archivedIds: Schema.Array(Schema.String),
  missingCompletionIds: Schema.Array(Schema.String),
  removedIds: Schema.Array(Schema.String),
  records: Schema.Array(MaintenanceRecord),
  tasks: ScheduledTaskReview,
  connections: Schema.Array(IndirectConnection),
});
export type PostDiscoveryPreview = typeof PostDiscoveryPreview.Type;

export const ReflexCoordinates = Schema.Struct({
  x: Schema.Number.check(Schema.isFinite()),
  y: Schema.Number.check(Schema.isFinite()),
  z: Schema.Number.check(Schema.isFinite()),
});
export type ReflexCoordinates = typeof ReflexCoordinates.Type;

export const ReflexPayload = Schema.Struct({
  record: MemoryRecord,
  identity: Schema.Boolean,
  intensity: Schema.Number.check(Schema.isFinite()),
  coords: Schema.Union([ReflexCoordinates, Schema.Null]),
  docId: Schema.String,
});
export type ReflexPayload = typeof ReflexPayload.Type;

export const ReflexQuery = Schema.Struct({
  namespace: Schema.String,
  text: Schema.String,
  identity: Schema.Boolean,
  at: Schema.Number.check(Schema.isFinite()),
});
export type ReflexQuery = typeof ReflexQuery.Type;

export const SemanticLearningConfig = Schema.Struct({
  namespace: Schema.String,
  minCooccurrence: Schema.optionalKey(Schema.Int),
  maxPairs: Schema.optionalKey(Schema.Int),
});
export type SemanticLearningConfig = typeof SemanticLearningConfig.Type;

export const WordCoactivation = Schema.Struct({
  namespace: Schema.String,
  left: Schema.Array(Schema.String),
  right: Schema.Array(Schema.String),
});
export type WordCoactivation = typeof WordCoactivation.Type;

export const SemanticVocabulary = Schema.Struct({
  namespace: Schema.String,
  known: Schema.Array(SynonymPair),
});
export type SemanticVocabulary = typeof SemanticVocabulary.Type;

export const SynonymProposal = Schema.Struct({
  pair: SynonymPair,
  observations: Schema.Int,
});
export type SynonymProposal = typeof SynonymProposal.Type;

export const SemanticLearningPreview = Schema.Struct({
  namespace: Schema.String,
  cycle: Schema.String,
  trackedPairs: Schema.Int,
  limited: Schema.Boolean,
  proposals: Schema.Array(SynonymProposal),
});
export type SemanticLearningPreview = typeof SemanticLearningPreview.Type;

export const LearnedPair = Schema.Struct({
  token: Schema.String,
  canonical: Schema.String,
});
export type LearnedPair = typeof LearnedPair.Type;

export const LearnedOrigin = Schema.Literals(["seed", "temporal", "dna_layer", "time_window", "multi_source"]);
export type LearnedOrigin = typeof LearnedOrigin.Type;

export const LearnedEntry = Schema.Struct({
  token: Schema.String,
  canonical: Schema.String,
  source: LearnedOrigin,
  confidence: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(1)),
  observations: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)).check(Schema.isLessThanOrEqualTo(4294967295)),
  discoveredAt: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)),
  lastConfirmed: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)),
});
export type LearnedEntry = typeof LearnedEntry.Type;

export const LearnedMapSnapshot = Schema.Struct({
  namespace: Schema.String,
  version: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)).check(Schema.isLessThanOrEqualTo(1)),
  entries: Schema.Array(LearnedEntry),
  totalCycles: Schema.String,
  lastCycle: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)),
});
export type LearnedMapSnapshot = typeof LearnedMapSnapshot.Type;

export const LearnedMapSettings = Schema.Struct({
  namespace: Schema.String,
  maxLearnedPairs: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(50000))),
  minConfidence: Schema.optionalKey(Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(1))),
});
export type LearnedMapSettings = typeof LearnedMapSettings.Type;

export const LearnedSeedBatch = Schema.Struct({
  namespace: Schema.String,
  at: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)),
  pairs: Schema.Array(LearnedPair),
});
export type LearnedSeedBatch = typeof LearnedSeedBatch.Type;

export const LearningHeader = Schema.Struct({
  record: MemoryRecord,
  dna: Schema.String,
  timestamp: Schema.Number.check(Schema.isFinite()),
  nextId: Schema.Union([Schema.String, Schema.Null]),
  sdrIndices: Schema.Array(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(65535))),
});
export type LearningHeader = typeof LearningHeader.Type;

export const LearningWindow = Schema.Struct({
  namespace: Schema.String,
  at: Schema.Number.check(Schema.isFinite()),
  headers: Schema.Array(LearningHeader),
  minCooccurrence: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)).check(Schema.isLessThanOrEqualTo(4294967295))),
  maxSdrTanimotoForGap: Schema.optionalKey(Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(1))),
  temporalWindowSecs: Schema.optionalKey(Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0))),
  maxTokensPerRecord: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)).check(Schema.isLessThanOrEqualTo(500))),
  minTokenLength: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)).check(Schema.isLessThanOrEqualTo(9007199254740991))),
});
export type LearningWindow = typeof LearningWindow.Type;

export const LearningGap = Schema.Struct({
  leftId: Schema.String,
  rightId: Schema.String,
  support: Schema.Int,
  tanimoto: Schema.Number,
  temporal: Schema.Boolean,
  dnaLayer: Schema.Boolean,
  timeWindow: Schema.Boolean,
});
export type LearningGap = typeof LearningGap.Type;

export const LearningCandidate = Schema.Struct({
  token: Schema.String,
  canonical: Schema.String,
  confidence: Schema.Number,
  source: Schema.Literals(["temporal", "dna_layer", "time_window", "multi_source"]),
  evidence: LearningGap,
});
export type LearningCandidate = typeof LearningCandidate.Type;

export const LearningConflict = Schema.Struct({
  token: Schema.String,
  alternatives: Schema.Array(LearningCandidate),
});
export type LearningConflict = typeof LearningConflict.Type;

export const CandidatePreview = Schema.Struct({
  namespace: Schema.String,
  at: Schema.Number,
  cooccurrencePairs: Schema.Int,
  gapsFound: Schema.Int,
  inspected: Schema.Array(LearningGap),
  ambiguous: Schema.Array(LearningConflict),
  candidates: Schema.Array(LearningCandidate),
});
export type CandidatePreview = typeof CandidatePreview.Type;

export const LearningReview = Schema.Struct({
  namespace: Schema.String,
  at: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)),
  previousCycles: Schema.String,
  approved: Schema.Array(LearningCandidate),
  confidenceBoost: Schema.optionalKey(Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(1))),
  confidenceDecay: Schema.optionalKey(Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(1))),
  minConfidence: Schema.optionalKey(Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(1))),
  maxLearnedPairs: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(50000))),
});
export type LearningReview = typeof LearningReview.Type;

export const LearningDisagreement = Schema.Struct({
  existing: LearnedPair,
  proposal: LearningCandidate,
});
export type LearningDisagreement = typeof LearningDisagreement.Type;

export const LearningCyclePreview = Schema.Struct({
  discovery: CandidatePreview,
  next: LearnedMapSnapshot,
  newPairs: Schema.Int,
  confirmedPairs: Schema.Int,
  decayedPairs: Schema.Int,
  totalActive: Schema.Int,
  expired: Schema.Array(Schema.String),
  evicted: Schema.Array(Schema.String),
  protectedSeeds: Schema.Array(Schema.String),
  conflicts: Schema.Array(LearningDisagreement),
});
export type LearningCyclePreview = typeof LearningCyclePreview.Type;

export const RerankCausality = Schema.Struct({
  mode: CausalEvidenceMode,
  patterns: Schema.Array(CausalPattern),
});
export type RerankCausality = typeof RerankCausality.Type;

export const RerankEvidence = Schema.Struct({
  namespace: Schema.String,
  at: Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)),
  records: Schema.Array(MemoryRecord),
  beliefs: Schema.optionalKey(Schema.Array(BeliefResolution)),
  verdicts: Schema.optionalKey(Schema.Array(WinnerVerdict)),
  concepts: Schema.optionalKey(Schema.Array(ConceptCandidate)),
  causal: Schema.optionalKey(RerankCausality),
  hints: Schema.optionalKey(Schema.Array(PolicyHint)),
});
export type RerankEvidence = typeof RerankEvidence.Type;

export const RerankReport = Schema.Struct({
  layer: Schema.Literals(["belief", "concept", "causal", "policy"]),
  wasApplied: Schema.Boolean,
  skipReason: Schema.String,
  recordsMoved: Schema.Int,
  maxUpShift: Schema.Int,
  maxDownShift: Schema.Int,
  averageMultiplier: Schema.Number,
  coverage: Schema.Number,
  topKOverlap: Schema.Number,
});
export type RerankReport = typeof RerankReport.Type;

export const RerankPreview = Schema.Struct({
  hits: Schema.Array(Hit),
  reports: Schema.Array(RerankReport),
});
export type RerankPreview = typeof RerankPreview.Type;

export const ExperienceSource = Schema.Literals(["world_fact", "human_statement", "model_inference", "internal_hypothesis"]);
export type ExperienceSource = typeof ExperienceSource.Type;

export const GeneratedClaimInput = Schema.Struct({
  certainty: ClaimCertainty,
  level: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)).check(Schema.isLessThanOrEqualTo(4)),
  confidence: Schema.optionalKey(Schema.Number.check(Schema.isFinite()).check(Schema.isGreaterThanOrEqualTo(0)).check(Schema.isLessThanOrEqualTo(1))),
  contradictsRecordedBelief: Schema.Boolean,
});
export type GeneratedClaimInput = typeof GeneratedClaimInput.Type;

export const GeneratedClaimAssessment = Schema.Struct({
  baseConfidence: Schema.Number,
  confidence: Schema.Number,
  level: Schema.Int,
  passesContradictionGuard: Schema.Boolean,
  volatilityDelta: Schema.Number,
});
export type GeneratedClaimAssessment = typeof GeneratedClaimAssessment.Type;

export const MaintenanceRequest = Schema.Struct({
  window: PostDiscoveryWindow,
  cycle: Schema.String,
  levelFixInterval: Schema.optionalKey(Schema.String),
  decayEnabled: Schema.optionalKey(Schema.Boolean),
  reflectEnabled: Schema.optionalKey(Schema.Boolean),
  insightsEnabled: Schema.optionalKey(Schema.Boolean),
  nonIdentityTags: Schema.optionalKey(Schema.Array(Schema.String)),
  invalidations: Schema.optionalKey(Schema.Array(DiscoveryInvalidation)),
  retractions: Schema.optionalKey(Schema.Array(DiscoveryRetraction)),
});
export type MaintenanceRequest = typeof MaintenanceRequest.Type;

export const MaintenanceInitial = Schema.Struct({
  current: PostDiscoveryWindow,
  lifecycle: LifecyclePreview,
  insights: Schema.Union([InsightReport, Schema.Null]),
});
export type MaintenanceInitial = typeof MaintenanceInitial.Type;

export const MaintenanceDiscovery = Schema.Struct({
  belief: BeliefRoundReport,
  concept: WinnerConceptReport,
  causal: CausalDiscovery,
  policy: PolicyDiscovery,
  feedback: FeedbackReview,
  stability: LayerStability,
});
export type MaintenanceDiscovery = typeof MaintenanceDiscovery.Type;

export const MaintenanceReport = Schema.Struct({
  lifecycle: LifecyclePreview,
  insights: Schema.Union([InsightReport, Schema.Null]),
  discovery: MaintenanceDiscovery,
  post: PostDiscoveryPreview,
  removedIds: Schema.Array(Schema.String),
  inspection: BeliefInspection,
  hints: Schema.Array(SurfacedPolicyHint),
  current: MaintenanceCycle,
  history: MaintenanceHistoryReport,
});
export type MaintenanceReport = typeof MaintenanceReport.Type;

export class ClassificationError extends Schema.TaggedError<ClassificationError>()("ClassificationError", {
  reason: Schema.String,
}) {}

export class EmbeddingError extends Schema.TaggedError<EmbeddingError>()("EmbeddingError", {
  reason: Schema.String,
}) {}

export class StorageError extends Schema.TaggedError<StorageError>()("StorageError", {
  reason: Schema.String,
}) {}

export class AlgorithmError extends Schema.TaggedError<AlgorithmError>()("AlgorithmError", {
  reason: Schema.String,
}) {}

export class AuraLLM extends Context.Service<
  AuraLLM,
  {
    readonly embed: (arg0: string, arg1: EmbedKind) => Effect.Effect<Option.Option<ReadonlyArray<number>>, EmbeddingError>;
  }
>()("AuraLLM") {}

export class AuraMaintenance extends Context.Service<
  AuraMaintenance,
  {
    readonly initializeCycle: (arg0: MaintenanceRequest) => Effect.Effect<MaintenanceInitial, AlgorithmError>;
    readonly discoverCycle: (arg0: MaintenanceInitial) => Effect.Effect<MaintenanceDiscovery, AlgorithmError>;
    readonly finishCycle: (arg0: MaintenanceInitial) => Effect.Effect<PostDiscoveryPreview, AlgorithmError>;
    readonly summarizeCycle: (arg0: MaintenanceInitial, arg1: MaintenanceDiscovery, arg2: PostDiscoveryPreview) => Effect.Effect<MaintenanceReport, AlgorithmError>;
  }
>()("AuraMaintenance") {}

export class AuraClaimClassifier extends Context.Service<
  AuraClaimClassifier,
  {
    readonly classifyClaim: (arg0: string) => Effect.Effect<Option.Option<ClaimCertainty>, ClassificationError>;
  }
>()("AuraClaimClassifier") {}

export class AuraGraphWriter extends Context.Service<
  AuraGraphWriter,
  {
    readonly append: (arg0: GraphFrame) => Effect.Effect<void, StorageError>;
  }
>()("AuraGraphWriter") {}

export class AuraWriter extends Context.Service<
  AuraWriter,
  {
    readonly save: (arg0: MemoryRecord) => Effect.Effect<MemoryRecord, StorageError>;
  }
>()("AuraWriter") {}

export class AuraLexical extends Context.Service<
  AuraLexical,
  {
    readonly search: (arg0: RecallQuery) => Effect.Effect<ReadonlyArray<Hit>, StorageError | AlgorithmError>;
  }
>()("AuraLexical") {}

export class AuraProvenance extends Context.Service<
  AuraProvenance,
  {
    readonly adjust: (arg0: ReadonlyArray<Hit>) => Effect.Effect<ReadonlyArray<ProvenanceHit>, AlgorithmError>;
  }
>()("AuraProvenance") {}

export class AuraFeedback extends Context.Service<
  AuraFeedback,
  {
    readonly submit: (arg0: string, arg1: string, arg2: boolean) => Effect.Effect<boolean, StorageError>;
    readonly stats: (arg0: string, arg1: string) => Effect.Effect<Option.Option<MemoryFeedback>, StorageError>;
  }
>()("AuraFeedback") {}

export class AuraTimeline extends Context.Service<
  AuraTimeline,
  {
    readonly searchStructured: (arg0: StructuredQuery) => Effect.Effect<ReadonlyArray<Hit>, StorageError | AlgorithmError>;
    readonly searchAsOf: (arg0: RecallQuery) => Effect.Effect<ReadonlyArray<Hit>, StorageError | AlgorithmError>;
    readonly searchAt: (arg0: RecallQuery) => Effect.Effect<ReadonlyArray<Hit>, StorageError | AlgorithmError>;
    readonly activate: (arg0: ReadonlyArray<Hit>, arg1: Option.Option<string>) => Effect.Effect<ReadonlyArray<Hit>, StorageError>;
    readonly endSession: (arg0: string) => Effect.Effect<Option.Option<RecallSessionStats>, StorageError>;
    readonly cleanupStaleSessions: () => Effect.Effect<void, StorageError>;
    readonly writeStamp: (arg0: string, arg1: string) => Effect.Effect<Option.Option<WriteStamp>, StorageError>;
    readonly activity: (arg0: string, arg1: string) => Effect.Effect<Option.Option<MemoryActivity>, StorageError>;
  }
>()("AuraTimeline") {}

export class AuraAlgorithm extends Context.Service<
  AuraAlgorithm,
  {
    readonly rank: (arg0: ReadonlyArray<MemoryRecord>, arg1: RecallQuery) => Effect.Effect<ReadonlyArray<Hit>, AlgorithmError>;
    readonly pack: (arg0: ReadonlyArray<Hit>, arg1: string, arg2: number) => Effect.Effect<Capsule, AlgorithmError>;
  }
>()("AuraAlgorithm") {}

export const maintenancePass = (
  input: MaintenanceRequest,
): Effect.Effect<MaintenanceReport, AlgorithmError, AuraMaintenance> =>
  Effect.gen(function* () {
    const auraMaintenance = yield* AuraMaintenance;
    const initial = yield* auraMaintenance.initializeCycle(input);
    const discovery = yield* auraMaintenance.discoverCycle(initial);
    const post = yield* auraMaintenance.finishCycle(initial);
    return yield* auraMaintenance.summarizeCycle(initial, discovery, post);
  });

export const consultClaim = (
  text: string,
): Effect.Effect<Option.Option<ClaimCertainty>, ClassificationError, AuraClaimClassifier> =>
  Effect.gen(function* () {
    const auraClaimClassifier = yield* AuraClaimClassifier;
    return yield* auraClaimClassifier.classifyClaim(text);
  });

export const appendGraphFrame = (
  frame: GraphFrame,
): Effect.Effect<void, StorageError, AuraGraphWriter> =>
  Effect.gen(function* () {
    const auraGraphWriter = yield* AuraGraphWriter;
    return yield* auraGraphWriter.append(frame);
  });

export const remember = (
  record: MemoryRecord,
): Effect.Effect<MemoryRecord, StorageError, AuraWriter> =>
  Effect.gen(function* () {
    const auraWriter = yield* AuraWriter;
    return yield* auraWriter.save(record);
  });

export const recall = (
  request: RecallQuery,
): Effect.Effect<ReadonlyArray<Hit>, StorageError | AlgorithmError, AuraLexical> =>
  Effect.gen(function* () {
    const auraLexical = yield* AuraLexical;
    return yield* auraLexical.search(request);
  });

export const recallAsOf = (
  request: RecallQuery,
): Effect.Effect<ReadonlyArray<Hit>, StorageError | AlgorithmError, AuraTimeline> =>
  Effect.gen(function* () {
    const auraTimeline = yield* AuraTimeline;
    return yield* auraTimeline.searchAsOf(request);
  });

export const recallAt = (
  request: RecallQuery,
  session: Option.Option<string>,
): Effect.Effect<ReadonlyArray<Hit>, StorageError | AlgorithmError, AuraTimeline> =>
  Effect.gen(function* () {
    const auraTimeline = yield* AuraTimeline;
    const hits = yield* auraTimeline.searchAt(request);
    return yield* auraTimeline.activate(hits, session);
  });

export const recallProvenanceRanked = (
  request: StructuredQuery,
  session: Option.Option<string>,
): Effect.Effect<ReadonlyArray<ProvenanceHit>, StorageError | AlgorithmError, AuraProvenance | AuraTimeline> =>
  Effect.gen(function* () {
    const auraProvenance = yield* AuraProvenance;
    const auraTimeline = yield* AuraTimeline;
    const hits = yield* auraTimeline.searchStructured(request);
    const page = yield* auraTimeline.activate(hits, session);
    return yield* auraProvenance.adjust(page);
  });

export const endSession = (
  session: string,
): Effect.Effect<Option.Option<RecallSessionStats>, StorageError, AuraTimeline> =>
  Effect.gen(function* () {
    const auraTimeline = yield* AuraTimeline;
    return yield* auraTimeline.endSession(session);
  });

export const cleanupStaleSessions = (): Effect.Effect<void, StorageError, AuraTimeline> =>
  Effect.gen(function* () {
    const auraTimeline = yield* AuraTimeline;
    return yield* auraTimeline.cleanupStaleSessions();
  });

export const recordFeedback = (
  scope: string,
  id: string,
  useful: boolean,
): Effect.Effect<boolean, StorageError, AuraFeedback> =>
  Effect.gen(function* () {
    const auraFeedback = yield* AuraFeedback;
    return yield* auraFeedback.submit(scope, id, useful);
  });

export const memoryFeedback = (
  scope: string,
  id: string,
): Effect.Effect<Option.Option<MemoryFeedback>, StorageError, AuraFeedback> =>
  Effect.gen(function* () {
    const auraFeedback = yield* AuraFeedback;
    return yield* auraFeedback.stats(scope, id);
  });

export const memoryActivity = (
  namespace: string,
  id: string,
): Effect.Effect<Option.Option<MemoryActivity>, StorageError, AuraTimeline> =>
  Effect.gen(function* () {
    const auraTimeline = yield* AuraTimeline;
    return yield* auraTimeline.activity(namespace, id);
  });

export const memoryWriteStamp = (
  scope: string,
  id: string,
): Effect.Effect<Option.Option<WriteStamp>, StorageError, AuraTimeline> =>
  Effect.gen(function* () {
    const auraTimeline = yield* AuraTimeline;
    return yield* auraTimeline.writeStamp(scope, id);
  });

export const contextCapsule = (
  request: RecallQuery,
  budget: number,
): Effect.Effect<Capsule, StorageError | AlgorithmError, AuraAlgorithm | AuraLexical> =>
  Effect.gen(function* () {
    const auraAlgorithm = yield* AuraAlgorithm;
    const hits = yield* recall(request);
    return yield* auraAlgorithm.pack(hits, request.namespace, budget);
  });
