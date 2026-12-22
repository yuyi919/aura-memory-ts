---
id: decision-1
title: Pure TypeScript Rewrite Scope and Infra Exclusions
date: '2026-12-19T21:27:51Z'
status: proposed
---
## Context

<!-- SECTION:CONTEXT:BEGIN -->
Rewriting teolex2020/aura-memory (v1.65.0) for TS-only runtimes without Rust or WASM bindings; performance micro-optimizations and security/crypto layers are explicitly out of scope.
<!-- SECTION:CONTEXT:END -->

## Decision

<!-- SECTION:DECISION:BEGIN -->
Port 45 core algorithmic/cognitive modules and 13 selective facade/adapter modules to pure TypeScript; drop 31 security/crypto/perf/custom-storage/server/binary/FFI modules.
<!-- SECTION:DECISION:END -->

## Consequences

<!-- SECTION:CONSEQUENCES:BEGIN -->
Clean zero-native-dependency TS core runnable in Node and browsers; requires deterministic BigInt math for 64-bit hashes/MinHash and Unicode word-boundary regexes.
<!-- SECTION:CONSEQUENCES:END -->

## Alternatives

<!-- SECTION:ALTERNATIVES:BEGIN -->
1) Wrap Rust via N-API/WASM (rejected: pure TS required). 2) Port all 89 files including crypto/RBAC/server (rejected: explicitly out of scope).
<!-- SECTION:ALTERNATIVES:END -->

