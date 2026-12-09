Moddcraft C65 — WGSL / water / terrain / bamboo corrections

- `client/voxolith-webgpu-host.ts`: `valueNoise2` and `hashNoise2` are now declared in the voxel scene shader module, not only in the separate sky shader. This addresses the reported unresolved call target during shader compilation.
- The mining overlay samples the shared alpha-masked pixel-art crack texture without a procedural square/checker gate. Only fracture pixels are drawn over the voxel face.
- Water scheduling now treats a source above the opened voxel as the only vertical/gravity source. Water below a newly opened voxel cannot schedule upward flow. Side-neighbor flow remains available.
- Falling sand remembers a displaced water voxel when sand was placed directly into water, restores the water while the sand is represented by a falling visual, and retains this metadata as it advances.
- Generated bamboo is excluded from wet columns and steep slopes. Bamboo uses narrow segmented geometry in WebGPU, the worker mesher and the Three.js fallback; simulation treats it as a non-solid plant rather than a full collision cube.
- Terrain high-frequency detail and ravine depth are reduced. Ocean, lake and river floors have wider deterministic variation, still below the waterline. The terrain cache namespace is reset for C65.

Validation notes: This environment can run static TypeScript checks and deterministic pure-generation tests, but does not provide an operational browser GPU backend for a real WebGPU shader compile or modd.io session. The WGSL function-resolution issue is directly addressed in source; runtime WebGPU should still be checked in the browser/editor.
