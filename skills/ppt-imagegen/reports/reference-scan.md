# Reference Scan

Skill: `ppt-imagegen`

## Why This Step Exists

Use a short benchmark pass before authoring the package in depth. External benchmark objects should define the pattern ceiling. Local files are used afterward only to calibrate fit, privacy, naming, and compatibility.

## Current Skill Anchor

- Title: `Ppt Imagegen`
- Description: PPT Agent 内部图像工作流：低成本风格选择、锁定页面的布局预览与最高画质图像生成；不处理普通图片创作或可编辑 PPT 重建。

## Scan Focus

- **Execution pattern**: There is deterministic logic in scripts, so compare how strong references separate prose from executable steps.
- **Portability pattern**: The package carries neutral metadata, so scan how good references preserve semantics across targets without forking source.
- **Method pattern**: Use the core job description as the anchor for comparison: PPT Agent 内部图像工作流：低成本风格选择、锁定页面的布局预览与最高画质图像生成；不处理普通图片创作或可编辑 PPT 重建。

## Priority Rule

- External benchmark objects set the pattern ceiling. User references refine taste and standards. Local files only calibrate fit, risk, and compatibility.

## External Benchmark Objects

- No explicit external benchmark objects recorded yet.
- Recommended: capture 2 to 5 external references at most.
- Suggested mix: one method reference, one structure reference, one execution or portability reference.

## User-Supplied References

- No user-supplied references recorded yet.
- Ask whether the user has a repo, product, page, workflow, or prompt example worth learning from.
- Treat these as pattern references only, not as text to be copied.

## Local Fit Check

### /Volumes/zwl/open_sources/ppt-agent/openspec/changes/ppt-agent-codex-plugin-migration/requirements/flow-01-request-entry-and-imagegen.md
- Category: `general`
- Keep in mind: Keep the new skill compatible with real local constraints that matter.
- Do not inherit: Do not inherit private or outdated patterns just because they already exist locally.

### /Volumes/zwl/open_sources/ppt-agent/openspec/changes/ppt-agent-codex-plugin-migration/requirements/flow-05-hybrid-layout-preview-and-layout-lock.md
- Category: `general`
- Keep in mind: Keep the new skill compatible with real local constraints that matter.
- Do not inherit: Do not inherit private or outdated patterns just because they already exist locally.

### /Volumes/zwl/open_sources/ppt-agent/openspec/changes/ppt-agent-codex-plugin-migration/requirements/flow-06-highest-quality-page-images-and-final-image-lock.md
- Category: `general`
- Keep in mind: Keep the new skill compatible with real local constraints that matter.
- Do not inherit: Do not inherit private or outdated patterns just because they already exist locally.

## Borrow Plan

- External benchmark first: let high-quality public references define the upper bound for method, structure, execution, or portability.
- User references second: use them to understand taste, standards, and directional preferences without copying source phrasing.
- Local fit third: use local assets only to detect naming conflicts, private dependencies, or compatibility constraints.
- Borrow patterns, not prose: extract loops, boundaries, metadata, and operator flow without copying source-specific language.
- Keep the package light: reject any borrowed pattern that increases context cost faster than it increases reliability.

## Non-Goals

- Do not copy source prose or branding into the new skill.
- Do not import gates that cost more context than they save.
- Do not use benchmark scanning to justify scope creep.
- Do not let local historical habits outrank stronger public benchmarks.
