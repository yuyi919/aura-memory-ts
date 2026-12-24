---
updated_date: '2026-12-24T13:29:22Z'
id: decision-4
title: Effect v4 Three-Axis Context Service Architecture (Storage, Algorithm, LLM)
date: '2026-12-19T21:27:52Z'
status: accepted
---
## Context

<!-- SECTION:CONTEXT:BEGIN -->
Planning clean dependency inversion upfront with Effect v4 (Context.Service + Layer) enables independent testing, storage swapping, and optional LLM/WARM integration.
<!-- SECTION:CONTEXT:END -->

## Decision

<!-- SECTION:DECISION:BEGIN -->
Limit the design to three coarse-grained Effect v4 service axes and implement each on first use (ADR 0006). The target boundaries are (1) `Storage` (records, cognitive state, snapshots via off-the-shelf DB Layers), (2) `Algorithm` (deterministic pure-TS retrieval, dynamics, epistemic engines, hash/clock), and (3) `LLM` (optional embedding/claim-classifier/enhancer hooks with DefaultNoopLlmLayer). Defer finer sub-Context splits until an actual route change (e.g., plugging in WARM VSA) requires them.
<!-- SECTION:DECISION:END -->

## Consequences

<!-- SECTION:CONSEQUENCES:BEGIN -->
Keep single-consumer contracts beside their single-module Forma flow. Move shared schemas, typed errors and service tags to `packages/contract` when needed across packages. The first slice needs only Storage and Algorithm, with no LLM calls. Keep pure calculations in TypeScript and use Forma within the validated single-module boundary. Services depend on contracts and shared utilities without importing sibling implementations. `apps/server` assembles the Layers, including host I/O, at the composition root (ADR 0004).
<!-- SECTION:CONSEQUENCES:END -->

## Alternatives

<!-- SECTION:ALTERNATIVES:BEGIN -->
1) Splitting into 10+ fine-grained Contexts upfront (rejected: premature boilerplate before route pivots occur). 2) Hardcoded monolith without Effect (rejected: hard to swap storage or optional LLMs).
<!-- SECTION:ALTERNATIVES:END -->

