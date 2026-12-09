# Moddcraft Alpha 0.1.57 (C57)

## C57 — black-screen handoff guard, Voxolith-style atmosphere, WebGPU post-processing and water/world generation

- Fixed a renderer handoff race: WebGL's terrain and opaque sky are disabled only when a new WebGPU frame validates and finishes on the GPU queue. WGSL compilation/pipeline failures, validation errors, stale queue callbacks, or missing visible chunks keep/restore the opaque Three.js fallback.
- The WebGPU compatibility host now renders into an offscreen scene texture, draws a full-screen atmospheric background from the inverse camera matrix, then composites the scene through a restrained highlight-bloom, contrast and vignette pass.
- Ported the Voxolith `timeOfDay` / `classicSky` atmosphere vocabulary to the compatibility host: proper day-to-night gradient, directional sun and moon, stars, drifting clouds, and weather-dependent cloud/haze parameters.
- Improved deterministic terrain shaping with low-frequency domain warping, retaining absolute world coordinates for chunk seams, biome masks, shorelines, lakes and rivers. The generated-chunk IndexedDB namespace is bumped so old pre-C57 terrain is not reused.
- Improved bounded water flow: faster but capped deterministic pulses, full-height falling columns, horizontal level falloff, duplicate-frontier handling and a hard 128-cell limit to prevent runaway flooding in multiplayer simulation.
- Fixed WebGPU attachment recreation after device loss; retrying at the same canvas size no longer reuses a cleared resize cache.

## What is and is not integrated

This package still contains Moddcraft's **WebGPU compatibility host** and its Voxolith-style bridge, not the upstream `@voxolith/renderer` raymarcher. The original Voxolith renderer/engine workspace requires a Bun/Vite workspace and raw WESL shader bundling that the current modd.io project package does not provide. The atmosphere behavior has been ported into the host's WGSL passes; that must not be mistaken for the complete official renderer being vendored. Three.js/WebGL remains the fail-safe startup/recovery renderer.

## Validation limits

- Deterministic world-height checks and generated terrain surface checks passed locally for representative coordinates and two adjacent chunks.
- The modified TypeScript files were syntax-checked, but a full project typecheck could not complete in the extracted archive because runtime dependencies (including Three.js and the modd.io SDK packages) were not installed there.
- The official modd.io SDK build, Security Check, WebGPU browser rendering, and live multiplayer test were not run in this environment. Import this ZIP into the modd.io editor and verify Security Check before publishing. If WebGPU still misbehaves, `?webgpu=0` forces the Three.js/WebGL fallback.

## Previous version

C56 added the expanded 8×21 atlas mapping, WebGPU camera-frustum stability, and biome-aware wolf/deer plus additional blocks and items.
