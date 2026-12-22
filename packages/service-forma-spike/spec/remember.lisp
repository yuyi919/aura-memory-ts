(type MemoryId (Brand String))
(type RememberInput {:id MemoryId :note (Optional String)})
(error StorageError {:reason String})
(service Storage (: save (-> RememberInput (Effect MemoryId [StorageError]))))

(: remember (-> RememberInput (Effect MemoryId [StorageError] [Storage.save])))
(define remember [input] (Storage.save input))

(export MemoryId RememberInput StorageError Storage remember)
