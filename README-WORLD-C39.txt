Moddcraft Alpha 0.1.39 — spawn, falling sand, water flow, biomes and items

Changes in C39:
- Respawn now uses the exact same central safe-spawn search used when a player joins. It chooses a clear, supported spot and avoids living players, instead of reusing coordinates from the death site.
- Sand/red-sand are queued recursively upward when support is removed, and each piece follows a deterministic slow fall until it lands on a solid block. Sand placed without support is scheduled too.
- Flowing water advances in paced pulses. Every newly occupied flow cell increases its level stage, allowing the visual surface to reduce from full to 75%, 50%, and 25% during horizontal and vertical flow.
- Thirteen blocks/items were added: limestone, marble, glowstone, amber ore/amber, glow berries, blue orchid, pine cone, brown/red mushrooms, fern, copper ingot, sulfur crystal.
- Terrain generation includes mushroom fields, alpine, tropical forest, salt flats, and related deposits/vegetation. The generator is seed- and world-coordinate-based so chunks remain deterministic across boundaries.

Validation:
- TypeScript parser: all 16 TypeScript files parsed without syntax errors.
- Standalone worldgen typecheck: passed.
- JSON files: all five parsed successfully.
- Determinism test: 15 chunks across three seeds, including negative and distant coordinates, were identical across repeated generation.
- Biome sampling: all 17 biome variants were found in the tested region.
- Water fill mapping: 100%, 75%, 50%, 25%.

The official modd.io SDK build, server-side integration tests, and Security Check were not run in this environment because project dependencies were unavailable. Test the full project in the modd.io editor before publishing.
