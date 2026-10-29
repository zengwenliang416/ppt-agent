# Intent Confidence

- Confidence score: `75/100`
- Confidence band: `medium`
- Gate passed: `False`
- Authoring ready: `True`
- Recommended action: Proceed with the recorded non-core assumptions and keep them visible to reviewers.

## Clarification Decision

- Decision: `proceed`
- Ambiguity type: `none`
- Stop reason: `non-core-only`
- Personalized question: No core clarification is required.
- Decision impact: No material package fork remains.

## Current Reading

Generate approved PPT style candidates and page images under evidence-backed gates Primary output: Local image outputs, request hashes and truthful native/4K provenance. Exclusions: Generic image requests and editable PowerPoint reconstruction.

## Strong Signals

- The recurring job is concrete enough to anchor the package.
- The hand-back output is concrete.
- Boundary exclusions are already explicit.
- Operational constraints are visible.

## Gaps To Close

- **Real inputs are missing** (`high`): Without real inputs, it is hard to choose assets, scripts, or examples.
- **Quality bar is implied, not explicit** (`medium`): The first evaluation target is still underspecified.

## Follow-Up Questions

- **What material will people actually hand to this skill in practice?**
  - Why: Real input shape decides whether references, scripts, or examples are needed.
- **What quality bar matters most here: consistency, auditability, tone, or delivery speed?**
  - Why: Standards explain how to choose the first evaluation gate.

## Structured Assumptions

- `real_inputs` (inferred-default): 使用与已确认任务直接相关的用户材料作为输入。
- `standards` (inferred-default): 用户没有补充额外质量标准，先以已声明的输出契约作为评测目标。
