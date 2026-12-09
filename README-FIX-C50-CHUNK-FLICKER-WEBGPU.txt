Moddcraft Alpha 0.1.50 (C50) — chunk flicker and experimental WebGPU integration

- Keep previously rendered chunk meshes alive until the replacement solid/water mesh has been built and validated against the current seed, revision and edit signature. Swap both meshes together.
- Register an optional native WebGPU terrain host; F8 toggles it, and ?webgpu=1 starts it for testing.
- Send camera matrix (WebGPU 0..1 depth), frustum planes, viewport, daylight and sky to the host; periodic snapshots include nearby chunk data, palette, players, mobs, drops and transient effects.
- While WebGPU is actually rendering, its canvas supplies sky/terrain behind a transparent Three.js layer. Three.js continues drawing players, mobs, items, animated water, weather, effects and UI. The Three.js terrain meshes use colorWrite=false as a depth-only pass so players and mobs don't render through walls, and remain available for block targeting.
- WebGPU adapter/context/build/render errors leave the normal Three.js/WebGL renderer active.

Important limitation: the upstream @voxolith/renderer and @voxolith/engine sources are not bundled as published npm dependencies here; they currently require a linked Bun/Vite workspace. The included WebGPU host is a small experimental terrain compatibility renderer that consumes the same bridge protocol, not the official upstream Voxolith raymarcher.

How to test: import the full ZIP, recompile in modd.io, and test with F8 on a browser that supports WebGPU over HTTPS. F8 again turns the experimental path off. If the host fails, the game should remain playable with Three.js/WebGL.
