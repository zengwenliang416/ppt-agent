# Workflow Contract

## Deck Run

| Flow | Owner | Required output / gate |
| --- | --- | --- |
| 01 | ppt | request, inventory, route, workflow state |
| 02 | ppt-research + lead approval | research-lock and requirements-lock |
| 03 | ppt-content | material-freeze; selected assets and data |
| 04 | ppt-content + lead approval | narrative-lock and page-spec-lock; fishbone review |
| 05 | ppt-imagegen + lead approval | low-cost layout calibration and layout-lock |
| 06 | ppt-imagegen + lead approval | highest-quality calibration and final-image-lock |
| 07 | ppt-slide + lead approval | object-level editable-ppt-lock |
| 08 | delivery runtime + lead acceptance | byte-identical PPTX package and delivery-lock |

Style exploration uses low-quality distinct candidates after Flow 02 locks when
the style is unspecified. Semantic material work may overlap style exploration;
visual selection joins the approved style before material freeze.

Every durable approval belongs to the lead after an explicit user decision.
Role output, messages, browser storage, PNG existence and automatic checks never
create approval. A changed upstream hash invalidates only dependent outputs.

Flow 05 and Flow 06 use `full-page-text-v1`: an explicit-font content/layout
reference and complete semantic prompt are sent to the model, which generates
the full page including text. Local normalization does not overlay text or
structured objects. Exact content remains authoritative and model mistakes need
version-bound repair/review. Flow 07 uses the approved page as visual reference
for object reconstruction, not as a text-bearing background beneath editable text.
Old visual-layer requests, compositions and approvals are not silently reused or
automatically migrated; see the image role's full-page-generation.md contract.

## Plugin Release

Flow 09 and Flow 10 govern release, installation, observation and archive.
They do not run for every user's deck. Remote publication belongs exclusively
to 80-server CI under the approved versioned release request and two release
approvals. Post-release incident approval cannot bypass those gates.

## Current Entry Runtime

The intake script saves version-1 documents and hashes them in workflow state.
Validation detects changed or missing intake artifacts. The checkpoint command
additionally checks research-plan approval, evidence, dual locks and material
freeze artifacts. It does not
render slides, call Providers or write a release.
Review/revision/resume/delivery persist a separate request and require explicit
target-run validation. Resume routes through supported checkpoints; later locks
without implemented validators remain blocked. No old Run is changed by intake.

Flow 08 uses the plugin-local stable deliver-deck entrypoint, not SVG delivery.
See [Delivery](delivery.md) for the canonical CLI, local package, explicit
acceptance and recoverable publication contract. Technical readiness alone is
not completion. A two-rename replacement retains the previous package and a
journal; a process interruption can temporarily leave output absent until
explicit recovery. This is not an operating-system atomic directory exchange.
