Moddcraft C68 — WebGPU world chunk snapshot fix

Root cause
The chunk mesh worker returns immutable `baseTerrain` arrays. The install path cached only those arrays in `baseChunkData`, while the Voxolith snapshot producer enumerated only `chunkData`. On worker-backed browsers this left the snapshot `chunks` array empty, so the WebGPU host waited forever for world chunk snapshots.

Fixes
- Worker mesh installs now create/update the effective per-chunk cache using current edits and revisions.
- Snapshot generation merges effective, immutable-base and prefetch caches; it validates array sizes and does not synchronously generate missing terrain.
- The WebGPU receiver accepts valid partial snapshots, merges current chunks, retains a bounded camera-neighbourhood halo during warmup, and only prunes chunks far outside it.
- Changing world seed still clears old chunk data and GPU vertex buffers.

Validation
Static TypeScript/syntax checks and ZIP integrity are run for this package. Actual WebGPU frame validation and modd.io Security Check require a real browser/game session and cannot be confirmed in this build container.
