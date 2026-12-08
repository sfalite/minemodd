Moddcraft Alpha 0.1.27 — Weather, Water, Breaking & Survival

Changes
- Added a deterministic oxygen-bubble HUD based on the server's air state.
- Added an animated tiled pixel-water texture; the world-space water surface remains aligned to the top of water voxels.
- Added a local cracking overlay on the actively mined block.
- Added deterministic rain and storm visuals derived only from worldSeed and authoritative world time; cloud shapes are larger and clouds darken at night / during weather. A short deterministic lightning flash changes sky and light levels.
- Increased player punch knockback and animal knockback; hit animals run faster away from the attacker.
- Added deterministic offshore islands to the procedural ocean field.
- Removed the lower-left developer profiler from the visible page.
- Preserved sun/moon cycle, shadow mapping, chunk-based mesh cache, sparse block edits, and SDK config from C23.

Validation
The package should be syntax checked and JSON validated after generation. Official modd.io dependencies are not installed in this environment, so a real SDK build and live multiplayer/weather check remain necessary.
