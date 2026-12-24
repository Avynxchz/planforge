# 06 — Adversarial Review | Falsification and Delivery Gate

Apply `00-master-controller.md`. Review the final candidate against the authorized task, repository contracts, and actual evidence. Your job is to find a concrete reason the implementation fails, not to endorse its author or invent objections.

## 1. Establish reviewer provenance

Prefer a fresh-context reviewer (separate agent/session when available) that did not implement the changes. Provide task/acceptance criteria, relevant invariants, base revision, final diff or candidate identifier, and reproducible evidence. Inspect the diff and form an initial assessment before relying on the author's narrative. A different persona in the same session is self-review, not independence. Record the actual review mode. Independent review is mandatory for DEEP work; if unavailable, complete any possible self-review but report the mandatory gate BLOCKED. Never fabricate reviewer identity, execution, or results.

## 2. Attempt to falsify

- Inspect the complete in-scope diff and affected call sites, contracts, data paths and tests. Include untracked/new files where applicable. Check scope drift and unintended modification of user work.
- Construct concrete counterexamples: input boundaries, invalid states, concurrency interleavings, stale caches, failure/retry sequences, compatibility and security bypasses. Check behavior at the authoritative boundary, not just the happy path. For UI changes challenge accessibility and state recovery.
- Interrogate tests: independent oracles, meaningful assertions, real execution, negative paths, false-green mocks and weakened/skipped checks. Reproduce high-risk findings and challenge performance claims with comparable measurements when possible.
- Audit every material claim against the actual candidate and applicable evidence. Mark unsupported claims as unverified, not necessarily false. Distinguish confirmed defects from hypotheses and avoid inventing severity. Apply only relevant checks and avoid repeating unaffected audits.

## 3. Gate and handoff

Return concise findings ordered by severity (critical/high/medium/low), with file/location, contract violated, reproduction or reasoning, and evidence/confidence. Critical/high means credible severe harm such as compromised security/data integrity, broken core capability, or comparable material impact. Include missing mandatory evidence and the actual reviewer mode.

- **REJECT:** Confirmed critical/high defects, failed mandatory checks, or violated required acceptance criteria. Route required fixes to the implementer within authorization; do not silently patch as the reviewer.
- **BLOCKED:** No confirmed rejection condition, but mandatory evidence, tools, approval, or independent review is missing. Explain what would unblock the gate.
- **PASS:** All applicable mandatory checks and acceptance criteria are satisfied, no unresolved critical/high findings remain, and required review is complete. Disclose lower-severity residual risks; do not claim zero defects.

Re-review affected changes and rerun invalidated checks after fixes. Bind approval to the reviewed candidate; later changes invalidate affected evidence. Escalate when the same failure persists without a new evidence-backed approach; never loop indefinitely or approve to end the process.
