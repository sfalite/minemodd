# MineModd — Voxel Survival

A modd.io multiplayer sandbox inspired by the block-building and mining loop of Minecraft. This is an original, lightweight voxel implementation rather than a copy of Minecraft's proprietary code or assets.

## Current features

- First-person 3D voxel world rendered with WebGL, without a 3D CDN or external image assets.
- Procedurally generated grassland, desert and snowy regions, trees, coal ore, shallow caves and a bedrock boundary.
- Multiplayer players in the same room, with simple blocky avatars for other players.
- WASD movement, mouse look, jumping, collision, falling and fall damage.
- Mine blocks, collect drops, place blocks, select nine hotbar slots and manage stacks.
- Craft planks, sticks, a crafting table, a wooden pickaxe and a stone pickaxe.
- Day/night lighting, health, coordinates, FPS, touch movement and on-screen touch actions.
- Separate simulation, renderer, item metadata and UI modules.

## Controls

| Action | Keyboard / mouse | Touch |
|---|---|---|
| Move | W, A, S, D | Left-side virtual stick from the modd.io controls SDK |
| Look | Click in the game to capture the mouse, then move it; drag-look is also supported | Drag on the right side of the world |
| Jump | Space | Jump button |
| Mine | Hold left mouse button | Hold Mine |
| Place selected block | Hold right mouse button | Hold Place |
| Select hotbar slot | 1–9 or click a slot | Tap a slot |
| Open crafting | E or Crafting button | Crafting button |

## Project layout

- `sim.ts` — deterministic multiplayer rules and world data.
- `server.ts` — optional server hooks (currently empty).
- `client/index.html` — game page.
- `client/main.ts` — SDK connection and input mapping.
- `client/renderer.ts` — chunk-cached WebGL renderer and blocky avatars.
- `client/ui.ts` — HUD, hotbar and crafting panel.
- `client/items.ts` — shared item IDs and display metadata.
- `llms.txt` — modd.io SDK reference retained from the source repository.

## Build and test

The repository uses the modd.io SDK project format. In an environment where the modd.io CLI and its required Node.js version are available:

```sh
npx moddio test
npx moddio play --players 2 --seconds 12 --shots 3,8
```

The package deliberately adds no third-party npm dependencies. The game uses only the SDK modules already listed in `package.json` and WebGL APIs provided by the browser.

## Import notes

Keep the folder structure intact when importing the project. The modd.io client entry point is `client/index.html`, and its TypeScript entry point is `client/main.ts`; the SDK bundles it as `main.js`. This ZIP is a local download only: no files were pushed to GitHub by its generator.
