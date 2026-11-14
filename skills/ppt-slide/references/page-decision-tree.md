# Page Object Decisions

Use approved structured content for exact semantics and the full model image for
appearance. The fixed-font reference is only a layout seed. OCR is not needed to recover already approved text.

1. Map each copy field, citation, table and data-backed chart to a native object.
2. Inspect model typography and geometry, then record them in a hash-bound object
   plan. Do not silently inherit the fixed reference font or shrink to hide overflow.
3. Reuse approved photographs and explicitly sourced text-free/separated images
   for illustrations and textures. Record actual hashes, geometry and provenance.
4. If an independent image is absent, prepare it through the authorized local or
   Provider path and record evidence. This Skill does not issue Provider requests.
5. Build and validate from manifest.json; custom one-off PPTX code is not authority.
6. Compare the preview against the selected final slide. Missing exact content,
   model-reference geometry, provenance, fonts or editability blocks page recording.

A full-slide source raster plus text overlays is forbidden. Native tables, charts
or equations must not silently become screenshots. The upstream formula rasterizer
is retained as source code but is not a native editable-equation implementation.

An expected bitmap photograph is a capability boundary. A missing required object
is an issue. Optional improvements may be suggestions; accepted-with-warning
cannot satisfy a blocking requirement.

Current text/citation scope includes actual native PPTX construction, LibreOffice
page/deck rendering and explicit page/deck approval/lock with synthetic inputs.
Unsupported data/assets still block. Real business-Run/human acceptance, browser
visual QA and Microsoft PowerPoint playback remain missing evidence.
