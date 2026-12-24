(type MemoryRecord {:id String :namespace String :content String
                    :validFrom (Optional (Float :finite true)) :validUntil (Optional (Float :finite true))})
(type RecallQuery {:namespace String :query String :at (Float :finite true) :limit (Int :min 1 :max 100)})
(type Hit {:record MemoryRecord :score Float})
(type CapsuleEntry {:id String :content String :estimatedTokens Int :truncated Bool})
(type Capsule {:namespace String :tokenBudget Int :estimatedTokens Int
               :entries (List CapsuleEntry) :omittedCount Int})
(error StorageError {:reason String})
(error AlgorithmError {:reason String})

(service AuraStorage
  (: save (-> MemoryRecord (Effect MemoryRecord [StorageError])))
  (: read (-> String (Effect (List MemoryRecord) [StorageError]))))
(service AuraAlgorithm
  (: rank (-> (List MemoryRecord) RecallQuery (Effect (List Hit) [AlgorithmError])))
  (: pack (-> (List Hit) String Int (Effect Capsule [AlgorithmError]))))

(: remember (-> MemoryRecord (Effect MemoryRecord [StorageError] [AuraStorage.save])))
(define remember [record] (AuraStorage.save record))

(: recall (-> RecallQuery (Effect (List Hit) [StorageError AlgorithmError] [AuraStorage.read AuraAlgorithm.rank])))
(define recall [request]
  (let [records (AuraStorage.read request.namespace)]
    (AuraAlgorithm.rank records request)))

(: contextCapsule (-> RecallQuery Int (Effect Capsule [StorageError AlgorithmError] [AuraStorage.read AuraAlgorithm.rank AuraAlgorithm.pack])))
(define contextCapsule [request budget]
  (let [hits (recall request)]
    (AuraAlgorithm.pack hits request.namespace budget)))

(export MemoryRecord RecallQuery Hit CapsuleEntry Capsule StorageError AlgorithmError AuraStorage AuraAlgorithm remember recall contextCapsule)
