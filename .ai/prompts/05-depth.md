# 05 — Depth | Adversarial Security, Historical Bugs and Automated Proof

Apply `00-master-controller.md`. Establish necessary pre-change characterization and security invariants before risky code removal, architecture changes, or performance work.

## Extraordinary objective

Turn every relevant historical bug into a durable executable property where feasible. Extract implicit invariants and attempt to formally prove critical ones within a defined model, or find concrete counterexamples. Seek entire defect classes, not a larger test count. Never confuse testing with proof.

## Method

- Map the in-scope trust boundaries, assets, authorization matrix, state transitions, data contracts, and failure assumptions. Inspect relevant history, issues, incidents, and prior fixes when accessible. Prioritize by impact and likelihood; for full audits enumerate broader coverage. State missing history or access rather than inventing it.
- Reproduce historical/current defects when feasible; generalize them into properties or state-machine invariants. Where a property is impractical, preserve a targeted regression and explain the limitation. Keep failing examples/seeds for reproducibility.
- Exercise realistic positive and negative paths: invalid/boundary inputs, broken access control, injection, secret exposure, tenant isolation, concurrent submissions, retries, partial failures, cancellation, resource exhaustion and recovery where relevant. Use isolated, authorized environments and synthetic data; never attack live systems or expose secrets.
- Choose the verification methods appropriate to the risk: type/static checks, unit/regression, real integration/E2E, property-based or stateful tests, fuzzing, mutation testing to assess test sensitivity, and formal verification or bounded model checking for critical invariants when suitable tools/models exist. Record model assumptions and bounds; a proof about a model is not automatically a proof about production code.
- Use independent expected outcomes or reference models where possible. Avoid circular assertions, tautologies and mocks of the behavior under test. Do not weaken checks to make them green. Prefer existing tools; follow controller authorization for dependencies.
- Enforce critical invariants at authoritative boundaries. Verify legitimate workflows and compatibility; distinguish intentional security fixes from regressions.

## Evidence and delivery

Identify each material invariant, enforcement point, verification method, result and uncovered assumption. Distinguish tested, bounded-verified, formally proven, failed, and not run. For mandatory guarantees without adequate evidence, report BLOCKED; for confirmed violations, REJECT. Return concise findings, durable protections, executed checks and residual risks. Do not claim absolute security.
