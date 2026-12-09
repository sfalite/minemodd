Moddcraft C66 — rendering, blocks, world content and wood variants

This package adds a separate Three.js WebGPURenderer path for eligible high-resource devices. It initializes asynchronously on its own canvas, tries compileAsync where available, and keeps WebGL as the fallback. The existing Voxolith-compatible WebGPU host remains preferred on eligible devices and is still a compatibility renderer with Voxolith-inspired atmosphere/features rather than the complete upstream Voxolith engine.

Rendering and performance changes:
- GPU frame submissions are serialized in the Voxolith-compatible host to avoid unbounded queue backlog; adaptive internal render scale responds to recent queue-completion time without displaying a resolution number.
- The Voxolith-compatible player yaw matches the camera's YXZ convention; death poses are eased over a short period. Distant entities are culled.
- Alpha-test is enabled on the Three.js chunk atlas material so crossed flower/grass sprites do not render opaque squares. Atlas shader alpha discard is also retained in WebGPU.
- Bamboo, torch, grate, pointed dripstone, mushrooms, amethyst, and flowers use dedicated non-cube or thin geometry in the supported renderer paths.

Content changes:
- Added white daisy (163), purple wildflower (164), glowcap (165), mossy bricks (166), cracked stone bricks (167).
- New plants have transparent cutout textures; ruins may include mossy/cracked bricks. Cracked bricks craft from four stone-brick blocks; mossy bricks craft on the 3x3 table using stone bricks at the four corners and moss in the center.
- Plank conversion preserves wood type for oak, birch, pine, mangrove, acacia, cherry, bamboo and redwood, including plank-based stick/table/pickaxe recipes.

Verification boundaries:
- This ZIP was checked for source syntax, selected strict TypeScript modules, JSON validity and archive integrity.
- There is no bundled node_modules and a complete build against the modd.io SDK was not run here.
- Actual WebGPU backend selection, shader compilation, visuals, death animation and multiplayer behavior have not been tested in a live modd.io browser. Hardware/browser permissions can still prevent WebGPU, in which case the game should remain on its fallback path.
