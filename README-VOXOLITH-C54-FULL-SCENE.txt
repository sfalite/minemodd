Moddcraft Alpha 0.1.54 (C54) — WebGPU full-scene compatibility host

This version expands the optional native WebGPU renderer to draw textured voxel terrain, sky, fixed-position clouds, sun/moon, player proxies, animal proxies, held items, item drops, falling sand, rain, critical-hit particles, block-break particles, and death particles. The same depth buffer is used for voxel terrain and dynamic geometry. Water detection follows the worldgen IDs 32/72/73/74; lower flow blocks render at 75%, 50%, or 25% block height rather than borrowing the reserved atlas tile IDs 33–35.

Changed GPU chunks are rebuilt into replacement buffers before the previous buffer is destroyed, reducing gaps and flicker during revisions. The canvas is promoted above the WebGL renderer only after the atlas, camera frame, entity stream, and a non-empty terrain mesh have all been submitted recently.

Controls: press F8 to enable or disable the experimental WebGPU mode, or open with ?webgpu=1. Three.js/WebGL remains the fallback.

Scope limitation: this is Moddcraft's local WebGPU compatibility renderer speaking the Voxolith bridge protocol. The official upstream @voxolith/renderer and @voxolith/engine source packages are not included; they currently require their own Bun/Vite workspace and have not been built or validated inside the Modd.io SDK project. This package therefore does not claim full migration to the official Voxolith engine.

Validation in this environment covers TypeScript syntax, isolated types of the bridge/host, JSON validity, and ZIP integrity. The official Modd.io build, Security Check, and visual multiplayer test must still be run in the Modd.io editor.
