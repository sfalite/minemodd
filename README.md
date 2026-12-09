# Moddcraft Alpha 0.1.54 (C54)

## C54: full-scene WebGPU compatibility host

The optional experimental WebGPU canvas now draws textured block chunks, a sky clear, fixed world-space clouds, sun/moon, voxel-style player and mob models, held items, drops, falling sand, hit/death particles, and rain. Three.js remains the default renderer and fallback until the WebGPU path passes visual and multiplayer tests on the actual Modd.io build.

Chunk revisions are built into replacement buffers before old buffers are destroyed. The WebGPU canvas remains hidden unless the texture atlas, current frame, entity stream, and at least one non-empty terrain mesh are ready. Water IDs use the worldgen IDs (32, 72, 73, 74), with 75%, 50%, and 25% surface heights for flow blocks. That avoids mistaking the reserved atlas cells 33–35 for fluid blocks.

**Important:** this bundle contains Moddcraft's own WebGPU compatibility renderer following the Voxolith bridge protocol. The full upstream `@voxolith/renderer` / `@voxolith/engine` sources are not vendored here. Those repositories currently require a Bun/Vite workspace and are not installable as normal published npm packages in this build. Therefore C54 is a fuller WebGPU integration, not a claim that the official Voxolith renderer has been completely migrated.

## C53 and earlier

## C53: WebGPU textured-terrain fallback

The experimental WebGPU/Voxolith compatibility host now runs in hybrid mode: Three.js remains responsible for visible textured terrain unless a complete upstream host explicitly declares itself the primary renderer. This prevents a WebGPU pass from turning off block color writes and producing a black map.

## C52: WebGPU black-screen guard

The experimental WebGPU/Voxolith-compatible host only becomes the visible terrain renderer after the pixel-art atlas uploads and it draws non-empty terrain chunks intersecting the current camera frustum. If the snapshot is empty, matrices are invalid, the atlas upload fails, or the current camera does not project any non-empty chunk into view, the game leaves the regular Three.js/WebGL terrain enabled rather than making the scene transparent and black. The host status reports visible chunk and vertex counts.

The native WebGPU host remains an experimental compatibility renderer using the Moddcraft snapshot protocol; it is not the complete upstream Voxolith renderer. WebGL remains the default and safe fallback.

## C52 implementation details

- The optional WebGPU terrain host samples the exact generated 8×16 pixel-art atlas used by Three.js, including per-face variations for grass and logs. Flowing-water IDs map to dedicated tile 116, with animated-looking pixel ripples, instead of reserved grass/log tiles.
- Clouds occupy fixed world coordinates rather than translating with the player. Their positions come from deterministic world-space cloud cells.
- In WebGPU mode, cloud puffs render in the same depth pass as voxel terrain, so roofs and mountains occlude them. In WebGL mode, terrain writes depth before the cloud layer, which is also depth-tested.
- Three.js/WebGL remains the default renderer and automatic fallback. Press **F8** or use `?webgpu=1` to try the optional WebGPU path.

The bundled WebGPU host is a compatibility renderer speaking the Moddcraft↔Voxolith bridge protocol; the full upstream Voxolith renderer is not vendored into this package.

## Validation

TypeScript syntax, the isolated bridge/host type check, JSON manifests, and ZIP integrity were checked locally. The official modd.io SDK build, Security Check, visual browser testing, and live multiplayer testing were not run in this environment. Import and verify those in the modd.io editor before publishing.
