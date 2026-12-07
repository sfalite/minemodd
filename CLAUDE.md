# MineModd: a modd.io voxel sandbox

This folder is a multiplayer game on modd.io. `llms.txt` contains the SDK reference.

- `sim.ts` contains deterministic world generation, block interactions, movement, inventory and crafting.
- `client/` contains the WebGL voxel renderer, HUD, hotbar and controls.
- `server.ts` is reserved for future server-only hooks.
- `moddio.json` keeps the existing game slug `minemodd`.

The game uses only bundled project files and the modd.io SDK. It does not load assets from a CDN.
The simulation uses `ctx.rng()` for generated terrain and must remain deterministic across JavaScript engines.
Players can play with keyboard/mouse or touch controls; keep the HUD readable on narrow screens.

When a local modd.io SDK environment is available, run `npx moddio test` after rule changes and
`npx moddio play --players 2 --seconds 12 --shots 3,8` to inspect multiplayer movement and rendering.
Do not modify the linked GitHub repository as part of preparing a downloadable project package.
