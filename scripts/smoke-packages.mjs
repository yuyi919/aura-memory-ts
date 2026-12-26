import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import {
  realpathSync,
  symlinkSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { createRequire, isBuiltin } from "node:module"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { build } from "vite-plus"

const root = fileURLToPath(new URL("../", import.meta.url))
const stage = mkdtempSync(join(tmpdir(), "workspace library consumer-"))
// The isolated consumer gets only the generated manifest and dist, no workspace symlinks or src.
function stageLibrary(folder, internalModule) {
  const source = join(root, "packages", folder)
  const pkg = JSON.parse(readFileSync(join(source, "package.json"), "utf8"))
  assert.equal(pkg.exports["."], "./dist/index.mjs")
  assert.ok(!Object.hasOwn(pkg.exports, `./${internalModule}`))
  const dest = join(stage, "node_modules", pkg.name)
  mkdirSync(dest, { recursive: true })
  cpSync(join(source, "package.json"), join(dest, "package.json"))
  cpSync(join(source, "dist"), join(dest, "dist"), { recursive: true })
  assert.match(
    readFileSync(join(dest, "dist", "index.mjs"), "utf8"),
    new RegExp(`\\./${internalModule}\\.mjs`),
  )
  // Resolve declared third-party packages without linking workspace source.
  for (const [name, spec] of Object.entries(pkg.dependencies ?? {})) {
    if (spec === "workspace:*") {
      // Resolve only the artifact already staged by the consumer.
      const entry = join(stage, "node_modules", name)
      assert.equal(JSON.parse(readFileSync(join(entry, "package.json"), "utf8")).name, name)
      continue
    }
    const link = join(dest, "node_modules", name)
    mkdirSync(dirname(link), { recursive: true })
    symlinkSync(realpathSync(join(source, "node_modules", name)), link, "junction")
  }
  return JSON.stringify(pkg.name)
}

try {
  const contract = stageLibrary("contract", "todo")
  const shared = stageLibrary("shared", "label")
  const memory = stageLibrary("service-memory", "client")
  const sqlite = stageLibrary("infra-storage-node", "sqlite")
  // A consumer composing a storage Layer imports the same Effect as the memory package.
  symlinkSync(
    realpathSync(join(root, "packages/service-memory/node_modules/effect")),
    join(stage, "node_modules/effect"),
    "junction",
  )
  const preload = join(stage, "before-import.mjs")
  writeFileSync(
    preload,
    `
    import assert from "node:assert/strict"
    let reads=0
    const keys=["identityTags","nonIdentityTags"]
    for(const key of keys)Object.defineProperty(Object.prototype,key,{configurable:true,get(){reads++;return new Set()}})
    let memoryPackage
    try {memoryPackage=await import(${memory})}
    finally {for(const key of keys)Reflect.deleteProperty(Object.prototype,key)}
    const row=(id,tag,level,strength)=>({
      row:{graph:{record:{id,content:id,namespace:"ops",tags:[tag]},level,strength,sourceType:"recorded",
         activationCount:20,connections:[],connectionTypes:[]},pinned:false,archiveProtected:false,supersededAt:null},
      semanticType:"fact",confidence:1,supportMass:0,conflictMass:0,volatility:0
    })
    const records=[row("a","user-profile",1,0.01),row("b","cache",3,1)]
    const preview=memoryPackage.previewMaintenanceLifecycle({namespace:"ops",cycle:"1",records,decayEnabled:false})
    assert.deepEqual(preview.removedIds,[])
    assert.equal(preview.reflect.blockedNonIdentity,1)
    const profile=row("p","user-profile",2,1).row
    const archive=memoryPackage.previewMaintenanceArchival({namespace:"ops",at:"2026-01-01T00:00:00Z",
      records:[{row:{...profile,graph:{...profile.graph,salience:0}},createdAt:0,createdAtMetadata:null,status:null,timestamp:null,completedAt:null}],
      rules:[{tag:"user-profile",maxAgeDays:0,keepRecent:0}]})
    assert.deepEqual(archive.removedIds,[])
    assert.equal(reads,0)
  `,
  )
  execFileSync(process.execPath, [preload], { cwd: stage, stdio: "inherit" })
  const runtime = join(stage, "consumer.mjs")
  const types = join(stage, "consumer.mts")
  writeFileSync(
    runtime,
    `
    import assert from "node:assert/strict"
    import { contract } from ${contract}
    import { normalizeLabel } from ${shared}
    assert.equal(normalizeLabel("  Ada  "), "Ada")
    assert.ok(contract.create && contract.list)
    import { Effect, Layer, Option } from "effect"
    import { Bm25Algorithm, createMemory, InMemoryStorage, LLM, Storage, withEmbeddings, makeMultiSignalAlgorithm } from ${memory}
    import { sqliteStorage } from ${sqlite}
    import { findSimilarMemoryPairs, makeStructuralGraph, makeMaintenanceGraph } from ${memory}
    const scoped = [
      {record:{id:"p",namespace:"lab",content:"x",tags:["user-profile","route"]}},
      {record:{id:"m",namespace:"lab",content:"x"},familyRelation:"family.sister"},
    ]
    const pairs = findSimilarMemoryPairs("lab", scoped.map(({record}) => record),1)
    assert.deepEqual(pairs,[{left:"m",right:"p",score:1}])
    assert.throws(()=>findSimilarMemoryPairs("other",scoped.map(({record})=>record),1))
    import { describeMemoryLevel, inspectMemoryDynamics } from ${memory}
    import { GateRegistry, isRetentionActive } from ${memory}
    assert.equal(GateRegistry.BELIEF_CHURN_STABLE_MAX,Math.fround(0.1))
    assert.equal(Object.isFrozen(GateRegistry),true)
    import { SalienceScorer } from ${memory}
    const salience = new SalienceScorer()
    assert.equal(salience.computeSalience("a b b").entropy,0.9182958006858826)
    assert.equal(salience.computeSalience("Hello world",[0,1]).total,0.75)
    assert.equal(salience.isSafetyCritical("Key"),true)
    assert.equal(isRetentionActive(),false)
    assert.equal(isRetentionActive({maxRecords:0xffff_ffff_ffff_ffffn}),true)
    assert.throws(()=>isRetentionActive({maxRecords:2**53}))
    assert.equal(isRetentionActive(Object.create({maxRecords:1})),false)
    assert.throws(()=>isRetentionActive({maxRecords:undefined}))
    assert.equal(describeMemoryLevel(3).tier,"core")
    assert.equal(describeMemoryLevel(4).next,null)
    const review = {level:3,pinned:false,activationCount:20,connectionCount:0,strength:0.9,
      salience:0,tags:["consequence-refute"],volatility:0.2,conflictMass:0,semanticType:"fact"}
    const assessment = inspectMemoryDynamics(review)
    assert.equal(assessment.autoPromotionBlock,"high_volatility")
    assert.equal(assessment.routeStrength,Math.fround(0.9))
    assert.equal(inspectMemoryDynamics({...review,volatility:0}).canAutoPromote,true)
    assert.throws(()=>inspectMemoryDynamics({...review,level:0}))
    const batches = []
    const maintenance = makeMaintenanceGraph("lab",scoped.map(({record})=>({
      record,level:1,sourceType:"recorded",strength:0.5,activationCount:1,connections:[],connectionTypes:[],
    })),frame=>Effect.sync(()=>{batches.push(frame)}))
    await Effect.runPromise(maintenance.apply({kind:"merge",keepId:"p",removeId:"m"},"compat"))
    assert.deepEqual(batches[0].deletes,["m"])
    assert.equal(batches[0].upserts[0].activationCount,2)
    assert.deepEqual([...maintenance.snapshot().ngram],["p"])
    import { previewMemoryDecay } from ${memory}
    const merged = maintenance.snapshot().records[0]
    const original = {...merged,salience:1,record:{...merged.record,pinned:false}}
    const duplicate = {...original,strength:1,record:{...original.record,id:"copy"}}
    const journal = []
    const reviewGraph = makeMaintenanceGraph("lab",[original,duplicate],
      frame=>Effect.sync(()=>{journal.push(frame)}))
    assert.deepEqual(await Effect.runPromise(reviewGraph.consolidate()),
      {checked:1,merged:1,mergedIds:["p"],failures:[]})
    assert.deepEqual(journal.map(frame=>frame.deletes),[["p"]])
    assert.equal(reviewGraph.snapshot().records[0].record.id,"copy")
    assert.equal(reviewGraph.snapshot().records[0].salience,1)
    const historical = {graph:original,pinned:false,supersededAt:null,archiveProtected:false}
    const weak = {...historical,graph:{...original,strength:0.01}}
    const pending = previewMemoryDecay("lab",[weak])
    assert.deepEqual(pending.archivedIds,["p"])
    assert.equal(previewMemoryDecay("lab",[{...weak,supersededAt:0}]).archived,0)
    assert.throws(()=>previewMemoryDecay("other",[weak]))
    import { detectHealthInsights } from ${memory}
    const atRisk={...weak,graph:{...original,level:1,strength:0.1,record:{...original.record,tags:[]}}}
    assert.deepEqual(detectHealthInsights("lab",[atRisk])[0].recordIds,["p"])
    assert.deepEqual(detectHealthInsights("lab",[{...atRisk,archiveProtected:true}]),[])
    import {reviewEpistemicSignals} from ${memory}
    const epistemicRow={row:atRisk,semanticType:"fact",confidence:1,previousConfidence:0,supportMass:0,conflictMass:0,volatility:0}
    const epistemicView=reviewEpistemicSignals({namespace:"lab",records:[epistemicRow]})
    assert.equal(epistemicView.records[0].volatility,Math.fround(0.3))
    assert.equal(epistemicView.report.volatileRecords,1)
    import {previewMaintenanceLifecycle} from ${memory}
    const cyclePreview=previewMaintenanceLifecycle({namespace:"lab",cycle:"18446744073709551615",levelFixInterval:"3",records:[epistemicRow],decayEnabled:false})
    import {discoverCrossConnections} from ${memory}
    const directed=(id,targets)=>({...atRisk.graph,record:{namespace:"lab",id,content:id},connections:targets.map(id=>({id,weight:1})),connectionTypes:[]})
    const linkWindow={namespace:"lab",records:[directed("x",["y"]),directed("y",["z"]),directed("z",[])]}
    assert.deepEqual(discoverCrossConnections(linkWindow),[{sourceId:"x",viaId:"y",targetId:"z",message:"x → y → z (indirect connection)"}])
    assert.throws(()=>discoverCrossConnections({...linkWindow,namespace:"other"}))
    import {groupMaintenanceClaims} from ${memory}
    const statement=(id,content)=>({...epistemicRow,row:{...atRisk,graph:{...atRisk.graph,record:{id,namespace:"lab",content,tags:["topic"]}}}})
    const claimBatch={namespace:"lab",at:100,records:["y","x"].map(id=>statement(id,"星空观测笔记"))}
    assert.deepEqual(groupMaintenanceClaims(claimBatch).map(group=>group.recordIds),[["x","y"]])
    assert.throws(()=>groupMaintenanceClaims({...claimBatch,namespace:"other"}))
    import {BeliefRound} from ${memory}
    const roundInput={...claimBatch,records:claimBatch.records.map(record=>({record,createdAt:10})),contradictions:[]}
    const priorRound=new BeliefRound(roundInput)
    assert.equal(priorRound.report.beliefsCreated,1)
    const approvedWinners=priorRound.beliefs.map(({namespace,beliefId,winnerId})=>({namespace,beliefId,winnerId,worldVerdict:"Confirmed"}))
    assert.deepEqual(priorRound.discoverConcepts(approvedWinners).discovery.candidates,[])
    assert.throws(()=>priorRound.discoverConcepts([]))
    assert.equal(new BeliefRound(roundInput,priorRound).beliefs[0].stability,2)
    assert.throws(()=>new BeliefRound(roundInput,{...priorRound}))
    import {DiscoveryRound} from ${memory}
    const combinedRound=new DiscoveryRound(roundInput,()=>approvedWinners)
    assert.equal(new DiscoveryRound(roundInput,()=>approvedWinners,combinedRound).stability.belief.retained,1)
    assert.deepEqual(combinedRound.surfacePolicyHints(),[])
    assert.throws(()=>new DiscoveryRound(roundInput,()=>[]))
    assert.equal("readDiscovery" in (await import(${memory})),false)
    assert.equal("groupClaimRows" in (await import(${memory})),false)
    assert.equal("clusterSdr" in (await import(${memory})),false)
    assert.equal(cyclePreview.levelFix.totalIdentity,0)
    assert.equal(cyclePreview.records[0].volatility,Math.fround(0.3))
    assert.equal(Object.hasOwn(cyclePreview.records[0],"previousConfidence"),false)
    import {previewMaintenanceArchival} from ${memory}
    const archivalRow={...atRisk,graph:{...atRisk.graph,record:{...atRisk.graph.record,tags:["todo-item"]},salience:0}}
    const closed={row:archivalRow,status:"done",createdAt:0,createdAtMetadata:null,timestamp:null,completedAt:null}
    const archival={namespace:"lab",at:"2026-03-11T00:00:00Z",records:[closed]}
    assert.deepEqual(previewMaintenanceArchival(archival).missingCompletionIds,["p"])
    assert.deepEqual(previewMaintenanceArchival({...archival,records:[{...closed,completedAt:"2025-01-01T00:00:00Z"}]}).removedIds,["p"])
    assert.throws(()=>previewMaintenanceArchival({...archival,at:""}))
    import {previewPostDiscovery} from ${memory}
    const scheduledSource={...epistemicRow,row:archivalRow}
    const postRecord={evidence:{record:scheduledSource,createdAt:0},status:"done",completedAt:null,createdAtMetadata:null,timestamp:null,lastActivated:0,activationVelocity:0,description:null,dueDate:null,completed:null}
    const postInput={namespace:"lab",at:archival.at,records:[postRecord],contradictions:[]}
    assert.deepEqual(previewPostDiscovery(postInput).missingCompletionIds,["p"])
    assert.throws(()=>previewPostDiscovery({...postInput,at:"invalid"}))
    import {previewMaintenance} from ${memory}
    const firstCycle = await Effect.runPromise(previewMaintenance({window:postInput,cycle:"1"},()=>[]))
    assert.deepEqual(firstCycle.report.post.missingCompletionIds,["p"])
    assert.equal(firstCycle.report.current.metrics.totalRecords,1)
    const invalidCycle = await Effect.runPromise(Effect.flip(previewMaintenance({window:postInput,cycle:"1"},()=>[],firstCycle)))
    assert.equal(invalidCycle._tag,"InputError")
    import {ActiveCortex,cortexSignature} from ${memory}
    const cortex=new ActiveCortex("lab")
    assert.equal(cortexSignature([]),0xbd60acb658c79e45n)
    const payload={record:{id:"r",content:"Wait",namespace:"lab",pinned:true},identity:false,coords:null,intensity:0.125,docId:"18446744073709551615"}
    const reflexQuery={namespace:"lab",text:"Wait",identity:false,at:42}
    assert.equal(cortex.insert(payload),true)
    const reflexHit=cortex.getReflex(reflexQuery)
    assert.equal(Object.getPrototypeOf(reflexHit.record),null)
    assert.deepEqual({...reflexHit,record:{...reflexHit.record}},payload)
    assert.equal(cortex.getReflex({...reflexQuery,text:"wait"}),null)
    assert.equal(cortex.hitRate(),0.5)
    import {WordPairLearner} from ${memory}
    const wordLearner=new WordPairLearner({namespace:"lab"})
    const wordRow={namespace:"lab",left:["credit","credit","credit"],right:["debit"]}
    wordLearner.observe(wordRow)
    assert.equal(wordLearner.preview({namespace:"lab",known:[]}).proposals.length,0)
    wordLearner.observe(wordRow)
    wordLearner.observe(wordRow)
    assert.deepEqual(wordLearner.preview({namespace:"lab",known:[]}).proposals,[{pair:{left:"credit",right:"debit"},observations:3}])
    import {LearnedCanonicalMap} from ${memory}
    const learnedMap=new LearnedCanonicalMap({namespace:"lab"})
    assert.equal(learnedMap.seed({namespace:"lab",at:42,pairs:[{token:"car",canonical:"auto"}]}),1)
    assert.equal(learnedMap.project("lab","Car carpet"),"auto carpet")
    const replayMap=new LearnedCanonicalMap({namespace:"lab"},learnedMap.snapshot("lab"))
    assert.equal(replayMap.lookup("lab","car"),"auto")
    assert.throws(()=>replayMap.project("unrelated","car"))
    import {previewLearningCandidates} from ${memory}
    const learningRows=["credit","debit"].map((content,i)=>({record:{id:String(i),namespace:"lab",content},timestamp:i,dna:"one",sdrIndices:[i],nextId:i===0?"1":null}))
    const candidateReport=previewLearningCandidates({namespace:"lab",at:3,headers:learningRows})
    assert.equal(candidateReport.candidates[0].confidence,Math.fround(0.3))
    assert.equal(candidateReport.candidates[0].source,"multi_source")
    assert.equal(candidateReport.candidates[0].evidence.support,3)
    assert.throws(()=>previewLearningCandidates({namespace:"elsewhere",at:3,headers:learningRows}))
    import {previewLearningCycle} from ${memory}
    const learningState=new LearnedCanonicalMap({namespace:"lab"}).snapshot("lab")
    const reviewResult=previewLearningCycle({namespace:"lab",at:3,headers:learningRows},learningState,{namespace:"lab",at:3,approved:[],previousCycles:"0"})
    assert.equal(reviewResult.newPairs,0)
    assert.equal(reviewResult.next.totalCycles,"1")
    assert.equal(reviewResult.discovery.candidates.length,1)
    assert.throws(()=>previewLearningCycle({namespace:"lab",at:3,headers:learningRows},reviewResult.next,{namespace:"lab",at:3,approved:candidateReport.candidates,previousCycles:"0"}))
    assert.equal("consolidateMaintenance" in (await import(${memory})),false)
    const {salience: ignoredSalience,...missingSalience}=archivalRow.graph
    assert.throws(()=>previewMaintenanceArchival({...archival,records:[{...closed,row:{...archivalRow,graph:missingSalience}}]}),/explicit archival salience/)
    for (const key of ["identityLabels","pruneRemovedEdges","timestampParts"])assert.equal(key in (await import(${memory})),false)
    assert.throws(()=>previewMaintenanceLifecycle({namespace:"lab",cycle:"1",levelFixInterval:"0",records:[]}))
    for(const k of ["decayRows","epistemicBlock","readEpistemicRows","reviewEpistemicRows","ownField"])assert.equal(k in (await import(${memory})),false)
    let priorReads=0
    try {
      Object.defineProperty(Object.prototype,"previousConfidence",{configurable:true,get(){priorReads++;return 0}})
      const noHistory={...epistemicRow}
      delete noHistory.previousConfidence
      assert.equal(reviewEpistemicSignals({namespace:"lab",records:[noHistory]}).records[0].volatility,0)
    } finally {
      Reflect.deleteProperty(Object.prototype,"previousConfidence")
    }
    assert.equal(priorReads,0)
    assert.throws(()=>reviewEpistemicSignals({namespace:"other",records:[epistemicRow]}))
    assert.equal("countNeighbors" in (await import(${memory})),false)
    import { detectRelationshipInsights } from ${memory}
    const insightSnapshot={namespace:"lab",at:100,records:[{row:atRisk,semanticType:"contradiction",lastActivated:1,activationVelocity:0}]}
    assert.deepEqual(detectRelationshipInsights(insightSnapshot)[0].recordIds,["p"])
    assert.throws(()=>detectRelationshipInsights({...insightSnapshot,at:0}))
    import { detectCrossDomainInsights,detectInsights } from ${memory}
    const crossView=detectCrossDomainInsights(insightSnapshot)
    assert.deepEqual(crossView.insights,[])
    assert.deepEqual(crossView.knowledgeGaps,{checked:0,complete:true})
    assert.deepEqual(detectInsights(insightSnapshot).insights.slice(0,2).map(h=>h.phase),["RecordHealth","Relationships"])
    import { summarizeMaintenanceHistory } from ${memory}
    const historyWindow = summarizeMaintenanceHistory({namespaces:["lab"],cycles:[]})
    assert.equal(historyWindow.digest.summaryCount,0)
    assert.deepEqual(historyWindow.trends.recent,[])
    assert.throws(()=>summarizeMaintenanceHistory({namespaces:[],cycles:[]}))
    assert.equal(Object.hasOwn(Object.prototype, "limit"), false)
    let inheritedLimitReads = 0
    try {
      Object.defineProperty(Object.prototype, "limit", {configurable: true, get() { inheritedLimitReads++; return 1 }})
      summarizeMaintenanceHistory({namespaces:["lab"],cycles:[]})
    } finally {
      Reflect.deleteProperty(Object.prototype,"limit")
    }
    assert.equal(inheritedLimitReads, 0)
    import { reviewScheduledTasks } from ${memory}
    const dayWindow={namespace:"lab",at:"2026-02-28T10:00:00Z",taskTag:"t",tasks:[{id:"a",namespace:"lab",content:"todo",tags:["t"],status:"active",completed:null,description:null,dueDate:"2026-02-28T22:00:00Z",salience:1,strength:1}]}
    assert.deepEqual(reviewScheduledTasks(dayWindow),{reminders:["Due today: todo"],blockers:[],overdueCount:0})
    assert.throws(()=>reviewScheduledTasks({...dayWindow,namespace:"other"}))
    import { buildMaintenanceReflection } from ${memory}
    const metric={timestamp:dayWindow.at,dominantPhase:"policy",totalRecords:1,recordsArchived:0,insightsFound:0,volatileRecords:0,beliefChurn:0.25,stableCauses:0,rejectedCauses:0,stableHints:0,suppressedHints:0,rejectedHints:0,feedbackBeliefsTouched:0,feedbackNetConfidenceDelta:0,feedbackNetVolatilityDelta:0,cumulativeCorrections:0,cycleTimeMs:2.5}
    const {summary}=buildMaintenanceReflection({schedule:dayWindow,clusters:[],metrics:[metric]})
    assert.equal(summary.findings[0].namespace,"lab")
    assert.equal(summarizeMaintenanceHistory({namespaces:["lab"],cycles:[{metrics:metric,reflection:summary}]}).digest.totalFindings,1)
    for(const k of ["indexLiveNodes","serendipity","knowledgeGaps","decisionConflicts","healthRows","relationshipInsights","truncateScalars"]) assert.equal(k in (await import(${memory})),false)

    assert.equal("readInsightWindow" in (await import(${memory})),false)

    for (const name of ["insight","insightFields","dataFields","finiteF32","summarizeTrends","summarizeReflections","trendSnapshot","lifecycleProtected","readDecayRows","promotionBlock","captureDecayRow"]) assert.equal(name in (await import(${memory})),false)

    assert.deepEqual(maintenance.snapshot().records,[merged])
    assert.equal(batches.length,1)
    await Effect.runPromise(maintenance.apply({kind:"remove",removeId:"p"}))
    assert.deepEqual(batches[1], {namespace:"lab",upserts:[],deletes:["p"]})
    assert.equal(maintenance.snapshot().records.length,0)
    const family = makeStructuralGraph("lab",scoped)
    assert.equal(family.relations[0].weight,Math.fround(0.95))
    const familyMemory = createMemory(Layer.merge(InMemoryStorage,makeMultiSignalAlgorithm({nodes:family.nodes,expandConnections:true})))
    try {
      for (const {record} of scoped) await familyMemory.remember(record)
      const hits = await familyMemory.recall({namespace:"lab",query:"route",at:0,limit:2})
      assert.deepEqual(hits.map(h=>h.record.id),["p","m"])
    } finally {
      await familyMemory.close()
    }
    import { memoryWriteStamp, SourceCredibility, makeProvenanceRanker, recallProvenanceRanked } from ${memory}
    assert.equal(new SourceCredibility().getScore("github.com"),Math.fround(0.7))
    import { recordFeedback, memoryFeedback } from ${memory}
    import { makeTemporalMemory, remember, recallAt, recallAsOf, memoryActivity, DefaultNoopLlmLayer, makeRecallSession, cleanupStaleSessions } from ${memory}
    await Effect.runPromise(Effect.gen(function*(){
      const request = {namespace:"lab",query:"quartz",at:-1,limit:1}
      yield* remember({ namespace: "lab", id: "past", content: "quartz" })
      assert.deepEqual(yield* recallAt(request),[])
      assert.equal((yield* recallAsOf(request))[0].record.id,"past")
      const before = Option.getOrThrow(yield* memoryActivity("lab","past"))
      assert.equal(before.activationCount,0)
      const page = yield* recallAt({...request,at:before.createdAt})
      assert.equal(makeProvenanceRanker()(page)[0].kind,"external_source")
      assert.equal(Option.getOrThrow(yield* memoryActivity("lab","past")).activationCount,1)
      const [hit] = yield* recallProvenanceRanked({namespace:"lab",query:"quartz",limit:1})
      assert.equal(hit.kind,"external_source")
      assert.equal(hit.record.id,"past")
      assert.equal(hit.baseScore,hit.score)
      assert.equal(Option.getOrThrow(yield* memoryActivity("lab","past")).activationCount,2)
      const visit = makeRecallSession("visit")
      yield* visit.recallAt({...request,at:before.createdAt})
      yield* visit.recallProvenanceRanked({namespace:"lab",query:"quartz",limit:1})
      yield* cleanupStaleSessions()
      assert.deepEqual(Option.getOrThrow(yield* visit.end()),{sessionRecords:1,pairsStrengthened:0})
      assert.equal(yield* recordFeedback("lab","past",false),true)
      const weaker = Option.getOrThrow(yield* memoryActivity("lab","past"))
      const afterFeedback = yield* recallAt({...request,at:before.createdAt})
      assert.deepEqual(afterFeedback.map(hit=>hit.record.id),["past"])
      const activated = Option.getOrThrow(yield* memoryActivity("lab","past"))
      assert.equal(activated.strength,weaker.strength)
      assert.equal(activated.activationCount,weaker.activationCount+1)
      assert.equal(Option.getOrThrow(yield* memoryFeedback("lab","past")).net,-1)
      assert.equal(yield* recordFeedback("other","past",true),false)
      assert.ok(Option.isNone(yield* visit.end()))
    }).pipe(Effect.provide(makeTemporalMemory().pipe(Layer.provide(DefaultNoopLlmLayer)))))
    const auto = makeTemporalMemory({associateByTags:true}).pipe(Layer.provide(DefaultNoopLlmLayer))
    await Effect.runPromise(Effect.gen(function*(){
      for (const content of ["quartz","pine"]) {
        yield* remember({namespace:"lab",id:content,content,tags:["bond"]})
      }
      const page = yield* recallAsOf({namespace:"lab",query:"quartz",at:100,limit:2})
      assert.deepEqual(page.map(hit=>hit.record.id),["quartz","pine"])
    }).pipe(Effect.provide(auto)))
    const recorded = makeTemporalMemory({write:{channel:"voice",sourceTrust:new Map([["user-voice",0.125]])}})
    await Effect.runPromise(Effect.gen(function*(){
      yield* remember({ namespace:"lab", id:"worker", content:"quartz",tags:["cache","contact"] })
      const proof = Option.getOrThrow(yield* memoryWriteStamp("lab","worker"))
      assert.deepEqual([proof.source,proof.trustScoreText,proof.verified,proof.volatility],["user-voice","0.12",true,"stable"])
    }).pipe(Effect.provide(recorded.pipe(Layer.provide(DefaultNoopLlmLayer)))))
    import { classifyClaim, parseClaimCertainty, makeClaimClassifierLayer, RuleClaimClassifierLayer } from ${memory}
    const classified = (text, llm) => Effect.runPromise(classifyClaim(text).pipe(Effect.provide(llm)))
    assert.equal((await classified("Кажуть, буде дощ.", RuleClaimClassifierLayer)).certainty, "hearsay")
    assert.equal(parseClaimCertainty(" hEdGeD "), "hedged")
    assert.equal((await classified("I heard a story", makeClaimClassifierLayer(() =>
      Effect.succeed(Option.some("asserted"))))).certainty, "asserted")
    const brokenHook = makeClaimClassifierLayer(text => Option.some(text))
    const hidden = await Effect.runPromise(classifyClaim("synthetic").pipe(Effect.provide(brokenHook), Effect.flip))
    assert.deepEqual([hidden._tag,hidden.reason],["ClassificationError","Claim classifier failed"])
    import { scoreHypothesis } from ${memory}
    const epochEvidence = {namespace:"lab",id:"epoch",confidence:1,supportMass:0,conflictMass:0,createdAt:0}
    const atMidpoint = {namespace:"lab",beliefId:"age",at:822747.2105611059,evidence:[epochEvidence]}
    assert.equal(scoreHypothesis(atMidpoint).recency,0.5065252184867859)
    import { resolveBelief } from ${memory}
    const ruling = { group:atMidpoint, previous:null, contradictions:[], opposingIds:[] }
    import { inspectBeliefs } from ${memory}
    const emptyView={namespace:"lab",records:[],beliefs:[]}
    assert.equal(inspectBeliefs(emptyView).summary.totalBeliefs,0)
    assert.throws(()=>inspectBeliefs({...emptyView,limit:undefined}))
    assert.throws(()=>inspectBeliefs({...emptyView,records:[{namespace:"foreign",id:"a",tags:[]}]}))
    import { previewConsequence, previewRefutationClear } from ${memory}
    const targetVerdict={namespace:"lab",beliefId:"b"}
    const decisionState=previewConsequence({...targetVerdict,worldVerdict:"EvidenceDebt"},{...targetVerdict,consequence:"failure",trust:-1})
    assert.equal(decisionState.next.worldVerdict,"Refuted")
    assert.throws(()=>previewConsequence(decisionState.next,{...targetVerdict,namespace:"foreign",consequence:"pass",trust:1}))
    assert.equal(previewRefutationClear(decisionState.next,{...targetVerdict,reason:"retracted"}).needsVerification,true)
    import { discoverConcepts } from ${memory}
    const conceptData={namespace:"lab",at:0,records:[{namespace:"lab",id:"a",content:"Orchard gate"}],beliefs:["b","c"].map(beliefId=>({namespace:"lab",beliefId,semanticType:"fact",state:"singleton",worldVerdict:"Confirmed",stability:3,confidence:1,supportMass:2,recordIds:["a"],tags:["orchard"]}))}
    assert.equal(discoverConcepts(conceptData).candidates[0].state,"stable")
    assert.equal(discoverConcepts({...conceptData,beliefs:[conceptData.beliefs[0],{...conceptData.beliefs[1],worldVerdict:"Refuted"}]}).candidates.length,0)
    assert.throws(()=>discoverConcepts({...conceptData,namespace:"other"}))
    import { surfaceConcepts } from ${memory}
    const pool=discoverConcepts(conceptData).candidates
    assert.deepEqual(surfaceConcepts(pool,{namespace:"lab"}),[])
    assert.deepEqual(surfaceConcepts(pool,{namespace:"lab",mode:"inspect",recordId:"a"})[0].recordIds,["a"])
    assert.throws(()=>surfaceConcepts(pool,{namespace:null,mode:"inspect",recordId:"a"}))
    import { resolveTemporal, temporalRecencyWeight } from ${memory}
    const calendar = Effect.runSync(resolveTemporal("this morning"))
    assert.equal(calendar.resolved, calendar.today + " morning")
    assert.equal(temporalRecencyWeight("2024-02-21","2024-02-29",3),0.15749013123685915)
    assert.throws(()=>temporalRecencyWeight("2024-02-21","2024-02-29",0))
    import { SemanticSynonyms } from ${memory}
    const vocabulary=new SemanticSynonyms()
    assert.equal(vocabulary.size,316)
    vocabulary.addPair("car","auto")
    vocabulary.addPair("car","coach")
    assert.equal(vocabulary.expandText("Car",4),"Car auto automobile vehicle coach")
    assert.equal(new SemanticSynonyms([]).isEmpty(),true)
    assert.throws(()=>vocabulary.expandText("car",-1))
    import { ConceptHierarchy } from ${memory}
    const taxonomy=new ConceptHierarchy()
    assert.equal(taxonomy.size,120)
    assert.equal(taxonomy.isA("Car","object",3),true)
    assert.equal(taxonomy.getDescendants("object",3).includes("car"),true)
    assert.throws(()=>taxonomy.getAncestors("car",-1))
    import { SemanticEnhancer } from ${memory}
    const queryEngine=new SemanticEnhancer({resolveTemporal:false})
    assert.equal(Effect.runSync(queryEngine.expandQuery("仓")).text,"仓")
    assert.deepEqual(Effect.runSync(queryEngine.expandQuery("Car")).additions,["auto","automobile","vehicle","machine","object"])
    assert.throws(()=>new SemanticEnhancer({useConcepts:undefined}))
    import { nodeIdFor, NeighborMassFootprint, neighborMassRoleSimilarity } from ${memory}
    const recordNode=nodeIdFor("rec-a")
    assert.equal(recordNode,0x98b704f30e37bbb7n)
    const footprint=new NeighborMassFootprint([recordNode,recordNode])
    assert.equal(footprint.popcount(),3)
    assert.equal(footprint.words.length,8)
    assert.equal(neighborMassRoleSimilarity([recordNode],[recordNode]),1)
    assert.throws(()=>new NeighborMassFootprint([-1n]))
    import { Topology } from ${memory}
    const topology=new Topology()
    topology.connectBidirectional(1n,2n,0.5)
    topology.reinforceEdge(2n,1n,0.75)
    topology.connectBidirectional(2n,3n,0.25)
    assert.equal(topology.weightedNeighborOverlap(1n,3n),0.25)
    assert.equal(topology.tanimotoNeighbors(1n,3n),1)
    assert.equal(topology.weakenEdge(3n,2n,0.25,0.5),2)
    assert.throws(()=>topology.mergeNodes(1n,3n))
    assert.equal(topology.edgeWeight(1n,2n),1)
    import { countOutcomeSignals, recordOutcomeSignals, parseOutcome, outcomeMetadataKey } from ${memory}
    assert.equal(outcomeMetadataKey,"outcome")
    assert.equal(parseOutcome(" Positive "),"positive")
    const evidenceRow={tags:["consequence-support"],semanticType:"contradiction"}
    assert.deepEqual(recordOutcomeSignals(evidenceRow),{positive:1,negative:2})
    assert.deepEqual(countOutcomeSignals([evidenceRow,evidenceRow]),{positive:2,negative:4})
    import { assessCausalEvidence } from ${memory}
    const edgeEvidence={explicitSupport:2,temporalSupport:0,temporalWindows:0,competingSupport:0,competingOutcomes:0,effectSignatures:1,signals:{positive:1,negative:0},normalizedLift:0.6,strength:0.75}
    assert.equal(assessCausalEvidence(edgeEvidence).kind,"causes")
    assert.equal(assessCausalEvidence({...edgeEvidence,explicitSupport:1},"ExplicitTrusted").kind,null)
    assert.equal("classifyCausalSignals" in (await import(${memory})),false)
    import { scoreCausalPattern } from ${memory}
    const causalInput={namespace:"work",records:["a","b","c"].map((id,i)=>({id,namespace:"work",createdAt:i,strength:0.5,content:"OK",semanticType:"event",metadataOutcome:"positive",tags:[]})),edges:["b","c"].map(effectId=>({causeId:"a",effectId,explicit:true})),competingSupport:0,competingOutcomes:0}
    const scoredPattern=scoreCausalPattern(causalInput)
    assert.equal(scoredPattern.assessment.kind,"causes")
    assert.equal(scoredPattern.assessment.state,"Stable")
    assert.equal(scoredPattern.evidence.signals.positive,2)
    assert.equal("scoreCausalGroup" in (await import(${memory})),false)
    import { extractCausalEdges } from ${memory}
    const causalHistory={namespace:"work",records:causalInput.records,links:[]}
    const evidenceEdges=extractCausalEdges(causalHistory)
    assert.equal(evidenceEdges.temporalCount,3)
    assert.equal(evidenceEdges.pairsConsidered,3)
    assert.equal("readCausalWindow" in (await import(${memory})),false)
    import { discoverCausalPatterns } from ${memory}
    const discoveredCausality=discoverCausalPatterns(causalHistory)
    assert.equal(discoveredCausality.rejected,3)
    assert.equal(discoveredCausality.patterns[0].key,"work:orphan:a→orphan:b")
    assert.equal("hypothesisId" in (await import(${memory})),false)
    assert.equal("rankHypotheses" in (await import(${memory})),false)
    import { CausalHistory } from ${memory}
    const ledger=new CausalHistory("work")
    const initialPattern=ledger.discover(causalHistory).patterns[0]
    assert.equal(ledger.retract(initialPattern,0),true)
    ledger.discover({namespace:"work",records:[],links:[]})
    assert.equal(ledger.discover(causalHistory).patterns.length,2)
    assert.equal(ledger.invalidations()[0].reason,"manual_retraction")
    assert.equal("summarizeCausalPatterns" in (await import(${memory})),false)
    import { assessPolicyEvidence } from ${memory}
    const policyBasis={causal:edgeEvidence,temporalConsistency:1,outcomeStability:1,causeConfidence:1,effectConfidence:null,recordConfidence:0.5,evidenceSourceFloor:"recorded"}
    assert.equal(assessPolicyEvidence(policyBasis).actionKind,"Warn")
    assert.equal(assessPolicyEvidence({...policyBasis,evidenceSourceFloor:"inferred"}).actionKind,"VerifyFirst")
    assert.equal(assessPolicyEvidence({...policyBasis,causal:{...edgeEvidence,explicitSupport:1}},"ExplicitTrusted"),null)
    const policySnapshot={at:2,window:causalHistory,beliefs:[],concepts:[],origins:causalHistory.records.map(({id,namespace})=>({namespace,id,confidence:1,sourceType:"recorded"}))}
    assert.deepEqual(ledger.policyHints(policySnapshot).hints,[])
    assert.deepEqual(ledger.policyHints({...policySnapshot,verdicts:[]}).hints,[])
    assert.throws(()=>ledger.policyHints({...policySnapshot,verdicts:approvedWinners}))
    assert.throws(()=>ledger.policyHints({...policySnapshot,verdicts:undefined}))
    assert.deepEqual(ledger.previewLayerFeedback(policySnapshot,[]),{namespace:"work",at:2,beliefs:[],beliefsTouched:0,beliefsBoosted:0,beliefsDampened:0,netConfidenceDelta:0,netVolatilityDelta:0,entries:[]})
    assert.throws(()=>ledger.previewLayerFeedback(policySnapshot,[{namespace:"other",beliefId:"b",volatility:0}]))
    assert.equal("applyLayerFeedback" in (await import(${memory})),false)
    assert.throws(()=>ledger.policyHints({...policySnapshot,origins:[]}))
    assert.deepEqual(ledger.surfacePolicyHints(policySnapshot,3),[])
    assert.throws(()=>ledger.surfacePolicyHints(policySnapshot,-1))
    assert.equal(ledger.retractPolicyHint(policySnapshot,{namespace:"work",id:"absent",key:"absent",lastUpdated:2}),false)
    assert.deepEqual(ledger.policyRetractions(),[])

    assert.equal("selectPolicyHints" in (await import(${memory})),false)

    for(const internal of ["buildPolicyHints","readPolicyInput","readCausalSnapshot","readCandidate","matchesConcept"]) assert.equal(internal in (await import(${memory})),false)

    assert.equal(resolveBelief(ruling).winnerId, scoreHypothesis(atMidpoint).id)
    import { previewCognitiveRerank } from ${memory}
    const rerankRecords=["epoch","row1","row2","row3"].map(id=>({id,namespace:"lab",content:"row "+id}))
    const rerankPage=rerankRecords.map((record,i)=>({record,score:1-i/8}))
    const rankEvidence={namespace:"lab",at:atMidpoint.at,records:rerankRecords,beliefs:[resolveBelief(ruling)]}
    const rankedPage=previewCognitiveRerank(rankEvidence,rerankPage,3)
    assert.equal(rankedPage.hits[0].score,Math.fround(1.02))
    assert.equal(rankedPage.reports[0].coverage,0.25)
    assert.equal(rankedPage.hits.length,4)
    const rankConcept={namespace:"lab",id:"lab-fact",key:"lab:fact:example",semanticType:"fact",beliefIds:["a","b"],recordIds:["epoch"],unverifiedBeliefIds:[],tags:[],coreTerms:["example"],shellTerms:[],supportMass:1,confidence:.85,stability:2,cohesion:.9,abstractionScore:.8,state:"stable"}
    const allRanks=previewCognitiveRerank({...rankEvidence,concepts:[rankConcept],causal:{mode:"StrictRepeatedWindows",patterns:[]},hints:[]},rerankPage,3)
    assert.deepEqual(allRanks.reports.map(r=>r.layer),["belief","concept","causal","policy"])
    assert.equal(allRanks.hits[0].score,Math.fround(rankedPage.hits[0].score*Math.fround(1.04)))
    const refusal={namespace:"lab",beliefId:"age",winnerId:rankEvidence.beliefs[0].winnerId,worldVerdict:"Refuted"}
    const checkedRank=makeMultiSignalAlgorithm({rerank:{...rankEvidence,verdicts:[refusal]}})
    const stackClient=createMemory(Layer.merge(InMemoryStorage,checkedRank))
    try{
      for(const r of rerankRecords)await stackClient.remember(r)
      const activeQuery={namespace:"lab",query:"row epoch",at:atMidpoint.at,limit:4}
      const stackHits=await stackClient.recall(activeQuery)
      assert.ok(stackHits.length>0)
      assert.ok(stackHits.every(h=>h.record.id!=="epoch"))
      assert.ok((await stackClient.contextCapsule(activeQuery,128)).entries.every(h=>h.id!=="epoch"))
    } finally {await stackClient.close()}
    assert.throws(()=>makeMultiSignalAlgorithm({rerank:{...rankEvidence,verdicts:[]}}))
    for (const name of ["compileRerank","captureRerankRead","selectRecallPage"])assert.equal(name in (await import(${memory})),false)
    assert.throws(()=>previewCognitiveRerank({...rankEvidence,concepts:[{...rankConcept,recordIds:["missing"]}]},rerankPage,3))
    for(const name of ["captureSignals","appendSignals"]) assert.equal(name in (await import(${memory})),false)
    assert.throws(()=>previewCognitiveRerank({...rankEvidence,namespace:"else"},rerankPage,2))
    for(const name of ["applyRerank","beliefSignal","boundedOrder"])assert.equal(name in (await import(${memory})),false)
    assert.throws(()=>resolveBelief({...ruling,contradictions:[{left:"epoch",right:"other"}]}))
    assert.throws(()=>resolveBelief({...ruling,previous:undefined}))
    assert.throws(()=>resolveBelief({...ruling,opposingIds:undefined}))
    assert.throws(()=>resolveBelief({group:atMidpoint,previous:null,opposingIds:[]}))
    assert.throws(()=>scoreHypothesis({...atMidpoint,evidence:[{...epochEvidence,validUntil:atMidpoint.at}]}))
    assert.throws(()=>scoreHypothesis({...atMidpoint,evidence:[{...epochEvidence,validFrom:undefined}]}))
    import { describeExperienceSource, inspectGeneratedClaim, compareExperienceClaim, ExperienceThresholds } from ${memory}
    assert.equal(describeExperienceSource("human_statement").metadataValue, "human")
    assert.throws(() => describeExperienceSource("constructor"))
    const bare = Object.assign(Object.create(null),{certainty:"asserted",level:4,contradictsRecordedBelief:true})
    assert.equal(Object.hasOwn(Object.prototype,"confidence"),false)
    try {
      Object.defineProperty(Object.prototype,"confidence",{value:1,configurable:true,writable:true})
      assert.equal(inspectGeneratedClaim(bare).confidence,0.5)
    } finally {
      Reflect.deleteProperty(Object.prototype,"confidence")
    }
    const guard = { certainty:"asserted",level:4,confidence:1,contradictsRecordedBelief:true }
    assert.equal(inspectGeneratedClaim(guard).confidence,ExperienceThresholds.GENERATED_CONFIDENCE_CEILING)
    assert.throws(() => inspectGeneratedClaim({...guard,contradictsRecordedBelief:"false"}))
    assert.throws(() => inspectGeneratedClaim({...guard,confidence:undefined}))
    assert.throws(() => inspectGeneratedClaim({...guard,certainty:"toString"}))
    assert.deepEqual(compareExperienceClaim("lab","BLUE",{namespace:"lab",content:"blue"}),{similarity:1,band:"high"})
    assert.throws(() => compareExperienceClaim("lab","blue",{namespace:"other",content:"blue"}))
    const model = Layer.succeed(LLM, { embed: () => Effect.succeed(Option.some([1, 0])) })
    const live = withEmbeddings("family").pipe(Layer.provide(Layer.merge(InMemoryStorage, model)))
    const enhanced = createMemory(live)
    try {
      await enhanced.remember({ namespace: "lab", id: "e", content: "x" })
      const [hit] = await enhanced.recall({ namespace: "lab", query: "🪐", at: 0, limit: 1 })
      assert.deepEqual([hit.record.id, hit.score], ["e", 1])
    } finally {
      await enhanced.close()
    }
    const graph = makeMultiSignalAlgorithm({
      nodes: [{namespace:"lab",id:"start",causedById:"why"}],
      expandConnections:true,
    })
    const linked = createMemory(Layer.merge(InMemoryStorage,graph))
    try {
      await linked.remember({namespace:"lab",id:"start",content:"x",tags:["route"]})
      await linked.remember({namespace:"lab",id:"why",content:"y"})
      const request = {namespace:"lab",query:"route",at:0,limit:2}
      const result = await linked.recall(request)
      assert.deepEqual(result.map(hit => [hit.record.id,hit.score]), [["start",1],["why",Math.fround(0.8)]])
      const capsule = await linked.contextCapsule(request,128)
      assert.deepEqual(capsule.entries.map(entry => entry.id), ["start","why"])
    } finally {
      await linked.close()
    }
    const trust = makeMultiSignalAlgorithm({
      trust:{},nodes:[{id:"from-model",namespace:"lab",provenance:{
        source:"agent-interactive",sourceType:"generated",trustScore:0.5,
      }}],
    })
    const weighted = createMemory(Layer.merge(InMemoryStorage,trust))
    try {
      await weighted.remember({id:"from-model",namespace:"lab",content:"x",tags:["route"]})
      const [hit] = await weighted.recall({namespace:"lab",query:"route",at:1,limit:1})
      assert.equal(hit.score,Math.fround(0.4))
      assert.ok(!("provenance" in hit.record))
    } finally {
      await weighted.close()
    }
    const disk = createMemory(Layer.merge(sqliteStorage("memory.sqlite"), Bm25Algorithm))
    try {
      if (process.argv[2] === "seed") {
        await disk.remember({ namespace: "lab", id: "persisted", content: "aurora", tags: ["sky"] })
      } else {
        const [hit] = await disk.recall({ namespace: "lab", query: "aurora", at: 0, limit: 1 })
        assert.equal(hit.record.id, "persisted")
        assert.deepEqual(hit.record.tags, ["sky"])
        assert.equal(hit.score, 1e-6)
      }
    } finally {
      await disk.close()
    }
    const client = createMemory()
    try {
      const request = { namespace: "lab", query: "aurora", at: 0, limit: 1 }
      await client.remember({ namespace: "lab", id: "m1", content: "aurora lights" })
      const [hit] = await client.recall(request)
      assert.equal(hit.record.id, "m1")
      assert.equal(hit.score, 0.28768211603164673)
      assert.equal((await client.contextCapsule(request, 30)).entries[0].content, "aurora lights")
    } finally {
      await client.close()
    }
    const store = Layer.succeed(Storage, {
      save: Effect.succeed,
      search: ({ namespace }) => Effect.succeed([
        { record: { id: "pushed", namespace, content: "aurora" }, score: 42 },
      ]),
    })
    const direct = createMemory(Layer.merge(store, Bm25Algorithm))
    try {
      const request = { namespace: "lab", query: "aurora", at: 0, limit: 1 }
      assert.equal((await direct.recall(request))[0].score, 42)
      assert.equal((await direct.contextCapsule(request, 25)).entries[0].id, "pushed")
    } finally {
      await direct.close()
    }
  `,
  )
  writeFileSync(
    types,
    `
    import { type Todo } from ${contract}
    import { normalizeLabel } from ${shared}
    const response: Todo = { id:"1", title:"Hello", completed:false }
    // @ts-expect-error completion must be boolean
    const invalid: Todo = {...response, completed:1}
    const normalized: string = normalizeLabel(response.title)
    // @ts-expect-error the declaration must describe a string result
    const wrong: number = normalizeLabel(normalized)
    import { Effect, Layer, Option } from "effect"
    import { Bm25Algorithm, createMemory, Storage, InMemoryStorage, LLM, withEmbeddings, DefaultNoopLlmLayer, type MemoryRecord, type Capsule, type FusionMode, type MultiSignalOptions, type TrustSettings, type RecallProvenance, makeMultiSignalAlgorithm } from ${memory}
    import { sqliteStorage } from ${sqlite}
    await createMemory(Layer.merge(sqliteStorage("file.sqlite", { pushdown: false }), Bm25Algorithm)).close()
    import { makeTemporalMemory, recallAt, recallAsOf, memoryActivity, type MemoryActivity } from ${memory}
    import { makeStructuralGraph, type StructuralGraph, type StructuralRecord, findSimilarMemoryPairs, type SimilarMemoryPair, type SynonymPair } from ${memory}
    const hostRecords: readonly StructuralRecord[] = [{record:{id:"p",namespace:"lab",content:"x"},projectId:"plan"}]
    const synonyms: readonly SynonymPair[] = [{left:"start",right:"begin"}]
    const pairs: readonly SimilarMemoryPair[] = findSimilarMemoryPairs("lab",hostRecords.map(x=>x.record),0.85,synonyms)
    // @ts-expect-error a threshold is a number
    findSimilarMemoryPairs("lab",[],"1")
    // @ts-expect-error each alias needs both endpoints
    findSimilarMemoryPairs("lab",[],1,[{left:"start"}])
    import { makeMaintenanceGraph, type GraphFrame, type GraphRecord, type GraphSnapshot, type GraphChange, type ConsolidationReport } from ${memory}
    import { inspectMemoryDynamics, describeMemoryLevel, type MemoryDynamicsInput, type MemoryDynamics, type MemoryLevel, type PromotionBlock, type RouteStateClass } from ${memory}
    import { SalienceScorer, type SalienceWeights, type SalienceResult } from ${memory}
    const weights: SalienceWeights = {alpha:0.5,beta:0.3,gamma:0.2}
    const scored: SalienceResult = new SalienceScorer(weights).computeSalience("hello",[1])
    // @ts-expect-error similarities must be numbers
    new SalienceScorer().computeSalience("hello",["0.1"])
    import { GateRegistry, isRetentionActive, type RetentionPolicy } from ${memory}
    const retention: RetentionPolicy = {maxAgeDays:1, maxRecords:0xffff_ffff_ffff_ffffn}
    const active: boolean = isRetentionActive(retention)
    const threshold: number = GateRegistry.CONCEPT_FALSE_MERGE_MAX
    // @ts-expect-error the shared thresholds are immutable
    GateRegistry.CONCEPT_FALSE_MERGE_MAX = 1
    // @ts-expect-error maxRecords must be an integer value, not a decimal string
    isRetentionActive({maxRecords:"1"})
    const trusted: MemoryDynamicsInput = {level:1,activationCount:5,strength:1,connectionCount:0,
      tags:[],pinned:false,volatility:0,semanticType:"fact",salience:0,conflictMass:0}
    const level: MemoryLevel | null = describeMemoryLevel(trusted.level)
    const info: MemoryDynamics = inspectMemoryDynamics(trusted)
    const block: PromotionBlock | null = info.autoPromotionBlock
    const route: RouteStateClass = info.routeState
    // @ts-expect-error the decision requires a trusted conflict count
    inspectMemoryDynamics({...trusted,conflictMass:undefined})
    // @ts-expect-error memory levels use numeric input
    describeMemoryLevel("IDENTITY")
    const documents: readonly GraphRecord[] = []
    const maintenance = makeMaintenanceGraph("lab",documents,(frame:GraphFrame)=>Effect.void)
    const deletion: GraphChange = {kind:"remove",removeId:"p"}
    await Effect.runPromise(maintenance.apply(deletion))
    import type { MergePolicy } from ${memory}
    const policy: MergePolicy = "safe"
    await Effect.runPromise(maintenance.apply(deletion,policy))
    const pass: ConsolidationReport = await Effect.runPromise(maintenance.consolidate())
    const removed: readonly string[] = pass.mergedIds
    // @ts-expect-error a caller cannot weaken the hard-merge threshold
    maintenance.consolidate(0)
    const currentGraph: GraphSnapshot = maintenance.snapshot()
    import { previewMemoryDecay, type DecayPreview, type DecayRecord } from ${memory}
    const decayInput:readonly DecayRecord[]=currentGraph.records.map(graph=>({
      graph,pinned:false,supersededAt:null,archiveProtected:false
    }))
    const preview:DecayPreview=previewMemoryDecay("lab",decayInput)
    import {reviewEpistemicSignals, type EpistemicWindow, type EpistemicRecord, type EpistemicSignal, type EpistemicPhaseReport, type EpistemicReview} from ${memory}
    const evidence:readonly EpistemicRecord[]=decayInput.map(row=>({row,semanticType:"decision",confidence:1,supportMass:0,conflictMass:0,volatility:0}))
    const evidenceWindow:EpistemicWindow={namespace:"lab",records:evidence}
    const epistemicReview:EpistemicReview=reviewEpistemicSignals(evidenceWindow)
    const signalReport:EpistemicPhaseReport=epistemicReview.report
    import {previewMaintenanceLifecycle,type LifecyclePreview,type LifecycleWindow,type LevelFixReport,type DecayReport,type ReflectReport} from ${memory}
    const lifecycleInput:LifecycleWindow={...evidenceWindow,cycle:"1"}
    const lifecycleResult:LifecyclePreview=previewMaintenanceLifecycle(lifecycleInput)
    const decayStats:DecayReport=lifecycleResult.decay
    const reflectStats:ReflectReport=lifecycleResult.reflect
    const levelStats:LevelFixReport|null=lifecycleResult.levelFix
    import {previewMaintenanceArchival,type ArchivalWindow,type ArchivalRecord,type ArchivalPreview,type ArchivalRule,type CompletedArchivalRule} from ${memory}
    const archivalRows:readonly ArchivalRecord[]=decayInput.map(row=>({row:{...row,graph:{...row.graph,salience:0}},status:null,createdAt:0,createdAtMetadata:null,completedAt:null,timestamp:null}))
    const ageRule:ArchivalRule={tag:"memo",maxAgeDays:32,keepRecent:1}
    const completionRule:CompletedArchivalRule={tag:"task",maxAgeDays:3}
    const archivalInput:ArchivalWindow={namespace:"lab",at:"2026-02-28T00:00:00Z",records:archivalRows,rules:[ageRule],completedRules:[completionRule]}
    const plan:ArchivalPreview=previewMaintenanceArchival(archivalInput)
    import {previewPostDiscovery,type PostDiscoveryWindow,type PostDiscoveryPreview,type MaintenanceRecord} from ${memory}
    const postInput:PostDiscoveryWindow={...archivalInput,records:[],contradictions:[]}
    const postReport:PostDiscoveryPreview=previewPostDiscovery(postInput)
    const postRows:readonly MaintenanceRecord[]=postReport.records
    // @ts-expect-error the preview requires explicit contradiction evidence
    previewPostDiscovery({namespace:"lab",at:archivalInput.at,records:postRows})
    // @ts-expect-error an archival row alone cannot authorize a safe merge
    previewPostDiscovery({...postInput,records:archivalRows})
    import {previewMaintenance,type MaintenanceReport,type MaintenanceRequest,type MaintenanceRun} from ${memory}
    const passInput:MaintenanceRequest={window:postInput,cycle:"1"}
    const passResult:MaintenanceRun=await Effect.runPromise(previewMaintenance(passInput,()=>[]))
    const passReport:MaintenanceReport=passResult.report
    void passReport.history.digest
    // @ts-expect-error cycle is a canonical decimal string
    previewMaintenance({...passInput,cycle:1},()=>[])
    // @ts-expect-error cannot resume from a public report
    previewMaintenance(passInput,()=>[],passReport)
    import {ActiveCortex,cortexSignature,type ReflexQuery,type ReflexPayload} from ${memory}
    const signature:bigint=cortexSignature([1,3])
    const cortex=new ActiveCortex("lab")
    const trigger:ReflexQuery={namespace:"lab",text:"Wait",identity:false,at:10}
    const hitOrMiss:ReflexPayload|null=cortex.getReflex(trigger)
    if(hitOrMiss) cortex.insert(hitOrMiss)
    // @ts-expect-error u64 document ids are decimal strings
    if(hitOrMiss) cortex.insert({...hitOrMiss,docId:1})
    // @ts-expect-error the caller must supply an explicit time
    cortex.contains({namespace:"lab",text:"Wait",identity:false})
    import {WordPairLearner,type SemanticLearningConfig,type SemanticVocabulary,type WordCoactivation,type SemanticLearningPreview,type SynonymProposal} from ${memory}
    const optionsForWords:SemanticLearningConfig={namespace:"lab"}
    const wordLearner=new WordPairLearner(optionsForWords)
    const wordRow:WordCoactivation={namespace:"lab",left:["credit"],right:["debit"]}
    wordLearner.observe(wordRow)
    const approvedWords:SemanticVocabulary={namespace:"lab",known:[]}
    const wordReview:SemanticLearningPreview=wordLearner.preview(approvedWords)
    const proposalForApproval:SynonymProposal|undefined=wordReview.proposals[0]
    // @ts-expect-error undocumented overlap semantics cannot be enabled
    new WordPairLearner({namespace:"lab",minOverlap:0.7})
    // @ts-expect-error proposals require explicit approval of the nested pair
    wordLearner.preview({namespace:"lab",known:wordReview.proposals})
    import {LearnedCanonicalMap,type LearnedPair,type LearnedMapSettings,type LearnedSeedBatch,type LearnedMapSnapshot,type LearnedEntry,type LearnedOrigin} from ${memory}
    const learnedSettings:LearnedMapSettings={namespace:"lab"}
    const learnedMap=new LearnedCanonicalMap(learnedSettings)
    const learnedBatch:LearnedSeedBatch={namespace:"lab",at:3,pairs:[{token:"car",canonical:"auto"}]}
    const seededCount:number=learnedMap.seed(learnedBatch)
    const learnedCopy:LearnedMapSnapshot=learnedMap.snapshot("lab")
    const seededPair:LearnedPair|undefined=learnedMap.projection("lab")[0]
    const learnedHead:LearnedEntry|undefined=learnedCopy.entries[0]
    const learnedSource:LearnedOrigin|undefined=learnedHead?.source
    // @ts-expect-error cycles are decimal u64 strings
    new LearnedCanonicalMap(learnedSettings,{...learnedCopy,totalCycles:1})
    // @ts-expect-error a namespace is required for each projection
    learnedMap.project("car")
    import {previewLearningCandidates,type LearningHeader,type LearningWindow,type LearningGap,type LearningCandidate,type LearningConflict,type CandidatePreview} from ${memory}
    const learningRow:LearningHeader={record:{id:"01",namespace:"lab",content:"first"},dna:"one",timestamp:2,sdrIndices:[0,1],nextId:null}
    const learningWindow:LearningWindow={namespace:"lab",at:3,headers:[learningRow]}
    const candidateReport:CandidatePreview=previewLearningCandidates(learningWindow)
    const inspectedGap:LearningGap|undefined=candidateReport.inspected[0]
    const withheld:LearningConflict|undefined=candidateReport.ambiguous[0]
    const learnedCandidate:LearningCandidate|undefined=candidateReport.candidates[0]
    // @ts-expect-error batch observations can never self-identify as a seed
    const impossibleEvidence:LearningCandidate["source"]="seed"
    // @ts-expect-error pass explicit time for the observations
    previewLearningCandidates({namespace:"lab",headers:[learningRow]})
    import {previewLearningCycle,type LearningReview,type LearningCyclePreview,type LearningDisagreement} from ${memory}
    const learningReview:LearningReview={namespace:"lab",at:3,previousCycles:learnedCopy.totalCycles,approved:[]}
    const learningResult:LearningCyclePreview=previewLearningCycle(learningWindow,learnedCopy,learningReview)
    const stalePair:LearningDisagreement|undefined=learningResult.conflicts[0]
    // @ts-expect-error an explicit approval list is required, even when empty
    previewLearningCycle(learningWindow,learnedCopy,{namespace:"lab",at:3,previousCycles:"0"})
    // @ts-expect-error the candidate snapshot is immutable
    learningResult.next.totalCycles="2"
    import {discoverCrossConnections,type ConnectionWindow,type IndirectConnection} from ${memory}
    const crossInput:ConnectionWindow={namespace:"lab",records:currentGraph.records,limit:3}
    const leads:readonly IndirectConnection[]=discoverCrossConnections(crossInput)
    import {groupMaintenanceClaims,type ClaimWindow,type ClaimGroup} from ${memory}
    const claimSnapshot:ClaimWindow={...evidenceWindow,at:0}
    const groups:readonly ClaimGroup[]=groupMaintenanceClaims(claimSnapshot)
    import {BeliefRound,type BeliefRoundReport,type BeliefRoundInput,type BeliefEvidenceRecord} from ${memory}
    const membersForBelief:readonly BeliefEvidenceRecord[]=claimSnapshot.records.map(record=>({record,createdAt:0}))
    const roundInput:BeliefRoundInput={...claimSnapshot,records:membersForBelief,contradictions:[]}
    const priorRound=new BeliefRound(roundInput)
    const roundReport:BeliefRoundReport=new BeliefRound(roundInput,priorRound).report
    import type {WinnerVerdict,WinnerConceptReport,ConceptSeedExclusion} from ${memory}
    const externalVotes:WinnerVerdict[]=priorRound.beliefs.flatMap(({namespace,beliefId,winnerId})=>winnerId?[{namespace,beliefId,winnerId,worldVerdict:"EvidenceDebt"}]:[])
    const winningConcepts:WinnerConceptReport=priorRound.discoverConcepts(externalVotes)
    const omittedSeed:ConceptSeedExclusion|undefined=winningConcepts.excluded[0]
    // @ts-expect-error a belief verdict also needs the winning hypothesis
    priorRound.discoverConcepts([{namespace:"lab",beliefId:"b",worldVerdict:"Confirmed"}])
    // @ts-expect-error a plain copy cannot provide continuity
    new BeliefRound(roundInput,{...priorRound})
    import {DiscoveryRound,type DiscoveryInput,type LayerStability,type LayerDelta} from ${memory}
    const discoveryWindow:DiscoveryInput=roundInput
    const combinedRound=new DiscoveryRound(discoveryWindow,()=>externalVotes)
    const changes:LayerStability=combinedRound.stability
    const churned:LayerDelta=changes.belief
    // @ts-expect-error all resolved winners need an explicit verdict
    new DiscoveryRound(discoveryWindow)
    // @ts-expect-error discovery history must retain the prior causal decisions
    new DiscoveryRound(discoveryWindow,()=>externalVotes,priorRound)
    // @ts-expect-error belief round counters are immutable
    roundReport.totalBeliefs=0
    // @ts-expect-error grouping needs an evaluation instant
    groupMaintenanceClaims(evidenceWindow)
    // @ts-expect-error a graph window needs an authorized namespace
    discoverCrossConnections({records:currentGraph.records})
    // @ts-expect-error age rules require a retention quota
    previewMaintenanceArchival({...archivalInput,rules:[completionRule]})
    // @ts-expect-error raw decay rows lack lifecycle timestamps
    previewMaintenanceArchival({...archivalInput,records:decayInput})
    // @ts-expect-error the full u64 cycle is serialized as decimal text
    previewMaintenanceLifecycle({...lifecycleInput,cycle:1})
    // @ts-expect-error evidence is required even when automatic promotion is disabled
    previewMaintenanceLifecycle({...lifecycleInput,records:decayInput,reflectEnabled:false})
    const nextSignal:EpistemicSignal|undefined=epistemicReview.records[0]
    // @ts-expect-error evidence includes previous signal values
    reviewEpistemicSignals({namespace:"lab",records:decayInput})
    // @ts-expect-error signal outputs are immutable in the public contract
    if(nextSignal)nextSignal.volatility=1
    const archivedIds:readonly string[]=preview.archivedIds
    import { detectHealthInsights,type Insight,type InsightPhase,type InsightEvidence,type InsightSeverity } from ${memory}
    const health:readonly Insight[]=detectHealthInsights("lab",decayInput)
    const healthPhase:InsightPhase|undefined=health[0]?.phase
    const healthLevel:InsightSeverity|undefined=health[0]?.severity
    const healthEvidence:readonly InsightEvidence[]|undefined=health[0]?.evidence
    // @ts-expect-error health checks require lifecycle protections
    detectHealthInsights("lab",currentGraph.records)
    // @ts-expect-error read-only record set
    if(health[0]) health[0].recordIds.pop()
    import { detectRelationshipInsights, type InsightRecord, type InsightWindow } from ${memory}
    const insightRows:readonly InsightRecord[]=decayInput.map(row=>({row,semanticType:"event",activationVelocity:0,lastActivated:1}))
    const insightSnapshot:InsightWindow={at:1,namespace:"lab",records:insightRows}
    const relationshipReports:readonly Insight[]=detectRelationshipInsights(insightSnapshot)
    import { detectInsights,detectCrossDomainInsights,type InsightBudget,type InsightReport } from ${memory}
    const insightReports:InsightReport=detectInsights(insightSnapshot)
    const decisionBudget:InsightBudget=detectCrossDomainInsights(insightSnapshot).decisions
    import { summarizeMaintenanceHistory, type MaintenanceCycle, type MaintenanceHistoryInput,type MaintenanceHistoryReport,type MaintenanceTrendSummary,type ReflectionSummary,type ReflectionDigest } from ${memory}
    const maintenanceCycles:readonly MaintenanceCycle[]=[]
    const historyInput:MaintenanceHistoryInput={namespaces:["lab"],cycles:maintenanceCycles}
    const historyReport:MaintenanceHistoryReport=summarizeMaintenanceHistory(historyInput)
    const trendHistory:MaintenanceTrendSummary=historyReport.trends
    const reflectionDigest:ReflectionDigest=historyReport.digest
    const recentSummaries:readonly ReflectionSummary[]=historyReport.recent
    import { reviewScheduledTasks,type ScheduledTask,type ScheduleWindow,type ScheduledTaskReview } from ${memory}
    const scheduled:readonly ScheduledTask[]=[]
    const schedule:ScheduleWindow={namespace:"lab",at:"2026-02-28T10:00:00Z",taskTag:"t",tasks:scheduled}
    const taskReview:ScheduledTaskReview=reviewScheduledTasks(schedule)
    import {buildMaintenanceReflection,type MaintenanceMetrics,type ReflectionInput,type ReflectionReview} from ${memory}
    const metrics:readonly MaintenanceMetrics[]=[]
    const reflectInput:ReflectionInput={schedule,metrics,clusters:[]}
    const reflectResult:ReflectionReview=buildMaintenanceReflection(reflectInput)
    const reflectedSummary:ReflectionSummary=reflectResult.summary
    // @ts-expect-error a summary cannot be reused as raw metrics
    buildMaintenanceReflection({...reflectInput,metrics:[reflectedSummary]})
    // @ts-expect-error the reference clock is explicit
    reviewScheduledTasks({namespace:"lab",taskTag:"t",tasks:scheduled})
    // @ts-expect-error a finding alone cannot be interpreted as a task
    reviewScheduledTasks({...schedule,tasks:taskReview.blockers})
    // @ts-expect-error reading a history requires an explicit scope
    summarizeMaintenanceHistory({cycles:maintenanceCycles})
    // @ts-expect-error a digest is not a history of measurements
    summarizeMaintenanceHistory({...historyInput,cycles:[reflectionDigest]})
    // @ts-expect-error the report cannot be marked complete by a caller
    decisionBudget.complete=true
    // @ts-expect-error a report cannot be used to generate new insights
    detectInsights(insightReports)

    // @ts-expect-error no implicit current time
    detectRelationshipInsights({namespace:"lab",records:insightRows})
    // @ts-expect-error relationship inputs include activity
    detectRelationshipInsights({...insightSnapshot,records:decayInput})


    for(const graph of documents){
      // @ts-expect-error the tag policy decision must be supplied
      previewMemoryDecay("lab",[{graph,pinned:false,supersededAt:null}])
    }
    // @ts-expect-error a string does not switch maintenance on or off
    previewMemoryDecay("lab",decayInput,"false")
    makeMultiSignalAlgorithm({nodes:currentGraph.nodes})
    // @ts-expect-error a merge requires a survivor
    maintenance.apply({kind:"merge",removeId:"m"})
    // @ts-expect-error the journal must return a typed Effect
    makeMaintenanceGraph("lab",documents,()=>Promise.resolve())
    const snapshot: StructuralGraph = makeStructuralGraph("lab",hostRecords)
    const connected: MultiSignalOptions = { nodes:snapshot.nodes,expandConnections:true }
    // @ts-expect-error structural metadata is never part of an ordinary external write
    const forgedFamily: MemoryRecord = {id:"p",namespace:"lab",content:"x",familyRelation:"family.sister"}
    import { memoryWriteStamp, type WriteStamp, type WriteSettings, recallProvenanceRanked, type ProvenanceHit, type StructuredQuery } from ${memory}
    const historical = makeTemporalMemory().pipe(Layer.provide(DefaultNoopLlmLayer))
    const write: WriteSettings = {channel:"agent-worker",stableTags:new Set(["active"])}
    // @ts-expect-error enabling associations requires a boolean
    makeTemporalMemory({associateByTags:"true"})
    const writeLayer = makeTemporalMemory({write,associateByTags:true}).pipe(Layer.provide(DefaultNoopLlmLayer))
    const stamp: Option.Option<WriteStamp> = await Effect.runPromise(memoryWriteStamp("lab","worker").pipe(Effect.provide(writeLayer)))
    // @ts-expect-error a write channel must be supplied by the trusted host
    const forgedChannel: MemoryRecord = {namespace:"lab",id:"x",content:"x",channel:"voice"}
    import { makeRecallSession, cleanupStaleSessions, type RecallSessionStats } from ${memory}
    const historyQuery = {namespace:"lab",query:"quartz",at:42,limit:1}
    const visit = makeRecallSession("visit")
    const stats: Option.Option<RecallSessionStats> = await Effect.runPromise(visit.end().pipe(Effect.provide(historical)))
    await Effect.runPromise(visit.recallAt(historyQuery).pipe(Effect.provide(historical)))
    await Effect.runPromise(cleanupStaleSessions().pipe(Effect.provide(historical)))
    // @ts-expect-error sessions require a temporal memory
    await Effect.runPromise(visit.end().pipe(Effect.provide(InMemoryStorage)))
    // @ts-expect-error a public query cannot select a host session implicitly
    recallAt({...historyQuery,sessionId:"untrusted"})
    await Effect.runPromise(recallAt(historyQuery).pipe(Effect.provide(historical)))
    await Effect.runPromise(recallAsOf(historyQuery).pipe(Effect.provide(historical)))
    const current: StructuredQuery = {namespace:"lab",query:"quartz",limit:1}
    const ranked: readonly ProvenanceHit[] = await Effect.runPromise(recallProvenanceRanked(current).pipe(Effect.provide(historical)))
    // @ts-expect-error structured recall gets the current time from the host
    recallProvenanceRanked({...current,at:0})
    import { MemoryLive, remember, recordFeedback, memoryFeedback, type MemoryFeedback } from ${memory}
    const changed: boolean = await Effect.runPromise(recordFeedback("lab","past",false).pipe(Effect.provide(historical)))
    const feedbackStats: Option.Option<MemoryFeedback> = await Effect.runPromise(memoryFeedback("lab","past").pipe(Effect.provide(historical)))
    // @ts-expect-error the feedback service is not part of ordinary memory
    await Effect.runPromise(recordFeedback("lab","past",true).pipe(Effect.provide(MemoryLive)))
    // @ts-expect-error callers cannot write unsigned counters through remember
    remember({namespace:"lab",id:"past",content:"data",feedbackPositive:3})
    const activity: Option.Option<MemoryActivity> = await Effect.runPromise(memoryActivity("lab","past").pipe(Effect.provide(historical)))
    // @ts-expect-error a regular storage has no system creation clock
    await Effect.runPromise(recallAt(historyQuery).pipe(Effect.provide(InMemoryStorage)))
    const settings: TrustSettings = { sourceAuthority: new Map([["worker",0.85]]) }
    const provenance: RecallProvenance = { source:"worker",sourceType:"generated",trustScore:0.5 }
    const graph: MultiSignalOptions = {
      trust:settings, expandConnections:true, nodes:[{id:"a",namespace:"lab",provenance,connections:[{id:"b",weight:1}]}],
    }
    await createMemory(Layer.merge(InMemoryStorage,makeMultiSignalAlgorithm(graph))).close()
    // @ts-expect-error provenance is only valid in trusted Layer configuration
    const forgedRecord:MemoryRecord = {id:"a",namespace:"lab",content:"x",provenance}
    // @ts-expect-error an unscoped graph node is not valid
    makeMultiSignalAlgorithm({ nodes: [{id:"a"}] })
    const mode: FusionMode = "embedding_only"
    import { classifyClaim, parseClaimCertainty, RuleClaimClassifierLayer, makeClaimClassifierLayer, type ClaimCertainty, type ClaimAssessment } from ${memory}
    const name: ClaimCertainty | undefined = parseClaimCertainty("maybe")
    const classified: ClaimAssessment = await Effect.runPromise(classifyClaim("I heard it").pipe(Effect.provide(RuleClaimClassifierLayer)))
    await Effect.runPromise(classifyClaim("x").pipe(Effect.provide(makeClaimClassifierLayer(() => Effect.succeed(Option.some("asserted"))))))
    // @ts-expect-error classifiers must return a known certainty label
    makeClaimClassifierLayer(() => Effect.succeed(Option.some("undecided")))
    // @ts-expect-error a caller must choose an LLM layer
    Effect.runPromise(classifyClaim("x"))
    import { scoreHypothesis, type HypothesisInput, type HypothesisEvidence, type BeliefHypothesis } from ${memory}
    const proofRow: HypothesisEvidence = {namespace:"lab",id:"a",confidence:1,supportMass:0,conflictMass:0,createdAt:0}
    const proofInput: HypothesisInput = {namespace:"lab",beliefId:"b",at:0,evidence:[proofRow]}
    const hypothesis: BeliefHypothesis = scoreHypothesis(proofInput)
    import { resolveBelief, type BeliefInput, type BeliefResolution, type BeliefState, type ContradictionEdge, type PreviousWinner } from ${memory}
    const opposition: readonly ContradictionEdge[] = []
    const lastWinner: PreviousWinner = {namespace:"lab",beliefId:"b",winnerId:hypothesis.id,stability:1}
    const round: BeliefInput = { group:proofInput, previous:lastWinner, contradictions:opposition, opposingIds:[] }
    const decision: BeliefResolution = resolveBelief(round)
    import {previewCognitiveRerank,type RerankEvidence,type RerankPreview,type RerankReport} from ${memory}
    const rankData:RerankEvidence={namespace:"lab",at:0,records:[],beliefs:[decision]}
    const rankResult:RerankPreview=previewCognitiveRerank(rankData,[],5)
    const rankReport:RerankReport|undefined=rankResult.reports[0]
    // @ts-expect-error explicitly select the evaluation time
    previewCognitiveRerank({namespace:"lab",records:[]},[],5)
    // @ts-expect-error immutable reports
    rankResult.reports.pop()
    import {type RerankCausality} from ${memory}
    const rankCausal:RerankCausality={mode:"StrictRepeatedWindows",patterns:[]}
    previewCognitiveRerank({...rankData,causal:rankCausal,concepts:[],hints:[]},[],2)
    const stackOptions:MultiSignalOptions={rerank:{...rankData,verdicts:externalVotes}}
    withEmbeddings("equal",stackOptions)
    makeTemporalMemory(stackOptions)
    makeMultiSignalAlgorithm(stackOptions)
    // @ts-expect-error a verdict binds the winner as well as the belief
    makeMultiSignalAlgorithm({rerank:{...rankData,verdicts:[{namespace:"lab",beliefId:"b",worldVerdict:"Refuted"}]}})
    // @ts-expect-error causal replay always needs its mode
    previewCognitiveRerank({...rankData,causal:{patterns:[]}},[],2)
    const consensus: BeliefState = decision.state
    import { inspectBeliefs, type BeliefInspectionInput, type BeliefInspection, type BeliefRecordTags, type BeliefObservation, type ContradictionCluster, type BeliefInstabilitySummary, type BeliefVolatilityBands } from ${memory}
    const annotated: BeliefRecordTags = {namespace:"lab",id:"a",tags:["fruit"]}
    const viewRow: BeliefObservation = {namespace:"lab",beliefId:"b",key:"lab:b",state:consensus,recordIds:["a"],volatility:0,stability:decision.stability,conflictMass:decision.conflictMass}
    const inspection: BeliefInspectionInput = {namespace:"lab",records:[annotated],beliefs:[viewRow]}
    const inspected: BeliefInspection = inspectBeliefs(inspection)
    const clusters: readonly ContradictionCluster[] = inspected.clusters
    const unstable: BeliefInstabilitySummary = inspected.summary
    const bands: BeliefVolatilityBands = unstable.volatilityBands
    // @ts-expect-error an explicit namespace is mandatory
    inspectBeliefs({records:[annotated],beliefs:[viewRow]})
    // @ts-expect-error undefined cannot be supplied as an explicit cap
    inspectBeliefs({...inspection,limit:undefined})
    import { previewConsequence, previewRefutationClear, type WorldVerdict, type ScopedVerdict, type ConsequencePolarity, type LinkedConsequence, type RefutationCorrection, type VerdictPreview, type ConsequencePreview } from ${memory}
    const initialWorld: WorldVerdict = "EvidenceDebt"
    const currentVerdict: ScopedVerdict = {namespace:"lab",beliefId:"b",worldVerdict:initialWorld}
    const externalEvent: LinkedConsequence = {namespace:"lab",beliefId:"b",consequence:"fail",trust:0}
    const previewed: ConsequencePreview = previewConsequence(currentVerdict,externalEvent)
    const sense: ConsequencePolarity = previewed.polarity
    const correction: RefutationCorrection = {namespace:"lab",beliefId:"b",reason:"retracted"}
    const corrected: VerdictPreview = previewRefutationClear(previewed.next,correction)
    import { discoverConcepts, type ConceptInput, type ConceptBelief, type ConceptCandidate, type ConceptDiscovery, type ConceptState } from ${memory}
    const seedInput: ConceptBelief={...currentVerdict,semanticType:"fact",state:"singleton",tags:["orchard"],stability:2,confidence:1,supportMass:2,recordIds:["a"]}
    const conceptInput: ConceptInput={namespace:"lab",at:1,beliefs:[seedInput],records:[{id:"a",namespace:"lab",content:"orchard"}]}
    const discovery: ConceptDiscovery=discoverConcepts(conceptInput)
    const concept: ConceptCandidate|undefined=discovery.candidates[0]
    const maturity: ConceptState|undefined=concept?.state
    import { surfaceConcepts, type ConceptSurfaceOptions, type SurfacedConcept } from ${memory}
    const scopeOptions: ConceptSurfaceOptions={namespace:"lab",mode:"inspect",recordId:"a"}
    const projection:readonly SurfacedConcept[]=surfaceConcepts(discovery.candidates,scopeOptions)
    // @ts-expect-error the namespace choice must be explicit
    surfaceConcepts(discovery.candidates,{mode:"inspect"})
    // @ts-expect-error omit absent options
    surfaceConcepts(discovery.candidates,{namespace:"lab",mode:undefined})
    import { resolveTemporal, temporalRecencyWeight, type TemporalResolution } from ${memory}
    const calendar:TemporalResolution=Effect.runSync(resolveTemporal("today",480))
    const relativeWeight:number=temporalRecencyWeight(calendar.date??calendar.today,calendar.today,7)
    // @ts-expect-error offset is expressed in minutes
    resolveTemporal("today","+08:00")
    // @ts-expect-error date can be absent
    temporalRecencyWeight(calendar.date,calendar.today,7)
    import { SemanticSynonyms } from ${memory}
    const vocabulary=new SemanticSynonyms([["map","chart"]])
    const aliases:readonly string[]=vocabulary.getSynonyms("map")
    const words:string=vocabulary.expandText("map",1)
    // @ts-expect-error per-word limit is explicit
    vocabulary.expandText("map")
    // @ts-expect-error lists are read-only snapshots
    aliases.push("other")
    import { ConceptHierarchy } from ${memory}
    const taxonomy=new ConceptHierarchy([["dog","pet"]])
    const parents:readonly string[]=taxonomy.getParents("dog")
    const relation:boolean=taxonomy.isA("dog","pet",1)
    // @ts-expect-error depth is explicit
    taxonomy.getDescendants("pet")
    // @ts-expect-error parents are a read-only snapshot
    parents.push("canine")
    import { SemanticEnhancer, type SemanticConfig, type SemanticExpansion } from ${memory}
    const queryRules:SemanticConfig={maxSynonymsPerWord:2}
    const queryEngine=new SemanticEnhancer(queryRules)
    const expandedQuery:SemanticExpansion=Effect.runSync(queryEngine.expandQuery("car"))
    // @ts-expect-error config is read-only
    queryEngine.config.useConcepts=false
    // @ts-expect-error additions are read-only
    expandedQuery.additions.push("bus")
    // @ts-expect-error optional flags must be omitted or explicitly boolean
    new SemanticEnhancer({useConcepts:undefined})
    import { nodeIdFor, type NodeId, NeighborMassFootprint, neighborMassRoleSimilarity } from ${memory}
    const recordNode:NodeId=nodeIdFor("rec-a")
    const footprint=new NeighborMassFootprint([recordNode])
    const roleScore:number=neighborMassRoleSimilarity([recordNode],[0xffffffffffffffffn])
    const presence:readonly bigint[]=footprint.words
    // @ts-expect-error no implicit conversion from a number
    new NeighborMassFootprint([Number(recordNode)])
    // @ts-expect-error public snapshot is read-only
    presence[0]=0n
    import { Topology, type TopologyEdge } from ${memory}
    const topology=new Topology()
    topology.connectBidirectional(0n,recordNode,0.5)
    const links:readonly TopologyEdge[]=topology.neighborEdges(recordNode)
    const strength:number|undefined=topology.edgeWeight(0n,recordNode)
    // @ts-expect-error topology IDs require bigint
    topology.removeNode(0)
    import { countOutcomeSignals, parseOutcome, type OutcomeClassifier, type OutcomeEvidence, type OutcomeSignals } from ${memory}
    const classifyOutcome:OutcomeClassifier=parseOutcome
    const outcomeRow:OutcomeEvidence={tags:[],semanticType:"fact",metadataOutcome:"positive"}
    const outcomeCounts:OutcomeSignals=countOutcomeSignals([outcomeRow])
    // @ts-expect-error optional metadata must be absent or a string
    countOutcomeSignals([{...outcomeRow,metadataOutcome:undefined}])
    // @ts-expect-error polarity must be a supported literal
    const unknownOutcome:OutcomeClassifier=()=>"failure"
    import { assessCausalEvidence, type CausalEvidence, type CausalAssessment } from ${memory}
    const edgeEvidence:CausalEvidence={explicitSupport:2,temporalSupport:0,temporalWindows:0,competingSupport:0,competingOutcomes:0,effectSignatures:1,signals:{positive:1,negative:0},normalizedLift:0.6,strength:0.75}
    const assessment:CausalAssessment=assessCausalEvidence(edgeEvidence)
    // @ts-expect-error output may have no safe label
    const certainLabel:string=assessment.kind
    // @ts-expect-error modes must be explicit and known
    assessCausalEvidence(edgeEvidence,"trust")
    import { scoreCausalPattern, type CausalScore, type CausalScoreInput } from ${memory}
    const scoreInput:CausalScoreInput={namespace:"work",records:["a","b","c"].map((id,i)=>({id,namespace:"work",createdAt:i,strength:0.5,content:"OK",semanticType:"event",metadataOutcome:"positive",tags:[]})),edges:["b","c"].map(effectId=>({causeId:"a",effectId,explicit:true})),competingSupport:0,competingOutcomes:0}
    const causalResult:CausalScore=scoreCausalPattern(scoreInput)
    // @ts-expect-error only supplied support edges count
    scoreCausalPattern({...scoreInput,support:3})
    import { extractCausalEdges, type CausalWindow, type CausalExtraction, type CausalTopology } from ${memory}
    const causalHistory:CausalWindow={namespace:"work",records:scoreInput.records,links:[]}
    const scopedTopology:CausalTopology={namespace:"work",graph:topology}
    const evidenceEdges:CausalExtraction=extractCausalEdges(causalHistory,scopedTopology)
    // @ts-expect-error a topology must carry a namespace
    extractCausalEdges(causalHistory,topology)
    import { discoverCausalPatterns, type CausalDiscovery, type CausalPattern } from ${memory}
    const discoveredCausality:CausalDiscovery=discoverCausalPatterns(causalHistory,[],"StrictRepeatedWindows",scopedTopology)
    const firstCausalPattern:CausalPattern|undefined=discoveredCausality.patterns[0]
    // @ts-expect-error an unresolved membership hint cannot stand in for a belief resolution
    discoverCausalPatterns(causalHistory,[{beliefId:"a",namespace:"work",state:"singleton"}])
    import { CausalHistory, type CausalReference, type CausalInvalidation, type CausalRemoval } from ${memory}
    const ledger=new CausalHistory("work")
    const currentDiscovery:CausalDiscovery=ledger.discover(causalHistory)
    const selected:CausalReference|undefined=ledger.active()[0]
    if (selected) ledger.invalidate(selected,0)
    const removal:CausalRemoval={namespace:"work",recordId:"a",beliefIds:[]}
    const invalidations:readonly CausalInvalidation[]=ledger.invalidations()
    ledger.removeRecordProvenance(removal)
    // @ts-expect-error corrections require both the full key and namespace
    ledger.retract({id:"target"},0)
    import { assessPolicyEvidence, type PolicyAssessment, type PolicyEvidence, type PolicyActionKind, type PolicyPolarity } from ${memory}
    const policyBasis:PolicyEvidence={causal:edgeEvidence,temporalConsistency:1,outcomeStability:1,causeConfidence:1,effectConfidence:null,recordConfidence:0.5,evidenceSourceFloor:"recorded"}
    const policyScore:PolicyAssessment|null=assessPolicyEvidence(policyBasis)
    const decisionKind:PolicyActionKind|undefined=policyScore?.actionKind
    const decisionPolarity:PolicyPolarity|undefined=policyScore?.polarity
    // @ts-expect-error an unqualified seed has no policy score
    const actionable:PolicyAssessment=assessPolicyEvidence(policyBasis)
    // @ts-expect-error explicit null distinguishes absent confidence from zero
    assessPolicyEvidence({...policyBasis,causeConfidence:undefined})
    import { type PolicyDiscovery, type PolicyHint, type PolicyOrigin, type PolicyInput } from ${memory}
    const origins:readonly PolicyOrigin[]=causalHistory.records.map(({id,namespace})=>({namespace,id,confidence:1,sourceType:"recorded"}))
    const policySnapshot:PolicyInput={at:2,window:causalHistory,origins,beliefs:[],concepts:[]}
    const policyReport:PolicyDiscovery=ledger.policyHints(policySnapshot)
    ledger.policyHints({...policySnapshot,verdicts:externalVotes})
    // @ts-expect-error a verdict cannot omit the current winner
    ledger.policyHints({...policySnapshot,verdicts:[{namespace:"work",beliefId:"b",worldVerdict:"Refuted"}]})
    import {type FeedbackVolatility, type FeedbackBelief, type FeedbackEntry, type FeedbackReview} from ${memory}
    const prior:readonly FeedbackVolatility[]=[]
    const feedbackReview:FeedbackReview=ledger.previewLayerFeedback(policySnapshot,prior,scopedTopology)
    const updates:readonly FeedbackBelief[]=feedbackReview.beliefs
    const event:FeedbackEntry|undefined=feedbackReview.entries[0]
    // @ts-expect-error raw policy hints cannot replace volatility
    ledger.previewLayerFeedback(policySnapshot,policyReport.hints)
    // @ts-expect-error evidence must include explicit volatility for each belief
    ledger.previewLayerFeedback(policySnapshot)
    // @ts-expect-error scores are immutable
    if(updates[0]) updates[0].score=1
    const firstHint:PolicyHint|undefined=policyReport.hints[0]
    // @ts-expect-error inputs must identify their evidence
    ledger.policyHints({window:causalHistory,at:2,beliefs:[],concepts:[]})
    // @ts-expect-error hints cannot change the evidence list
    if(firstHint) firstHint.supportingRecordIds.push("extra")
    import { type SurfacedPolicyHint } from ${memory}
    const surfacedPolicies:readonly SurfacedPolicyHint[]=ledger.surfacePolicyHints(policySnapshot,3,scopedTopology)
    const advisory:"prefer"|"recommend"|"verify"|"avoid"|"warn"|undefined=surfacedPolicies[0]?.actionKind
    // @ts-expect-error no caller-supplied policy report
    ledger.surfacePolicyHints(policyReport)
    // @ts-expect-error display cannot expose the internal key
    if(surfacedPolicies[0]) surfacedPolicies[0].key
    import { type PolicyReference,type PolicyRetraction } from ${memory}
    const pending:PolicyReference|undefined=firstHint
    if(pending) ledger.retractPolicyHint(policySnapshot,pending,undefined,scopedTopology)
    const withdrawals:readonly PolicyRetraction[]=ledger.policyRetractions()
    // @ts-expect-error immutable policy correction
    if(withdrawals[0]) withdrawals[0].reason="changed"
    // @ts-expect-error need the audit key and timestamp
    if(surfacedPolicies[0]) ledger.retractPolicyHint(policySnapshot,surfacedPolicies[0])



    // @ts-expect-error edge snapshots are read-only
    if(links[0]) links[0].weight=1
    // @ts-expect-error require an explicit world verdict even when consensus is strong
    discoverConcepts({...conceptInput,beliefs:[{...seedInput,worldVerdict:undefined}]})
    // @ts-expect-error a single view requires an explicit time
    discoverConcepts({namespace:"lab",beliefs:[],records:[]})
    // @ts-expect-error require scoped evidence
    previewConsequence(currentVerdict,{beliefId:"b",consequence:"ok",trust:1})
    // @ts-expect-error clearing a refutation requires a reason
    previewRefutationClear(currentVerdict,{namespace:"lab",beliefId:"b"})
    // @ts-expect-error contradiction edges must be supplied explicitly
    resolveBelief({group:proofInput,previous:null,opposingIds:[]})
    // @ts-expect-error no inherited winner across domains
    resolveBelief({...round,previous:{beliefId:"b",winnerId:hypothesis.id,stability:1}})
    // @ts-expect-error a fixed clock is mandatory
    scoreHypothesis({namespace:"lab",beliefId:"b",evidence:[proofRow]})
    // @ts-expect-error omission carries semantics
    scoreHypothesis({...proofInput,evidence:[{...proofRow,validFrom:undefined}]})
    import { describeExperienceSource, inspectGeneratedClaim, compareExperienceClaim, type GeneratedClaimAssessment, type GeneratedClaimInput } from ${memory}
    const generatedInput: GeneratedClaimInput = { certainty: "hedged", level:3, contradictsRecordedBelief:true }
    const generatedAssessment: GeneratedClaimAssessment = inspectGeneratedClaim(generatedInput)
    const signal: "low"|"moderate"|"high" = compareExperienceClaim("lab","abc",{namespace:"lab",content:"xyz"}).band
    // @ts-expect-error an independent contradiction decision is mandatory
    inspectGeneratedClaim({certainty:"asserted",level:1})
    // @ts-expect-error a metadata label is distinct from a source enum
    describeExperienceSource("human")
    // @ts-expect-error records must carry their own namespace
    compareExperienceClaim("lab","text",{content:"text"})
    const provider = Layer.succeed(LLM, { embed: (_text, kind) =>
      Effect.succeed(kind === "document" ? Option.some([1]) : Option.none()) })
    await createMemory(withEmbeddings(mode,graph).pipe(Layer.provide(Layer.merge(InMemoryStorage, provider)))).close()
    await createMemory(withEmbeddings().pipe(Layer.provide(Layer.merge(InMemoryStorage, DefaultNoopLlmLayer)))).close()
    // @ts-expect-error an embedding layer still needs an LLM provider
    createMemory(withEmbeddings().pipe(Layer.provide(InMemoryStorage)))
    // @ts-expect-error unknown RRF mode
    withEmbeddings("guess")
    // @ts-expect-error the SQLite adapter requires an explicit database path
    sqliteStorage()
    const client = createMemory()
    const store = Layer.succeed(Storage, { save: Effect.succeed, search: () => Effect.succeed([]) })
    await createMemory(Layer.merge(store, Bm25Algorithm)).close()
    // @ts-expect-error provide a namespace read or a direct search
    Storage.of({ save: Effect.succeed })
    // @ts-expect-error direct queries must return an Effect, including empty results
    Storage.of({ save: Effect.succeed, search: () => [] })
    const record: MemoryRecord = await client.remember({ id: "m1", namespace: "lab", content: "aurora lights" })
    const tagged = await client.remember({ ...record, id: "m2", tags: ["sky"] })
    const labels: readonly string[] | undefined = tagged.tags
    // @ts-expect-error saved labels are read-only
    tagged.tags?.push("internal")
    // @ts-expect-error tag elements must be strings
    await client.remember({ ...record, tags: [1] })
    // @ts-expect-error absence and undefined are distinct
    await client.remember({ ...record, tags: undefined })
    const request = { namespace: record.namespace, query: "aurora", at: 0, limit: 1 }
    const capsule: Capsule = await client.contextCapsule(request, 30)
    // @ts-expect-error namespace is required
    await client.remember({ id: "m1", content: "not scoped" })
    // @ts-expect-error omitted fields cannot be set to undefined
    await client.remember({ ...record, validUntil: undefined })
    // @ts-expect-error the projection is read-only
    capsule.entries.push({ id: "m2", content: "changed", estimatedTokens: 18, truncated: false })
    await client.close()
  `,
  )
  execFileSync(process.execPath, [runtime, "seed"], { cwd: stage, stdio: "inherit" })
  execFileSync(process.execPath, [runtime], { cwd: stage, stdio: "inherit" })
  const flags = [
    "--noEmit",
    "--strict",
    "--module",
    "NodeNext",
    "--target",
    "ES2023",
    "--exactOptionalPropertyTypes",
    "--verbatimModuleSyntax",
    "--noUncheckedIndexedAccess",
    "--skipLibCheck",
    "false",
    types,
  ]
  for (const tsc of [
    createRequire(import.meta.url).resolve("ts-compiler/bin/tsc"),
    join(root, "node_modules/typescript/bin/tsc"),
  ]) {
    execFileSync(process.execPath, [tsc, ...flags], { cwd: stage, stdio: "inherit" })
  }
  cpSync(join(root, "packages/service-memory/demo.mjs"), join(stage, "demo.mjs"))
  // Include optional adapters even when the bundler drops the unused layer from the demo.
  writeFileSync(
    join(stage, "index.html"),
    `<script type="module" src="./demo.mjs"></script>
    <script type="module">
      import { MiniSearchMemory, MultiSignalMemory, createMemory, DefaultNoopLlmLayer, InMemoryStorage, withEmbeddings, makeTemporalMemory, recallAsOf, recallProvenanceRanked, memoryWriteStamp, findSimilarMemoryPairs, makeMaintenanceGraph, makeStructuralGraph, makeRecallSession, cleanupStaleSessions } from ${memory}
      await createMemory(MiniSearchMemory).close()
      await createMemory(MultiSignalMemory).close()
      import { Layer, Effect } from "effect"
      findSimilarMemoryPairs("lab",[{namespace:"lab",id:"p",content:"start"}],1,[{left:"start",right:"begin"}])
      import { describeMemoryLevel, inspectMemoryDynamics } from ${memory}
      import { GateRegistry, isRetentionActive } from ${memory}
      if (GateRegistry.RECALL_LATENCY_MAX_MS!==2 || !isRetentionActive({maxRecords:1n})) throw new Error("gate values")
      if (!inspectMemoryDynamics({level:describeMemoryLevel().value,pinned:false,strength:1,activationCount:5,
        connectionCount:0,tags:[],salience:0,semanticType:"fact",conflictMass:0,volatility:0}).canAutoPromote) throw new Error("promotion")
      import { recordFeedback, memoryFeedback } from ${memory}
      import { previewMemoryDecay } from ${memory}
      import { classifyClaim, RuleClaimClassifierLayer } from ${memory}
      if ((await Effect.runPromise(classifyClaim("maybe\u0558").pipe(Effect.provide(RuleClaimClassifierLayer)))).certainty!=="asserted") throw new Error("Unicode boundary")
      import { scoreHypothesis } from ${memory}
      const epoch = {namespace:"lab",id:"epoch",confidence:1,supportMass:0,conflictMass:0,createdAt:0}
      if (scoreHypothesis({namespace:"lab",beliefId:"age",at:822747.2105611059,evidence:[epoch]}).score!==0.5065252184867859) throw new Error("belief midpoint")
      import { resolveBelief } from ${memory}
      const beliefGroup={namespace:"lab",beliefId:"age",at:0,evidence:[epoch,{...epoch,id:"later",confidence:0.99}]}
      const ruling=resolveBelief({group:beliefGroup,previous:null,opposingIds:[],contradictions:[{left:"epoch",right:"later"}]})
      if(ruling.state!=="unresolved"||ruling.winnerId!==null) throw new Error("belief tie")
      import {previewCognitiveRerank} from ${memory}
      const rerankRecords=["epoch","later","third","fourth"].map(id=>({id,namespace:"lab",content:id}))
      const rerankPage=previewCognitiveRerank({namespace:"lab",at:0,records:rerankRecords,beliefs:[ruling]},rerankRecords.map((record,i)=>({record,score:1-i/10})),4)
      if(rerankPage.reports[0]?.coverage!==0.5||rerankPage.hits[0]?.score!==Math.fround(0.97))throw new Error("rerank role")
      const rankConcept={namespace:"lab",id:"lab-fact",key:"lab:fact:example",semanticType:"fact",beliefIds:["a","b"],recordIds:["epoch"],unverifiedBeliefIds:[],tags:[],coreTerms:["example"],shellTerms:[],supportMass:1,confidence:.85,stability:2,cohesion:.9,abstractionScore:.8,state:"stable"}
      const rankByConcept=previewCognitiveRerank({namespace:"lab",at:0,records:rerankRecords,concepts:[rankConcept],causal:{mode:"StrictRepeatedWindows",patterns:[]},hints:[]},rerankPage.hits,4)
      if(rankByConcept.reports.length!==3||rankByConcept.hits[0].score!==Math.fround(Math.fround(0.97)*Math.fround(1.04)))throw new Error("layer order")
      import {makeMultiSignalAlgorithm} from ${memory}
      const stackClient=createMemory(Layer.merge(InMemoryStorage,makeMultiSignalAlgorithm({rerank:{namespace:"lab",at:0,records:rerankRecords,beliefs:[ruling],verdicts:[],concepts:[rankConcept]}})))
      try {
        for(const record of rerankRecords)await stackClient.remember(record)
        if(!(await stackClient.recall({namespace:"lab",query:"epoch",limit:1,at:0})).length)throw new Error("missing ranked page")
      }finally{await stackClient.close()}
      import { inspectBeliefs } from ${memory}
      const groupReport=inspectBeliefs({namespace:"lab",records:[{namespace:"lab",id:"epoch",tags:["fruit"]}],
        beliefs:[{namespace:"lab",beliefId:"age",key:"lab:fruit:fact",state:"singleton",recordIds:["epoch"],volatility:0.2,stability:2,conflictMass:0}]})
      if(groupReport.summary.volatilityBands.high!==1||groupReport.clusters.length!==1) throw new Error("volatility band")
      import { previewConsequence, previewRefutationClear } from ${memory}
      const subject={namespace:"lab",beliefId:"b"}
      const denied=previewConsequence({...subject,worldVerdict:"Refuted"},{...subject,consequence:"pass",trust:1})
      if(denied.changed||!previewRefutationClear(denied.next,{...subject,reason:"error"}).needsVerification) throw new Error("world verdict")
      import { discoverConcepts } from ${memory}
      const selection = discoverConcepts({namespace:"lab",at:1,records:[{id:"s",namespace:"lab",content:"Orchard gate"}],
        beliefs:["b","c"].map(beliefId=>({namespace:"lab",beliefId,state:"singleton",worldVerdict:"EvidenceDebt",stability:3,confidence:1,supportMass:2,recordIds:["s"],tags:["gate"],semanticType:"fact"}))})
      if(selection.candidates[0]?.unverifiedBeliefIds.length!==2) throw new Error("concept source")
      import { surfaceConcepts } from ${memory}
      if(surfaceConcepts(selection.candidates,{mode:"inspect",namespace:"lab",recordId:"s"})[0]?.unverifiedBeliefIds.length!==2) throw new Error("concept projection")
      import { resolveTemporal, temporalRecencyWeight } from ${memory}
      const calendar = Effect.runSync(resolveTemporal("snow today"))
      if(calendar.resolved !== "snow " + calendar.today || temporalRecencyWeight("2024-01-01","2024-01-08",7)!==0.5) throw new Error("semantic calendar")
      import { SemanticSynonyms } from ${memory}
      if(new SemanticSynonyms().expandText("Car",2)!=="Car auto automobile")throw new Error("semantic synonyms")
      import { ConceptHierarchy } from ${memory}
      const taxonomy=new ConceptHierarchy()
      if(!taxonomy.getDescendants("object",3).includes("car")||taxonomy.getAncestors("device",2).length!==2)throw new Error("semantic hierarchy")
      import { SemanticEnhancer } from ${memory}
      const queryEngine=new SemanticEnhancer()
      if(Effect.runSync(queryEngine.expandQuery("仓")).text!=="仓")throw new Error("unexpected query expansion")
      import { nodeIdFor, NeighborMassFootprint } from ${memory}
      const footprint=new NeighborMassFootprint([nodeIdFor("rec-a")])
      if(footprint.popcount()!==3||footprint.overlap(footprint)!==1) throw new Error("neighbor mass")
      import { Topology } from ${memory}
      const topology=new Topology()
      topology.connectBidirectional(1n,2n,0.25)
      topology.connectBidirectional(2n,3n,0.5)
      if(topology.weightedNeighborOverlap(1n,3n)!==0.5) throw new Error("weighted neighbor overlap")
      import { countOutcomeSignals } from ${memory}
      if(countOutcomeSignals([{tags:["consequence-refute"],semanticType:"contradiction"}]).negative!==3)
        throw new Error("outcome signals")
      import { assessCausalEvidence } from ${memory}
      const edgeEvidence={explicitSupport:2,temporalSupport:0,temporalWindows:0,competingSupport:0,competingOutcomes:0,effectSignatures:1,signals:{positive:1,negative:0},normalizedLift:0.6,strength:0.75}
      if(assessCausalEvidence(edgeEvidence).state!=="Stable")throw new Error("causal evidence")
      import { scoreCausalPattern } from ${memory}
      if(scoreCausalPattern({namespace:"work",records:["a","b","c"].map((id,i)=>({id,namespace:"work",createdAt:i,strength:0.5,content:"OK",semanticType:"event",metadataOutcome:"positive",tags:[]})),edges:["b","c"].map(effectId=>({causeId:"a",effectId,explicit:true})),competingSupport:0,competingOutcomes:0}).assessment.kind!=="causes")throw new Error("causal scoring")
      import { extractCausalEdges } from ${memory}
      const edgeRows=["a","b"].map((id,i)=>({id,namespace:"work",createdAt:i,strength:0.5,content:"OK",semanticType:"event",tags:[]}))
      if(extractCausalEdges({namespace:"work",records:edgeRows,links:[]}).temporalCount!==1)throw new Error("causal window")
      import { discoverCausalPatterns } from ${memory}
      if(discoverCausalPatterns({namespace:"work",records:edgeRows,links:[]}).blockedEvidence!==1)throw new Error("causal discovery")
      import { CausalHistory } from ${memory}
      const ledger=new CausalHistory("work")
      const oneLink=ledger.discover({namespace:"work",records:edgeRows,links:[]})
      if(!ledger.invalidate(oneLink.patterns[0],1)||ledger.active().length) throw new Error("causal history")
      import { assessPolicyEvidence } from ${memory}
      const policyBasis={causal:edgeEvidence,temporalConsistency:1,outcomeStability:1,causeConfidence:1,effectConfidence:null,recordConfidence:0.5,evidenceSourceFloor:"recorded"}
      if(assessPolicyEvidence(policyBasis)?.actionKind!=="Warn")throw new Error("policy scoring")
      const policySnapshot={at:1,window:{namespace:"work",records:edgeRows,links:[]},origins:edgeRows.map(({id,namespace})=>({id,namespace,confidence:1,sourceType:"recorded"})),beliefs:[],concepts:[]}
      if(ledger.policyHints(policySnapshot).hints.length) throw new Error("revoked policy evidence")
      if(ledger.surfacePolicyHints({...policySnapshot,verdicts:[]}).length) throw new Error("invalidated policy with verdicts")
      if(ledger.previewLayerFeedback(policySnapshot,[]).entries.length) throw new Error("revoked feedback")
      if(ledger.surfacePolicyHints(policySnapshot).length) throw new Error("revoked policy surfaced")
      if(ledger.policyRetractions().length || ledger.retractPolicyHint(policySnapshot,{namespace:"work",id:"absent",key:"absent",lastUpdated:1})) throw new Error("missing policy retraction")



      import { inspectGeneratedClaim, compareExperienceClaim } from ${memory}
      if (inspectGeneratedClaim({certainty:"hedged",level:4,contradictsRecordedBelief:true}).level!==3) throw new Error("level guard")
      if (compareExperienceClaim("lab","УКРАЇНА",{namespace:"lab",content:"україна"}).similarity!==1) throw new Error("case folding")
      import { SalienceScorer } from ${memory}
      if (new SalienceScorer().computeSalience("hello",[0.0957,1]).resonance!==0.30935418605804443) throw new Error("invalid resonance")
      if(previewMemoryDecay("lab",[]).archived!==0) throw new Error("unexpected archive")
      import {detectHealthInsights} from ${memory}
      if(detectHealthInsights("lab",[]).length) throw new Error("unexpected health report")
      import {detectRelationshipInsights} from ${memory}
      if(detectRelationshipInsights({namespace:"lab",at:1,records:[]}).length) throw new Error("unexpected relationship report")
      import { detectInsights,detectCrossDomainInsights } from ${memory}
      const emptyWindow={namespace:"lab",at:1,records:[]}
      if(detectInsights(emptyWindow).insights.length||!detectCrossDomainInsights(emptyWindow).serendipity.complete) throw new Error("unexpected aggregate report")
      import {summarizeMaintenanceHistory} from ${memory}
      const emptyHistory=summarizeMaintenanceHistory({namespaces:["lab"],cycles:[]})
      if(emptyHistory.digest.totalFindings||emptyHistory.trends.snapshotCount) throw new Error("unexpected maintenance history")
      import {reviewScheduledTasks} from ${memory}
      const scheduled=reviewScheduledTasks({namespace:"lab",at:"2026-02-28T12:00:00Z",taskTag:"t",tasks:[]})
      if(scheduled.reminders.length||scheduled.overdueCount)throw new Error("unexpected scheduled task")
      import {buildMaintenanceReflection} from ${memory}
      if(typeof buildMaintenanceReflection!=="function")throw new Error("missing reflection function")
      import {reviewEpistemicSignals} from ${memory}
      if(reviewEpistemicSignals({namespace:"lab",records:[]}).report.updatedRecords!==0)throw new Error("unexpected epistemic update")
      import {previewMaintenanceLifecycle} from ${memory}
      if(previewMaintenanceLifecycle({namespace:"lab",records:[],cycle:"10"}).levelFix?.kept!==0)throw new Error("bad lifecycle cycle")
      import {previewMaintenanceArchival} from ${memory}
      if(previewMaintenanceArchival({namespace:"lab",at:"2026-01-01T00:00:00Z",records:[]}).archived!==0)throw new Error("bad archival window")
      import {previewPostDiscovery} from ${memory}
      if(previewPostDiscovery({namespace:"lab",at:"2026-02-28T12:00:00Z",records:[],contradictions:[]}).removedIds.length)throw new Error("bad post-discovery window")
      import {previewMaintenance} from ${memory}
      const initialWindow={namespace:"lab",at:"2026-02-28T12:00:00Z",records:[],contradictions:[]}
      const cycleOne=await Effect.runPromise(previewMaintenance({window:initialWindow,cycle:"1"},()=>[]))
      const cycleTwo=await Effect.runPromise(previewMaintenance({window:initialWindow,cycle:"2"},()=>[],cycleOne))
      if(cycleTwo.report.history.trends.snapshotCount!==2) throw new Error("bad cycle history")
      import {ActiveCortex,cortexSignature} from ${memory}
      const cortex=new ActiveCortex("lab")
      cortex.insert({record:{id:"r",content:"Wait",namespace:"lab",pinned:true},identity:false,coords:null,intensity:0.125,docId:"18446744073709551615"})
      if(cortexSignature([])!==0xbd60acb658c79e45n||cortex.getReflex({namespace:"lab",text:"Wait",identity:false,at:1})?.docId!=="18446744073709551615")throw new Error("bad reflex cache")
      import {WordPairLearner} from ${memory}
      const wordLearner=new WordPairLearner({namespace:"lab",minCooccurrence:1})
      wordLearner.observe({namespace:"lab",left:["light"],right:["bright"]})
      if(wordLearner.preview({namespace:"lab",known:[]}).proposals[0]?.pair.right!=="light") throw new Error("bad coactivation preview")
      import {LearnedCanonicalMap} from ${memory}
      const learnedMap=new LearnedCanonicalMap({namespace:"lab"})
      learnedMap.seed({namespace:"lab",at:5,pairs:[{token:"foo",canonical:"bar"},{token:"bar",canonical:"baz"}]})
      if(learnedMap.project("lab","FOO food")!=="bar food")throw new Error("bad learned projection")
      import {previewLearningCandidates} from ${memory}
      const learningRows=["credit","debit"].map((content,i)=>({record:{id:String(i),namespace:"lab",content},timestamp:i,dna:"one",sdrIndices:[i],nextId:null}))
      const candidateReport=previewLearningCandidates({namespace:"lab",at:3,headers:learningRows})
      if(candidateReport.candidates[0]?.evidence.support!==2)throw new Error("bad learning evidence")
      import {previewLearningCycle} from ${memory}
      const cycleCheck=previewLearningCycle({namespace:"lab",at:6,headers:learningRows},learnedMap.snapshot("lab"),{namespace:"lab",at:6,previousCycles:"0",approved:[]})
      if(cycleCheck.next.totalCycles!=="1"||cycleCheck.totalActive!==2||cycleCheck.newPairs!==0)throw new Error("bad learning review")
      import {discoverCrossConnections} from ${memory}
      if(discoverCrossConnections({namespace:"lab",records:[]}).length)throw new Error("bad indirect connection")
      import {groupMaintenanceClaims} from ${memory}
      if(groupMaintenanceClaims({namespace:"lab",records:[],at:0}).length)throw new Error("bad claim window")
      import {BeliefRound} from ${memory}
      if(new BeliefRound({namespace:"lab",records:[],at:0,contradictions:[]}).report.churnRate!==0) throw new Error("bad initial belief history")
      import {DiscoveryRound} from ${memory}
      const dRound=new DiscoveryRound({namespace:"lab",records:[],at:0,contradictions:[]},()=>[])
      if(dRound.stability.policy.churn!==0||dRound.feedback.entries.length)throw new Error("unexpected discovery history")
      if(new BeliefRound({namespace:"lab",records:[],at:0,contradictions:[]}).discoverConcepts([]).discovery.seedsFound!==0) throw new Error("unexpected winning seed")



      const maintenance = makeMaintenanceGraph("lab",[],()=>Effect.void)
      await Effect.runPromise(maintenance.apply({kind:"remove",removeId:"missing"}))
      if ((await Effect.runPromise(maintenance.consolidate())).checked!==0) throw new Error("empty graph")

      const {nodes} = makeStructuralGraph("lab",[])
      const layer = makeTemporalMemory({nodes,write:{channel:"voice"},associateByTags:true}).pipe(Layer.provide(DefaultNoopLlmLayer))
      await Effect.runPromise(memoryWriteStamp("lab","worker").pipe(Effect.provide(layer)))
      const visit = makeRecallSession("browser")
      await Effect.runPromise(Effect.gen(function*(){
        if (yield* recordFeedback("lab","missing",true)) throw new Error("feedback created a row")
        yield* memoryFeedback("lab","missing")
        yield* visit.recallAt({namespace:"lab",query:"quartz",at:42,limit:1})
        yield* visit.end()
        yield* cleanupStaleSessions()
      }).pipe(Effect.provide(layer)))
      await Effect.runPromise(recallProvenanceRanked({namespace:"lab",query:"quartz",limit:1}).pipe(Effect.provide(layer)))
      await Effect.runPromise(recallAsOf({namespace:"lab",query:"quartz",at:42,limit:1}).pipe(Effect.provide(layer)))
      await createMemory(withEmbeddings().pipe(Layer.provide(Layer.merge(InMemoryStorage, DefaultNoopLlmLayer)))).close()
    </script>`,
  )
  const browser = await build({
    root: stage,
    configFile: false,
    build: { target: "es2023", write: false },
    plugins: [
      {
        name: "reject-node-builtins",
        enforce: "pre",
        resolveId(id) {
          if (isBuiltin(id)) throw new Error("Node builtin in browser consumer: " + id)
        },
      },
    ],
  })
  // A minifier can emit Unicode identifiers that the target JS engine cannot parse.
  const chunks = [browser]
    .flat()
    .flatMap((result) => result.output.filter((item) => item.type === "chunk"))
  assert.ok(chunks.length > 0)
  for (const { code } of chunks) {
    execFileSync(process.execPath, ["--check", "--input-type=module"], { input: code, cwd: stage })
  }
  console.log("Isolated ESM, declarations and browser build passed without workspace sources")
} finally {
  rmSync(stage, { recursive: true, force: true })
}
