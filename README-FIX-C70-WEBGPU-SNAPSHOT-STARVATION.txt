Moddcraft C70 — WebGPU snapshot starvation fix

Root cause addressed:
The WebGPU scene only receives voxel snapshots after terrain data reaches the renderer cache. In restricted modd.io/editor environments, IndexedDB reads or module-worker Comlink requests can remain pending without an error, leaving the only prefetch slot occupied indefinitely. The game then remains in “Waiting for world chunk snapshots”.

Changes:
- IndexedDB reads used by snapshot warmup have a 420 ms deadline; if that cache backend stalls, further snapshot warmup skips it for the rest of the session instead of paying the timeout for every chunk.
- Terrain worker RPCs have a 1.4 s deadline; an unresponsive worker is terminated and the same deterministic generator is used as fallback.
- The bounded prefetch queue prioritizes the player chunk and near neighbours before distant cache work.
- Host status includes snapshot reception count, payload size/count, age and rejected-array details.
- Three.js/WebGL remains visible while WebGPU is waiting for usable terrain.

Limits:
A browser GPU/modd.io in-game integration test was not available in the build environment. These changes address the indefinite waiting paths by inspection and static validation, but the final WebGPU device/iframe policy and live frame presentation still need in-game confirmation.
