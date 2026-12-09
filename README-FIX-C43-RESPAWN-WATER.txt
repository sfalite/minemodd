Moddcraft Alpha 0.1.43 (C43) — Respawn position and water shoreline alignment

- Respawn now passes the death position to the safe-spawn selector and prefers an available central-platform location at least 2.5 blocks away from the corpse. If many slots are occupied, it picks the farthest clear platform location as a deterministic fallback.
- Fixed the underlying respawn bug: ECS position and velocity arrays now update immediately after the server moves a player, so the next movement step cannot overwrite the new spawn coordinates with stale death coordinates.
- Terrain height uses a pure, deterministic shoreline adjustment. Dry columns next to water rise to the waterline shelf, preventing water surfaces from appearing above adjacent block tops.
- Updated shoreline classification so a column whose block top exactly meets the water surface is treated as a bank, not as a submerged column.
- Changed the local chunk cache namespace to C43 so old generated geometry is rebuilt.

Validation: TypeScript syntax, JSON validation, deterministic terrain repeatability, shoreline height samples and ZIP integrity checked locally. The official modd.io SDK build and published-room test were not run in this environment.
