Moddcraft V0.1 ALPHA.83 — Manual texture toggle

- Added Settings > Textures. Enabled keeps detailed pixel-art textures; disabled uses representative flat colors for blocks/items and a plain water material.
- The Voxolith-compatible WebGPU shader uses its flat per-tile palette when textures are disabled, but keeps original atlas alpha masks for plants and item silhouettes.
- Three.js fallback uses a generated flat-color atlas and flat versions of item icons; water becomes a plain blue surface.
- All flat canvases are generated at runtime. No source texture image, asset file, or original atlas is modified.

Validation: TypeScript syntax/transpilation, JSON parse and ZIP integrity checks. The game was not launched inside modd.io, so a live visual check remains outstanding.
