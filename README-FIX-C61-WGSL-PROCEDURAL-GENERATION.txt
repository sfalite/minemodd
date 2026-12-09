Moddcraft C61 — WGSL shader validation and procedural world generation

WEBGPU SHADER ERROR
The voxel fragment shader previously called textureSample inside a branch controlled by uv.x, which differs between fragments. WGSL implicit-derivative texture sampling requires uniform control flow, so a browser may reject the entire voxel scene pipeline with an error like “textureSample must only be called from uniform control flow”. The shader now calls textureSampleLevel on a safely clamped UV unconditionally, with an explicit mip level of 0.0, then selects atlas, cloud or entity tint after sampling. This addresses the reported validation error without making WebGPU mandatory. Actual GPU/browser validation is still required in the modd.io game.

PROCEDURAL GENERATION
- FastNoiseLite OpenSimplex2 for immutable seed/scale/salt-based terrain fields.
- Voronoi-like tectonic plate boundaries with convergence uplift and divergence rifts.
- Shared climate samples for temperature, moisture, windward wetness, aridity and precipitation.
- Stream-power erosion approximation that incises wet sloped terrain and deposits sediment on gentler banks.
- Surface classification using adjacent column heights, for shorelines, submersion, alluvial ground and rocky cliffs.
- Deterministic voxel props adapted from Voxolith generator concepts: boulders, shrubs, clustered grass, compact ruins and biome-weighted fauna.
- ProceduralTerrains' heightfield/slope concepts are adapted into voxel materials; its standalone surface renderer is not added.
- Chunk cache namespace is C61.

All generator decisions use absolute world coordinates and deterministic seeds. The standalone demos/renderers are not packed as parallel engines; this prevents them from conflicting with Moddcraft's authoritative voxel chunk simulation.
