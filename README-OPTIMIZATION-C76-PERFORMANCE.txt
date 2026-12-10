MODDCRAFT V0.1 ALPHA.76 — PERFORMANCE PASS

This update targets the Ryzen 5 3400G / Radeon Vega 11 / 8 GB RAM class of PC, without changing block/character textures or the texture atlas source.

What changed:
- WebGPU no longer rebuilds/uploads entity and held-item geometry while a previous GPU frame is still rendering. It uses the newest state on the next available submission instead.
- WebGPU entity snapshots are limited to 30 per second, while the camera/projection is still updated every display frame.
- When WebGPU is rendering the full scene, the hidden Three.js path no longer duplicates player, animal, drop, falling-sand, rain-splash and hit/death-particle simulation.
- Rain positions are precomputed once per world seed. The WebGPU path avoids running a second invisible Three.js rain field; on the WebGL fallback, terrain collision sampling is spread across three frames.
- Chunk maintenance is throttled to at most once per 80 ms when the world/player chunk stays the same; chunk changes are immediate. Block-target raycasts run at up to 30 Hz and reuse the current visible chunk list.
- Existing SSAO/post-processing settings are preserved to avoid reducing the visual look.
- Fixed a double resolution reduction: WebGPU receives the actual display pixel ratio instead of the already-reduced Three.js pixel ratio. Internal scale starts at 0.82 and adapts more gradually based on completed GPU work. Textures remain detailed after the atlas upload; resolution scaling no longer switches them to a flat palette.

Texture preservation verification:
- client/textures.ts was not modified.
- No files in assets/ were modified.

Validation notes:
- TypeScript source syntax and JSON/package files should be checked before packaging.
- Full-project TypeScript checking depends on dependencies from the package manager and existing modd.io SDK packages.
- No live modd.io session or physical Vega 11 hardware is attached to this workspace, so this is not a measured FPS claim. Import the ZIP and compare the same scene; the adaptive scale will lower resolution if real GPU completion time remains too high.
