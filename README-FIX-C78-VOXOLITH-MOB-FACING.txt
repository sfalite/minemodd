MODDCRAFT V0.1 ALPHA.78 — VOXOLITH MOB FACING FIX

The Voxolith-compatible WebGPU renderer previously used `-(animal.yaw || 0)`. That inverted the heading even though sim.ts defines animal yaw for models facing local -Z. The model's face details and body therefore pointed away from the authoritative movement direction in some headings.

The renderer now computes yaw as atan2(-dirX, -dirZ) from the replicated movement vector, which matches the world-space direction after the renderer's local -Z rotation transform. If a direction vector is unavailable/zero, it uses the stored yaw unchanged. This applies consistently to the body, head, muzzle, eyes, ears, horns, tail and leg placement.

No source texture or asset was modified. The Three.js animal renderer, simulation movement and collision behavior were not changed. Static syntax and directional-mapping checks were run; in-game visuals still need confirmation in modd.io on the user's GPU/browser.
