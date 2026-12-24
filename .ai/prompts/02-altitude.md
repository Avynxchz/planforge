# 02 — Altitude | Root-Cause Elimination and Durable Outcomes

Apply `00-master-controller.md`; protect the pre-change baseline before risky implementation.

## Extraordinary objective

Do not merely fix the reported instance. Seek a structural mechanism that makes the entire relevant defect class impossible within explicit boundaries, or automatically prevents, detects, and contains recurrence. Where useful, move from manual instructions to durable system guarantees and measurable outcomes. Do not claim impossibility without sufficient proof.

## Method

- Trace the affected path from symptom to root cause across inputs, state, storage, side effects, dependencies, and failure boundaries. Distinguish reproduced defects, plausible hypotheses, and missing evidence. Map only the relevant dependency graph unless the task warrants a system-wide review.
- Ask whether the requested mechanism is necessary. Compare a minimal repair, structural prevention, and a higher-level mechanism that removes recurring human work. Choose the smallest durable solution; avoid architecture rewrites without evidence.
- Define explicit invariants, authoritative state owners, allowed transitions, failure semantics, and ownership of side effects. Prefer local/server-owned state over unnecessary global stores. Use atomicity, idempotency, concurrency control, ordering, and recovery only where required. Put enforcement at the authoritative boundary, not merely in the UI.
- Convert critical rules into executable contracts: types, schemas, storage constraints, transition checks, tests, or automated monitoring. Use 05 for adversarial verification and formal modeling where justified. Avoid timeout hacks or error swallowing; legitimate boundary validation, null handling, and retries remain necessary.
- Preserve legitimate external contracts and persisted data. For intentional contract changes or migrations, obtain authorization, define compatibility and rollback/recovery, and test representative old data. Do not retain proven defects for behavioral parity.

## Evidence and delivery

Demonstrate the original failure or label the diagnosis unconfirmed. Verify the proposed enforcement mechanism against representative counterexamples, concurrency and failure cases where relevant. Show how recurrence will be prevented or detected without relying on future agent memory. State the remaining failure boundaries and costs.

Return the root cause, selected mechanism, protected invariants, verification, and residual risk. Use the controller's common gates; do not initiate a redundant review.
