# Moddcraft Alpha 0.1.58 (C58)

## C58 — WebGPU adapter recovery, clearer capability diagnostics and advanced terrain

- WebGPU is attempted automatically unless the URL includes `?webgpu=0`; the status panel now reports why it failed instead of silently leaving the optional renderer dormant.
- Initialization retries high-performance, default, low-power, then fallback adapters before declaring failure. It checks the first swapchain texture and reports adapter/pipeline failures while leaving Three.js/WebGL visible.
- Missing `navigator.gpu`, an insecure context, or a blocked embedded frame now get specific diagnostics. A game script cannot override a browser or parent-iframe policy that hides WebGPU; WebGL remains the safe fallback.
- Terrain generation now uses continuous multi-scale ridged mountain spines, softer foothills, more broken peaks, wind-shaped arid landforms, variable ocean shelves and wider alluvial valleys around rivers. All fields remain deterministic and world-coordinate-based across chunk boundaries.
- The IndexedDB terrain cache namespace is bumped to C58 so older generated terrain does not mask the updated generator.

## What is and is not integrated

This package still contains Moddcraft's **WebGPU compatibility host** and its Voxolith-style bridge, not the upstream `@voxolith/renderer` raymarcher. The original Voxolith renderer/engine workspace requires a Bun/Vite workspace and raw WESL shader bundling that the current modd.io project package does not provide. The atmosphere behavior has been ported into the host's WGSL passes; that must not be mistaken for the complete official renderer being vendored. Three.js/WebGL remains the fail-safe startup/recovery renderer.

## Validation limits

- Deterministic world-height checks and generated terrain surface checks passed locally for representative coordinates and two adjacent chunks.
- The WebGPU browser runtime, official modd.io SDK build, Security Check and multiplayer rendering were not available in this local environment. Import this ZIP into the modd.io editor and run the Security Check before publishing; this ZIP has not been verified in a live game. Use `?webgpu=0` to force the Three.js/WebGL fallback.

## Previous version

C57 added the safer WebGPU black-screen handoff, atmosphere/post-processing and bounded water simulation.
