---
updated_date: '2026-12-24T12:54:40Z'
id: decision-1
title: Pure TypeScript Rewrite Scope and Infra Exclusions
date: '2026-12-19T21:27:51Z'
status: accepted
---
## Context

<!-- SECTION:CONTEXT:BEGIN -->
Rewriting teolex2020/aura-memory (v1.65.0) for TS-only runtimes without Rust or WASM bindings; performance micro-optimizations and security/crypto layers are explicitly out of scope.
<!-- SECTION:CONTEXT:END -->

## Decision

<!-- SECTION:DECISION:BEGIN -->
Follow the 89-file matrix in doc-1 at teolex2020/aura-memory@739081e6d9c5ed3b1411f97ac27ea663be36e29f. Port 44 files (PORT), retain selected responsibilities from 14 (SELECTIVE) and drop 31 implementations (DROP). The latter comprise 25 exclusions and six custom storage replacements under decision-3.
<!-- SECTION:DECISION:END -->

## Consequences

<!-- SECTION:CONSEQUENCES:BEGIN -->
Keep the shared core portable across Node 26 and browsers with no native add-ons or Rust/WASM bindings. Use pure TypeScript and compatible JS/TS libraries behind the agreed contracts (ADR 0004/0005). Preserve deterministic 64-bit arithmetic with BigInt, explicit unsigned wrapping where required, and the documented Unicode and UTF-8 boundaries.
<!-- SECTION:CONSEQUENCES:END -->

## Alternatives

<!-- SECTION:ALTERNATIVES:BEGIN -->
1) Wrap Rust via N-API/WASM (rejected: pure TS required). 2) Port all 89 files including crypto/RBAC/server (rejected: explicitly out of scope).
<!-- SECTION:ALTERNATIVES:END -->

