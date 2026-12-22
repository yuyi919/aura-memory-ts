---
id: decision-4
title: Effect v4 Three-Axis Context Service Architecture (Storage, Algorithm, LLM)
date: '2026-12-19T21:27:52Z'
status: proposed
---
## Context

<!-- SECTION:CONTEXT:BEGIN -->
Planning clean dependency inversion upfront with Effect v4 (Context.Service + Layer) enables independent testing, storage swapping, and optional LLM/WARM integration.
<!-- SECTION:CONTEXT:END -->

## Decision

<!-- SECTION:DECISION:BEGIN -->
Start with strictly three coarse-grained Effect v4 Context.Service definitions: (1) `Storage` (records, cognitive state, snapshots via off-the-shelf DB Layers), (2) `Algorithm` (deterministic pure-TS retrieval, dynamics, epistemic engines, hash/clock), and (3) `LLM` (optional embedding/claim-classifier/enhancer hooks with DefaultNoopLlmLayer). Defer finer sub-Context splits until an actual route change (e.g., plugging in WARM VSA) requires them.
<!-- SECTION:DECISION:END -->

## Consequences

<!-- SECTION:CONSEQUENCES:BEGIN -->
Core domain package stays pure and cross-environment; DB and LLM SDK adapters live cleanly in outer Layers provided via ManagedRuntime / Effect.runPromise.
<!-- SECTION:CONSEQUENCES:END -->

## Alternatives

<!-- SECTION:ALTERNATIVES:BEGIN -->
1) Splitting into 10+ fine-grained Contexts upfront (rejected: premature boilerplate before route pivots occur). 2) Hardcoded monolith without Effect (rejected: hard to swap storage or optional LLMs).
<!-- SECTION:ALTERNATIVES:END -->

