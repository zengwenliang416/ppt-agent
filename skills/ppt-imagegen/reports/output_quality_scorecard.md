# Output Quality Scorecard

Development status: offline planning, deterministic preparation, gated visual-layer execution, mixed composition, calibration approval/reopen and bounded full-deck expansion/layout locking.

2026-09-23 v0.6: style question/plan/execute/review/approval now feeds material
freeze and layout/final style rules. Full Node regression passed 136/136, zero
skipped, with explicit Sharp/font/Python and Office-render testing. The seven
style tests use synthetic PNGs and intercepted HTTP; no real style model request
or human style acceptance is claimed. Yao IR/compile/validate passed; governance
remains 70/100, below the Governed recommendation. This is not release readiness.

| Surface | Evidence |
| --- | --- |
| Quality/profile and budget rejection | tests/imagegen.test.mjs: fixed-price budget checks, explicit unknown pricing, single-request restriction and final-quality declaration |
| Style preference questions, low-quality candidate plan and exact explicit lock | tests/style.test.mjs: four synthetic candidates, current review and immutable master/history |
| Selected style reaches materials and layout tokens/prompts | tests/style.test.mjs: material freeze unblocked; changed system rejected; locked direction present in request |
| Style generation recovery and anti-tampering | tests/style.test.mjs: no automatic retry, upstream mutation, duplicate images, fixture rejection, review/master/history integrity |
| Request hashing | deterministic unit cases after execution |
| Image header dimensions | synthetic header cases, not pixel decode |
| Layout preparation | tests/layout.test.mjs: fixed-size Pango text, real composite PNG decode, three-page selection, lineage, drift and corruption checks |
| Layout fixture pixels | tests/demo-layout.mjs: synthetic content, explicit visual placeholders, no Provider output |
| Provider transport and attempt safety | tests/provider.test.mjs: loopback/intercepted HTTP, exact authorization, unknown-outcome no-retry, inline image decode, deterministic <=0.1% near-aspect normalization, rejected-aspect quarantine/revalidation and receipt verification |
| Hybrid composition mechanics | tests/composition.test.mjs: unchanged glyph bytes, original layers, reproducible PNG replay, no new HTTP requests, retained versions and blocked fixture reviews |
| Calibration review and approval | tests/calibration.test.mjs: version-bound checks/issues, non-waivable blockers, state-transition replay, explicit approval/reopen and postapproval read validation; synthetic users and intercepted transport only |
| Full-deck expansion and layout lock | tests/full-deck.test.mjs: calibration reuse, remaining-page scope/authorization, ordered selections, review drift, immutable manifests and read-only locked state; synthetic observations and intercepted fetch only |
| Large-deck performance and complete review UI | missing evidence; current full-deck tests use five synthetic pages and static HTML |
| Final render-mode planning | tests/final-plan.test.mjs: conservative exact-content modes, mixed-mode calibration coverage, layout/content hashes and explicit no-execution flags |
| Final composition and lock | tests/final-render.test.mjs: five-page locked-layout path, fixed-size 3x text/citations, three-page subset approval under full plan hash, frozen Provider configuration, fixture rejection, interrupted input changes/no retry, pixel/decision tampering rejection |
| Editable reconstruction handoff | tests/final-render.test.mjs: five-page synthetic content through actual PPTX/LibreOffice rendering and explicit synthetic page/deck approval/lock |
| Style differentiation | missing evidence |
| Complete hybrid layout fidelity, data/Logo composition and final pixels | missing evidence |
| Native 4K and upscale provenance | Synthetic decoded/native/standard lineage and deterministic replay tested; real highest-quality Provider acceptance remains missing evidence |
| Real Provider compatibility, model quality and actual cost | missing evidence |
| Blind review and package install | missing evidence |

file-backed fixture input_files: no private or real Provider inputs are used.
