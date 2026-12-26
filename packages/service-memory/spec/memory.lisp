(type MemoryRecord {:id String :namespace String :content String :tags (Optional (List String))
                    :pinned (Optional Bool)
                    :validFrom (Optional (Float :finite true)) :validUntil (Optional (Float :finite true))})
(type RecallQuery {:namespace String :query String :at (Float :finite true) :limit (Int :min 1 :max 100)})
(type StructuredQuery {:namespace String :query String :limit (Int :min 1 :max 100)})
(type ProvenanceKind (Union :model_generated :external_source :lived_consequence))
(type ProvenanceHit {:record MemoryRecord :baseScore Float :score Float :kind ProvenanceKind})
(type Hit {:record MemoryRecord :score Float})
(type CapsuleEntry {:id String :content String :estimatedTokens Int :truncated Bool})
(type Capsule {:namespace String :tokenBudget Int :estimatedTokens Int
               :entries (List CapsuleEntry) :omittedCount Int})
(type MemoryActivity {:createdAt (Float :finite true) :lastActivated (Float :finite true)
                      :activationCount Int :activationVelocity Float :strength Float})
(type MemoryFeedback {:positive (Int :min 0 :max 4294967295)
                      :negative (Int :min 0 :max 4294967295)
                      :net (Int :min -2147483648 :max 2147483647)
                      :last (Nullable String)})
(type MemoryDynamicsInput {:level (Int :min 1 :max 4) :pinned Bool :strength (Float :finite true :min 0.0 :max 1.0)
                           :activationCount (Int :min 0 :max 4294967295)
                           :connectionCount (Int :min 0 :max 9007199254740991)
                           :tags (List String) :salience (Float :finite true) :semanticType String
                           :conflictMass (Int :min 0 :max 4294967295)
                           :volatility (Float :finite true :min 0.0 :max 1.0)})
(type MemoryLevel {:value Int :name String :decayRate Float :dna String :identitySdr Bool
                   :next (Nullable Int) :tier String :cognitive Bool :core Bool})
(type RouteStateClass (Union :Candidate :EvidenceDebt :Confirmed :Refuted))
(type PromotionBlock (Union :insufficient_activation :insufficient_strength :already_identity
                      :contradiction_record :conflicting_evidence :high_volatility :identity_evidence_threshold))
(type MemoryDynamics {:level MemoryLevel :importance Float :alive Bool :routeState RouteStateClass
                      :canPromote Bool :epistemicBlock (Nullable PromotionBlock)
                      :autoPromotionBlock (Nullable PromotionBlock) :canAutoPromote Bool
                      :legacyStrength Float :routeStrength Float})
(type WriteStamp {:source String :sourceType String :verified Bool :trustScoreText String
                  :volatility String :timestamp String :channel (Optional String)})
(type RelationCount (Int :min 0 :max 9007199254740991))
(type RecallSessionStats {:pairsStrengthened RelationCount :sessionRecords RelationCount})
(type StructuralRelation {:sourceRecordId String :targetRecordId String :relationType String
                          :weight (Float :finite true) :namespace String :evidenceRecordIds (List String)})
(type RelationEdge {:sourceRecordId String :targetRecordId String :relationType String
                    :weight (Float :finite true) :namespace String :structural Bool})
(type RelationDigest {:anchorRecordId String :namespace String :anchorTags (List String)
                      :anchorContent String :relationCount RelationCount :structuralRelations RelationCount
                      :nonStructuralRelations RelationCount :relationTypes (Map String RelationCount)
                      :linkedRecordIds (List String) :edges (List RelationEdge)})
(type EntityDigest {:entityId String :namespace String :recordIds (List String) :relationCount RelationCount
                    :tags (Map String RelationCount) :levels (Map String RelationCount)})
(type EntityRelationEdge {:sourceEntityId String :targetEntityId String :relationType String
                          :weight (Float :finite true) :namespace String :sourceRecordId String :targetRecordId String})
(type EntityGraphNeighbor {:entityId String :anchorRecordId String :recordCount RelationCount
                           :relationCount RelationCount :relationTypes (Map String RelationCount)
                           :strongestWeight (Float :finite true)})
(type EntityGraphDigest {:entity EntityDigest :anchorRecordId String :neighborCount RelationCount
                         :relationTypes (Map String RelationCount) :neighbors (List EntityGraphNeighbor)
                         :edges (List EntityRelationEdge)})
(type FamilyRelationMember {:recordId String :relationType String :weight (Float :finite true)
                            :tags (List String) :content String})
(type FamilyGraphSnapshot {:namespace String :profileRecordId String :relationCount RelationCount
                           :relationTypes (Map String RelationCount) :members (List FamilyRelationMember)})
(type PersonDigest {:namespace String :profileRecordId String :personRecordId String :relationType String
                    :weight (Float :finite true) :personTags (List String) :personContent String})
(type ProjectGraphSnapshot {:projectId String :projectRecordId String :projectTopic String :namespace String
                            :memberRecordIds (List String) :memberTags (Map String RelationCount)
                            :relationCount RelationCount})
(type ProjectStatusSnapshot {:projectId String :projectRecordId String :projectTopic String :namespace String
                             :projectStatus String :totalMembers RelationCount :reports RelationCount
                             :scheduledTasks RelationCount :openTasks RelationCount :completedTasks RelationCount
                             :todos RelationCount :openTodos RelationCount :completedTodos RelationCount
                             :notes RelationCount :dueTasks RelationCount :highPriorityTodos RelationCount})
(type ProjectTimelineEntry {:recordId String :content String :kind String :status String
                            :createdAt (Float :finite true) :dueDate (Optional String) :overdue Bool :tags (List String)})
(type ProjectTimelineSnapshot {:projectId String :projectRecordId String :projectTopic String :namespace String
                               :totalEntries RelationCount :overdueEntries RelationCount :upcomingEntries RelationCount
                               :openEntries RelationCount :entries (List ProjectTimelineEntry)})
(type ProjectDigest {:graph ProjectGraphSnapshot :status ProjectStatusSnapshot :timeline ProjectTimelineSnapshot})
(type SynonymPair {:left String :right String})
(type SimilarMemoryPair {:left String :right String :score (Float :finite true)})
(type GraphConnection {:id String :weight (Float :finite true)})
(type GraphConnectionType {:id String :kind String})
(type GraphRecord {:record MemoryRecord :level (Int :min 1 :max 4) :sourceType String
                   :strength (Float :finite true) :activationCount (Int :min 0 :max 4294967295)
                   :auraId (Optional String) :causedById (Optional String)
                   :salience (Optional (Float :finite true))
                   :connections (List GraphConnection) :connectionTypes (List GraphConnectionType)})
(type DecayRecord {:graph GraphRecord :pinned Bool :supersededAt (Nullable (Float :finite true))
                   :archiveProtected Bool})
(type DecayPreview {:decayed RelationCount :archived RelationCount :archivedIds (List String)
                    :records (List DecayRecord)})
(type ConsolidationFailure {:keepId String :removeId String :reason String})
(type ConsolidationReport {:checked RelationCount :merged RelationCount :mergedIds (List String)
                           :failures (List ConsolidationFailure)})
(type GraphMutationKind (Union :remove :merge))
(type GraphMutation {:kind GraphMutationKind :removeId String :keepId (Optional String)})
(type GraphFrame {:namespace String :upserts (List GraphRecord) :deletes (List String)})
(type EmbedKind (Union :document :query))
(type ClaimCertainty (Union :asserted :hedged :speculative :hearsay))
(type ClaimAssessment {:certainty ClaimCertainty :confidenceFactor (Float :finite true)
                       :identityPhrase Bool})
(type HypothesisEvidence {:namespace String :id String :createdAt (Float :finite true :min 0.0)
                          :lastActivated (Optional (Float :finite true :min 0.0))
                          :validFrom (Optional (Float :finite true))
                          :validUntil (Optional (Float :finite true))
                          :confidence (Float :finite true :min 0.0 :max 1.0)
                          :supportMass (Int :min 0 :max 4294967295)
                          :conflictMass (Int :min 0 :max 4294967295)})
(type HypothesisInput {:namespace String :beliefId String :at (Float :finite true :min 0.0)
                       :evidence (List HypothesisEvidence)})
(type BeliefHypothesis {:id String :beliefId String :prototypeRecordIds (List String)
                        :score Float :confidence Float :supportMass Float :conflictMass Float
                        :recency Float :consistency Float})
(type ContradictionEdge {:left String :right String})
(type PreviousWinner {:namespace String :beliefId String :winnerId String
                      :stability (Int :min 1 :max 16777216)})
(type BeliefInput {:group HypothesisInput :contradictions (List ContradictionEdge)
                   :opposingIds (List String) :previous (Nullable PreviousWinner)})
(type BeliefState (Union :empty :singleton :unresolved :resolved))
(type BeliefResolution {:namespace String :beliefId String :at Float
                        :hypotheses (List BeliefHypothesis) :state BeliefState
                        :winnerId (Nullable String) :score Float :confidence Float
                        :supportMass Float :conflictMass Float :stability Float})
(type BeliefRecordTags {:namespace String :id String :tags (List String)})
(type BeliefObservation {:namespace String :beliefId String :key String :state BeliefState
                         :stability (Int :min 0 :max 16777216)
                         :volatility (Float :finite true :min 0.0 :max 1.0)
                         :conflictMass (Float :finite true :min 0.0) :recordIds (List String)})
(type BeliefInspectionInput {:namespace String :beliefs (List BeliefObservation)
                             :records (List BeliefRecordTags)
                             :limit (Optional (Int :min 0 :max 9007199254740991))})
(type BeliefVolatilityBands {:low Int :medium Int :high Int})
(type BeliefInstabilitySummary {:totalBeliefs Int :resolved Int :unresolved Int :singleton Int
                                :empty Int :contradictionClusterCount Int :highVolatilityCount Int
                                :lowStabilityCount Int :avgVolatility Float :avgStability Float
                                :volatilityBands BeliefVolatilityBands})
(type ContradictionCluster {:id String :namespace String :beliefIds (List String) :beliefKeys (List String)
                            :recordIds (List String) :sharedTags (List String)
                            :unresolvedBeliefCount Int :highVolatilityBeliefCount Int
                            :avgVolatility Float :avgStability Float
                            :totalConflictMass Float :maxConflictMass Float})
(type BeliefInspection {:summary BeliefInstabilitySummary :clusters (List ContradictionCluster)})
(type WorldVerdict (Union :EvidenceDebt :Confirmed :Refuted))
(type ScopedVerdict {:namespace String :beliefId String :worldVerdict WorldVerdict})
(type ConsequencePolarity (Union :supports :refutes :inconclusive))
(type LinkedConsequence {:namespace String :beliefId String :consequence String
                         :trust (Int :min -2147483648 :max 2147483647)})
(type RefutationCorrection {:namespace String :beliefId String :reason String})
(type VerdictPreview {:next ScopedVerdict :changed Bool :needsVerification Bool})
(type ConsequencePreview {:next ScopedVerdict :changed Bool :needsVerification Bool
                          :polarity ConsequencePolarity})
(type ConceptBelief {:namespace String :beliefId String :semanticType String :tags (List String)
                     :state BeliefState :worldVerdict WorldVerdict
                     :stability (Int :min 0 :max 16777216)
                     :confidence (Float :finite true :min 0.0 :max 1.0)
                     :supportMass (Float :finite true :min 0.0) :recordIds (List String)})
(type ConceptInput {:namespace String :at (Float :finite true)
                    :beliefs (List ConceptBelief) :records (List MemoryRecord)})
(type ConceptState (Union :stable :candidate :rejected))
(type ConceptCandidate {:id String :key String :namespace String :semanticType String
                        :beliefIds (List String) :recordIds (List String)
                        :unverifiedBeliefIds (List String)
                        :coreTerms (List String) :shellTerms (List String) :tags (List String)
                        :supportMass Float :confidence Float :stability Float :cohesion Float
                        :abstractionScore Float :state ConceptState})
(type ConceptDiscovery {:seedsFound Int :seedsCapped Int :pairwiseComparisons Int
                        :pairwiseAboveThreshold Int :candidates (List ConceptCandidate)})
(type ConceptSurfaceMode (Union :off :inspect :limited))
(type ConceptSurfaceOptions {:namespace (Nullable String) :mode (Optional ConceptSurfaceMode)
                             :recordId (Optional String)
                             :limit (Optional (Int :min 0 :max 9007199254740991))})
(type SurfacedConcept {:id String :key String :namespace String :semanticType String
                       :state (Union :stable :candidate) :clusterSize Int
                       :coreTerms (List String) :shellTerms (List String) :tags (List String)
                       :abstractionScore Float :confidence Float :supportMass Float
                       :beliefIds (List String) :recordIds (List String)
                       :unverifiedBeliefIds (List String)})
(type TemporalResolution {:today String :resolved String :dates (List String) :date (Nullable String)})
(type SemanticConfig {:expandSynonyms (Optional Bool) :useConcepts (Optional Bool)
                      :resolveTemporal (Optional Bool)
                      :maxConceptDepth (Optional (Int :min 0 :max 9007199254740991))
                      :maxSynonymsPerWord (Optional (Int :min 0 :max 9007199254740991))})
(type SemanticExpansion {:resolved String :additions (List String) :text String})
(type Outcome (Union :positive :negative))
(type OutcomeEvidence {:tags (List String) :semanticType String :metadataOutcome (Optional String)})
(type OutcomeSignals {:positive (Int :min 0 :max 9007199254740991)
                      :negative (Int :min 0 :max 9007199254740991)})
(type CausalEvidenceMode (Union :StrictRepeatedWindows :TemporalClusterRecovery :ExplicitTrusted))
(type CausalEdgeKind (Union :precedes :causes :enables :refutes))
(type CausalEvidence {:explicitSupport RelationCount :temporalSupport RelationCount
                      :temporalWindows RelationCount :competingSupport RelationCount
                      :competingOutcomes RelationCount :effectSignatures RelationCount
                      :signals OutcomeSignals :normalizedLift (Float :finite true :min 0.0 :max 1.0)
                      :strength (Float :finite true :min 0.0 :max 1.0)})
(type CausalAssessment {:support RelationCount :competitionRatio Float :explicitDominance Float
                        :supportMet Bool :repeated Bool :competitionMet Bool
                        :state (Union :Rejected :Candidate :Stable) :kind (Nullable CausalEdgeKind)})
(type CausalRecord {:namespace String :id String :createdAt (Float :finite true :min 0.0)
                    :strength (Float :finite true :min 0.0 :max 1.0)
                    :content String :tags (List String) :semanticType String
                    :metadataOutcome (Optional String)})
(type CausalSupport {:causeId String :effectId String :explicit Bool})
(type CausalScoreInput {:namespace String :records (List CausalRecord) :edges (List CausalSupport)
                        :competingSupport RelationCount :competingOutcomes RelationCount})
(type CausalScore {:evidence CausalEvidence :assessment CausalAssessment
                   :temporalConsistency Float :outcomeStability Float})
(type CausalLinks {:namespace String :recordId String :causedById (Optional String)
                   :connections (List GraphConnection) :connectionTypes (List GraphConnectionType)})
(type CausalWindow {:namespace String :records (List CausalRecord) :links (List CausalLinks)})
(type CausalEdge {:support CausalSupport :weight Float :timeGap Float :eventTime Float})
(type CausalExtraction {:namespace String :edges (List CausalEdge)
                        :explicitCount RelationCount :temporalCount RelationCount
                        :pairsConsidered RelationCount :pairsSkippedByBudget RelationCount
                        :omittedTemporalEdges RelationCount :ambiguousPairs RelationCount})
(type CausalPattern {:id String :key String :namespace String
                     :causeBeliefId (Nullable String) :effectBeliefId (Nullable String)
                     :causeRecordIds (List String) :effectRecordIds (List String)
                     :score CausalScore})
(type CausalDiscovery {:mode CausalEvidenceMode :extraction CausalExtraction
                       :patterns (List CausalPattern)
                       :supportMet RelationCount :repeated RelationCount
                       :competitionMet RelationCount :blockedEvidence RelationCount
                       :blockedCompetition RelationCount :stable RelationCount
                       :rejected RelationCount :averageStrength Float})
(type CausalReference {:namespace String :id String :key String})
(type CausalInvalidation {:namespace String :id String :key String :reason String
                          :invalidatedAt (Float :finite true :min 0.0)
                          :causeBeliefId (Nullable String) :effectBeliefId (Nullable String)
                          :causeRecordIds (List String) :effectRecordIds (List String)})
(type CausalRemoval {:namespace String :recordId String :beliefIds (List String)})
(type PolicyActionKind (Union :Prefer :Recommend :VerifyFirst :Avoid :Warn))
(type PolicyPolarity (Union :Positive :Neutral :Negative))
(type PolicyEvidence {:causal CausalEvidence
                      :temporalConsistency (Float :finite true :min 0.0 :max 1.0)
                      :outcomeStability (Float :finite true :min 0.0 :max 1.0)
                      :causeConfidence (Nullable (Float :finite true :min 0.0 :max 1.0))
                      :effectConfidence (Nullable (Float :finite true :min 0.0 :max 1.0))
                      :recordConfidence (Float :finite true :min 0.0 :max 1.0)
                      :evidenceSourceFloor String})
(type PolicyAssessment {:polarity PolicyPolarity :actionKind PolicyActionKind
                        :confidence Float :utilityScore Float :riskScore Float
                        :policyStrength Float :state (Union :Stable :Candidate :Rejected)})
(type PolicyOrigin {:namespace String :id String :sourceType String
                    :confidence (Float :finite true :min 0.0 :max 1.0)
                    :claimCertainty (Optional String) :relayedByModel (Optional Bool)})
(type WinnerVerdict {:namespace String :beliefId String :winnerId String :worldVerdict WorldVerdict})
(type PolicyInput {:window CausalWindow :at (Float :finite true :min 0.0)
                   :origins (List PolicyOrigin) :beliefs (List BeliefResolution)
                   :concepts (List ConceptCandidate) :verdicts (Optional (List WinnerVerdict))})
(type PolicyHint {:id String :key String :namespace String :domain String
                  :actionKind PolicyActionKind :recommendation String
                  :triggerCausalIds (List String) :triggerConceptIds (List String)
                  :triggerBeliefIds (List String) :supportingRecordIds (List String)
                  :causeRecordIds (List String) :evidenceSourceFloor String
                  :confidence Float :utilityScore Float :riskScore Float :policyStrength Float
                  :state (Union :Candidate :Stable :Rejected :Suppressed) :lastUpdated Float})
(type PolicyDiscovery {:hints (List PolicyHint) :stable Int :suppressed Int :rejected Int
                       :averageStrength Float})
(type SurfacedPolicyHint {:id String :namespace String :domain String
                          :state (Union :stable :candidate)
                          :actionKind (Union :prefer :recommend :warn :avoid :verify)
                          :recommendation String :policyStrength Float :confidence Float
                          :riskScore Float :triggerCausalIds (List String)
                          :triggerBeliefIds (List String) :triggerConceptIds (List String)
                          :supportingRecordIds (List String)
                          :evidenceSourceFloor String :untrustedEvidence Bool})
(type PolicyReference {:namespace String :id String :key String :lastUpdated (Float :finite true :min 0.0)})
(type PolicyRetraction {:namespace String :id String :key String :causalId String
                        :actionKind PolicyActionKind :retractedAt (Float :finite true :min 0.0) :reason String})
(type InsightPhase (Union :RecordHealth :Relationships :CrossDomain))
(type InsightSeverity (Union :Low :Medium :High :Critical))
(type InsightEvidence {:key String :value String})
(type Insight {:insightType String :severity InsightSeverity :phase InsightPhase
               :recordIds (List String) :description String :evidence (List InsightEvidence)})
(type InsightRecord {:row DecayRecord :semanticType String
                     :lastActivated (Float :finite true :min 0.0)
                     :activationVelocity (Float :finite true :min 0.0)})
(type InsightWindow {:namespace String :at (Float :finite true :min 0.0)
                     :records (List InsightRecord)})
(type InsightBudget {:checked (Int :min 0 :max 5000) :complete Bool})
(type InsightReport {:insights (List Insight) :serendipity InsightBudget
                     :knowledgeGaps InsightBudget :decisions InsightBudget})
(type MaintenanceMetrics {:timestamp String :dominantPhase String
                          :totalRecords (Int :min 0 :max 9007199254740991)
                          :recordsArchived (Int :min 0 :max 9007199254740991)
                          :insightsFound (Int :min 0 :max 9007199254740991)
                          :volatileRecords (Int :min 0 :max 9007199254740991)
                          :beliefChurn (Float :finite true :min 0.0)
                          :stableCauses (Int :min 0 :max 9007199254740991)
                          :rejectedCauses (Int :min 0 :max 9007199254740991)
                          :stableHints (Int :min 0 :max 9007199254740991)
                          :suppressedHints (Int :min 0 :max 9007199254740991)
                          :rejectedHints (Int :min 0 :max 9007199254740991)
                          :feedbackBeliefsTouched (Int :min 0 :max 9007199254740991)
                          :feedbackNetConfidenceDelta (Float :finite true)
                          :feedbackNetVolatilityDelta (Float :finite true)
                          :cumulativeCorrections (Int :min 0 :max 9007199254740991)
                          :cycleTimeMs (Float :finite true :min 0.0)})
(type MaintenanceTrendSnapshot {:timestamp String :dominantPhase String
                                :totalRecords Int :recordsArchived Int :insightsFound Int
                                :volatileRecords Int :beliefChurn Float :causalRejectionRate Float
                                :policySuppressionRate Float :feedbackBeliefsTouched Int
                                :feedbackNetConfidenceDelta Float :feedbackNetVolatilityDelta Float
                                :correctionEvents Int :cumulativeCorrections Int :cycleTimeMs Float})
(type MaintenanceTrendSummary {:snapshotCount Int :recent (List MaintenanceTrendSnapshot)
                               :avgBeliefChurn Float :avgCausalRejectionRate Float
                               :avgPolicySuppressionRate Float :avgCycleTimeMs Float
                               :avgCorrectionEvents Float :totalCorrectionsInWindow Int
                               :latestDominantPhase String})
(type ReflectionSeverity (Union :low :medium :high))
(type ReflectionFinding {:kind String :namespace String :title String :detail String
                         :relatedIds (List String) :score (Float :finite true :min 0.0)
                         :severity ReflectionSeverity})
(type ReflectionJobReport {:jobsRun (Int :min 0 :max 9007199254740991)
                           :blockerFindings (Int :min 0 :max 9007199254740991)
                           :contradictionFindings (Int :min 0 :max 9007199254740991)
                           :trendFindings (Int :min 0 :max 9007199254740991)
                           :totalFindings (Int :min 0 :max 9007199254740991) :capped Bool})
(type ReflectionSummary {:timestamp String :digest String :dominantPhase String
                         :report ReflectionJobReport :findings (List ReflectionFinding)})
(type ReflectionKindSummary {:kind String :count Int :highSeverityCount Int :avgScore Float})
(type ReflectionDigest {:summaryCount Int :totalFindings Int :highSeverityFindings Int
                        :latestTimestamp String :latestDominantPhase String
                        :kinds (List ReflectionKindSummary) :namespaces (List String)
                        :topFindings (List ReflectionFinding)})
(type MaintenanceCycle {:metrics MaintenanceMetrics :reflection ReflectionSummary})
(type MaintenanceHistoryInput {:namespaces (List String) :cycles (List MaintenanceCycle)
                               :limit (Optional (Int :min 0 :max 9007199254740991))})
(type MaintenanceHistoryReport {:trends MaintenanceTrendSummary :recent (List ReflectionSummary)
                                :digest ReflectionDigest})
(type ScheduledTask {:id String :namespace String :content String :tags (List String)
                     :status (Nullable String) :dueDate (Nullable String)
                     :completed (Nullable String) :description (Nullable String)
                     :salience (Float :finite true :min 0.0 :max 1.0)
                     :strength (Float :finite true :min 0.0 :max 1.0)})
(type ScheduleWindow {:namespace String :at String :taskTag String :tasks (List ScheduledTask)})
(type ScheduledTaskReview {:reminders (List String) :blockers (List ReflectionFinding)
                           :overdueCount Int})
(type ReflectionInput {:schedule ScheduleWindow :clusters (List ContradictionCluster)
                       :metrics (List MaintenanceMetrics)})
(type ReflectionReview {:summary ReflectionSummary :reminders (List String)
                        :overdueCount Int :contradictionCount Int})
(type EpistemicRecord {:row DecayRecord :semanticType String
                       :confidence (Float :finite true :min 0.0 :max 1.0)
                       :previousConfidence (Optional (Float :finite true :min 0.0 :max 1.0))
                       :supportMass (Int :min 0 :max 4294967295)
                       :conflictMass (Int :min 0 :max 4294967295)
                       :volatility (Float :finite true :min 0.0 :max 1.0)})
(type EpistemicWindow {:namespace String :records (List EpistemicRecord)})
(type EpistemicSignal {:id String :supportMass RelationCount :conflictMass RelationCount
                       :volatility Float :health Float})
(type EpistemicPhaseReport {:updatedRecords RelationCount :volatileRecords RelationCount
                            :totalSupportLinks RelationCount :totalConflictLinks RelationCount})
(type EpistemicReview {:report EpistemicPhaseReport :records (List EpistemicSignal)})
(type LifecycleWindow {:namespace String :records (List EpistemicRecord)
                       :cycle String :levelFixInterval (Optional String)
                       :decayEnabled (Optional Bool) :reflectEnabled (Optional Bool)
                       :identityTags (Optional (List String)) :nonIdentityTags (Optional (List String))})
(type LevelFixReport {:totalIdentity RelationCount :downgraded RelationCount :kept RelationCount})
(type DecayReport {:decayed RelationCount :archived RelationCount})
(type ReflectReport {:promoted RelationCount :archived RelationCount
                     :blockedConflict RelationCount :blockedVolatility RelationCount
                     :blockedIdentityThreshold RelationCount :blockedNonIdentity RelationCount})
(type LifecyclePreview {:totalRecords RelationCount :levelFix (Nullable LevelFixReport)
                        :decay DecayReport :epistemic EpistemicPhaseReport :reflect ReflectReport
                        :removedIds (List String) :records (List EpistemicRecord)})
(type ArchivalRule {:tag String :maxAgeDays (Int :min 0 :max 4294967295)
                    :keepRecent RelationCount})
(type CompletedArchivalRule {:tag String :maxAgeDays (Int :min 0 :max 4294967295)})
(type ArchivalRecord {:row DecayRecord :createdAt (Float :finite true)
                      :status (Nullable String) :timestamp (Nullable String)
                      :createdAtMetadata (Nullable String) :completedAt (Nullable String)})
(type ArchivalWindow {:namespace String :at String :records (List ArchivalRecord)
                      :rules (Optional (List ArchivalRule))
                      :completedRules (Optional (List CompletedArchivalRule))
                      :identityTags (Optional (List String))})
(type ArchivalPreview {:archived RelationCount :removedIds (List String)
                       :missingCompletionIds (List String) :records (List ArchivalRecord)})
(type ConnectionWindow {:namespace String :records (List GraphRecord)
                        :limit (Optional RelationCount)})
(type IndirectConnection {:sourceId String :viaId String :targetId String :message String})
(type ClaimWindow {:namespace String :at (Float :finite true) :records (List EpistemicRecord)})
(type ClaimGroup {:key String :namespace String :tags (List String)
                  :semanticType String :recordIds (List String)})
(type FeedbackVolatility {:namespace String :beliefId String :volatility (Float :finite true :min 0.0 :max 1.0)})
(type FeedbackBelief {:beliefId String :confidence Float :score Float :volatility Float :stability Float})
(type FeedbackEntry {:beliefId String :sourceKind (Union :policy :causal) :sourceId String
                     :reason String :deltaRequested Float :deltaApplied Float
                     :confidenceBefore Float :confidenceAfter Float
                     :volatilityBefore Float :volatilityAfter Float :volatilityDeltaApplied Float
                     :stabilityBefore Float :stabilityAfter Float :stabilityDeltaApplied Float})
(type FeedbackReview {:namespace String :at Float :beliefs (List FeedbackBelief)
                      :beliefsTouched Int :beliefsBoosted Int :beliefsDampened Int
                      :netConfidenceDelta Float :netVolatilityDelta Float :entries (List FeedbackEntry)})
(type BeliefEvidenceRecord {:record EpistemicRecord :createdAt (Float :finite true :min 0.0)})
(type BeliefRoundInput {:namespace String :at (Float :finite true :min 0.0)
                        :records (List BeliefEvidenceRecord) :contradictions (List ContradictionEdge)})
(type BeliefRoundReport {:beliefsCreated Int :beliefsPruned Int :revisions Int :resolved Int
                         :unresolved Int :totalBeliefs Int :totalHypotheses Int :churnRate Float})
(type ConceptSeedExclusion {:beliefId String :reason (Union :refutedBelief :refutedRecord :ambiguousLabel)})
(type WinnerConceptReport {:discovery ConceptDiscovery :excluded (List ConceptSeedExclusion)})
(type DiscoveryRecord {:record EpistemicRecord :createdAt (Float :finite true :min 0.0)
                       :metadataOutcome (Optional String) :claimCertainty (Optional String)
                       :relayedByModel (Optional Bool)})
(type DiscoveryInvalidation {:target CausalReference :reason String})
(type DiscoveryRetraction {:target PolicyReference :reason String})
(type DiscoveryInput {:namespace String :at (Float :finite true :min 0.0)
                      :records (List DiscoveryRecord) :contradictions (List ContradictionEdge)
                      :invalidations (Optional (List DiscoveryInvalidation))
                      :retractions (Optional (List DiscoveryRetraction))})
(type LayerDelta {:retained RelationCount :added RelationCount :dropped RelationCount :churn Float})
(type LayerStability {:belief LayerDelta :concept LayerDelta :causal LayerDelta :policy LayerDelta})
(type MaintenanceRecord {:evidence DiscoveryRecord
                         :lastActivated (Float :finite true :min 0.0)
                         :activationVelocity (Float :finite true :min 0.0)
                         :status (Nullable String) :timestamp (Nullable String)
                         :createdAtMetadata (Nullable String) :completedAt (Nullable String)
                         :dueDate (Nullable String) :description (Nullable String)
                         :completed (Nullable String)})
(type PostDiscoveryWindow {:namespace String :at String :records (List MaintenanceRecord)
                           :contradictions (List ContradictionEdge) :taskTag (Optional String)
                           :consolidationEnabled (Optional Bool) :synthesisEnabled (Optional Bool)
                           :archivalEnabled (Optional Bool) :identityTags (Optional (List String))
                           :rules (Optional (List ArchivalRule))
                           :completedRules (Optional (List CompletedArchivalRule))})
(type PostDiscoveryPreview {:consolidation ConsolidationReport :archived RelationCount
                            :archivedIds (List String) :missingCompletionIds (List String)
                            :removedIds (List String) :records (List MaintenanceRecord)
                            :tasks ScheduledTaskReview :connections (List IndirectConnection)})
(type ReflexCoordinates {:x (Float :finite true) :y (Float :finite true) :z (Float :finite true)})
(type ReflexPayload {:record MemoryRecord :identity Bool :intensity (Float :finite true)
                     :coords (Nullable ReflexCoordinates) :docId String})
(type ReflexQuery {:namespace String :text String :identity Bool :at (Float :finite true)})
(type SemanticLearningConfig {:namespace String :minCooccurrence (Optional Int) :maxPairs (Optional Int)})
(type WordCoactivation {:namespace String :left (List String) :right (List String)})
(type SemanticVocabulary {:namespace String :known (List SynonymPair)})
(type SynonymProposal {:pair SynonymPair :observations Int})
(type SemanticLearningPreview {:namespace String :cycle String :trackedPairs Int :limited Bool
                              :proposals (List SynonymProposal)})
(type LearnedPair {:token String :canonical String})
(type LearnedOrigin (Union :seed :temporal :dna_layer :time_window :multi_source))
(type LearnedEntry {:token String :canonical String :source LearnedOrigin
                    :confidence (Float :finite true :min 0.0 :max 1.0)
                    :observations (Int :min 1 :max 4294967295)
                    :discoveredAt (Float :finite true :min 0.0)
                    :lastConfirmed (Float :finite true :min 0.0)})
(type LearnedMapSnapshot {:namespace String :version (Int :min 1 :max 1)
                          :entries (List LearnedEntry) :totalCycles String
                          :lastCycle (Float :finite true :min 0.0)})
(type LearnedMapSettings {:namespace String :maxLearnedPairs (Optional (Int :min 0 :max 50000))
                          :minConfidence (Optional (Float :finite true :min 0.0 :max 1.0))})
(type LearnedSeedBatch {:namespace String :at (Float :finite true :min 0.0) :pairs (List LearnedPair)})
(type LearningHeader {:record MemoryRecord :dna String :timestamp (Float :finite true)
                      :nextId (Nullable String) :sdrIndices (List (Int :min 0 :max 65535))})
(type LearningWindow {:namespace String :at (Float :finite true)
                      :headers (List LearningHeader)
                      :minCooccurrence (Optional (Int :min 1 :max 4294967295))
                      :maxSdrTanimotoForGap (Optional (Float :finite true :min 0.0 :max 1.0))
                      :temporalWindowSecs (Optional (Float :finite true :min 0.0))
                      :maxTokensPerRecord (Optional (Int :min 1 :max 500))
                      :minTokenLength (Optional (Int :min 1 :max 9007199254740991))})
(type LearningGap {:leftId String :rightId String :support Int :tanimoto Float
                   :temporal Bool :dnaLayer Bool :timeWindow Bool})
(type LearningCandidate {:token String :canonical String :confidence Float
                        :source (Union :temporal :dna_layer :time_window :multi_source)
                        :evidence LearningGap})
(type LearningConflict {:token String :alternatives (List LearningCandidate)})
(type CandidatePreview {:namespace String :at Float :cooccurrencePairs Int
                        :gapsFound Int :inspected (List LearningGap)
                        :ambiguous (List LearningConflict) :candidates (List LearningCandidate)})
(type LearningReview {:namespace String :at (Float :finite true :min 0.0)
                     :previousCycles String :approved (List LearningCandidate)
                     :confidenceBoost (Optional (Float :finite true :min 0.0 :max 1.0))
                     :confidenceDecay (Optional (Float :finite true :min 0.0 :max 1.0))
                     :minConfidence (Optional (Float :finite true :min 0.0 :max 1.0))
                     :maxLearnedPairs (Optional (Int :min 0 :max 50000))})
(type LearningDisagreement {:existing LearnedPair :proposal LearningCandidate})
(type LearningCyclePreview {:discovery CandidatePreview :next LearnedMapSnapshot
                           :newPairs Int :confirmedPairs Int :decayedPairs Int :totalActive Int
                           :expired (List String) :evicted (List String)
                           :protectedSeeds (List String) :conflicts (List LearningDisagreement)})
(type RerankCausality {:mode CausalEvidenceMode :patterns (List CausalPattern)})
(type RerankEvidence {:namespace String :at (Float :finite true :min 0.0)
                       :records (List MemoryRecord) :beliefs (Optional (List BeliefResolution))
                       :verdicts (Optional (List WinnerVerdict))
                       :concepts (Optional (List ConceptCandidate))
                       :causal (Optional RerankCausality) :hints (Optional (List PolicyHint))})
(type RerankReport {:layer (Union :belief :concept :causal :policy) :wasApplied Bool :skipReason String
                     :recordsMoved Int :maxUpShift Int :maxDownShift Int
                     :averageMultiplier Float :coverage Float :topKOverlap Float})
(type RerankPreview {:hits (List Hit) :reports (List RerankReport)})
(type ExperienceSource (Union :world_fact :human_statement :model_inference :internal_hypothesis))
(type GeneratedClaimInput {:certainty ClaimCertainty :level (Int :min 1 :max 4)
                           :confidence (Optional (Float :finite true :min 0.0 :max 1.0))
                           :contradictsRecordedBelief Bool})
(type GeneratedClaimAssessment {:baseConfidence Float :confidence Float :level Int
                                :passesContradictionGuard Bool :volatilityDelta Float})
(error ClassificationError {:reason String})
(error EmbeddingError {:reason String})
(error StorageError {:reason String})
(error AlgorithmError {:reason String})

(service AuraLLM
  (: embed (-> String EmbedKind (Effect (Option (List Float)) [EmbeddingError]))))
(type MaintenanceRequest {:window PostDiscoveryWindow :cycle String
                          :levelFixInterval (Optional String)
                          :decayEnabled (Optional Bool) :reflectEnabled (Optional Bool)
                          :insightsEnabled (Optional Bool)
                          :nonIdentityTags (Optional (List String))
                          :invalidations (Optional (List DiscoveryInvalidation))
                          :retractions (Optional (List DiscoveryRetraction))})
(type MaintenanceInitial {:current PostDiscoveryWindow :lifecycle LifecyclePreview
                          :insights (Nullable InsightReport)})
(type MaintenanceDiscovery {:belief BeliefRoundReport :concept WinnerConceptReport
                            :causal CausalDiscovery :policy PolicyDiscovery
                            :feedback FeedbackReview :stability LayerStability})
(type MaintenanceReport {:lifecycle LifecyclePreview :insights (Nullable InsightReport)
                         :discovery MaintenanceDiscovery :post PostDiscoveryPreview
                         :removedIds (List String) :inspection BeliefInspection
                         :hints (List SurfacedPolicyHint) :current MaintenanceCycle
                         :history MaintenanceHistoryReport})
(service AuraMaintenance
  (: initializeCycle (-> MaintenanceRequest (Effect MaintenanceInitial [AlgorithmError])))
  (: discoverCycle (-> MaintenanceInitial (Effect MaintenanceDiscovery [AlgorithmError])))
  (: finishCycle (-> MaintenanceInitial (Effect PostDiscoveryPreview [AlgorithmError])))
  (: summarizeCycle (-> MaintenanceInitial MaintenanceDiscovery PostDiscoveryPreview (Effect MaintenanceReport [AlgorithmError]))))

(: maintenancePass (-> MaintenanceRequest (Effect MaintenanceReport [AlgorithmError] [AuraMaintenance.initializeCycle AuraMaintenance.discoverCycle AuraMaintenance.finishCycle AuraMaintenance.summarizeCycle])))
(define maintenancePass [input]
  (let [initial (AuraMaintenance.initializeCycle input)]
    (let [discovery (AuraMaintenance.discoverCycle initial)]
      (let [post (AuraMaintenance.finishCycle initial)]
        (AuraMaintenance.summarizeCycle initial discovery post)))))
(service AuraClaimClassifier
  (: classifyClaim (-> String (Effect (Option ClaimCertainty) [ClassificationError]))))
(service AuraGraphWriter
  (: append (-> GraphFrame (Effect Unit [StorageError]))))
(service AuraWriter
  (: save (-> MemoryRecord (Effect MemoryRecord [StorageError]))))
(service AuraLexical
  (: search (-> RecallQuery (Effect (List Hit) [StorageError AlgorithmError]))))
(service AuraProvenance
  (: adjust (-> (List Hit) (Effect (List ProvenanceHit) [AlgorithmError]))))
(service AuraFeedback
  (: submit (-> String String Bool (Effect Bool [StorageError])))
  (: stats (-> String String (Effect (Option MemoryFeedback) [StorageError]))))
(service AuraTimeline
  (: searchStructured (-> StructuredQuery (Effect (List Hit) [StorageError AlgorithmError])))
  (: searchAsOf (-> RecallQuery (Effect (List Hit) [StorageError AlgorithmError])))
  (: searchAt (-> RecallQuery (Effect (List Hit) [StorageError AlgorithmError])))
  (: activate (-> (List Hit) (Option String) (Effect (List Hit) [StorageError])))
  (: endSession (-> String (Effect (Option RecallSessionStats) [StorageError])))
  (: cleanupStaleSessions (-> (Effect Unit [StorageError])))
  (: writeStamp (-> String String (Effect (Option WriteStamp) [StorageError])))
  (: activity (-> String String (Effect (Option MemoryActivity) [StorageError]))))
(service AuraAlgorithm
  (: rank (-> (List MemoryRecord) RecallQuery (Effect (List Hit) [AlgorithmError])))
  (: pack (-> (List Hit) String Int (Effect Capsule [AlgorithmError]))))

(: consultClaim (-> String (Effect (Option ClaimCertainty) [ClassificationError] [AuraClaimClassifier.classifyClaim])))
(define consultClaim [text] (AuraClaimClassifier.classifyClaim text))

(: appendGraphFrame (-> GraphFrame (Effect Unit [StorageError] [AuraGraphWriter.append])))
(define appendGraphFrame [frame] (AuraGraphWriter.append frame))

(: remember (-> MemoryRecord (Effect MemoryRecord [StorageError] [AuraWriter.save])))
(define remember [record] (AuraWriter.save record))

(: recall (-> RecallQuery (Effect (List Hit) [StorageError AlgorithmError] [AuraLexical.search])))
(define recall [request] (AuraLexical.search request))

(: recallAsOf (-> RecallQuery (Effect (List Hit) [StorageError AlgorithmError] [AuraTimeline.searchAsOf])))
(define recallAsOf [request] (AuraTimeline.searchAsOf request))

(: recallAt (-> RecallQuery (Option String) (Effect (List Hit) [StorageError AlgorithmError] [AuraTimeline.searchAt AuraTimeline.activate])))
(define recallAt [request session]
  (let [hits (AuraTimeline.searchAt request)]
    (AuraTimeline.activate hits session)))

(: recallProvenanceRanked (-> StructuredQuery (Option String) (Effect (List ProvenanceHit) [StorageError AlgorithmError] [AuraTimeline.searchStructured AuraTimeline.activate AuraProvenance.adjust])))
(define recallProvenanceRanked [request session]
  (let [hits (AuraTimeline.searchStructured request)]
    (let [page (AuraTimeline.activate hits session)]
      (AuraProvenance.adjust page))))

(: endSession (-> String (Effect (Option RecallSessionStats) [StorageError] [AuraTimeline.endSession])))
(define endSession [session] (AuraTimeline.endSession session))

(: cleanupStaleSessions (-> (Effect Unit [StorageError] [AuraTimeline.cleanupStaleSessions])))
(define cleanupStaleSessions [] (AuraTimeline.cleanupStaleSessions))

(: recordFeedback (-> String String Bool (Effect Bool [StorageError] [AuraFeedback.submit])))
(define recordFeedback [scope id useful] (AuraFeedback.submit scope id useful))

(: memoryFeedback (-> String String (Effect (Option MemoryFeedback) [StorageError] [AuraFeedback.stats])))
(define memoryFeedback [scope id] (AuraFeedback.stats scope id))

(: memoryActivity (-> String String (Effect (Option MemoryActivity) [StorageError] [AuraTimeline.activity])))
(define memoryActivity [namespace id] (AuraTimeline.activity namespace id))

(: memoryWriteStamp (-> String String (Effect (Option WriteStamp) [StorageError] [AuraTimeline.writeStamp])))
(define memoryWriteStamp [scope id] (AuraTimeline.writeStamp scope id))

(: contextCapsule (-> RecallQuery Int (Effect Capsule [StorageError AlgorithmError] [AuraLexical.search AuraAlgorithm.pack])))
(define contextCapsule [request budget]
  (let [hits (recall request)]
    (AuraAlgorithm.pack hits request.namespace budget)))

(export MemoryRecord RecallQuery StructuredQuery Hit ProvenanceHit ProvenanceKind CapsuleEntry Capsule StorageError AlgorithmError MemoryActivity MemoryDynamicsInput MemoryLevel RouteStateClass PromotionBlock MemoryDynamics WriteStamp EmbedKind EmbeddingError ClaimCertainty ClaimAssessment HypothesisEvidence HypothesisInput BeliefHypothesis ContradictionEdge PreviousWinner BeliefInput BeliefState BeliefResolution BeliefRecordTags BeliefObservation BeliefInspectionInput BeliefVolatilityBands BeliefInstabilitySummary ContradictionCluster BeliefInspection WorldVerdict ScopedVerdict ConsequencePolarity LinkedConsequence RefutationCorrection VerdictPreview ConsequencePreview ConceptBelief ConceptInput ConceptState ConceptCandidate ConceptDiscovery ConceptSurfaceMode ConceptSurfaceOptions SurfacedConcept TemporalResolution SemanticConfig SemanticExpansion Outcome OutcomeEvidence OutcomeSignals CausalEvidenceMode CausalEdgeKind CausalEvidence CausalAssessment CausalRecord CausalSupport CausalScoreInput CausalScore CausalLinks CausalWindow CausalEdge CausalExtraction CausalPattern CausalDiscovery CausalReference CausalInvalidation CausalRemoval PolicyActionKind PolicyPolarity PolicyEvidence PolicyAssessment PolicyOrigin WinnerVerdict PolicyInput PolicyHint PolicyDiscovery SurfacedPolicyHint PolicyReference PolicyRetraction InsightPhase InsightSeverity InsightEvidence Insight InsightRecord InsightWindow InsightBudget InsightReport MaintenanceMetrics MaintenanceTrendSnapshot MaintenanceTrendSummary ReflectionSeverity ReflectionFinding ReflectionJobReport ReflectionSummary ReflectionKindSummary ReflectionDigest MaintenanceCycle MaintenanceHistoryInput MaintenanceHistoryReport ScheduledTask ScheduleWindow ScheduledTaskReview ReflectionInput ReflectionReview EpistemicRecord EpistemicWindow EpistemicSignal EpistemicPhaseReport EpistemicReview LifecycleWindow LevelFixReport DecayReport ReflectReport LifecyclePreview ArchivalRule CompletedArchivalRule ArchivalRecord ArchivalWindow ArchivalPreview ConnectionWindow IndirectConnection ClaimWindow ClaimGroup FeedbackVolatility FeedbackBelief FeedbackEntry FeedbackReview BeliefEvidenceRecord BeliefRoundInput BeliefRoundReport ConceptSeedExclusion WinnerConceptReport DiscoveryRecord DiscoveryInvalidation DiscoveryRetraction DiscoveryInput LayerDelta LayerStability MaintenanceRecord PostDiscoveryWindow PostDiscoveryPreview ReflexCoordinates ReflexPayload ReflexQuery SemanticLearningConfig WordCoactivation SemanticVocabulary SynonymProposal SemanticLearningPreview LearnedPair LearnedOrigin LearnedEntry LearnedMapSnapshot LearnedMapSettings LearnedSeedBatch LearningHeader LearningWindow LearningGap LearningCandidate LearningConflict CandidatePreview LearningReview LearningDisagreement LearningCyclePreview RerankCausality RerankEvidence RerankReport RerankPreview ExperienceSource GeneratedClaimInput GeneratedClaimAssessment ClassificationError MaintenanceRequest MaintenanceInitial MaintenanceDiscovery MaintenanceReport AuraMaintenance maintenancePass AuraClaimClassifier consultClaim AuraLLM AuraWriter AuraLexical AuraTimeline AuraProvenance AuraAlgorithm remember recall recallAsOf recallAt recallProvenanceRanked memoryActivity memoryWriteStamp contextCapsule endSession cleanupStaleSessions RelationCount RecallSessionStats StructuralRelation RelationEdge RelationDigest EntityDigest EntityRelationEdge EntityGraphNeighbor EntityGraphDigest FamilyRelationMember FamilyGraphSnapshot PersonDigest ProjectGraphSnapshot ProjectStatusSnapshot ProjectTimelineEntry ProjectTimelineSnapshot ProjectDigest GraphConnection GraphConnectionType GraphRecord ConsolidationFailure ConsolidationReport DecayRecord DecayPreview GraphMutationKind GraphMutation GraphFrame AuraGraphWriter appendGraphFrame SynonymPair SimilarMemoryPair MemoryFeedback AuraFeedback recordFeedback memoryFeedback)
