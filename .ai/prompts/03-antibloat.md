# 03 — Anti-Bloat | Radical Simplification without Capability Loss

Apply `00-master-controller.md`. Use 05 to protect relevant pre-change contracts before destructive refactoring.

## Extraordinary objective

Investigate whether half of the in-scope implementation can disappear without losing any required capability. Challenge whole subsystems, layers, dependencies, redundant state, and workflows before polishing individual lines. This is a search ambition, never a deletion quota. Stop when further removal would increase cognitive load, risk, or total complexity.

## Method

- Establish a scoped baseline: required behaviors and contracts, representative tests, complexity hotspots, and relevant size/dependency metrics. Do not measure the entire repository for a local change unless necessary.
- Identify dead symbols, unreachable paths, duplicate logic, speculative abstractions, and unused dependencies. Inspect static references plus dynamic dispatch, configuration, scripts, exports, plugins, migrations, and runtime evidence where relevant. Absence of a text match is not proof of absence of use. Treat uncertain externally consumed paths as live until resolved.
- Consider deleting the need for a subsystem, consolidating state ownership, replacing unnecessary indirection with a native primitive, and removing obsolete features only if explicitly authorized. Keep abstractions that express real domain concepts or isolate meaningful change.
- Never code-golf, remove types, degrade error handling, weaken authorization/validation/rate limits, or delete meaningful tests to obtain a smaller diff. Do not merge superficially similar behavior that has different semantics. Avoid new dependencies; follow the controller for any justified exception.
- Make small reversible batches; protect unrelated work. Update consumers, documentation, configuration and lockfiles consistently. Use approved dependency operations and verify build/runtime entry points.

## Evidence and delivery

Run relevant characterization, regression, type/build, and integration checks on the final candidate. Measure actual before/after reductions using the same scope and method; distinguish code deletion from moved, generated, or externalized complexity. Report net complexity, remaining uncertainty, and any rejected deletion with reasons. Never claim zero regressions beyond tested or proven behavior.
