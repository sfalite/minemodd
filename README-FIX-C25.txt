Moddcraft Alpha 0.1.25 — inventory / combat / water / textures

Included changes:
- Item textures use generated pixel-art icons in the 36-slot inventory, quick recipes, and dropped-item meshes. World blocks use a pixel-art atlas; water uses its own atlas tile.
- Drag and drop and two-click item movement remain enabled for main inventory, hotbar and 2x2 crafting cells.
- Quick-crafting stops event bubbling and keeps the inventory open. Mouse pointer lock is not reacquired while any UI panel is open.
- Lake level matches sea level (y=8); lake floors are lowered to y=5..6, and the generated water surface meets shoreline top height.
- Swimming: while water overlaps the player, the player sinks unless SPACE is held to swim upward.
- Cactus contact deals 1 health damage per 0.55 seconds while touching the cactus.
- Left click / Mine attacks animals and other players in front of the crosshair, if no solid block is in front. Player hits deal 2 damage, flash red, and apply knockback; animal hits also flash red and apply knockback.
- Local damage produces a short camera shake and first-person hand red flash; remote players and animals turn red while hurtTicks is active.

Validation performed locally:
- TypeScript syntax parsing: all 10 .ts files, zero syntax errors.
- JSON parse checks: moddio.json, package.json, npm/package.json, tsconfig.json and npm/package-lock.json.
- worldgen compiled in isolation and tested across 841 chunks / 53,824 columns for determinism and water height; no water was generated above the fixed sea/lake level in the tested area.
- ZIP integrity check passed.

Limitations:
- The official modd.io SDK build/test and a live multiplayer/browser test were not run because dependencies are not installed in this environment. Import the complete ZIP and recompile the client and simulation before publishing. No GitHub changes or publication were performed.
