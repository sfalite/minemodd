Moddcraft V0.1 ALPHA.86 — Performance Freeze Fix

Fixes targeting the user's v83 modd.io report (0.99 freezes/min, 593 ms worst frame):

1. The invisible profiler's own perpetual requestAnimationFrame loop has been removed; FPS now updates inside the existing onFrame callback. The detached profiler previously also polled network telemetry, heap memory, focus and long-task data twice a second.
2. The active renderer's canvas display/opacity is now changed only when the selected canvas actually changes. The old path assigned styles every rendered frame and briefly assigned two different opacity values in the Voxolith path.
3. Terrain generation shares one deterministic generator. Simulation drains it synchronously; browser fallback workers can yield every few milliseconds while processing the same steps. This prevents a single worker failure from forcing a complete terrain chunk through one main-thread task.
4. The renderer does not synchronously regenerate the Voxolith camera chunk when its snapshot is absent/invalid; it queues the chunk and retries after prefetch. Three.js mesh fallback similarly waits for center and neighbour chunks before meshing.
5. Voxolith dynamic vertex-array construction and buffer writes are limited to 30 Hz. Camera frames remain updated per game frame.

Validation is static and ZIP-level only. No actual modd.io browser session or Vega 11 GPU benchmark was run. Re-check the same performance alert after publishing to measure the real effect. Textures/assets were not modified.
