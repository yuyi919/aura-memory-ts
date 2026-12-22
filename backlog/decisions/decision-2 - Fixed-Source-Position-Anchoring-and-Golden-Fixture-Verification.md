---
id: decision-2
title: Fixed Source-Position Anchoring and Golden Fixture Verification
date: '2026-12-19T21:27:52Z'
status: proposed
---
## Context

<!-- SECTION:CONTEXT:BEGIN -->
Multi-agent iterative rewrites risk silent semantic drift when agents paraphrase algorithms from memory instead of tracking exact upstream Rust logic.
<!-- SECTION:CONTEXT:END -->

## Decision

<!-- SECTION:DECISION:BEGIN -->
Pin upstream reference to teolex2020/aura-memory@739081e6d9c5ed3b1411f97ac27ea663be36e29f. Require every TS module/method to cite exact upstream file:Lstart-Lend anchors and validate each phase against Golden Fixtures before passing its Review Gate.
<!-- SECTION:DECISION:END -->

## Consequences

<!-- SECTION:CONSEQUENCES:BEGIN -->
Every phase ends with a Review & Confirmation Gate blocking downstream phases until symbol mapping and golden tests pass.
<!-- SECTION:CONSEQUENCES:END -->

## Alternatives

<!-- SECTION:ALTERNATIVES:BEGIN -->
Free-form rewrite from high-level docs (rejected: high risk of ranking/tie-break/decay drift).
<!-- SECTION:ALTERNATIVES:END -->

