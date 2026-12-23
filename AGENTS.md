# Agent guidance

This repository is a rendering decision laboratory, not a generic application framework and not a production universal renderer.

## Authority boundaries

- Keep map, chart, table, editor, character, animation and other domain semantics in their owning repositories.
- Accept render-ready primitives rather than importing product models.
- Do not introduce a second authoritative scene graph for a consumer.
- Do not force custom WebGPU and Vello behind one abstraction merely because both draw pixels.
- Product-owned revision/caching knowledge stays with the product; the lab may model it explicitly for experiments.
- Treat `BenchmarkWorkload` and `DisplayList` as lab-internal experiment contracts, not product APIs.
- Products should normally consume findings, not add `2d-lab` as a runtime authority dependency.
- Promote reusable 2D rendering behavior only through a separately named production boundary after at least two real consumers prove the same semantics.

## Interactive lab UX

- The site lives in `web/`: Next.js 16 static export, React, Tailwind and `@moritzbrantner/ui`, with Bun. Next.js renders the pages; do not add a page builder or prerenderer. Use the shared `ShowcaseShell`, components and theme tokens instead of local copies.
- Text on the site is plain and short, for visitors who do not know the lab. No middle dots or em dashes, and every number must be real.
- `web/lab` holds the display list, scenes and browser adapters. It must not depend on React. Components only choose, show and measure.
- Each canvas belongs to one engine and is released when its component unmounts, so no scene inherits another scene's GPU state.
- Interactive Pages scenarios and browser workbenches apply the current shared `ui` conventions from `moritzbrantner/coding-agent-conventions`, especially `PRINCIPLE-009`, `UI-008`, `UI-012`, and `UI-013`.
- Treat the rendered workload/visualization as the primary lab surface. Keep scenario controls compact and contextual so evidence is not pushed below decorative or explanatory chrome.
- Keep exact numeric inputs for benchmark/workload parameters. Direct spatial manipulation may supplement them when it makes the experiment easier to inspect, but it must stay synchronized with the same authoritative experiment state.
- Give pan/zoom/selection/scrub or other browser gestures one owner per scenario. Do not duplicate render-state or interaction authority merely to add UI convenience.
- Protect browser-dependent viewport alignment, hit geometry, clipping, and interaction behavior with focused browser evidence when those properties are part of the experiment.

## Experiment discipline

- Correctness comes before timing.
- Use deterministic fixtures and fixed benchmark frame sequences.
- Keep preparation, upload and render/submit timings separate where the backend permits it.
- Mark unavailable backend metrics as unavailable; never invent comparable-looking numbers.
- Never make shared-runner wall-clock timings a correctness gate.
- `.performance/results.json` holds exact counts from the custom engine's own Rust code (`web/lab/frame-costs.ts`). CI compares them exactly. Update them only for an intended change and explain the change in the pull request.
- Add an optimization only with a workload that can demonstrate why it exists.
- Prefer end-to-end evidence over isolated microbenchmarks.
- Keep Canvas 2D, pinned Vello, and the 2d-lab custom contender visible as the stable three-engine decision baseline.
- For the custom contender, report the actual specialized backend used; when no custom backend preserves a workload, keep the row visible and report the semantic coverage gap instead of approximating it.
- The `2d-lab custom` renderer is Rust/WASM + `wgpu`; TypeScript may adapt/route workload data but must not provide a Canvas or TypeScript rasterization fallback under the custom identity.
- Keep custom GPU resource ownership, command encoding, and submission inside the Rust WASM kernel.

## Custom renderer rule

Custom rendering is justified by domain-specific leverage, not by the ability to reimplement generic graphics features.

For map-oriented experiments, retained geometry, camera-only updates, culling, picking and specialized shaders are valid hypotheses.

For generic vector capabilities such as curves, strokes, text, clipping, gradients and compositing, test mature libraries before implementing replacements.

## Vello pin

Vello GPU is pinned to the exact upstream Git revision in `crates/viz-render-kernel/Cargo.toml`, with the same revision in `Cargo.lock`. `README.md` references the manifest rather than duplicating a SHA that would become stale after Renovate updates. Do not silently float the dependency or present the git API as stable.

## Validation

- Canvas remains a readable semantic reference where applicable.
- Unsupported renderer semantics must fail closed.
- Keep the Vello adapter non-authoritative.
- Keep exact-head Rust/WASM/browser evidence separate from noisy performance evidence.
- The oracle gate (`oracle/`, README "Oracle gate") proves the custom path against Vello and Skia. Keep the custom pipeline and the Vello scene adapter in the shared modules the oracle renders with; never raise `AA_LIMITS` or add `KNOWN_GAPS` entries to clear a failure without an issue for the renderer gap.
- New tests of routes, links and controls go into the journey model (`web/test/journeys/model.ts`), which imports nothing from the site.
- Property tests use fixed seeds: `crates/viz-render-kernel/tests/properties.rs`, `oracle/src/random_scenes.rs` and `web/test/unit/properties.test.ts`. Commit a found counterexample.
- Pages publishes the site that CI tested together with the oracle pictures of the same commit.
- Keep `.coding-tooling.json` as the deterministic capability-discovery contract; benchmark smoke checks prove workload/support shape, not performance thresholds.
- Runtime captures belong to `runtime-profiler` and comparable baseline/candidate verdicts belong to Moonlight. Do not label ad-hoc CI wall-clock timings as profiler evidence.
- Consumer-shaped workloads must keep exact Maps/Flat Stories provenance while remaining disposable lab adapters; never require sibling product checkouts for normal CI or Pages builds.
