Moddcraft C67 — opaque plant models and WebGPU visible terrain readiness

Plant rendering
- World flowers (IDs 19, 20, 81, 163, 164) now use a stem, opaque leaf geometry, opaque petals, and a small center model. Glowcap (165) has an opaque stem/cap model.
- Grass tufts (IDs 29, 30, 85) use three tapered blades sampled from a fully opaque atlas tile. The existing transparent sprite textures remain available for inventory and dropped item icons; world geometry no longer depends on alpha pixels in a square tile.
- The same plant models are used by the direct Three.js builder, the worker mesh builder and the WebGPU host.
- Chunk neighbor-face culling excludes IDs that already received custom geometry, preventing a second full alpha-textured cube from being emitted for the same flower, lichen, dripstone, grate or crystal.
- Redwood leaf blocks use an opaque foliage atlas tile in world geometry. Glow lichen and torch geometry also use opaque world tiles, while their inventory/drop icons keep the transparent sprite assets.

WebGPU startup and performance
- Removed the redundant projected-AABB visibility test from the WebGPU frame loop; it duplicated the world-space frustum test and could reject useful chunks on borderline camera angles.
- Replaced temporary per-chunk AABB objects with an allocation-free bounds/frustum test.
- Added a camera-local safety ring and an emergency path that queues the closest current chunks when culling returns an empty view. It preserves Three.js/WebGL while required chunks are rebuilt and reports a more specific status when there is no chunk snapshot, rather than repeatedly reporting the generic “No complete camera-visible WebGPU terrain yet” message.
- Texture atlases retain their original 8x21 layout, 64px tiles, nearest filtering and disabled mipmaps. Adaptive performance changes render target scale, not texture assets or atlas resolution.

Validation notes
- Static/syntax and strict TypeScript checks are required after packaging. A real in-browser GPU validation is not possible in this environment; the Security Check and a live modd.io session still need separate testing.
