(type MemoryRecord {:id String :namespace String :content String :tags (Optional (List String))
                    :validFrom (Optional (Float :finite true)) :validUntil (Optional (Float :finite true))})
(type RecallQuery {:namespace String :query String :at (Float :finite true) :limit (Int :min 1 :max 100)})
(type Hit {:record MemoryRecord :score Float})
(type CapsuleEntry {:id String :content String :estimatedTokens Int :truncated Bool})
(type Capsule {:namespace String :tokenBudget Int :estimatedTokens Int
               :entries (List CapsuleEntry) :omittedCount Int})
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
(service AuraAlgorithm
  (: rank (-> (List MemoryRecord) RecallQuery (Effect (List Hit) [AlgorithmError])))
  (: pack (-> (List Hit) String Int (Effect Capsule [AlgorithmError]))))

(: remember (-> MemoryRecord (Effect MemoryRecord [StorageError] [AuraWriter.save])))
(define remember [record] (AuraWriter.save record))

(: recall (-> RecallQuery (Effect (List Hit) [StorageError AlgorithmError] [AuraLexical.search])))
(define recall [request] (AuraLexical.search request))

(: contextCapsule (-> RecallQuery Int (Effect Capsule [StorageError AlgorithmError] [AuraLexical.search AuraAlgorithm.pack])))
(define contextCapsule [request budget]
  (let [hits (recall request)]
    (AuraAlgorithm.pack hits request.namespace budget)))

(export MemoryRecord RecallQuery Hit CapsuleEntry Capsule StorageError AlgorithmError EmbedKind EmbeddingError AuraLLM AuraWriter AuraLexical AuraAlgorithm remember recall contextCapsule)
