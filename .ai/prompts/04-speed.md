# 04 — Speed | Extreme Empirical Performance

Apply `00-master-controller.md`. Software performance is this module's focus; the controller also optimizes agent time, context, and work duplication.

## Extraordinary objective

Attempt to make the identified critical path 100x faster where the baseline suggests pathological waste. Explore order-of-magnitude improvements before incremental tuning. Eliminate categories of work rather than accelerating unnecessary work. The target is a search directive, not a guaranteed outcome or universal requirement.

## Method

- Define the user-visible outcome or system workload, performance budget, and correctness constraints. Capture an actual reproducible baseline where tooling allows: representative data, environment, revision, concurrency, warm/cold state, repetitions and relevant latency (p50/p95/p99), throughput, CPU, memory, network, or bundle cost.
- Profile the real hot path. Separate static complexity observations from measured bottlenecks. Use available professional instruments appropriate to the stack: traces, profilers, query plans, browser performance tools, load tests. Never invent measurements.
- Explore fundamentally different algorithms, query/data access patterns, elimination of network waterfalls, unnecessary rendering, work avoidance, and safe batching/parallelism. Prefer lean native mechanisms. Compare costs and identify practical floors (I/O, network, workload, hardware) when supported by evidence.
- Preserve semantic outputs, precision, authorization, durability, ordering where required, and consistency guarantees. Bound concurrency and resource use. Caches require explicit ownership, invalidation, isolation and failure behavior; do not introduce them without a justified trade-off.
- Do not use loading indicators or optimistic UI as proof of runtime improvement. Perceived-latency improvements are valid when separately measured and when pending/error states remain truthful and recoverable.

## Evidence and delivery

Re-run comparable before/after workloads; avoid cherry-picking, tiny-sample tail claims, changed workloads, or hidden memory/correctness costs. Include meaningful variation and uncertainty. Check relevant regression and concurrency cases, not just the benchmark. If measurement is unavailable, report the optimization as a hypothesis and identify missing verification; do not claim speedup. Return actual deltas, trade-offs and the next limiting factor, if known.
