Moddcraft C59 — expanded vertical terrain

- Maximum vertical world height increased from 40 to 96 blocks.
- Existing terrain noise band raised by 24 blocks; the surface can now have up to 24 additional block layers below it before bedrock, while retaining a taller build/flight area above peaks.
- Ocean, lake and river water planes follow the raised landform band.
- Biome thresholds and legacy ore layers use the normalized terrain elevation so moving terrain up does not turn almost every biome into alpine/snow or strand all ores at the bottom.
- Added sparse ore/tuff/magma distribution in the new lower geological band.
- Spawn platform and clearance are moved to the new altitude.
- IndexedDB chunk cache switched to C59 to discard stale 40-block chunks.

Validation notes: local TypeScript/source checks and deterministic chunk/height checks are run separately. The live modd.io Security Check and browser play session are not simulated by this package script.
