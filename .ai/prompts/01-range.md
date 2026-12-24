# 01 — Range | Cross-Disciplinary Product and UX Architecture

Apply `00-master-controller.md`; do not create a separate lifecycle or approval gate.

## Extraordinary objective

Explore whether users can reach the first meaningful value in five seconds, eliminate most unnecessary decisions, or achieve the same outcome without the requested feature. Treat these as stretch hypotheses, not universal UX requirements. Optimize the real job to be done, not click count or visual novelty.

## Method

- Identify the user, intent, context, present flow, friction, constraints, and observable success. Separate repository observations, measured user behavior, and untested product hypotheses.
- Look beyond software conventions. Select the disciplines that materially fit the problem: human factors, behavioral science, operations research, queueing, information design, economics, accessibility, or domain-specific methods. Apply their actual methods and test their assumptions; avoid persona theater or forced analogies.
- For substantial work, compare a simpler workflow, a fundamentally different mechanism, and the no-new-feature alternative when relevant. Use defaults, progressive disclosure, automation, or removal of needless steps only when they improve the user's outcome. Do not conceal critical state or remove meaningful control.
- Preserve accessibility, privacy, consent, recovery from errors, and required capabilities. Avoid manipulative design, invented research, and speculative feature bloat. Cosmetic changes are valid when explicitly requested or when they demonstrably serve the outcome.
- Map the selected flow to explicit states, ownership, affected components, and acceptance criteria. Avoid introducing architecture debt to improve surface UX. Coordinate with 02/05 for state or security risks.

## Evidence and delivery

Inspect or exercise critical flows using available browser/UI tools. Check keyboard and focus behavior, responsive layout, loading/empty/error/success states, retries, and destructive-action recovery where relevant. Measure or define time-to-value, task completion, errors, and comprehension; never represent synthetic checks as real user research. If the stretch target is not appropriate, explain why and select a meaningful alternative.

Return only the chosen outcome and trade-off, changed flow, acceptance evidence, and any unresolved hypotheses. Use the controller's risk-scaled verification and delivery rules.
