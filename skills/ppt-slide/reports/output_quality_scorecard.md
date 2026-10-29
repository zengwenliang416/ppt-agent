# Output Quality Scorecard

This is bounded local implementation evidence, not a release score.

| Case | Evidence |
| --- | --- |
| A forged final lock flag cannot publish a Run | tests/ppt-slide.test.mjs |
| Removed backend/config/OCR commands are rejected | tests/ppt-slide.test.mjs |
| Stable page IDs survive next, dispatch, wait and reset | tests/ppt_slide_runtime_test.py |
| Multi-page local claim and over-capacity dispatch are rejected | tests/ppt_slide_runtime_test.py |
| Failed source copy publishes no partial Run | tests/ppt_slide_runtime_test.py |
| Existing Runs are preserved and corrupt/symlink inputs rejected | tests/ppt_slide_runtime_test.py |
| Blocking validation issues prevent page record | tests/ppt_slide_runtime_test.py |
| Native text/shapes, geometry, opacity, visual media and page notes | tests/ppt_slide_runtime_test.py |
| Manifest, PPTX, asset, font and prepared-request drift is rejected | tests/ppt_slide_runtime_test.py |
| Two-page candidate assembly preserves page order and notes | tests/ppt_slide_runtime_test.py |
| A forged passed flag cannot bypass pending native-render review | tests/ppt_slide_runtime_test.py |
| Flow 06 final composition content reaches the real OOXML adapter | tests/final-render.test.mjs |
| Real LibreOffice PDF and Poppler image/text/font evidence | tests/ppt_slide_render_test.py |
| Overflow, font substitution, artifact/approval/tool drift block approval | tests/ppt_slide_render_test.py |
| Explicit page observations allow only snapshot recording, not deck completion | tests/ppt_slide_render_test.py |
| Timeout/input mutation publish no selected evidence | tests/ppt_slide_render_test.py |
| Chinese copy, punctuation and citations survive actual PDF export | tests/ppt_slide_render_test.py |
| Ordered assembly matches approved single-page pixels and exact notes | tests/ppt_slide_deck_test.py |
| Current-envelope content/order/notes and incomplete records block assembly | tests/ppt_slide_deck_test.py |
| Explicit whole-deck lock, repeated-decision recovery and tamper rejection | tests/ppt_slide_deck_test.py |
| Public live-upstream gate to five-page rendering/approval/lock and upstream drift rejection | tests/final-render.test.mjs |

The Python suite is invoked by the Node suite. Its internal fixtures are not valid
production approvals or Provider quality evidence. They now build actual PPTX
packages; package inspection still does not establish native-render fidelity.

2026-09-23 v0.5 execution: full suite 128/129 passed, zero skipped; one integration
case correctly refused publication because adapter source was edited during its
deck build. After freezing code, final-render/ppt-slide focused rerun passed 7/7,
zero skipped, about 212 seconds. This includes eight Python build cases, eight
real single-page render cases, two multi-page deck cases and the five-page public
Node gate through final editable lock. The full suite was not rerun again and is
not reported as all-passing in one run. Runtime/Sharp/font paths and
PPT_AGENT_TEST_OFFICE_RENDER=1 were explicit. All Provider responses, content and
decisions are synthetic tests, not actual business/user approval. Real PPTX/PDF,
LibreOffice and Poppler execution do not establish Microsoft PowerPoint fidelity.
Yao IR, compile and validate passed with an 80/100 governance warning; plugin
validation passed. Seven trigger samples previously passed the local evaluator;
the unchanged routing description was not retested against a live client.

output contract: live-upstream validation, native-object assembly, actual LibreOffice rendering and explicit page/deck approval with immutable editable lock.
rollback boundary: existing Run directories and upstream locks are preserved.
missing evidence: real business-Run/human acceptance, Microsoft PowerPoint
rendering, browser review-surface QA, visual fidelity, full gate suite, independent
human output evaluation, installation and release. Local browser preview was URL
policy-blocked; no workaround was used. LibreOffice rendering is not PowerPoint QA.
