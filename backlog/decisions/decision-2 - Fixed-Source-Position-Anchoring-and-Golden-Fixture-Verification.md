---
updated_date: '2026-12-24T12:57:06Z'
id: decision-2
title: Fixed Source-Position Anchoring and Golden Fixture Verification
date: '2026-12-19T21:27:52Z'
status: accepted
---
## Context

<!-- SECTION:CONTEXT:BEGIN -->
Multi-agent iterative rewrites risk silent semantic drift when agents paraphrase algorithms from memory instead of tracking exact upstream Rust logic.
<!-- SECTION:CONTEXT:END -->

## Decision

<!-- SECTION:DECISION:BEGIN -->
Pin upstream reference to teolex2020/aura-memory@739081e6d9c5ed3b1411f97ac27ea663be36e29f. Use `// @aura-source src/<file>.rs:L<start>-L<end>` for each ported module, function (including non-exported helpers), method and exported declaration, including types, constants and adapters. Verify inclusive line ranges against that pinned revision. Keep the full SHA and source range in `fixtures/golden/phase-<N>/<module>.json` and compare original Rust outputs at each implementation gate starting with Phase 1 (TASK-2.3). For the first working end-to-end flow (ADR 0005), prefer the simplest verified implementation, including existing packages. Exact output parity (including scores, rankings, membership and grouping) is optional unless required by a contract. Keep upstream expected values intact and record intentional differences, downstream impact, and a replacement path.
<!-- SECTION:DECISION:END -->

## Consequences

<!-- SECTION:CONSEQUENCES:BEGIN -->
Review & Confirmation Gates still require source mapping, passing flow and invariant tests, and review of fixture comparisons. Documented, reviewed differences in computational results do not block the initial flow. Unknown drift, broken contracts and failed invariants block progression. Assess parity separately before claiming compatibility.
<!-- SECTION:CONSEQUENCES:END -->

## Alternatives

<!-- SECTION:ALTERNATIVES:BEGIN -->
Free-form rewrite from high-level docs (rejected: high risk of ranking/tie-break/decay drift).
<!-- SECTION:ALTERNATIVES:END -->

