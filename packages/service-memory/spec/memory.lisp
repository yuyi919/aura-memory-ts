(type MemoryRecord {:id String :namespace String :content String :tags (Optional (List String))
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
(type WriteStamp {:source String :sourceType String :verified Bool :trustScoreText String
                  :volatility String :timestamp String :channel (Optional String)})
(type EmbedKind (Union :document :query))
(error EmbeddingError {:reason String})
(error StorageError {:reason String})
(error AlgorithmError {:reason String})

(service AuraLLM
  (: embed (-> String EmbedKind (Effect (Option (List Float)) [EmbeddingError]))))
(service AuraWriter
  (: save (-> MemoryRecord (Effect MemoryRecord [StorageError]))))
(service AuraLexical
  (: search (-> RecallQuery (Effect (List Hit) [StorageError AlgorithmError]))))
(service AuraProvenance
  (: adjust (-> (List Hit) (Effect (List ProvenanceHit) [AlgorithmError]))))
(service AuraTimeline
  (: searchStructured (-> StructuredQuery (Effect (List Hit) [StorageError AlgorithmError])))
  (: searchAsOf (-> RecallQuery (Effect (List Hit) [StorageError AlgorithmError])))
  (: searchAt (-> RecallQuery (Effect (List Hit) [StorageError AlgorithmError])))
  (: activate (-> (List Hit) (Effect (List Hit) [StorageError])))
  (: writeStamp (-> String String (Effect (Option WriteStamp) [StorageError])))
  (: activity (-> String String (Effect (Option MemoryActivity) [StorageError]))))
(service AuraAlgorithm
  (: rank (-> (List MemoryRecord) RecallQuery (Effect (List Hit) [AlgorithmError])))
  (: pack (-> (List Hit) String Int (Effect Capsule [AlgorithmError]))))

(: remember (-> MemoryRecord (Effect MemoryRecord [StorageError] [AuraWriter.save])))
(define remember [record] (AuraWriter.save record))

(: recall (-> RecallQuery (Effect (List Hit) [StorageError AlgorithmError] [AuraLexical.search])))
(define recall [request] (AuraLexical.search request))

(: recallAsOf (-> RecallQuery (Effect (List Hit) [StorageError AlgorithmError] [AuraTimeline.searchAsOf])))
(define recallAsOf [request] (AuraTimeline.searchAsOf request))

(: recallAt (-> RecallQuery (Effect (List Hit) [StorageError AlgorithmError] [AuraTimeline.searchAt AuraTimeline.activate])))
(define recallAt [request]
  (let [hits (AuraTimeline.searchAt request)]
    (AuraTimeline.activate hits)))

(: recallProvenanceRanked (-> StructuredQuery (Effect (List ProvenanceHit) [StorageError AlgorithmError] [AuraTimeline.searchStructured AuraTimeline.activate AuraProvenance.adjust])))
(define recallProvenanceRanked [request]
  (let [hits (AuraTimeline.searchStructured request)]
    (let [page (AuraTimeline.activate hits)]
      (AuraProvenance.adjust page))))

(: memoryActivity (-> String String (Effect (Option MemoryActivity) [StorageError] [AuraTimeline.activity])))
(define memoryActivity [namespace id] (AuraTimeline.activity namespace id))

(: memoryWriteStamp (-> String String (Effect (Option WriteStamp) [StorageError] [AuraTimeline.writeStamp])))
(define memoryWriteStamp [scope id] (AuraTimeline.writeStamp scope id))

(: contextCapsule (-> RecallQuery Int (Effect Capsule [StorageError AlgorithmError] [AuraLexical.search AuraAlgorithm.pack])))
(define contextCapsule [request budget]
  (let [hits (recall request)]
    (AuraAlgorithm.pack hits request.namespace budget)))

(export MemoryRecord RecallQuery StructuredQuery Hit ProvenanceHit ProvenanceKind CapsuleEntry Capsule StorageError AlgorithmError MemoryActivity WriteStamp EmbedKind EmbeddingError AuraLLM AuraWriter AuraLexical AuraTimeline AuraProvenance AuraAlgorithm remember recall recallAsOf recallAt recallProvenanceRanked memoryActivity memoryWriteStamp contextCapsule)
