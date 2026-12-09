# Moddcraft Alpha 0.1.51 (C51)

## C51: textured WebGPU terrain and fixed-world clouds

- The optional WebGPU terrain host samples the exact generated 8×16 pixel-art atlas used by Three.js, including per-face variations for grass and logs. Flowing-water IDs map to dedicated tile 116, with animated-looking pixel ripples, instead of reserved grass/log tiles.
- Clouds occupy fixed world coordinates rather than translating with the player. Their positions come from deterministic world-space cloud cells.
- In WebGPU mode, cloud puffs render in the same depth pass as voxel terrain, so roofs and mountains occlude them. In WebGL mode, terrain writes depth before the cloud layer, which is also depth-tested.
- Three.js/WebGL remains the default renderer and automatic fallback. Press **F8** or use `?webgpu=1` to try the optional WebGPU path.

The bundled WebGPU host is a compatibility renderer speaking the Moddcraft↔Voxolith bridge protocol; the full upstream Voxolith renderer is not vendored into this package.

## Validation

TypeScript syntax, the isolated bridge/host type check, JSON manifests, and ZIP integrity were checked locally. The official modd.io SDK build, Security Check, visual browser testing, and live multiplayer testing were not run in this environment. Import and verify those in the modd.io editor before publishing.
