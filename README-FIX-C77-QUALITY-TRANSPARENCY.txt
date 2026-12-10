MODDCRAFT V0.1 ALPHA.77 — CONSERVATIVE AUTO-QUALITY + SOLID VOXEL FACES

Quality behavior
- Voxolith/WebGPU begins at 100% of the current display pixel ratio instead of 82%.
- Adapter string matching no longer lowers the starting resolution for integrated GPUs.
- Automatic internal-resolution changes require GPU queue completions above 60 ms for at least 10 samples. Each change is limited to 4%, with an 8-second cooldown and a 60% lower bound.
- Recovery is deliberately gradual and requires 90 completed samples below 24 ms.
- The renderer's quality-tier controller only reacts to less than 28 FPS sustained for 8 seconds, and it waits 12 seconds between downgrades. 40–55 FPS fluctuation will not by itself trigger a graphics downgrade.

Voxolith-compatible WebGPU transparency fix
- Full voxel cube faces now carry an explicit opaque-face marker.
- Alpha cutouts remain active for sprite-like geometry and held items, but not for full cube faces.
- Pixels in a transparent atlas texel on a full cube face are composited against an opaque representative sampled from the same tile.
- The 8x21 fallback palette is derived at runtime with an opaque per-tile base; source textures and assets remain untouched.

Validation caveat
- Syntax/type/JSON and ZIP validation can be performed locally, but the modd.io runtime and a physical Vega 11 are not available here. Visual transparency and FPS must be confirmed after importing the archive.
