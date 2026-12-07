# Moddcraft: a modd.io voxel sandbox

This folder is a multiplayer game project for modd.io. `llms.txt` contains the SDK reference.

- `sim.ts` contains deterministic world generation, block interactions, inventory, crafting and movement.
- `client/renderer.ts` uses Three.js for the primary 3D voxel world.
- `client/pixi-preview.ts` uses PixiJS 3D for a selected-item preview on a separate small canvas.
- `client/main.ts` connects the renderer and input to the modd.io SDK.
- `client/ui.ts` contains the HUD and crafting UI.
- `server.ts` is reserved for server-only hooks.
- `moddio.json` keeps the existing game slug `minemodd` (preserved so this remains the same modd.io game).

Third-party npm dependencies are listed in `npm/package.json` and must be bundled locally by the modd.io build. Never load runtime libraries or assets from a CDN. The simulation must remain deterministic across JavaScript engines; use `ctx.rng()` instead of `Math.random()` in the simulation.

Do not modify the linked GitHub repository when preparing a downloadable project package. When the CLI and dependencies are available, run `npx moddio test` and `npx moddio play --players 2 --seconds 12 --shots 3,8` after edits.
