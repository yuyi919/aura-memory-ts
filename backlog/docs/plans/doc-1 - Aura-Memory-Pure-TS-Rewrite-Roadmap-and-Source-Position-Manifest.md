---
id: doc-1
title: Aura-Memory Pure TS Rewrite Roadmap and Source Position Manifest
type: specification
created_date: '2026-12-19T21:27:51Z'
updated_date: '2026-12-24T16:41:47Z'
---
# Aura-Memory Pure TypeScript Rewrite Roadmap & Source Position Manifest

- **Upstream Repo**: `https://github.com/teolex2020/aura-memory`
- **Pinned Commit SHA**: `739081e6d9c5ed3b1411f97ac27ea663be36e29f` (Version `1.65.0`, MIT License)
- **Status**: Gate 0 scope approved on 2026-12-24 (`TASK-1.3`). Gate 1 approved on 2026-12-24 (`TASK-2.5`, PR #1). Follow the Backlog tasks for live progress.
- **Total Audited Source Files**: `89` Rust files (`88,340` LOC)
  - `PORT` (Core Algorithms & Models): **44 files** (35,459 LOC)
  - `SELECTIVE` (Facades / Context Contracts / Optional Logic): **14 files** (33,073 LOC)
  - `DROP` (Security / Perf / Custom Storage Engine / Server / Bindings): **31 files** (19,808 LOC)

## 1. Delivery and verification (ADR 0006)

The file matrix tracks the retained responsibilities and their full-feature destinations. It does not force one TS file or package per Rust file. Start with a working vertical slice and expand it as the corresponding behavior becomes observable. Scope changes must remain traceable.

1. **Source**. Mark each ported module, key rule and library replacement with the applicable inclusive ranges at the pinned SHA, for example `// @aura-source src/lexical.rs:L122-L232`. Shared ranges can cover helpers. Keep the mapping for generated code on the authored facade or spec. Never edit generated output.
2. **Evidence**. Lock counterexamples before fixing isolation or behavior. Generate small JSON fixtures directly from the pinned Rust version for implemented rules. Keep original values in `fixtures/golden/phase-<N>/<module>.json` and record intentional differences in the relevant ADR. Fail on unknown drift or broken invariants. Specific parity commitments remain in their original tasks.
3. **Review**. Use a feature branch and PR. The development lead records alternatives, final rationale, evidence and rollback conditions for material choices in a new ADR. Keep independent High review for subtle choices. User sign-off on delivery remains required at `TASK-2.5` and the subsequent stage gates. No extra manual stop between model and storage.
4. **Runtime**. Node 26 and browser, pure TS with compatible JS/TS libraries. No native add-ons, Rust or WASM bindings or custom persistence engine.

### Delivery order

- **First slice (TASK-2)**. One neutral `packages/service-memory` package covers `remember → recall → contextCapsule`. Scope is a minimal record with validity, scoped in-memory storage, lexical recall and estimated-budget packing. Keep service contracts local to the single Forma module until another package needs to share them. Expose no implementation objects from third-party libraries. See ADR 0007.
- **Retrieval and storage**. Build on the first slice with TASK-3.1–3.4. Map the remaining Level, Record and signal types and public API as their algorithms land. Prioritize durable adapters as a separate slice when needed. TASK-6.3 retains full integration and snapshot acceptance. Do not equate the Map demo with persistence.
- **Evolution and belief**. TASK-4.1–4.3 cover state transitions, consequence and outcome semantics, guarded provenance and the offline claim classifier. Further cognition follows in TASK-5.
- **Audit and assembly**. TASK-6 retains evidence, full packing, versioning and runtime acceptance, including deferred tenant, identity, anchor and receipt contracts. No unimplemented responsibility is signed off by the first slice.

## 2. Effect v4 Three-Axis Context & Off-the-Shelf Storage Architecture

The three permitted service axes are introduced on first use. Phase 1 uses Storage and Algorithm. It requires no LLM service or network connection. Keep the domain portable and provide implementations through `Layer` at the host boundary.

| Context Axis | `Context.Service` Contracts | Default / Production `Layer` Strategy | Explicit Non-Goals |
|---|---|---|---|
| **1. `Storage`** (存储) | Single coarse-grained `Storage` (`Context.Service`) covering records, derived cognitive state, and snapshots | Node 26 built-in `node:sqlite`, browser IndexedDB and a `Map`-backed `InMemoryStorage` layer for tests and local use. Phase 1 covers the in-memory record projection. Production adapters and full schema are tracked by `TASK-6.3`. | Replace the six storage implementations marked `Replaced` below. Preserve the required domain operations in one service. |
| **2. `Algorithm`** (算法提供者) | Single coarse-grained `Algorithm` (`Context.Service`) grouping BM25, MinHash, SDR, RRF/rerank, belief/concept/causal/policy, and deterministic hash/clock | Deterministic `DefaultAlgorithmLayer` with source-mapped JS/TS primitives or verified custom TS. Apply ADR 0005 when comparing adapters. | No Rust, no WASM, no premature micro-Context fragmentation |
| **3. `LLM`** (LLM 接入) | Single coarse-grained `LLM` (`Context.Service`) grouping optional embedding overlay (`embedding.rs`), claim certainty hook (`certainty.rs`), and future enhancer hook | Default **`DefaultNoopLlmLayer`** (no-op embeddings + rule-based claim fallback) so core runs 100% offline/deterministic; swap in AI SDK / OpenAI / local model `Layer` at host entrypoint | Core recall, belief, causal, policy, and packing MUST work with zero LLM/embedding calls |

### Target package boundaries (ADR 0004, refined by ADR 0006)

- `packages/contract` owns shared models, service tags, schemas and typed errors. `packages/shared` owns platform-neutral utilities. Neither imports implementations.
- `packages/service-memory` starts with Storage, Algorithm and pure TS calculations. Extract `packages/service-algorithm` when a separate package is justified. Provide the default offline LLM fallback through a separate layer when needed. Services never import sibling services or Node infrastructure. Only single-module Forma has been validated. Keep its source in `spec/` and its generated TS in `src/generated/`.
- `apps/server` assembles implementations and owns Node resources. A separate Node adapter belongs in `packages/infra-*-node`. `apps/web` consumes only shared contracts and utilities. The browser storage target does not authorize importing service packages into the Playground.

## 3. Complete 89-File Classification Matrix

The phase and task labels below and in the symbol index preserve the original inventory for traceability. For current scheduling and acceptance use section 1 and the active tasks. Completion of TASK-2.1 or TASK-2.2 covers only the first-slice projection.

The 58 retained rows identify **planned primary TS paths for the expanded system**, including public facades for generated contracts. Create packages only with real implementations. Split mixed responsibilities at the boundaries above. For example, `record.rs` starts with identity, partition, content and validity in `packages/service-memory`. Extract shared contracts when consumers need them. Activation and decay remain in the Phase 3 algorithm layer. Map additional destinations and source ranges in their tasks. The 31 `DROP` rows comprise 25 exclusions and six storage replacements.

| Source File | LOC | Disposition | Phase / Task | Target TS Path | Rationale |
|---|---:|---|---|---|---|
| [`src/acl.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/acl.rs) | 181 | **DROP** | Excluded (Security) | `-` | Access control list enforcement (explicitly excluded) |
| [`src/anchors.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/anchors.rs) | 129 | **SELECTIVE** | Phase 1 (TASK-2.1) | `packages/contract/src/model/anchors.ts` | AnchorData / AnchorManager for core identity anchors |
| [`src/api_groups.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/api_groups.rs) | 637 | **SELECTIVE** | Phase 1 (TASK-2.2) | `packages/contract/src/api/groups.ts` | Public Memory/Explainability/Correction/Analytics API surface (drop Operator infra) |
| [`src/applicability.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/applicability.rs) | 271 | **PORT** | Phase 5 (TASK-6.1) | `packages/service-algorithm/src/audit/applicability.ts` | ApplicabilityContext & rule matching |
| [`src/audit.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/audit.rs) | 768 | **DROP** | Excluded (Security) | `-` | Tamper-evident cryptographic audit journal infra |
| [`src/audit_graph.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/audit_graph.rs) | 813 | **PORT** | Phase 5 (TASK-6.1) | `packages/service-algorithm/src/audit/audit-graph.ts` | Bitemporal Evidence & Decision Audit Graph read-model + explain_decision |
| [`src/aura.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura.rs) | 28160 | **SELECTIVE** | Phase 5 (TASK-6.3) | `apps/server/src/runtime/aura-runtime.ts` | ManagedRuntime host facade with memory orchestration delegated to service-memory (drop crypto/server/lock/cache) |
| [`src/aura_state.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/aura_state.rs) | 173 | **SELECTIVE** | Phase 5 (TASK-6.3) | `apps/server/src/runtime/aura-state.ts` | In-memory AuraConfigState / AuraRuntimeState container |
| [`src/backend.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/backend.rs) | 467 | **DROP** | Replaced (Storage Context) | `-` | Rust FsBackend disk I/O -> replaced by off-the-shelf Storage Context Layer (TASK-2.4) |
| [`src/background_brain.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/background_brain.rs) | 2084 | **PORT** | Phase 4 (TASK-5.3) | `packages/service-algorithm/src/maintenance/background-brain.ts` | ArchivalRule, MaintenanceConfig, ReflectionFinding/Digest |
| [`src/backup.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/backup.rs) | 711 | **DROP** | Replaced (Storage Context) | `-` | Custom binary backup manager -> handled by off-the-shelf DB/export |
| [`src/belief.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/belief.rs) | 3517 | **PORT** | Phase 3 (TASK-4.3) | `packages/service-algorithm/src/cognitive/belief.ts` | Hypothesis scoring (valid_from anchor) + BFS 2-coloring bipartite contradiction resolution |
| [`src/bin/aura-bridge.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/bin/aura-bridge.rs) | 1135 | **DROP** | Excluded (Binary) | `-` | Rust CLI bridge binary |
| [`src/bin/aura-dashboard.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/bin/aura-dashboard.rs) | 93 | **DROP** | Excluded (Binary) | `-` | Rust dashboard launcher |
| [`src/bin/aura-mcp.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/bin/aura-mcp.rs) | 24 | **DROP** | Excluded (Binary) | `-` | Rust MCP binary |
| [`src/cache.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/cache.rs) | 269 | **DROP** | Excluded (Perf) | `-` | Query/format LRU cache optimization |
| [`src/canonical.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/canonical.rs) | 366 | **PORT** | Phase 2 (TASK-3.1) | `packages/service-algorithm/src/algorithms/canonical.ts` | CanonicalProjector term normalization |
| [`src/capsule.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/capsule.rs) | 3526 | **DROP** | Excluded (Security/Infra) | `-` | Zstd + Ed25519 signed .aura portable snapshot container |
| [`src/causal.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/causal.rs) | 2337 | **PORT** | Phase 4 (TASK-5.2) | `packages/service-algorithm/src/cognitive/causal.ts` | 7d/24h temporal bucketing, counterfactual ratio, causal_strength |
| [`src/certainty.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/certainty.rs) | 361 | **PORT** | Phase 3 (TASK-4.2) | `packages/service-llm/src/dynamics/certainty.ts` | Rule-based ClaimClassifier for the default `LLM` fallback Layer |
| [`src/circuit_breaker.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/circuit_breaker.rs) | 211 | **DROP** | Excluded (Perf/Infra) | `-` | Operational circuit breaker |
| [`src/cognitive_store.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/cognitive_store.rs) | 1063 | **DROP** | Replaced (Storage Context) | `-` | Rust disk/lock cognitive state persistence -> replaced by off-the-shelf `Storage` Context Layer |
| [`src/concept.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/concept.rs) | 2816 | **PORT** | Phase 4 (TASK-5.1) | `packages/service-algorithm/src/cognitive/concept.ts` | Concept clustering, abstraction_score, capped surfacing |
| [`src/consequence.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/consequence.rs) | 339 | **PORT** | Phase 1 (TASK-2.1) | `packages/contract/src/model/consequence.ts` | ConsequenceUnit metadata/tag schema (support/refute/inconclusive) |
| [`src/consolidation.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/consolidation.rs) | 295 | **PORT** | Phase 3 (TASK-4.1) | `packages/service-algorithm/src/dynamics/consolidation.ts` | Memory consolidation thresholds & merge logic |
| [`src/context_capsule.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/context_capsule.rs) | 802 | **PORT** | Phase 5 (TASK-6.2) | `packages/service-algorithm/src/packing/context-capsule.ts` | Deterministic loss-aware prompt packing, category priorities, SHA-256 hash |
| [`src/cortex.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/cortex.rs) | 270 | **SELECTIVE** | Phase 4 (TASK-5.3) | `packages/service-algorithm/src/cognitive/cortex.ts` | ActiveCortex / ReflexPayload fast trigger hooks |
| [`src/credibility.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/credibility.rs) | 552 | **PORT** | Phase 2 (TASK-3.4) | `packages/service-algorithm/src/algorithms/credibility.ts` | SourceCredibility score lookup & overrides |
| [`src/crypto.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/crypto.rs) | 407 | **DROP** | Excluded (Security) | `-` | ChaCha20-Poly1305 / Argon2id / zeroize encryption |
| [`src/embedding.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/embedding.rs) | 509 | **SELECTIVE** | Phase 1 (TASK-2.2) | `packages/contract/src/contexts/llm-provider.ts` | Effect v4 `LLM` Context: optional embedding hook (default DefaultNoopLlmLayer) |
| [`src/epistemic_runtime.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/epistemic_runtime.rs) | 891 | **PORT** | Phase 3 (TASK-4.3) | `packages/service-algorithm/src/cognitive/epistemic-runtime.ts` | BeliefVolatilityBands, ContradictionCluster, Policy summaries |
| [`src/evidence.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/evidence.rs) | 550 | **PORT** | Phase 5 (TASK-6.1) | `packages/service-algorithm/src/audit/evidence.ts` | SourceDocument & sha256_hex provenance linking |
| [`src/executable_judge.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/executable_judge.rs) | 228 | **SELECTIVE** | Phase 5 (TASK-6.1) | `packages/service-algorithm/src/audit/executable-judge.ts` | WorldFact & evidence-debt closure helpers |
| [`src/experience.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/experience.rs) | 1001 | **PORT** | Phase 3 (TASK-4.2) | `packages/service-algorithm/src/dynamics/experience.ts` | Confidence ceilings/bases & confirmation Tanimoto thresholds |
| [`src/federated.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/federated.rs) | 682 | **DROP** | Excluded (Security/Privacy) | `-` | Differential privacy / federated sync |
| [`src/ffi.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/ffi.rs) | 358 | **DROP** | Excluded (Bindings) | `-` | C FFI bindings |
| [`src/gates.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/gates.rs) | 38 | **PORT** | Phase 3 (TASK-4.1) | `packages/service-algorithm/src/dynamics/gates.ts` | GateRegistry churn/false-merge thresholds |
| [`src/graph.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/graph.rs) | 492 | **PORT** | Phase 2 (TASK-3.4) | `packages/service-algorithm/src/algorithms/graph.ts` | Connection limits & SessionBuffer co-activation graph helpers |
| [`src/guards.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/guards.rs) | 205 | **DROP** | Excluded (Security) | `-` | PII/secret regex auto-protection guards |
| [`src/identity.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/identity.rs) | 214 | **SELECTIVE** | Phase 1 (TASK-2.1) | `packages/contract/src/model/identity.ts` | Profile fields & PersonaTraits model |
| [`src/index.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/index.rs) | 374 | **PORT** | Phase 2 (TASK-3.3) | `packages/service-algorithm/src/algorithms/inverted-index.ts` | Sparse inverted posting index for SDR/tags |
| [`src/ingress.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/ingress.rs) | 132 | **SELECTIVE** | Phase 1 (TASK-2.2) | `packages/contract/src/model/ingress.ts` | Ingress contracts for reserved tags, metadata and source types. Put runtime rules in pure TS outside the contract. |
| [`src/insights.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/insights.rs) | 1012 | **PORT** | Phase 4 (TASK-5.3) | `packages/service-algorithm/src/cognitive/insights.ts` | Zero-LLM Phase 0/1/2 insights (decay risks, clusters, hubs, serendipity) |
| [`src/learner.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/learner.rs) | 1198 | **SELECTIVE** | Phase 4 (TASK-5.3) | `packages/service-algorithm/src/cognitive/learner.ts` | LearnedCanonicalMap pair learning (optional batch learner) |
| [`src/levels.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/levels.rs) | 218 | **PORT** | Phase 1 (TASK-2.1) | `packages/contract/src/model/levels.ts` | 4-tier Level enum, decay rates, DNA/core tier predicates |
| [`src/lexical.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/lexical.rs) | 304 | **PORT** | Phase 2 (TASK-3.1) | `packages/service-algorithm/src/algorithms/lexical-bm25.ts` | Deterministic BM25 inverted index (k1=1.2, b=0.75, sorted query terms, tie_key) |
| [`src/lib.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/lib.rs) | 337 | **SELECTIVE** | Phase 5 (TASK-6.3) | `packages/service-memory/src/index.ts` | Public package exports |
| [`src/maintenance_service.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/maintenance_service.rs) | 1082 | **PORT** | Phase 4 (TASK-5.3) | `packages/service-memory/src/maintenance/maintenance-service.ts` | Deterministic maintenance pipeline (Initial -> Discovery -> PostDiscovery) |
| [`src/mcp.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/mcp.rs) | 1544 | **DROP** | Excluded (Server/MCP) | `-` | Rust MCP server handlers |
| [`src/memory.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/memory.rs) | 2600 | **DROP** | Excluded (Legacy) | `-` | Legacy AuraMemory encrypted wrapper |
| [`src/neighbor_mass.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/neighbor_mass.rs) | 276 | **PORT** | Phase 4 (TASK-5.2) | `packages/service-algorithm/src/cognitive/neighbor-mass.ts` | NeighborMassFootprint bit-vector neighborhood overlap |
| [`src/neuromorphic.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/neuromorphic.rs) | 620 | **DROP** | Excluded (Hardware) | `-` | SpiNNaker neuromorphic hardware spike exporter |
| [`src/ngram.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/ngram.rs) | 342 | **PORT** | Phase 2 (TASK-3.2) | `packages/service-algorithm/src/algorithms/ngram-minhash.ts` | MinHash LSH over UTF-8 byte trigrams (128 hashes mod 2^31-1, BigInt) |
| [`src/outcome.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/outcome.rs) | 119 | **PORT** | Phase 1 (TASK-2.1) | `packages/contract/src/model/outcome.ts` | Outcome enum and metadata parsing |
| [`src/outcome_receipt.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/outcome_receipt.rs) | 530 | **PORT** | Phase 1 (TASK-2.1) | `packages/contract/src/model/outcome-receipt.ts` | Structured outcome receipt schema & candidate limits |
| [`src/persistence.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/persistence.rs) | 144 | **DROP** | Replaced (Storage Context) | `-` | Rust custom encrypted persistence codec -> replaced by off-the-shelf Storage Context |
| [`src/persistence_contract.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/persistence_contract.rs) | 38 | **DROP** | Replaced (Storage Context) | `-` | Custom binary disk schema manifest -> replaced by standard DB migrations |
| [`src/policy.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/policy.rs) | 2331 | **PORT** | Phase 4 (TASK-5.3) | `packages/service-algorithm/src/cognitive/policy.ts` | Causal-to-PolicyActionKind mapping, deterministic templates, risk_score |
| [`src/rbac.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/rbac.rs) | 658 | **DROP** | Excluded (Security) | `-` | Role-based access control |
| [`src/recall.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall.rs) | 3926 | **PORT** | Phase 2 (TASK-3.4) + Phase 4 (TASK-5.4) | `packages/service-algorithm/src/algorithms/recall-pipeline.ts` | 4-signal RRF (k=60), 2-hop graph_walk, causal_walk, trust recency, 4-layer bounded rerank |
| [`src/recall_service.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/recall_service.rs) | 319 | **PORT** | Phase 2 (TASK-3.4) | `packages/service-memory/src/recall/recall-service.ts` | RecallPipelineView / RecallRerankView orchestration (drop cache glue) |
| [`src/record.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/record.rs) | 1221 | **PORT** | Phase 1 (TASK-2.1) + Phase 3 (TASK-4.1) | `packages/contract/src/model/record.ts` | Unified Record model, RouteStateClass, validity intervals, activation/decay/promotion gates |
| [`src/relation.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/relation.rs) | 262 | **PORT** | Phase 2 (TASK-3.4) | `packages/service-algorithm/src/algorithms/relation.ts` | StructuralRelation / RelationEdge weights |
| [`src/research.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/research.rs) | 358 | **SELECTIVE** | Phase 5 (TASK-6.1) | `packages/service-algorithm/src/cognitive/research.ts` | ResearchProject / ResearchFinding tracker |
| [`src/retention.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/retention.rs) | 31 | **PORT** | Phase 3 (TASK-4.1) | `packages/service-algorithm/src/dynamics/retention.ts` | RetentionPolicy active rules |
| [`src/retrieval_episode.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/retrieval_episode.rs) | 804 | **PORT** | Phase 5 (TASK-6.1) | `packages/service-algorithm/src/audit/retrieval-episode.ts` | MemoryRoute & retrieval episode tracing |
| [`src/salience.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/salience.rs) | 379 | **PORT** | Phase 3 (TASK-4.2) | `packages/service-algorithm/src/dynamics/salience.ts` | SalienceScorer: regex intensity + Shannon word entropy + resonance Psi |
| [`src/scheduler.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/scheduler.rs) | 87 | **DROP** | Excluded (Infra) | `-` | Rust thread-based background scheduler |
| [`src/sdr.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/sdr.rs) | 817 | **PORT** | Phase 2 (TASK-3.3) | `packages/service-algorithm/src/algorithms/sdr.ts` | 65K-bit SDR sparse binary encoder (quad/tri/bi-gram, SplitMix64 cap, Tanimoto) |
| [`src/security.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/security.rs) | 292 | **DROP** | Excluded (Security) | `-` | SecurityProfile enforcement |
| [`src/semantic/concepts.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/concepts.rs) | 392 | **PORT** | Phase 4 (TASK-5.1) | `packages/service-algorithm/src/semantic/concepts.ts` | ConceptGraph chain expansion |
| [`src/semantic/mod.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/mod.rs) | 203 | **PORT** | Phase 4 (TASK-5.1) | `packages/service-algorithm/src/semantic/index.ts` | SemanticConfig module root |
| [`src/semantic/synonym.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/synonym.rs) | 300 | **PORT** | Phase 4 (TASK-5.1) | `packages/service-algorithm/src/semantic/synonym.ts` | SynonymExpander groups |
| [`src/semantic/temporal.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic/temporal.rs) | 338 | **PORT** | Phase 4 (TASK-5.1) | `packages/service-algorithm/src/semantic/temporal.ts` | TemporalResolver relative date range parsing |
| [`src/semantic_learner.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/semantic_learner.rs) | 112 | **SELECTIVE** | Phase 4 (TASK-5.3) | `packages/service-algorithm/src/cognitive/semantic-learner.ts` | SemanticLearnerEngine wrapper |
| [`src/server.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/server.rs) | 299 | **DROP** | Excluded (Server) | `-` | Axum HTTP server |
| [`src/server/dto.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/server/dto.rs) | 336 | **DROP** | Excluded (Server) | `-` | HTTP DTOs |
| [`src/server/handlers.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/server/handlers.rs) | 979 | **DROP** | Excluded (Server) | `-` | HTTP route handlers |
| [`src/server/middleware.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/server/middleware.rs) | 163 | **DROP** | Excluded (Server) | `-` | HTTP middleware |
| [`src/server/state.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/server/state.rs) | 56 | **DROP** | Excluded (Server) | `-` | HTTP server state |
| [`src/startup_validation.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/startup_validation.rs) | 23 | **DROP** | Excluded (Infra) | `-` | Disk startup validation |
| [`src/storage.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/storage.rs) | 1813 | **DROP** | Replaced (Storage Context) | `-` | Custom binary/mmap disk storage engine -> replaced by off-the-shelf Storage Context Layer (TASK-2.4) |
| [`src/synonym.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/synonym.rs) | 162 | **PORT** | Phase 2 (TASK-3.1) | `packages/service-algorithm/src/algorithms/synonym-ring.ts` | SynonymRing pair/group lexical expansion |
| [`src/telemetry.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/telemetry.rs) | 56 | **DROP** | Excluded (Perf/Infra) | `-` | OpenTelemetry / Prometheus metrics |
| [`src/tenant.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/tenant.rs) | 616 | **SELECTIVE** | Phase 1 (TASK-2.1) | `packages/contract/src/model/tenant.ts` | Namespace/tenant config & quotas (strip encryption requirement flags) |
| [`src/topology.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/topology.rs) | 884 | **PORT** | Phase 4 (TASK-5.2) | `packages/service-algorithm/src/cognitive/topology.ts` | NodeId/Edge topology graph & weight caps |
| [`src/trust.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/trust.rs) | 430 | **PORT** | Phase 2 (TASK-3.4) | `packages/service-algorithm/src/algorithms/trust.ts` | TagTaxonomy, TrustConfig, floored whole-hour recency & authority weighting |
| [`src/types.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/types.rs) | 65 | **PORT** | Phase 1 (TASK-2.1) | `packages/contract/src/model/types.ts` | Core Pulse/Flux/AuraSynapse value types |
| [`src/versioning.rs`](https://github.com/teolex2020/aura-memory/blob/739081e6d9c5ed3b1411f97ac27ea663be36e29f/src/versioning.rs) | 813 | **PORT** | Phase 5 (TASK-6.3) | `packages/service-algorithm/src/versioning/snapshot.ts` | Snapshot/Branch/VersionDiff deterministic history |

## 4. Fixed-Position Symbol Anchor Index (PORT & SELECTIVE Files)

Gate 0 verified 803 one-based symbol starts at `teolex2020/aura-memory@739081e6d9c5ed3b1411f97ac27ea663be36e29f`. Check exact end lines and semantics before porting. The notes below defer 641 additional symbols across 21 files, including 84 in the original Phase 1 inventory. Review these when their functionality is implemented.

### `src/anchors.rs` (129 LOC) -> `packages/contract/src/model/anchors.ts` [SELECTIVE | Phase 1 (TASK-2.1)]
- `src/anchors.rs:L5` — `pub struct AnchorData`
- `src/anchors.rs:L20` — `pub struct AnchorManager`
- `src/anchors.rs:L33` — `pub fn new`
- `src/anchors.rs:L42` — `pub fn evaluate_impact`
- `src/anchors.rs:L74` — `pub fn evaluate_and_pin`

### `src/api_groups.rs` (637 LOC) -> `packages/contract/src/api/groups.ts` [SELECTIVE | Phase 1 (TASK-2.2)]
- `src/api_groups.rs:L38` — `pub struct MemoryApi`
- `src/api_groups.rs:L43` — `pub struct ExplainabilityApi`
- `src/api_groups.rs:L48` — `pub struct CorrectionApi`
- `src/api_groups.rs:L53` — `pub struct AnalyticsApi`
- `src/api_groups.rs:L58` — `pub struct OperatorApi`
- `src/api_groups.rs:L63` — `pub(crate) fn new`
- `src/api_groups.rs:L67` — `pub fn store`
- `src/api_groups.rs:L96` — `pub fn recall`
- `src/api_groups.rs:L116` — `pub fn context_capsule`
- `src/api_groups.rs:L127` — `pub fn compacted_context_capsule`
- `src/api_groups.rs:L137` — `pub fn suggest_memory_intent`
- `src/api_groups.rs:L141` — `pub fn start_retrieval_episode`
- `src/api_groups.rs:L151` — `pub fn evaluate_applicability`
- `src/api_groups.rs:L159` — `pub fn recall_with_applicability`
- `src/api_groups.rs:L180` — `pub fn search`
- `src/api_groups.rs:L203` — `pub fn get`
- `src/api_groups.rs:L207` — `pub fn mark_record_salience`
- `src/api_groups.rs:L216` — `pub fn annotate_audit_entity`
- `src/api_groups.rs:L227` — `pub fn set_audit_entity_status`
- `src/api_groups.rs:L238` — `pub fn link_audit_entities`
- *... plus 55 additional symbols in `src/api_groups.rs` (audit in subtask before implementation)*

### `src/applicability.rs` (271 LOC) -> `packages/service-algorithm/src/audit/applicability.ts` [PORT | Phase 5 (TASK-6.1)]
- `src/applicability.rs:L19` — `pub const APPLICABILITY_REQUIRE_PREFIX`
- `src/applicability.rs:L26` — `pub type ApplicabilityContext`
- `src/applicability.rs:L30` — `pub enum ApplicabilityDecision`
- `src/applicability.rs:L37` — `pub fn as_str`
- `src/applicability.rs:L47` — `pub struct ApplicabilityMismatch`
- `src/applicability.rs:L54` — `pub struct ApplicabilityConflict`
- `src/applicability.rs:L60` — `pub struct ApplicabilityReport`
- `src/applicability.rs:L73` — `pub struct ApplicabilityRecallResult`
- `src/applicability.rs:L80` — `pub fn evaluate_applicability`

### `src/audit_graph.rs` (813 LOC) -> `packages/service-algorithm/src/audit/audit-graph.ts` [PORT | Phase 5 (TASK-6.1)]
- `src/audit_graph.rs:L16` — `pub const AUDIT_ENTITY_ID_KEY`
- `src/audit_graph.rs:L17` — `pub const AUDIT_ENTITY_KIND_KEY`
- `src/audit_graph.rs:L18` — `pub const AUDIT_STATUS_EVENTS_KEY`
- `src/audit_graph.rs:L19` — `pub const AUDIT_EDGES_KEY`
- `src/audit_graph.rs:L20` — `pub const AUDIT_SCHEMA_VERSION`
- `src/audit_graph.rs:L21` — `pub(crate) const AUDIT_METADATA_PREFIX`
- `src/audit_graph.rs:L25` — `pub enum AuditEntityKind`
- `src/audit_graph.rs:L37` — `pub enum AuditEntityStatus`
- `src/audit_graph.rs:L52` — `pub enum AuditRelationKind`
- `src/audit_graph.rs:L69` — `pub const fn`
- `src/audit_graph.rs:L133` — `pub(crate) struct AuditStatusEvent`
- `src/audit_graph.rs:L145` — `pub(crate) struct StoredAuditEdge`
- `src/audit_graph.rs:L159` — `pub struct AuditNode`
- `src/audit_graph.rs:L174` — `pub struct AuditEdge`
- `src/audit_graph.rs:L186` — `pub struct AuditGraph`
- `src/audit_graph.rs:L195` — `pub struct AuditEvidenceTrace`
- `src/audit_graph.rs:L202` — `pub struct AuditConflict`
- `src/audit_graph.rs:L212` — `pub struct DecisionAuditExplanation`
- `src/audit_graph.rs:L223` — `pub struct ClaimEvidenceTrace`
- `src/audit_graph.rs:L231` — `pub(crate) fn is_visible_at`
- *... plus 16 additional symbols in `src/audit_graph.rs` (audit in subtask before implementation)*

### `src/aura.rs` (28160 LOC) -> `apps/server/src/runtime/aura-runtime.ts` [SELECTIVE | Phase 5 (TASK-6.3)]
- `src/aura.rs:L114` — `pub enum PurgeScope`
- `src/aura.rs:L126` — `pub fn as_str`
- `src/aura.rs:L163` — `pub struct PurgeReceipt`
- `src/aura.rs:L188` — `pub struct Aura`
- `src/aura.rs:L273` — `pub struct RecallBeliefExplanation`
- `src/aura.rs:L290` — `pub struct RecallConceptExplanation`
- `src/aura.rs:L298` — `pub struct RecallCausalExplanation`
- `src/aura.rs:L309` — `pub struct RecallPolicyExplanation`
- `src/aura.rs:L318` — `pub struct RecallSignalScore`
- `src/aura.rs:L325` — `pub struct RecallTraceScore`
- `src/aura.rs:L346` — `pub struct RecallRejectedCandidate`
- `src/aura.rs:L360` — `pub struct RecallDecisionSummary`
- `src/aura.rs:L370` — `pub struct HonestAnswerSupport`
- `src/aura.rs:L379` — `pub struct RecallExplanationItem`
- `src/aura.rs:L403` — `pub struct RecallExplanation`
- `src/aura.rs:L431` — `pub struct RecallReplayReport`
- `src/aura.rs:L444` — `pub struct AclRecordDecision`
- `src/aura.rs:L451` — `pub struct AclRecallResult`
- *... plus 347 additional symbols in `src/aura.rs` (audit in subtask before implementation)*

### `src/aura_state.rs` (173 LOC) -> `apps/server/src/runtime/aura-state.ts` [SELECTIVE | Phase 5 (TASK-6.3)]
- `src/aura_state.rs:L18` — `pub(crate) struct AuraConfigState`
- `src/aura_state.rs:L27` — `pub(crate) fn new`
- `src/aura_state.rs:L38` — `pub(crate) struct AuraRuntimeState`
- `src/aura_state.rs:L96` — `pub(crate) fn new`
- `src/aura_state.rs:L132` — `pub(crate) fn note_recall`
- `src/aura_state.rs:L140` — `pub(crate) fn note_search`
- `src/aura_state.rs:L147` — `pub(crate) fn clear_recall_caches`
- `src/aura_state.rs:L152` — `pub(crate) fn concept_surface_mode`
- `src/aura_state.rs:L160` — `pub(crate) fn plasticity_mode`
- `src/aura_state.rs:L164` — `pub(crate) fn concept_surface_counters`

### `src/background_brain.rs` (2084 LOC) -> `packages/service-algorithm/src/maintenance/background-brain.ts` [PORT | Phase 4 (TASK-5.3)]
- `src/background_brain.rs:L25` — `pub struct ArchivalRule`
- `src/background_brain.rs:L50` — `pub struct CompletedArchivalRule`
- `src/background_brain.rs:L69` — `pub struct MaintenanceConfig`
- `src/background_brain.rs:L180` — `pub struct DecayReport`
- `src/background_brain.rs:L188` — `pub struct ReflectReport`
- `src/background_brain.rs:L202` — `pub struct ConsolidationReport`
- `src/background_brain.rs:L211` — `pub struct EpistemicPhaseReport`
- `src/background_brain.rs:L225` — `pub struct BeliefPhaseReport`
- `src/background_brain.rs:L248` — `pub struct ConceptPhaseReport`
- `src/background_brain.rs:L291` — `pub struct CausalPhaseReport`
- `src/background_brain.rs:L333` — `pub struct PolicyPhaseReport`
- `src/background_brain.rs:L351` — `pub struct FeedbackAuditEntry`
- `src/background_brain.rs:L371` — `pub struct FeedbackAuditReport`
- `src/background_brain.rs:L383` — `pub struct MaintenanceTrendSnapshot`
- `src/background_brain.rs:L404` — `pub struct MaintenanceTrendSummary`
- `src/background_brain.rs:L419` — `pub struct PhaseTimings`
- `src/background_brain.rs:L454` — `pub struct LayerStability`
- `src/background_brain.rs:L487` — `pub struct MaintenanceHotspots`
- `src/background_brain.rs:L543` — `pub struct ConceptSurfaceTelemetry`
- `src/background_brain.rs:L565` — `pub struct ReflectionFinding`
- *... plus 23 additional symbols in `src/background_brain.rs` (audit in subtask before implementation)*

### `src/belief.rs` (3517 LOC) -> `packages/service-algorithm/src/cognitive/belief.ts` [PORT | Phase 3 (TASK-4.3)]
- `src/belief.rs:L27` — `pub type SdrLookup`
- `src/belief.rs:L73` — `pub const EMBEDDING_CLAIM_THRESHOLD`
- `src/belief.rs:L96` — `pub enum CoarseKeyMode`
- `src/belief.rs:L157` — `pub enum BeliefState`
- `src/belief.rs:L191` — `pub enum WorldVerdict`
- `src/belief.rs:L211` — `pub struct Hypothesis`
- `src/belief.rs:L252` — `pub fn from_records`
- `src/belief.rs:L318` — `pub fn compute_score`
- `src/belief.rs:L326` — `pub fn refresh_score`
- `src/belief.rs:L339` — `pub struct Belief`
- `src/belief.rs:L375` — `pub fn new`
- `src/belief.rs:L403` — `pub fn confirm_by_world`
- `src/belief.rs:L422` — `pub fn refute_by_world`
- `src/belief.rs:L436` — `pub fn clear_refutation`
- `src/belief.rs:L449` — `pub fn should_abstain`
- `src/belief.rs:L456` — `pub fn resolve`
- `src/belief.rs:L532` — `pub struct BeliefEngine`
- `src/belief.rs:L557` — `pub fn new`
- `src/belief.rs:L576` — `pub fn remove_record_provenance`
- `src/belief.rs:L613` — `pub fn with_coarse_key_mode`
- *... plus 20 additional symbols in `src/belief.rs` (audit in subtask before implementation)*

### `src/canonical.rs` (366 LOC) -> `packages/service-algorithm/src/algorithms/canonical.ts` [PORT | Phase 2 (TASK-3.1)]
- `src/canonical.rs:L27` — `pub struct CanonicalProjector`
- `src/canonical.rs:L38` — `pub fn empty`
- `src/canonical.rs:L49` — `pub fn from_groups`
- `src/canonical.rs:L71` — `pub fn from_pairs`
- `src/canonical.rs:L85` — `pub fn merge`
- `src/canonical.rs:L92` — `pub fn insert`
- `src/canonical.rs:L97` — `pub fn load`
- `src/canonical.rs:L108` — `pub fn save`
- `src/canonical.rs:L115` — `pub fn len`
- `src/canonical.rs:L120` — `pub fn is_empty`
- `src/canonical.rs:L125` — `pub fn stats`
- `src/canonical.rs:L135` — `pub fn project_token`
- `src/canonical.rs:L145` — `pub fn project`
- `src/canonical.rs:L181` — `pub fn strip_diacritics`

### `src/causal.rs` (2337 LOC) -> `packages/service-algorithm/src/cognitive/causal.ts` [PORT | Phase 4 (TASK-5.2)]
- `src/causal.rs:L63` — `pub enum CausalState`
- `src/causal.rs:L98` — `pub enum CausalEdgeKind`
- `src/causal.rs:L114` — `pub fn as_str`
- `src/causal.rs:L127` — `pub fn classify_causal_edge_from_signals`
- `src/causal.rs:L160` — `pub fn py_classify_causal_edge`
- `src/causal.rs:L188` — `pub fn classify_causal_edge`
- `src/causal.rs:L226` — `pub enum TemporalEdgeBudgetMode`
- `src/causal.rs:L236` — `pub enum CausalEvidenceMode`
- `src/causal.rs:L256` — `pub enum CausalRerankMode`
- `src/causal.rs:L266` — `pub fn from_u8`
- `src/causal.rs:L278` — `pub struct CausalPattern`
- `src/causal.rs:L345` — `pub struct CausalReport`
- `src/causal.rs:L418` — `pub struct CausalEngine`
- `src/causal.rs:L455` — `pub fn new`
- `src/causal.rs:L470` — `pub fn remove_record_provenance`
- `src/causal.rs:L514` — `pub fn set_learned_topology`
- `src/causal.rs:L534` — `pub fn invalidate_pattern`
- `src/causal.rs:L550` — `pub fn retract_pattern`
- `src/causal.rs:L607` — `pub fn discover`
- `src/causal.rs:L1284` — `pub(crate) fn meets_support_gate`
- *... plus 15 additional symbols in `src/causal.rs` (audit in subtask before implementation)*

### `src/certainty.rs` (361 LOC) -> `packages/service-llm/src/dynamics/certainty.ts` [PORT | Phase 3 (TASK-4.2)]
- `src/certainty.rs:L21` — `pub type ClaimClassifier`
- `src/certainty.rs:L24` — `pub fn parse`
- `src/certainty.rs:L239` — `pub fn classify`
- `src/certainty.rs:L255` — `pub fn is_identity_fact`
- `src/certainty.rs:L260` — `pub fn confidence_factor`
- `src/certainty.rs:L270` — `pub fn as_str`
- `src/certainty.rs:L280` — `pub const META_CLAIM_CERTAINTY`
- `src/certainty.rs:L283` — `pub const META_RELAYED_BY_MODEL`
- `src/certainty.rs:L288` — `pub fn effective_source_type`

### `src/concept.rs` (2816 LOC) -> `packages/service-algorithm/src/cognitive/concept.ts` [PORT | Phase 4 (TASK-5.1)]
- `src/concept.rs:L67` — `pub enum ConceptSimilarityMode`
- `src/concept.rs:L88` — `pub enum ConceptSeedMode`
- `src/concept.rs:L108` — `pub enum ConceptPartitionMode`
- `src/concept.rs:L125` — `pub enum ConceptUnionMode`
- `src/concept.rs:L148` — `pub enum ConceptSurfaceMode`
- `src/concept.rs:L167` — `pub enum ConceptState`
- `src/concept.rs:L182` — `pub struct ConceptCandidate`
- `src/concept.rs:L222` — `pub struct ConceptReport`
- `src/concept.rs:L274` — `pub struct ConceptEngine`
- `src/concept.rs:L302` — `pub fn new`
- `src/concept.rs:L314` — `pub fn remove_record_provenance`
- `src/concept.rs:L342` — `pub fn with_seed_mode`
- `src/concept.rs:L357` — `pub fn discover`
- `src/concept.rs:L1125` — `pub fn stable_concepts`
- `src/concept.rs:L1133` — `pub fn active_candidates`
- `src/concept.rs:L1141` — `pub fn stats`
- `src/concept.rs:L1186` — `pub struct ConceptStats`
- `src/concept.rs:L1202` — `pub struct ConceptStore`
- `src/concept.rs:L1208` — `pub fn new`
- `src/concept.rs:L1215` — `pub(crate) fn with_codec`
- *... plus 9 additional symbols in `src/concept.rs` (audit in subtask before implementation)*

### `src/consequence.rs` (339 LOC) -> `packages/contract/src/model/consequence.ts` [PORT | Phase 1 (TASK-2.1)]
- `src/consequence.rs:L22` — `pub const CONSEQUENCE_UNIT_TAG`
- `src/consequence.rs:L23` — `pub const CONSEQUENCE_SUPPORT_TAG`
- `src/consequence.rs:L24` — `pub const CONSEQUENCE_REFUTE_TAG`
- `src/consequence.rs:L25` — `pub const CONSEQUENCE_INCONCLUSIVE_TAG`
- `src/consequence.rs:L27` — `pub const META_KIND`
- `src/consequence.rs:L28` — `pub const META_SITUATION`
- `src/consequence.rs:L29` — `pub const META_ACTION`
- `src/consequence.rs:L30` — `pub const META_CONSEQUENCE`
- `src/consequence.rs:L31` — `pub const META_TRUST`
- `src/consequence.rs:L32` — `pub const META_SCOPE`
- `src/consequence.rs:L33` — `pub const META_PROVENANCE`
- `src/consequence.rs:L34` — `pub const META_LINKS`
- `src/consequence.rs:L35` — `pub const META_CAPTURED_AT`
- `src/consequence.rs:L39` — `pub enum ConsequencePolarity`
- `src/consequence.rs:L46` — `pub fn from_consequence`
- `src/consequence.rs:L67` — `pub fn as_str`
- `src/consequence.rs:L75` — `pub fn tag`
- `src/consequence.rs:L86` — `pub struct ConsequenceUnit`
- `src/consequence.rs:L101` — `pub fn new`
- `src/consequence.rs:L127` — `pub fn polarity`
- *... plus 8 additional symbols in `src/consequence.rs` (audit in subtask before implementation)*

### `src/consolidation.rs` (295 LOC) -> `packages/service-algorithm/src/dynamics/consolidation.ts` [PORT | Phase 3 (TASK-4.1)]
- `src/consolidation.rs:L12` — `pub const CONSOLIDATION_THRESHOLD`
- `src/consolidation.rs:L14` — `pub const CONSOLIDATION_SOFT_THRESHOLD`
- `src/consolidation.rs:L18` — `pub struct ConsolidationResult`
- `src/consolidation.rs:L29` — `pub fn consolidate`

### `src/context_capsule.rs` (802 LOC) -> `packages/service-algorithm/src/packing/context-capsule.ts` [PORT | Phase 5 (TASK-6.2)]
- `src/context_capsule.rs:L23` — `pub enum ContextCategory`
- `src/context_capsule.rs:L36` — `pub fn as_str`
- `src/context_capsule.rs:L66` — `pub struct ContextCapsuleEntry`
- `src/context_capsule.rs:L81` — `pub struct ContextCapsule`
- `src/context_capsule.rs:L102` — `pub struct ContextCompactionReport`
- `src/context_capsule.rs:L117` — `pub struct CompactedContextCapsule`
- `src/context_capsule.rs:L144` — `pub fn build_context_capsule`
- `src/context_capsule.rs:L158` — `pub fn build_compacted_context_capsule`
- `src/context_capsule.rs:L172` — `pub fn build_context_capsule_at`
- `src/context_capsule.rs:L191` — `pub fn build_compacted_context_capsule_at`

### `src/cortex.rs` (270 LOC) -> `packages/service-algorithm/src/cognitive/cortex.ts` [SELECTIVE | Phase 4 (TASK-5.3)]
- `src/cortex.rs:L47` — `pub struct ReflexPayload`
- `src/cortex.rs:L61` — `pub fn new`
- `src/cortex.rs:L76` — `pub struct ActiveCortex`
- `src/cortex.rs:L89` — `pub fn new`
- `src/cortex.rs:L100` — `pub fn sdr_to_signature`
- `src/cortex.rs:L110` — `pub fn insert`
- `src/cortex.rs:L124` — `pub fn get_reflex`
- `src/cortex.rs:L140` — `pub fn contains`
- `src/cortex.rs:L147` — `pub fn remove`
- `src/cortex.rs:L174` — `pub fn len`
- `src/cortex.rs:L180` — `pub fn is_empty`
- `src/cortex.rs:L185` — `pub fn hit_rate`
- `src/cortex.rs:L197` — `pub fn stats`
- `src/cortex.rs:L211` — `pub fn clear`

### `src/credibility.rs` (552 LOC) -> `packages/service-algorithm/src/algorithms/credibility.ts` [PORT | Phase 2 (TASK-3.4)]
- `src/credibility.rs:L11` — `pub struct SourceCredibility`
- `src/credibility.rs:L19` — `pub fn new`
- `src/credibility.rs:L104` — `pub fn get_score`
- `src/credibility.rs:L137` — `pub fn set_override`
- `src/credibility.rs:L143` — `pub fn remove_override`
- `src/credibility.rs:L148` — `pub fn get_overrides`
- `src/credibility.rs:L182` — `pub enum ProvenanceKind`
- `src/credibility.rs:L196` — `pub fn trust_multiplier`
- `src/credibility.rs:L216` — `pub fn from_provenance`
- `src/credibility.rs:L291` — `pub fn from_record`
- `src/credibility.rs:L321` — `pub fn as_str`
- `src/credibility.rs:L337` — `pub fn effective_credibility`

### `src/embedding.rs` (509 LOC) -> `packages/contract/src/contexts/llm-provider.ts` [SELECTIVE | Phase 1 (TASK-2.2)]
- `src/embedding.rs:L17` — `pub enum EmbedKind`
- `src/embedding.rs:L25` — `pub trait Embedder`
- `src/embedding.rs:L39` — `pub struct EmbeddingStore`
- `src/embedding.rs:L147` — `pub fn new`
- `src/embedding.rs:L189` — `pub(crate) fn open`
- `src/embedding.rs:L283` — `pub fn insert`
- `src/embedding.rs:L296` — `pub fn remove`
- `src/embedding.rs:L309` — `pub fn snapshot`
- `src/embedding.rs:L314` — `pub fn is_active`
- `src/embedding.rs:L319` — `pub fn len`
- `src/embedding.rs:L324` — `pub fn is_empty`
- `src/embedding.rs:L329` — `pub fn query`
- `src/embedding.rs:L353` — `pub fn clear`

### `src/epistemic_runtime.rs` (891 LOC) -> `packages/service-algorithm/src/cognitive/epistemic-runtime.ts` [PORT | Phase 3 (TASK-4.3)]
- `src/epistemic_runtime.rs:L24` — `pub struct BeliefVolatilityBands`
- `src/epistemic_runtime.rs:L32` — `pub struct BeliefInstabilitySummary`
- `src/epistemic_runtime.rs:L48` — `pub struct ContradictionCluster`
- `src/epistemic_runtime.rs:L65` — `pub struct PolicyActionSummary`
- `src/epistemic_runtime.rs:L78` — `pub struct PolicyDomainSummary`
- `src/epistemic_runtime.rs:L94` — `pub struct PolicyPressureArea`
- `src/epistemic_runtime.rs:L108` — `pub struct PolicyLifecycleSummary`
- `src/epistemic_runtime.rs:L121` — `pub struct EpistemicRuntime`
- `src/epistemic_runtime.rs:L137` — `pub fn new`
- `src/epistemic_runtime.rs:L165` — `pub fn get_beliefs`
- `src/epistemic_runtime.rs:L180` — `pub fn get_belief_for_record`
- `src/epistemic_runtime.rs:L184` — `pub fn get_high_volatility_beliefs`
- `src/epistemic_runtime.rs:L212` — `pub fn get_low_stability_beliefs`
- `src/epistemic_runtime.rs:L240` — `pub fn get_belief_instability_summary`
- `src/epistemic_runtime.rs:L282` — `pub fn get_contradiction_clusters`
- `src/epistemic_runtime.rs:L471` — `pub fn get_concepts`
- `src/epistemic_runtime.rs:L485` — `pub fn get_surfaced_concepts`
- `src/epistemic_runtime.rs:L494` — `pub fn get_surfaced_concepts_for_namespace`
- `src/epistemic_runtime.rs:L508` — `pub fn get_surfaced_concepts_for_record`
- `src/epistemic_runtime.rs:L526` — `pub fn get_causal_patterns`
- *... plus 7 additional symbols in `src/epistemic_runtime.rs` (audit in subtask before implementation)*

### `src/evidence.rs` (550 LOC) -> `packages/service-algorithm/src/audit/evidence.ts` [PORT | Phase 5 (TASK-6.1)]
- `src/evidence.rs:L12` — `pub fn sha256_hex`
- `src/evidence.rs:L18` — `pub struct SourceDocument`
- `src/evidence.rs:L34` — `pub fn from_bytes`
- `src/evidence.rs:L50` — `pub fn with_media_type`
- `src/evidence.rs:L56` — `pub fn verify_content`
- `src/evidence.rs:L63` — `pub struct SourceSpan`
- `src/evidence.rs:L77` — `pub fn from_document`
- `src/evidence.rs:L104` — `pub fn with_pages`
- `src/evidence.rs:L110` — `pub fn with_cell_range`
- `src/evidence.rs:L118` — `pub enum VerificationStatus`
- `src/evidence.rs:L128` — `pub fn parse`
- `src/evidence.rs:L143` — `pub enum AnswerPermission`
- `src/evidence.rs:L150` — `pub fn parse`
- `src/evidence.rs:L162` — `pub struct EvidenceClaim`
- `src/evidence.rs:L181` — `pub enum IntegrityIssueKind`
- `src/evidence.rs:L197` — `pub struct IntegrityIssue`
- `src/evidence.rs:L203` — `pub struct IntegrityReport`
- `src/evidence.rs:L226` — `pub fn is_valid`
- `src/evidence.rs:L230` — `pub fn issues`
- `src/evidence.rs:L244` — `pub enum EvidenceError`
- *... plus 6 additional symbols in `src/evidence.rs` (audit in subtask before implementation)*

### `src/executable_judge.rs` (228 LOC) -> `packages/service-algorithm/src/audit/executable-judge.ts` [SELECTIVE | Phase 5 (TASK-6.1)]
- `src/executable_judge.rs:L37` — `pub enum WorldFact`
- `src/executable_judge.rs:L47` — `pub fn as_str`
- `src/executable_judge.rs:L73` — `pub fn world_fact_from_output`
- `src/executable_judge.rs:L116` — `pub fn close_evidence_debt_with_fact`
- `src/executable_judge.rs:L139` — `pub fn py_world_fact_from_output`

### `src/experience.rs` (1001 LOC) -> `packages/service-algorithm/src/dynamics/experience.ts` [PORT | Phase 3 (TASK-4.2)]
- `src/experience.rs:L21` — `pub const GENERATED_CONFIDENCE_CEILING`
- `src/experience.rs:L24` — `pub const ASSERTED_BASE_CONFIDENCE`
- `src/experience.rs:L27` — `pub const HEDGED_BASE_CONFIDENCE`
- `src/experience.rs:L30` — `pub const SPECULATIVE_BASE_CONFIDENCE`
- `src/experience.rs:L34` — `pub const CONFIRMATION_TANIMOTO_THRESHOLD`
- `src/experience.rs:L37` — `pub const CONTRADICTION_TANIMOTO_THRESHOLD`
- `src/experience.rs:L40` — `pub const DEFAULT_MAX_NEW_RECORDS`
- `src/experience.rs:L43` — `pub const HALLUCINATION_ALERT_THRESHOLD`
- `src/experience.rs:L47` — `pub const CONTRADICTION_VOLATILITY_DELTA`
- `src/experience.rs:L50` — `pub const CONFIRMATION_STRENGTH_DELTA`
- `src/experience.rs:L60` — `pub enum ExperienceSource`
- `src/experience.rs:L73` — `pub fn to_source_type`
- `src/experience.rs:L83` — `pub fn base_confidence`
- `src/experience.rs:L93` — `pub fn metadata_value`
- `src/experience.rs:L109` — `pub enum ClaimCertainty`
- `src/experience.rs:L121` — `pub fn base_confidence`
- `src/experience.rs:L134` — `pub enum ConflictSeverity`
- `src/experience.rs:L146` — `pub enum ExperienceEvent`
- `src/experience.rs:L192` — `pub struct PlasticityPolicy`
- `src/experience.rs:L226` — `pub fn full`
- *... plus 29 additional symbols in `src/experience.rs` (audit in subtask before implementation)*

### `src/gates.rs` (38 LOC) -> `packages/service-algorithm/src/dynamics/gates.ts` [PORT | Phase 3 (TASK-4.1)]
- `src/gates.rs:L8` — `pub struct GateRegistry`
- `src/gates.rs:L11` — `pub const BELIEF_CHURN_SHADOW_MAX`
- `src/gates.rs:L12` — `pub const BELIEF_CHURN_STABLE_MAX`
- `src/gates.rs:L14` — `pub const CONCEPT_FALSE_MERGE_MAX`
- `src/gates.rs:L15` — `pub const CONCEPT_MISLEADING_MAX`
- `src/gates.rs:L16` — `pub const CONCEPT_CHURN_SHADOW_MAX`
- `src/gates.rs:L17` — `pub const CONCEPT_CHURN_RELAXED_MAX`
- `src/gates.rs:L18` — `pub const CONCEPT_CHURN_STABLE_MAX`
- `src/gates.rs:L20` — `pub const CAUSAL_CHURN_SHADOW_MAX`
- `src/gates.rs:L21` — `pub const CAUSAL_CHURN_RELAXED_MAX`
- `src/gates.rs:L22` — `pub const CAUSAL_CHURN_STABLE_MAX`
- `src/gates.rs:L24` — `pub const POLICY_CHURN_SHADOW_MAX`
- `src/gates.rs:L25` — `pub const POLICY_CHURN_RELAXED_MAX`
- `src/gates.rs:L26` — `pub const POLICY_CHURN_STABLE_MAX`
- `src/gates.rs:L28` — `pub const CONCEPT_REPLAY_COUNT_DRIFT_MAX`
- `src/gates.rs:L29` — `pub const CONCEPT_REPLAY_CHURN_BASELINE_MAX`
- `src/gates.rs:L30` — `pub const CONCEPT_REPLAY_CHURN_ADAPTIVE_MAX`
- `src/gates.rs:L31` — `pub const CONCEPT_REPLAY_DISTINCT_LATE_MAX`
- `src/gates.rs:L32` — `pub const CONCEPT_REPLAY_DOMINANT_LATE_MIN`
- `src/gates.rs:L33` — `pub const SURFACED_CONCEPT_REPLAY_COUNT_DRIFT_MAX`
- *... plus 3 additional symbols in `src/gates.rs` (audit in subtask before implementation)*

### `src/graph.rs` (492 LOC) -> `packages/service-algorithm/src/algorithms/graph.ts` [PORT | Phase 2 (TASK-3.4)]
- `src/graph.rs:L14` — `pub const MAX_CONNECTIONS`
- `src/graph.rs:L21` — `pub struct SessionBuffer`
- `src/graph.rs:L34` — `pub fn new`
- `src/graph.rs:L45` — `pub struct SessionTracker`
- `src/graph.rs:L56` — `pub fn new`
- `src/graph.rs:L63` — `pub fn track_activation`
- `src/graph.rs:L71` — `pub fn end_session`
- `src/graph.rs:L144` — `pub fn cleanup_stale_sessions`
- `src/graph.rs:L173` — `pub fn auto_connect`
- `src/graph.rs:L229` — `pub fn remove_record`
- `src/graph.rs:L245` — `pub(crate) fn remove_record_in_memory`
- `src/graph.rs:L296` — `pub fn merge_records`

### `src/identity.rs` (214 LOC) -> `packages/contract/src/model/identity.ts` [SELECTIVE | Phase 1 (TASK-2.1)]
- `src/identity.rs:L13` — `pub const PROFILE_FIELDS`
- `src/identity.rs:L33` — `pub fn format_profile_content`
- `src/identity.rs:L56` — `pub struct PersonaTraits`
- `src/identity.rs:L88` — `pub struct AgentPersona`
- `src/identity.rs:L126` — `pub fn persona_to_instruction`
- `src/identity.rs:L166` — `pub const PERSONA_TAG`
- `src/identity.rs:L169` — `pub const PROFILE_TAG`

### `src/index.rs` (374 LOC) -> `packages/service-algorithm/src/algorithms/inverted-index.ts` [PORT | Phase 2 (TASK-3.3)]
- `src/index.rs:L18` — `pub struct InvertedIndex`
- `src/index.rs:L37` — `pub fn new`
- `src/index.rs:L48` — `pub(crate) fn with_codec`
- `src/index.rs:L55` — `pub fn clear`
- `src/index.rs:L67` — `pub fn contains`
- `src/index.rs:L71` — `pub fn add`
- `src/index.rs:L92` — `pub fn add_batch`
- `src/index.rs:L114` — `pub fn remove`
- `src/index.rs:L131` — `pub fn remove_many`
- `src/index.rs:L150` — `pub fn search`
- `src/index.rs:L254` — `pub fn save`
- `src/index.rs:L305` — `pub fn load`
- `src/index.rs:L339` — `pub fn get_stats`

### `src/ingress.rs` (132 LOC) -> `packages/contract/src/model/ingress.ts` [SELECTIVE | Phase 1 (TASK-2.2)]
- `src/ingress.rs:L27` — `pub(crate) enum WriteAuthority`
- `src/ingress.rs:L35` — `pub const PROVENANCE_KEYS`
- `src/ingress.rs:L38` — `pub const CLAIMED_PREFIX`
- `src/ingress.rs:L41` — `pub fn is_reserved_tag`
- `src/ingress.rs:L52` — `pub fn is_reserved_metadata`
- `src/ingress.rs:L57` — `pub fn check_external_fields`
- `src/ingress.rs:L80` — `pub fn strip_reserved`
- `src/ingress.rs:L88` — `pub fn source_type_rank`

### `src/insights.rs` (1012 LOC) -> `packages/service-algorithm/src/cognitive/insights.ts` [PORT | Phase 4 (TASK-5.3)]
- `src/insights.rs:L14` — `pub enum Severity`
- `src/insights.rs:L23` — `pub enum Phase`
- `src/insights.rs:L34` — `pub struct Insight`
- `src/insights.rs:L51` — `pub fn detect_all`
- `src/insights.rs:L60` — `pub fn detect_phase0`
- `src/insights.rs:L68` — `pub fn detect_phase1`
- `src/insights.rs:L81` — `pub fn detect_phase2`
- `src/insights.rs:L426` — `pub fn detect_serendipity`
- `src/insights.rs:L525` — `pub fn detect_trending`
- `src/insights.rs:L573` — `pub fn detect_knowledge_gaps`
- `src/insights.rs:L662` — `pub fn detect_preference_patterns`
- `src/insights.rs:L704` — `pub fn detect_decision_conflicts`

### `src/learner.rs` (1198 LOC) -> `packages/service-algorithm/src/cognitive/learner.ts` [SELECTIVE | Phase 4 (TASK-5.3)]
- `src/learner.rs:L56` — `pub struct LearnerConfig`
- `src/learner.rs:L103` — `pub struct LearnedEntry`
- `src/learner.rs:L120` — `pub enum PairSource`
- `src/learner.rs:L140` — `pub struct LearnedCanonicalMap`
- `src/learner.rs:L164` — `pub fn load`
- `src/learner.rs:L186` — `pub fn save`
- `src/learner.rs:L204` — `pub fn lookup`
- `src/learner.rs:L213` — `pub fn to_projection_map`
- `src/learner.rs:L222` — `pub fn active_count`
- `src/learner.rs:L377` — `pub struct SemanticLearner`
- `src/learner.rs:L386` — `pub fn new`
- `src/learner.rs:L406` — `pub fn project`
- `src/learner.rs:L425` — `pub fn get_projection_map`
- `src/learner.rs:L432` — `pub fn active_pair_count`
- `src/learner.rs:L439` — `pub fn total_pair_count`
- `src/learner.rs:L444` — `pub fn total_cycles`
- `src/learner.rs:L449` — `pub fn lookup`
- `src/learner.rs:L458` — `pub fn seed`
- `src/learner.rs:L498` — `pub fn run_cycle`
- `src/learner.rs:L549` — `pub fn save`
- *... plus 7 additional symbols in `src/learner.rs` (audit in subtask before implementation)*

### `src/levels.rs` (218 LOC) -> `packages/contract/src/model/levels.ts` [PORT | Phase 1 (TASK-2.1)]
- `src/levels.rs:L19` — `pub enum Level`
- `src/levels.rs:L33` — `pub fn decay_rate`
- `src/levels.rs:L43` — `pub fn to_dna`
- `src/levels.rs:L53` — `pub fn is_identity_sdr`
- `src/levels.rs:L58` — `pub fn promote`
- `src/levels.rs:L68` — `pub fn value`
- `src/levels.rs:L73` — `pub fn from_value`
- `src/levels.rs:L84` — `pub fn name`
- `src/levels.rs:L98` — `pub fn tier`
- `src/levels.rs:L106` — `pub fn is_cognitive`
- `src/levels.rs:L111` — `pub fn is_core`

### `src/lexical.rs` (304 LOC) -> `packages/service-algorithm/src/algorithms/lexical-bm25.ts` [PORT | Phase 2 (TASK-3.1)]
- `src/lexical.rs:L22` — `pub struct LexicalIndex`
- `src/lexical.rs:L31` — `pub fn from_records`
- `src/lexical.rs:L39` — `pub fn add`
- `src/lexical.rs:L77` — `pub fn remove`
- `src/lexical.rs:L109` — `pub fn search`
- `src/lexical.rs:L122` — `pub fn search_with`
- `src/lexical.rs:L234` — `pub fn document_count`

### `src/lib.rs` (337 LOC) -> `packages/service-memory/src/index.ts` [SELECTIVE | Phase 5 (TASK-6.3)]
- `src/lib.rs:L63` — `pub struct EncryptionKey`
- `src/lib.rs:L66` — `pub fn generate`
- `src/lib.rs:L69` — `pub fn from_password`
- `src/lib.rs:L74` — `pub fn as_bytes`
- `src/lib.rs:L77` — `pub fn save_to_file`
- `src/lib.rs:L80` — `pub fn load_from_file`
- `src/lib.rs:L85` — `pub fn encrypt_data`
- `src/lib.rs:L88` — `pub fn decrypt_data`
- `src/lib.rs:L107` — `pub fn start_server`
- `src/lib.rs:L125` — `pub struct TracerProvider`
- `src/lib.rs:L127` — `pub fn init_telemetry`
- `src/lib.rs:L133` — `pub fn shutdown_telemetry`
- `src/lib.rs:L232` — `pub const VERSION`

### `src/maintenance_service.rs` (1082 LOC) -> `packages/service-memory/src/maintenance/maintenance-service.ts` [PORT | Phase 4 (TASK-5.3)]
- `src/maintenance_service.rs:L36` — `pub(crate) struct InitialMaintenancePhaseResult`
- `src/maintenance_service.rs:L45` — `pub(crate) struct DiscoveryPhaseResult`
- `src/maintenance_service.rs:L53` — `pub(crate) struct PostDiscoveryPhaseResult`
- `src/maintenance_service.rs:L61` — `pub(crate) struct ConceptSurfaceCounters`
- `src/maintenance_service.rs:L69` — `pub(crate) struct MaintenanceService`
- `src/maintenance_service.rs:L72` — `pub(crate) const MAINTENANCE_TREND_LIMIT`
- `src/maintenance_service.rs:L73` — `pub(crate) const REFLECTION_SUMMARY_LIMIT`
- `src/maintenance_service.rs:L78` — `pub(crate) fn run_initial_phases`
- `src/maintenance_service.rs:L204` — `pub(crate) fn build_sdr_lookup`
- `src/maintenance_service.rs:L244` — `pub(crate) fn compute_layer_stability`
- `src/maintenance_service.rs:L314` — `pub(crate) fn run_discovery_phases`
- `src/maintenance_service.rs:L518` — `pub(crate) fn run_post_discovery_phases`
- `src/maintenance_service.rs:L621` — `pub(crate) fn finalize_telemetry`
- `src/maintenance_service.rs:L685` — `pub(crate) fn build_trend_snapshot`
- `src/maintenance_service.rs:L731` — `pub(crate) fn push_trend_snapshot`
- `src/maintenance_service.rs:L742` — `pub(crate) fn summarize_trends`
- `src/maintenance_service.rs:L774` — `pub(crate) fn build_reflection_summary`
- `src/maintenance_service.rs:L983` — `pub(crate) fn push_reflection_summary`
- `src/maintenance_service.rs:L994` — `pub(crate) fn summarize_reflections`

### `src/neighbor_mass.rs` (276 LOC) -> `packages/service-algorithm/src/cognitive/neighbor-mass.ts` [PORT | Phase 4 (TASK-5.2)]
- `src/neighbor_mass.rs:L47` — `pub const NEIGHBOR_MASS_FOOTPRINT_WORDS`
- `src/neighbor_mass.rs:L49` — `pub const NEIGHBOR_MASS_HASHES_PER_NEIGHBOR`
- `src/neighbor_mass.rs:L69` — `pub struct NeighborMassFootprint`
- `src/neighbor_mass.rs:L87` — `pub fn from_neighbors`
- `src/neighbor_mass.rs:L108` — `pub fn popcount`
- `src/neighbor_mass.rs:L113` — `pub fn intersection_count`
- `src/neighbor_mass.rs:L122` — `pub fn union_count`
- `src/neighbor_mass.rs:L134` — `pub fn overlap`
- `src/neighbor_mass.rs:L148` — `pub fn neighbor_mass_role_similarity`
- `src/neighbor_mass.rs:L159` — `pub fn py_neighbor_mass_role_similarity`

### `src/ngram.rs` (342 LOC) -> `packages/service-algorithm/src/algorithms/ngram-minhash.ts` [PORT | Phase 2 (TASK-3.2)]
- `src/ngram.rs:L17` — `pub struct NGramIndex`
- `src/ngram.rs:L34` — `pub fn new`
- `src/ngram.rs:L116` — `pub fn add`
- `src/ngram.rs:L139` — `pub fn remove`
- `src/ngram.rs:L153` — `pub fn query`
- `src/ngram.rs:L193` — `pub fn jaccard`
- `src/ngram.rs:L212` — `pub fn find_similar_pairs`
- `src/ngram.rs:L239` — `pub fn len`
- `src/ngram.rs:L243` — `pub fn is_empty`
- `src/ngram.rs:L248` — `pub fn contains`

### `src/outcome.rs` (119 LOC) -> `packages/contract/src/model/outcome.ts` [PORT | Phase 1 (TASK-2.1)]
- `src/outcome.rs:L20` — `pub const META_OUTCOME`
- `src/outcome.rs:L24` — `pub enum Outcome`
- `src/outcome.rs:L30` — `pub fn as_str`
- `src/outcome.rs:L37` — `pub fn parse`
- `src/outcome.rs:L48` — `pub type OutcomeClassifier`
- `src/outcome.rs:L51` — `pub fn record_signals`
- `src/outcome.rs:L77` — `pub fn signal_counts`

### `src/outcome_receipt.rs` (530 LOC) -> `packages/contract/src/model/outcome-receipt.ts` [PORT | Phase 1 (TASK-2.1)]
- `src/outcome_receipt.rs:L16` — `pub const OUTCOME_RECEIPT_SCHEMA_V1`
- `src/outcome_receipt.rs:L17` — `pub const OUTCOME_RECEIPT_SCHEMA_VERSION`
- `src/outcome_receipt.rs:L18` — `pub const MAX_OUTCOME_CANDIDATES`
- `src/outcome_receipt.rs:L27` — `pub enum OutcomeKind`
- `src/outcome_receipt.rs:L34` — `pub fn as_str`
- `src/outcome_receipt.rs:L62` — `pub struct CandidateOutcomeVerdict`
- `src/outcome_receipt.rs:L68` — `pub fn new`
- `src/outcome_receipt.rs:L82` — `pub struct OutcomeEvaluationEvidence`
- `src/outcome_receipt.rs:L90` — `pub fn propensity`
- `src/outcome_receipt.rs:L102` — `pub fn verified_candidates`
- `src/outcome_receipt.rs:L114` — `pub fn is_empty`
- `src/outcome_receipt.rs:L177` — `pub struct OutcomeReceiptDraft`
- `src/outcome_receipt.rs:L192` — `pub fn new`
- `src/outcome_receipt.rs:L217` — `pub fn with_evaluation`
- `src/outcome_receipt.rs:L222` — `pub fn validate`
- `src/outcome_receipt.rs:L277` — `pub struct OutcomeReceipt`
- `src/outcome_receipt.rs:L302` — `pub(crate) fn from_draft`
- `src/outcome_receipt.rs:L340` — `pub fn evaluation`
- `src/outcome_receipt.rs:L350` — `pub fn verify_integrity`
- `src/outcome_receipt.rs:L373` — `pub(crate) fn matches_draft`

### `src/policy.rs` (2331 LOC) -> `packages/service-algorithm/src/cognitive/policy.ts` [PORT | Phase 4 (TASK-5.3)]
- `src/policy.rs:L47` — `pub enum PolicyActionKind`
- `src/policy.rs:L64` — `pub enum PolicyState`
- `src/policy.rs:L85` — `pub struct PolicyHint`
- `src/policy.rs:L137` — `pub fn is_untrusted_evidence`
- `src/policy.rs:L145` — `pub struct PolicyReport`
- `src/policy.rs:L173` — `pub enum PolicyRerankMode`
- `src/policy.rs:L183` — `pub fn from_u8`
- `src/policy.rs:L193` — `pub struct PolicyEngine`
- `src/policy.rs:L204` — `pub fn new`
- `src/policy.rs:L212` — `pub fn remove_record_provenance`
- `src/policy.rs:L255` — `pub fn retract_hint`
- `src/policy.rs:L270` — `pub fn discover`
- `src/policy.rs:L842` — `pub struct PolicyStore`
- `src/policy.rs:L848` — `pub fn new`
- `src/policy.rs:L855` — `pub(crate) fn with_codec`
- `src/policy.rs:L861` — `pub fn save`
- `src/policy.rs:L872` — `pub fn load`
- `src/policy.rs:L903` — `pub struct SurfacedPolicyHint`
- `src/policy.rs:L945` — `pub fn surface_policy_hints`
- `src/policy.rs:L953` — `pub fn surface_policy_hints_filtered`

### `src/recall.rs` (3926 LOC) -> `packages/service-algorithm/src/algorithms/recall-pipeline.ts` [PORT | Phase 2 (TASK-3.4) + Phase 4 (TASK-5.4)]
- `src/recall.rs:L29` — `pub const RRF_K`
- `src/recall.rs:L39` — `pub const GRAPH_WALK_MAX_HOPS`
- `src/recall.rs:L40` — `pub const GRAPH_WALK_DAMPING`
- `src/recall.rs:L41` — `pub const GRAPH_WALK_MIN_SCORE`
- `src/recall.rs:L42` — `pub const GRAPH_WALK_MAX_EXPANDED`
- `src/recall.rs:L48` — `pub struct RecallResult`
- `src/recall.rs:L56` — `pub struct SignalTrace`
- `src/recall.rs:L63` — `pub struct RecallScoreTrace`
- `src/recall.rs:L79` — `pub struct RecallTraceResult`
- `src/recall.rs:L100` — `pub fn collect_sdr`
- `src/recall.rs:L175` — `pub fn collect_ngram`
- `src/recall.rs:L205` — `pub fn collect_bm25`
- `src/recall.rs:L217` — `pub fn collect_tags`
- `src/recall.rs:L276` — `pub const FUSION_MODES`
- `src/recall.rs:L310` — `pub fn fusion_lists`
- `src/recall.rs:L353` — `pub fn rrf_fuse`
- `src/recall.rs:L404` — `pub fn graph_walk`
- `src/recall.rs:L561` — `pub fn causal_walk`
- `src/recall.rs:L654` — `pub const UNTRUSTED_REPEAT_DECAY`
- `src/recall.rs:L657` — `pub(crate) fn untrusted_group`
- *... plus 53 additional symbols in `src/recall.rs` (audit in subtask before implementation)*

### `src/recall_service.rs` (319 LOC) -> `packages/service-memory/src/recall/recall-service.ts` [PORT | Phase 2 (TASK-3.4)]
- `src/recall_service.rs:L26` — `pub(crate) struct RecallPipelineView`
- `src/recall_service.rs:L41` — `pub(crate) struct RecallRerankView`
- `src/recall_service.rs:L52` — `pub(crate) struct RecallService`
- `src/recall_service.rs:L110` — `pub(crate) fn text_cache_key`
- `src/recall_service.rs:L124` — `pub(crate) fn raw`
- `src/recall_service.rs:L152` — `pub(crate) fn raw_with_trace`
- `src/recall_service.rs:L179` — `pub(crate) fn apply_bounded_reranking`
- `src/recall_service.rs:L201` — `pub(crate) fn finalize`
- `src/recall_service.rs:L215` — `pub(crate) fn recall_formatted`
- `src/recall_service.rs:L250` — `pub(crate) fn recall_structured_cached`
- `src/recall_service.rs:L286` — `pub(crate) fn shadow_report`
- `src/recall_service.rs:L294` — `pub(crate) fn rerank_report`
- `src/recall_service.rs:L302` — `pub(crate) fn recall_temporal`

### `src/record.rs` (1221 LOC) -> `packages/contract/src/model/record.ts` [PORT | Phase 1 (TASK-2.1) + Phase 3 (TASK-4.1)]
- `src/record.rs:L21` — `pub enum RouteStateClass`
- `src/record.rs:L35` — `pub struct Record`
- `src/record.rs:L140` — `pub const DEFAULT_NAMESPACE`
- `src/record.rs:L143` — `pub const DEFAULT_SOURCE_TYPE`
- `src/record.rs:L146` — `pub const VALID_SOURCE_TYPES`
- `src/record.rs:L149` — `pub const DEFAULT_SEMANTIC_TYPE`
- `src/record.rs:L152` — `pub const VALID_SEMANTIC_TYPES`
- `src/record.rs:L164` — `pub const AUTO_PROMOTION_VOLATILITY_LIMIT`
- `src/record.rs:L169` — `pub enum PromotionBlockReason`
- `src/record.rs:L181` — `pub fn as_str`
- `src/record.rs:L214` — `pub fn new`
- `src/record.rs:L258` — `pub fn tie_key`
- `src/record.rs:L262` — `pub fn generate_id`
- `src/record.rs:L270` — `pub fn importance`
- `src/record.rs:L286` — `pub fn is_valid_at`
- `src/record.rs:L306` — `pub fn set_validity`
- `src/record.rs:L328` — `pub fn activate`
- `src/record.rs:L364` — `pub fn apply_decay`
- `src/record.rs:L378` — `pub fn is_alive`
- `src/record.rs:L388` — `pub fn route_state_class`
- *... plus 17 additional symbols in `src/record.rs` (audit in subtask before implementation)*

### `src/relation.rs` (262 LOC) -> `packages/service-algorithm/src/algorithms/relation.ts` [PORT | Phase 2 (TASK-3.4)]
- `src/relation.rs:L9` — `pub const STRUCTURAL_FAMILY_WEIGHT`
- `src/relation.rs:L11` — `pub const STRUCTURAL_PROJECT_WEIGHT`
- `src/relation.rs:L12` — `pub const PROJECT_MEMBERSHIP_RELATION`
- `src/relation.rs:L32` — `pub struct StructuralRelation`
- `src/relation.rs:L44` — `pub struct RelationEdge`
- `src/relation.rs:L56` — `pub struct RelationDigest`
- `src/relation.rs:L72` — `pub struct EntityDigest`
- `src/relation.rs:L84` — `pub struct EntityRelationEdge`
- `src/relation.rs:L97` — `pub struct EntityGraphNeighbor`
- `src/relation.rs:L109` — `pub struct EntityGraphDigest`
- `src/relation.rs:L121` — `pub struct FamilyRelationMember`
- `src/relation.rs:L132` — `pub struct FamilyGraphSnapshot`
- `src/relation.rs:L143` — `pub struct PersonDigest`
- `src/relation.rs:L156` — `pub struct ProjectGraphSnapshot`
- `src/relation.rs:L169` — `pub struct ProjectStatusSnapshot`
- `src/relation.rs:L191` — `pub struct ProjectTimelineEntry`
- `src/relation.rs:L205` — `pub struct ProjectTimelineSnapshot`
- `src/relation.rs:L220` — `pub struct ProjectDigest`
- `src/relation.rs:L227` — `pub fn normalize_relation_text`
- `src/relation.rs:L247` — `pub fn detect_family_relation`
- *... plus 2 additional symbols in `src/relation.rs` (audit in subtask before implementation)*

### `src/research.rs` (358 LOC) -> `packages/service-algorithm/src/cognitive/research.ts` [SELECTIVE | Phase 5 (TASK-6.1)]
- `src/research.rs:L17` — `pub enum ResearchStatus`
- `src/research.rs:L25` — `pub struct ResearchFinding`
- `src/research.rs:L42` — `pub struct ResearchProject`
- `src/research.rs:L54` — `pub struct ResearchEngine`
- `src/research.rs:L62` — `pub fn new`
- `src/research.rs:L73` — `pub fn start_research`
- `src/research.rs:L103` — `pub fn add_finding`
- `src/research.rs:L147` — `pub fn add_evidence_finding`
- `src/research.rs:L209` — `pub fn complete_research`
- `src/research.rs:L226` — `pub fn cancel_research`
- `src/research.rs:L236` — `pub fn active_projects`
- `src/research.rs:L246` — `pub fn get_project`
- `src/research.rs:L251` — `pub fn set_credibility_override`
- `src/research.rs:L256` — `pub fn get_credibility`

### `src/retention.rs` (31 LOC) -> `packages/service-algorithm/src/dynamics/retention.ts` [PORT | Phase 3 (TASK-4.1)]
- `src/retention.rs:L7` — `pub struct RetentionPolicy`
- `src/retention.rs:L28` — `pub fn is_active`

### `src/retrieval_episode.rs` (804 LOC) -> `packages/service-algorithm/src/audit/retrieval-episode.ts` [PORT | Phase 5 (TASK-6.1)]
- `src/retrieval_episode.rs:L20` — `pub enum MemoryRoute`
- `src/retrieval_episode.rs:L27` — `pub fn as_str`
- `src/retrieval_episode.rs:L35` — `pub fn parse`
- `src/retrieval_episode.rs:L44` — `pub fn all`
- `src/retrieval_episode.rs:L51` — `pub struct MemoryIntent`
- `src/retrieval_episode.rs:L61` — `pub fn suggest_memory_intent`
- `src/retrieval_episode.rs:L150` — `pub struct OpenedEvidenceReceipt`
- `src/retrieval_episode.rs:L163` — `pub struct EvidenceOpenResult`
- `src/retrieval_episode.rs:L171` — `pub enum CitationLockDecision`
- `src/retrieval_episode.rs:L178` — `pub fn as_str`
- `src/retrieval_episode.rs:L188` — `pub struct CitationLockReport`
- `src/retrieval_episode.rs:L203` — `pub enum RetrievalEpisodeError`
- `src/retrieval_episode.rs:L221` — `pub struct RetrievalEpisode`
- `src/retrieval_episode.rs:L231` — `pub fn new`
- `src/retrieval_episode.rs:L243` — `pub fn with_routes`
- `src/retrieval_episode.rs:L271` — `pub fn episode_id`
- `src/retrieval_episode.rs:L275` — `pub fn query`
- `src/retrieval_episode.rs:L279` — `pub fn routes`
- `src/retrieval_episode.rs:L283` — `pub fn candidate_ids`
- `src/retrieval_episode.rs:L287` — `pub fn opened_evidence`
- *... plus 3 additional symbols in `src/retrieval_episode.rs` (audit in subtask before implementation)*

### `src/salience.rs` (379 LOC) -> `packages/service-algorithm/src/dynamics/salience.ts` [PORT | Phase 3 (TASK-4.2)]
- `src/salience.rs:L17` — `pub struct SalienceScorer`
- `src/salience.rs:L36` — `pub fn new`
- `src/salience.rs:L103` — `pub fn with_weights`
- `src/salience.rs:L112` — `pub fn score_text`
- `src/salience.rs:L148` — `pub fn compute_salience`
- `src/salience.rs:L171` — `pub fn compute_intensity`
- `src/salience.rs:L214` — `pub fn compute_entropy`
- `src/salience.rs:L253` — `pub fn compute_resonance`
- `src/salience.rs:L271` — `pub fn is_safety_critical`
- `src/salience.rs:L284` — `pub struct SalienceResult`

### `src/sdr.rs` (817 LOC) -> `packages/service-algorithm/src/algorithms/sdr.ts` [PORT | Phase 2 (TASK-3.3)]
- `src/sdr.rs:L14` — `pub const SDR_ENCODING_VERSION`
- `src/sdr.rs:L60` — `pub struct SDRInterpreter`
- `src/sdr.rs:L80` — `pub fn lite`
- `src/sdr.rs:L90` — `pub fn with_resolution`
- `src/sdr.rs:L114` — `pub fn max_active`
- `src/sdr.rs:L119` — `pub fn in_protected_zone`
- `src/sdr.rs:L128` — `pub struct QuerySdr`
- `src/sdr.rs:L134` — `pub fn is_empty`
- `src/sdr.rs:L139` — `pub fn all_bits`
- `src/sdr.rs:L217` — `pub fn tanimoto_sparse`
- `src/sdr.rs:L248` — `pub fn text_to_sdr`
- `src/sdr.rs:L255` — `pub fn text_to_sdr_lowered`
- `src/sdr.rs:L261` — `pub fn query_sdr`
- `src/sdr.rs:L270` — `pub fn query_similarity`
- `src/sdr.rs:L281` — `pub fn text_to_sdr_legacy`
- `src/sdr.rs:L496` — `pub fn to_dense`
- `src/sdr.rs:L508` — `pub fn tanimoto_dense`
- `src/sdr.rs:L538` — `pub fn new`
- `src/sdr.rs:L552` — `pub fn text_to_sdr_py`
- `src/sdr.rs:L557` — `pub fn batch_text_to_sdr`
- *... plus 1 additional symbols in `src/sdr.rs` (audit in subtask before implementation)*

### `src/semantic/concepts.rs` (392 LOC) -> `packages/service-algorithm/src/semantic/concepts.ts` [PORT | Phase 4 (TASK-5.1)]
- `src/semantic/concepts.rs:L24` — `pub struct ConceptGraph`
- `src/semantic/concepts.rs:L31` — `pub fn new`
- `src/semantic/concepts.rs:L40` — `pub fn empty`
- `src/semantic/concepts.rs:L140` — `pub fn add_chain`
- `src/semantic/concepts.rs:L147` — `pub fn add_relation`
- `src/semantic/concepts.rs:L174` — `pub fn get_parents`
- `src/semantic/concepts.rs:L182` — `pub fn get_children`
- `src/semantic/concepts.rs:L190` — `pub fn get_ancestors`
- `src/semantic/concepts.rs:L204` — `pub fn get_descendants`
- `src/semantic/concepts.rs:L267` — `pub fn expand_upward`
- `src/semantic/concepts.rs:L288` — `pub fn expand_downward`
- `src/semantic/concepts.rs:L306` — `pub fn is_a`
- `src/semantic/concepts.rs:L319` — `pub fn len`
- `src/semantic/concepts.rs:L324` — `pub fn is_empty`

### `src/semantic/mod.rs` (203 LOC) -> `packages/service-algorithm/src/semantic/index.ts` [PORT | Phase 4 (TASK-5.1)]
- `src/semantic/mod.rs:L26` — `pub struct SemanticConfig`
- `src/semantic/mod.rs:L55` — `pub struct SemanticEnhancer`
- `src/semantic/mod.rs:L64` — `pub fn new`
- `src/semantic/mod.rs:L69` — `pub fn with_config`
- `src/semantic/mod.rs:L86` — `pub fn expand_query`
- `src/semantic/mod.rs:L121` — `pub fn synonyms`
- `src/semantic/mod.rs:L126` — `pub fn concepts`
- `src/semantic/mod.rs:L131` — `pub fn temporal`
- `src/semantic/mod.rs:L136` — `pub fn add_synonym`
- `src/semantic/mod.rs:L141` — `pub fn add_concept`
- `src/semantic/mod.rs:L146` — `pub fn config`

### `src/semantic/synonym.rs` (300 LOC) -> `packages/service-algorithm/src/semantic/synonym.ts` [PORT | Phase 4 (TASK-5.1)]
- `src/semantic/synonym.rs:L16` — `pub struct SynonymExpander`
- `src/semantic/synonym.rs:L25` — `pub fn new`
- `src/semantic/synonym.rs:L35` — `pub fn empty`
- `src/semantic/synonym.rs:L157` — `pub fn add_group`
- `src/semantic/synonym.rs:L171` — `pub fn add_pair`
- `src/semantic/synonym.rs:L183` — `pub fn get_synonyms`
- `src/semantic/synonym.rs:L196` — `pub fn expand_text`
- `src/semantic/synonym.rs:L216` — `pub fn are_synonyms`
- `src/semantic/synonym.rs:L231` — `pub fn len`
- `src/semantic/synonym.rs:L236` — `pub fn is_empty`
- `src/semantic/synonym.rs:L241` — `pub fn words`

### `src/semantic/temporal.rs` (338 LOC) -> `packages/service-algorithm/src/semantic/temporal.ts` [PORT | Phase 4 (TASK-5.1)]
- `src/semantic/temporal.rs:L20` — `pub struct TemporalResolver`
- `src/semantic/temporal.rs:L45` — `pub fn new`
- `src/semantic/temporal.rs:L142` — `pub fn resolve`
- `src/semantic/temporal.rs:L223` — `pub fn get_date_range`
- `src/semantic/temporal.rs:L243` — `pub fn extract_date`
- `src/semantic/temporal.rs:L257` — `pub fn recency_weight`
- `src/semantic/temporal.rs:L271` — `pub fn len`
- `src/semantic/temporal.rs:L276` — `pub fn is_empty`

### `src/semantic_learner.rs` (112 LOC) -> `packages/service-algorithm/src/cognitive/semantic-learner.ts` [SELECTIVE | Phase 4 (TASK-5.3)]
- `src/semantic_learner.rs:L11` — `pub struct LearnerConfig`
- `src/semantic_learner.rs:L31` — `pub struct SemanticLearnerEngine`
- `src/semantic_learner.rs:L41` — `pub fn new`
- `src/semantic_learner.rs:L50` — `pub fn observe`
- `src/semantic_learner.rs:L70` — `pub fn extract_and_inject`
- `src/semantic_learner.rs:L85` — `pub fn tracked_pairs`

### `src/synonym.rs` (162 LOC) -> `packages/service-algorithm/src/algorithms/synonym-ring.ts` [PORT | Phase 2 (TASK-3.1)]
- `src/synonym.rs:L12` — `pub struct SynonymRing`
- `src/synonym.rs:L18` — `pub fn new`
- `src/synonym.rs:L25` — `pub fn add_pair`
- `src/synonym.rs:L37` — `pub fn add_group`
- `src/synonym.rs:L46` — `pub fn get`
- `src/synonym.rs:L51` — `pub fn expand`
- `src/synonym.rs:L79` — `pub fn load_toml`
- `src/synonym.rs:L98` — `pub fn len`
- `src/synonym.rs:L102` — `pub fn is_empty`
- `src/synonym.rs:L107` — `pub fn contains`

### `src/tenant.rs` (616 LOC) -> `packages/contract/src/model/tenant.ts` [SELECTIVE | Phase 1 (TASK-2.1)]
- `src/tenant.rs:L22` — `pub struct TenantConfig`
- `src/tenant.rs:L43` — `pub fn new`
- `src/tenant.rs:L62` — `pub fn with_quotas`
- `src/tenant.rs:L75` — `pub fn require_encryption`
- `src/tenant.rs:L81` — `pub fn with_metadata`
- `src/tenant.rs:L89` — `pub struct TenantUsage`
- `src/tenant.rs:L106` — `pub fn exceeds_record_quota`
- `src/tenant.rs:L111` — `pub fn exceeds_storage_quota`
- `src/tenant.rs:L116` — `pub fn record_store_op`
- `src/tenant.rs:L126` — `pub fn record_retrieve_op`
- `src/tenant.rs:L137` — `pub struct TenantManager`
- `src/tenant.rs:L152` — `pub fn new`
- `src/tenant.rs:L171` — `pub fn with_encryption`
- `src/tenant.rs:L235` — `pub fn create_tenant`
- `src/tenant.rs:L276` — `pub fn delete_tenant`
- `src/tenant.rs:L308` — `pub fn get_tenant`
- `src/tenant.rs:L314` — `pub fn list_tenants`
- `src/tenant.rs:L320` — `pub fn get_usage`
- `src/tenant.rs:L326` — `pub fn get_memory`
- `src/tenant.rs:L414` — `pub fn record_store`
- *... plus 4 additional symbols in `src/tenant.rs` (audit in subtask before implementation)*

### `src/topology.rs` (884 LOC) -> `packages/service-algorithm/src/cognitive/topology.ts` [PORT | Phase 4 (TASK-5.2)]
- `src/topology.rs:L53` — `pub type NodeId`
- `src/topology.rs:L69` — `pub fn node_id_for`
- `src/topology.rs:L82` — `pub struct Edge`
- `src/topology.rs:L88` — `pub const EDGE_WEIGHT_CAP`
- `src/topology.rs:L93` — `pub struct Topology`
- `src/topology.rs:L98` — `pub fn new`
- `src/topology.rs:L105` — `pub fn node_count`
- `src/topology.rs:L111` — `pub fn edge_count`
- `src/topology.rs:L123` — `pub fn connect_bidirectional`
- `src/topology.rs:L149` — `pub fn reinforce_edge`
- `src/topology.rs:L176` — `pub fn weaken_edge`
- `src/topology.rs:L214` — `pub fn decay_edges`
- `src/topology.rs:L248` — `pub fn remove_node`
- `src/topology.rs:L277` — `pub fn source_ids`
- `src/topology.rs:L284` — `pub fn neighbor_set`
- `src/topology.rs:L304` — `pub fn neighbor_edges`
- `src/topology.rs:L319` — `pub fn contains_node`
- `src/topology.rs:L332` — `pub fn edge_weight`
- `src/topology.rs:L356` — `pub fn tanimoto_neighbors`
- `src/topology.rs:L383` — `pub fn weighted_neighbor_overlap`
- *... plus 6 additional symbols in `src/topology.rs` (audit in subtask before implementation)*

### `src/trust.rs` (430 LOC) -> `packages/service-algorithm/src/algorithms/trust.ts` [PORT | Phase 2 (TASK-3.4)]
- `src/trust.rs:L18` — `pub struct TagTaxonomy`
- `src/trust.rs:L119` — `pub struct TrustConfig`
- `src/trust.rs:L179` — `pub struct Provenance`
- `src/trust.rs:L188` — `pub fn infer_volatility`
- `src/trust.rs:L204` — `pub fn get_provenance`
- `src/trust.rs:L233` — `pub fn source_type_for_channel`
- `src/trust.rs:L249` — `pub fn stamp_provenance`
- `src/trust.rs:L299` — `pub fn compute_effective_trust`

### `src/types.rs` (65 LOC) -> `packages/contract/src/model/types.ts` [PORT | Phase 1 (TASK-2.1)]
- `src/types.rs:L6` — `pub struct Pulse`
- `src/types.rs:L29` — `pub struct Flux`
- `src/types.rs:L47` — `pub struct AuraSynapse`
- `src/types.rs:L56` — `pub fn new`

### `src/versioning.rs` (813 LOC) -> `packages/service-algorithm/src/versioning/snapshot.ts` [PORT | Phase 5 (TASK-6.3)]
- `src/versioning.rs:L24` — `pub type SnapshotId`
- `src/versioning.rs:L27` — `pub type SnapshotHash`
- `src/versioning.rs:L31` — `pub struct Snapshot`
- `src/versioning.rs:L56` — `pub enum ChangeType`
- `src/versioning.rs:L64` — `pub struct RecordChange`
- `src/versioning.rs:L81` — `pub struct VersionDiff`
- `src/versioning.rs:L98` — `pub fn is_empty`
- `src/versioning.rs:L103` — `pub fn summary`
- `src/versioning.rs:L116` — `pub struct Branch`
- `src/versioning.rs:L129` — `pub struct HistoryEntry`
- `src/versioning.rs:L137` — `pub struct VersionedRecord`
- `src/versioning.rs:L146` — `pub struct VersionManager`
- `src/versioning.rs:L161` — `pub fn new`
- `src/versioning.rs:L247` — `pub fn create_snapshot`
- `src/versioning.rs:L315` — `pub fn get_snapshot`
- `src/versioning.rs:L332` — `pub fn load_snapshot`
- `src/versioning.rs:L350` — `pub fn diff`
- `src/versioning.rs:L432` — `pub fn history`
- `src/versioning.rs:L464` — `pub fn branch_history`
- `src/versioning.rs:L476` — `pub fn create_branch`
- *... plus 10 additional symbols in `src/versioning.rs` (audit in subtask before implementation)*
