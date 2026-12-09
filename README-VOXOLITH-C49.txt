Moddcraft C49 — Voxolith bridge v2

This revision expands the optional bridge to a separately bundled Voxolith runtime. The v2 snapshot contains:
- world seed, focus position, normalized day phase, chunk size and build height;
- nearby chunk voxel arrays with layout, server revision and exact edit-signature metadata;
- an RGBA palette indexed by Moddcraft block IDs;
- deterministic weather/daylight state;
- player, animal and dropped-item snapshots for external instancing.

The host contract supports initialize(), consumeSnapshot(), setVisible(), getStatus() and dispose(). A host can be registered on window.ModdcraftVoxolith before startup or become available later; the bridge rechecks host availability periodically. The game continues to use Three.js/WebGL by default and does not make a WebGPU host mandatory.

Important limitation: the upstream Voxolith renderer/engine source is not bundled into this ZIP. Its official repositories describe it as WebGPU-only, and their current installation flow uses a Bun/Vite workspace rather than published npm packages. This is a stronger data integration seam, not a claim that Voxolith itself is rendering the published game. See https://voxolith.github.io/docs/getting-started/ and https://github.com/voxolith/renderer.
