Moddcraft C74: WebGPU warm-up cost now triggers a single adaptive internal-resolution reduction rather than a startup rejection. Worldgen has calmer plains, gentler small-scale relief, softer ridges/ravines, and a fresh C74 terrain cache. Moddcraft Alpha 0.1.56 (C56)

- Corrected WebGPU atlas rows to match the shared 8×21 texture atlas.
- Uses conservative camera/frustum culling for steep pitch angles, preserving sky frames after terrain has been validated.
- Expanded world content with redwood forest, wolf/deer mobs, tuff, dripstone, sculk, glow lichen, amethyst clusters, beetroot and related item metadata/textures.
- Three.js/WebGL remains the safe fallback. The upstream Voxolith renderer package is not bundled; the local WebGPU compatibility host follows its snapshot bridge.
- Local checks performed: TypeScript syntax for implementation files, isolated types for worldgen/mesh/textures/bridge/host, deterministic chunk generation across positive/negative coordinates, JSON validation and ZIP integrity.
- Not verified here: official Modd.io build, Security Check, or published multiplayer runtime.
