C58 — WebGPU availability recovery and advanced terrain

- WebGPU initialization now runs automatically unless `?webgpu=0` explicitly disables it. The Three.js/WebGL renderer remains visible until WebGPU has actually rendered valid, visible terrain.
- Adapter selection retries high-performance, default, low-power, and fallback adapters. Initialization checks the configured swapchain and reports API, adapter, shader, or pipeline errors.
- If `navigator.gpu` is absent, or the game is not in a secure context, the status text explains that limitation. If the parent modd.io iframe restricts WebGPU, the embedded game cannot bypass that policy from its own TypeScript.
- Terrain now has ridged mountain chains, gradual foothills, broken high crests, dry dunes/mesas, more variable ocean shelves, and wider lowland river valleys. Noise uses absolute world coordinates and stays deterministic across chunks.
- Terrain cache namespace changed from C57 to C58 so the updated generator is not hidden by old cached chunks.
- Official Voxolith renderer is still not vendored; this is the local WebGPU compatibility host plus Voxolith-style atmosphere adapter. Browser rendering, the modd.io Security Check and multiplayer still need in-editor verification.
