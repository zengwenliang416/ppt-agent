# Page Object Decisions

Use approved structured content first, the locked composition second, and the final
image as appearance reference. OCR is not needed to recover already approved text.

1. Map each copy field, citation, table and data-backed chart to a native object.
2. Map approved region geometry into source pixel coordinates. Do not infer a new
   page layout or reduce font sizes to hide overflow.
3. Reuse approved independent images for photographs, illustrations and textures.
   Preserve their hashes, bounding boxes, role, crop and permissions.
4. If an independent image is absent, return a blocking issue to Flow 05/06.
   No clean-background or asset-sheet generation occurs inside this Skill.
5. Build and validate from manifest.json; custom one-off PPTX code is not authority.
6. Compare the preview against the selected final slide. Missing exact content,
   source geometry, provenance, fonts or editability blocks page recording.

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
