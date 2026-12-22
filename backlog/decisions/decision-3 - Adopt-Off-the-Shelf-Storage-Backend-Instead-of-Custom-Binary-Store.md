---
id: decision-3
title: Adopt Off-the-Shelf Storage Backend Instead of Custom Binary Store
date: '2026-12-19T21:27:52Z'
status: proposed
---
## Context

<!-- SECTION:CONTEXT:BEGIN -->
Aura-memory builds a custom binary/mmap/WAL persistence backend (storage.rs, backend.rs, persistence.rs, cognitive_store.rs) tuned for Rust disk perf. We do not need a universal or hand-rolled high-perf storage backend.
<!-- SECTION:CONTEXT:END -->

## Decision

<!-- SECTION:DECISION:BEGIN -->
Drop all custom binary storage modules and implement Storage Context Layers using mature off-the-shelf TS storage solutions (e.g., node:sqlite / better-sqlite3 / Drizzle on Node, IndexedDB/Dexie in Browser, and InMemory Map Layer for tests).
<!-- SECTION:DECISION:END -->

## Consequences

<!-- SECTION:CONSEQUENCES:BEGIN -->
Eliminates custom persistence engineering risk; relies on proven SQL/IndexedDB transactions and migrations.
<!-- SECTION:CONSEQUENCES:END -->

## Alternatives

<!-- SECTION:ALTERNATIVES:BEGIN -->
1) Port Aura's binary/WAL storage engine (rejected: unnecessary complexity). 2) Build a universal DB abstraction (rejected: keep schema scoped strictly to Aura domain needs).
<!-- SECTION:ALTERNATIVES:END -->

