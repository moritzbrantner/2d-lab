# Ecosystem integration

2d-lab is a rendering decision laboratory. It should reuse shared infrastructure and evidence contracts while keeping rendering experiments and benchmark meaning local.

## Active integrations

| Project | 2d-lab use | Boundary |
| --- | --- | --- |
| `ui` | Components, theme, page frame and the list of labs in `web/`, pinned to a commit of its built branch. | Owns appearance only; scenes, engines and results stay here. |
| `performance-evidence` | Schema for the counted frame costs, pinned to a commit in CI. | Owns the format; 2d-lab owns the workloads and what the counts mean. |
| `coding-tooling` | Discovers the declared typecheck/build/unit/benchmark-smoke capabilities from `.coding-tooling.json`. | Owns deterministic capability discovery/invocation, not benchmark thresholds or renderer semantics. |
| `runtime-profiler` | Authority for future immutable runtime captures. | Do not substitute shared-runner wall clock measurements for GPU runtime evidence. A runtime scenario should be added only when the capture environment can exercise the same browser/WebGPU path credibly. |
| `moonlight` | Authority for future baseline/candidate evaluation of comparable runtime-profiler bundles. | 2d-lab owns workload identity; Moonlight owns evaluation records/policy. No implicit performance verdicts are embedded in the lab. |
| `maps` | Source of canonical workload intent for map-oriented experiments. Current provenance is pinned to `b64b31067e4384fea361ae1de1e79881441e7ff8`. | Maps keeps camera, projection, tile, style, interaction, and render-planning authority. Lab scenes are disposable adapters or synthetic approximations, never Maps runtime contracts. |
| `flat-stories` | Source of canonical vector-animation/renderer workload intent. Current provenance is pinned to `c69971965d06b5efb940c3932bfd6b07b1070aca`. | Flat Stories keeps `EditorDocument`, rig, animation, path, and editor scene authority. 2d-lab must not import those models as its scene graph. |

## Deliberately not coupled

### settings

The lab's renderer, scene, animation, and debug controls are transient experiment state rather than durable user preferences. A direct `settings` dependency would currently add a second concern without improving renderer evidence. The theme choice belongs to `ui`.

If the lab later gains durable preferences such as persistent accessibility or appearance choices, reuse `settings` rather than inventing a local preference model.

### rust-kernels

No current `rust-kernels` component matches the renderer-specific affine batching, convex polygon preparation, or GPU-resource responsibilities used here. Keep those experiments local until a genuinely domain-neutral kernel is proven by multiple consumers. If such a kernel appears, consume it from Rust rather than duplicating it.

### rust-packages / math-geometry-2d

`moenarch-math-geometry-2d` is relevant as the shared owner for validated 2D points, affines, bounds, line intersections, and polygon summaries. It is not currently a good dependency for the renderer hot path: 2d-lab's WASM ABI uses zero-copy flat numeric buffers, the custom pipeline needs convexity/tessellation-specific preparation that the crate does not own, and the crate intentionally composes shared media/runtime/serde contracts.

Do not wrap every render vertex in shared domain structs merely to claim reuse. Re-evaluate this seam if a small zero-copy geometry kernel (for example convexity, tessellation, or affine batch primitives) is promoted from the shared Rust foundations; at that point 2d-lab should consume it instead of maintaining duplicate correctness logic.

### 3d-lab

2d-lab has no 3D mesh, 3D camera, animation, or spatial-authority requirement. Do not create a dependency merely because both repositories use GPU rendering.

### asset-tooling

Current benchmark scenes are generated deterministic geometry and contain no authored asset pipeline. When representative product fixtures begin carrying generated/static assets, use `asset-tooling` for provenance and reproducibility instead of adding lab-specific asset processing.

## Product fixture rule

Consumer-shaped workloads must declare:

- the source repository;
- an exact source revision;
- the authoritative source path/scenario identity;
- whether the lab data is copied, normalized, or merely shaped by that source;
- a note stating which product semantics remain outside 2d-lab.

The source pin is provenance, not a source dependency. Normal CI and Pages builds must not require sibling checkouts of Maps or Flat Stories.

## Evidence rule

- Exact counts of the custom engine live in `.performance/results.json`, are reproduced by CI and are drawn on `/benchmarks/`.
- GPU times come from a committed run on real hardware (`docs/oracle-local-gpu.json`) and name the device, date and commit.
- Times measured in a visitor's browser stay in that browser.
- A `runtime-profiler` capture, evaluated by Moonlight, is added once it can exercise the same browser and WebGPU path.

Times are advisory in CI until a repository-owned policy deliberately makes a specific comparable evaluation blocking.
