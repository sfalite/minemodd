Moddcraft C71 fix notes

- Snapshot producer now always supplies the current player chunk through `getChunkData` when the chunk was absent from all caches. The generated result is memoized and independent of worker completion.
- Bridge resolution prefers the locally registered protocol-v2 host to avoid an unrelated stale `window.ModdcraftVoxolith` object shadowing it.
- Water side faces carry material flag 2.25; the shader discards them when the camera is inside a water voxel, without requiring chunk rebuilds on every water entry/exit.
- Original texture atlas files remain intact. Quality tier zero or very low measured GPU scale samples a small 8×21 tile palette instead of detailed pixels and lowers internal render resolution.
- `?webgpu=1` is an explicit startup override for testing; automatic enable remains conservative, and `?webgpu=0` forces WebGL.

Real GPU/modd.io runtime testing remains outstanding.
