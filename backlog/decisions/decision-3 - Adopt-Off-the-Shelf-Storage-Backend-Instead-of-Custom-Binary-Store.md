---
updated_date: '2026-12-24T13:29:21Z'
id: decision-3
title: Adopt Off-the-Shelf Storage Backend Instead of Custom Binary Store
date: '2026-12-19T21:27:52Z'
status: accepted
---
## Context

<!-- SECTION:CONTEXT:BEGIN -->
Aura-memory builds a custom binary/mmap/WAL persistence backend (storage.rs, backend.rs, persistence.rs, cognitive_store.rs) tuned for Rust disk perf. We do not need a universal or hand-rolled high-perf storage backend.
<!-- SECTION:CONTEXT:END -->

## Decision

<!-- SECTION:DECISION:BEGIN -->
Replace the six custom storage implementations marked Replaced in doc-1. Use one Storage service with Node 26 built-in `node:sqlite`, IndexedDB for the browser target and a deterministic Map-backed `InMemoryStorageLayer` for tests. Keep platform APIs in the host adapters. No third-party native add-ons are required.
<!-- SECTION:DECISION:END -->

## Consequences

<!-- SECTION:CONSEQUENCES:BEGIN -->
Phase 1 defines an in-memory record projection with namespace isolation (ADR 0007). Add schema and transaction requirements with the corresponding features. TASK-6.3 retains production adapters, cognitive state and snapshot integration. Confirm each host’s isolation, transactions and migrations separately. In-memory tests cannot establish durability.
<!-- SECTION:CONSEQUENCES:END -->

## Alternatives

<!-- SECTION:ALTERNATIVES:BEGIN -->
1) Port Aura's binary/WAL storage engine (rejected: unnecessary complexity). 2) Build a universal DB abstraction (rejected: keep schema scoped strictly to Aura domain needs).
<!-- SECTION:ALTERNATIVES:END -->

