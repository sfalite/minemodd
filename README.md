
## Alpha 0.1.41 (C41) — Renderer startup fix

Fixed the SSAOEffect constructor arguments: postprocessing requires a Camera and a NormalPass texture, not a Scene and Camera. Added a low-cost fallback effect chain and a direct Three.js rendering fallback if postprocessing initialization or rendering fails on a device.



## Alpha 0.1.41

This package adds third-person view (V), worker-based chunk prefetch with synchronous fallback, a persistent Dexie cache for base terrain chunks, meshoptimizer-compressed cache data, stronger postprocessing, ice sliding, lava/magma blocks, additional wood species/planks, rabbit and fox mobs, broader caves/ravines/biomes, and a procedural original ambient music loop. The central respawn platform is now maintained by simulation before spawn selection.
# Moddcraft Alpha 0.1.36 — red fall and white death particles

C35 displays actual 3D item models in the local first-person hand and in remote player hands. Held objects reuse the same block/tool/plant/item models as world drops; empty selected slots hide the held model. It builds on C34 quantity-aware crafting, one-item click transfers, block-break particles, water terrain, death drops, explicit Respawn, 3D item drops, 360-degree rain and footsteps audio. The existing C23 rollback safeguards, modd.io entry points, bitECS, Rapier, Three.js, Howler.js, postprocessing, Recast Navigation JS, Yuka and FastNoise Lite are preserved.

The project package passes the local source-syntax and manifest checks described in `README-DEATH-RESPAWN-C33.txt`. The official modd.io CLI/build/Security Check and a published multiplayer session were not available in this environment, so the new gameplay needs to be tested in the modd.io editor before publishing.

# Moddcraft V0.1 ALPHA — Voxel Survival

A modd.io multiplayer voxel sandbox inspired by Minecraft's building and mining loop. This is an original voxel implementation, not a copy of Minecraft's proprietary code or assets.

C23 focuses on deterministic rollback: generated terrain cache entries are immutable and keyed by seed/chunk, sparse edits are authoritative state, and dropped-item ECS iteration is sorted by persistent IDs.

## Project name and existing game

The project/display name is **Moddcraft**. The `game` field in `moddio.json` remains `minemodd` intentionally, so importing these files updates the existing modd.io game instead of targeting a new slug.

## Version

**V0.1 ALPHA.39** — inventory/crafting, wildlife, XP HUD, infinite chunk terrain, rollback-safe simulation data, death drops and explicit respawn; pigs, sheep, cows and chickens use the same red fall, disappear and white-particle death sequence as players. The simulation generates 8×8 chunks from a shared world seed and world coordinates, persists edits as sparse authoritative overrides, and memoizes immutable base terrain in a bounded cache. Generated cache bytes are never mutated by gameplay. The renderer builds nearby chunk meshes incrementally, unloads distant meshes/data, and relies on frustum culling. Clouds are opaque white with varied voxel silhouettes. The existing modd.io `predict: 'world'` and immediate input flow are preserved; the room remains at 20 ticks/s.

## Rendering engines

- **Three.js 0.186.0** renders the first-person voxel world, terrain chunks, lighting, fog and other player avatars.
- **PixiJS 3D (`pixi.js` 8.23.0 + `@pixi/3d` 0.1.0)** renders the rotating 3D preview of the selected hotbar item in a small transparent canvas over the game.
- The renderers use separate canvases to avoid WebGL state collisions. PixiJS preview failure is handled as optional; it should not stop the Three.js world from starting.
- `npm/package.json` records the third-party packages that the modd.io build must bundle. All imports are local package imports; the game does not load scripts or assets from a CDN.

## Current features

- Infinite horizontal procedurally generated voxel terrain with smooth connected hills, a flat safe spawn clearing, grassland, desert and snowy regions, forests, coal ore, shallow caves and bedrock. Terrain is streamed in 8×8 chunks at a fixed 32-block build height; all block geometry remains exactly 1×1×1.
- Multiplayer players in the same room with simple blocky avatars.
- First-person WASD movement, mouse look, collision, jumping, falling and fall damage.
- Camera rotation is driven by the local mouse-look angles instead of interpolated state angles, preventing the long-way-around spin when yaw crosses the +/-PI boundary.
- Jump has no cooldown, includes a small input buffer and short coyote-time grace window, and snaps cleanly to block surfaces on landing.
- Mine blocks, collect drops, place blocks, select nine hotbar slots and manage a 36-slot inventory with stacks and a 2×2 crafting grid.
- Craft planks, sticks, a crafting table, a wooden pickaxe and a stone pickaxe using quick recipes; the 2×2 grid supports planks, sticks and crafting tables.
- Day/night lighting, 20-point health and hunger bars, an XP progress bar, rare apple drops from leaves, right-click eating, coordinates, FPS, touch controls, a blocky first-person hand and a live 3D item preview.
- Separate simulation, Three.js renderer, PixiJS 3D preview, item metadata and UI modules.
- In-game server browser opened with M or the Servers button. It lists region groups from the modd.io SDK, prioritizes the nearest region, displays player counts, supports joining available rooms, refreshing, quick play and creating a server in the selected region.

## Controls

| Action | Keyboard / mouse | Touch |
|---|---|---|
| Move | W, A, S, D | Left-side virtual stick from the modd.io controls SDK |
| Look | Click the world to capture the mouse, then move it | Drag on the right side of the world |
| Jump | Space (press once) | Tap Jump |
| Mine | Hold left mouse button | Hold Mine |
| Eat apple | Right-click with an apple selected | Tap Place with an apple selected |
| Place selected block | Hold right mouse button | Hold Place |
| Select hotbar slot | 1–9 or click a slot | Tap a slot |
| Open inventory and crafting | E or Inventory button | Inventory button |
| Open server browser | M or Servers button | Servers button |
| Join a listed server | Select a region, then Join | Servers button; tap a region and server |
| Quick play | Server browser → Quick play | Server browser → Quick play |
| Create a server | Server browser → New server | Server browser → New server |

## Alpha 0.1.21 inventory and wildlife

- Main inventory has 36 slots including the 9-slot hotbar; E opens a classic-style panel with character/equipment preview, a 2×2 crafting grid and result slot.
- New items include cactus, flowers, wool, pork, beef, leather, chicken, feathers, seeds and mutton. Item moves are processed by the simulation; crafting consumes grid ingredients only after taking a valid output.
- Pigs, sheep, cows and chickens roam on suitable grass/snow terrain and drop species-specific items when defeated. The population is capped at 36 per room, with a maximum of 10 starting animals and bounded spawn attempts.
- Deserts generate cacti and no trees; other biomes retain their own vegetation. Apple chance is 0.5% per mined leaf; the conditional chance of a second apple from the same leaf is a further 0.1%.
- The old instructional “Hold left click…” HUD line is removed. XP is awarded for mining blocks and defeating animals, and shown in a bar above the hotbar.

## Project layout

- `sim.ts` — deterministic multiplayer rules, world data, voxel movement and the initial bitECS player registry.
- `server.ts` — optional server hooks.
- `client/index.html` — game page.
- `client/main.ts` — SDK connection and input mapping.
- `client/renderer.ts` — Three.js world/chunk renderer and player avatars.
- `client/pixi-preview.ts` — PixiJS 3D selected-block preview.
- `client/ui.ts` — HUD, hotbar and crafting panel.
- `client/items.ts` — shared item IDs and display metadata.
- `npm/package.json` — exact third-party renderer and bitECS versions for the modd.io bundler.
- `npm/package-lock.json` — locked renderer dependency tree, including transitive packages and integrity hashes.
- `llms.txt` — modd.io SDK reference retained from the source project.

## Build and test

This project uses the official modd.io SDK (`moddio` 0.13.0) and requires Node.js 22 or newer for the CLI workflow. With dependencies installed and the CLI authorized to access the existing `minemodd` game, run the official commands from the project root:

```sh
npx moddio test
npx moddio play --players 2 --seconds 12 --shots 3,8
npx moddio publish
```

The official `moddio test` checks state agreement and replay determinism; `moddio publish` builds, tests and submits the bundle to the platform's automatic review. The separate editor Security Check panel is controlled by modd.io and cannot be triggered by a source-file flag. The full official SDK build/test was not runnable in this environment because `registry.npmjs.org` could not be resolved.

The third-party packages listed in `npm/package.json` are pinned by `npm/package-lock.json`; the modd.io build installs/bundles them from the project `npm/` folder.

## Import notes

Keep the folder structure intact when importing the project. The game entry is `client/index.html`, with `client/main.ts` bundled as `main.js` by modd.io. The ZIP is a local project package only: no files were pushed to GitHub.

## Import and Security Check

- For an import into an existing modd.io project, copy the contents of this project folder into the game's project root. `moddio.json`, `sim.ts`, `server.ts`, `client/` and `npm/` must be directly at that root, not nested inside another `minemodd/` directory.
- The in-game server browser uses `pageRooms()` and `switchRoom()` from `@moddio/client/browser`, as documented by the modd.io SDK.
- The Security Check/review is controlled by the modd.io platform. C23 fixes two deterministic-simulation risks in the source but cannot force the platform-owned panel to render. The official SDK test/build must still run in the connected environment.
- The npm dependency lockfile is present and consistent with `npm/package.json`; the environment used for this audit could not resolve `registry.npmjs.org`, so the official SDK test/build could not be executed. Do not treat static checks as a successful platform Security Check.

## V0.1 ALPHA hotfix — movement and first-person feel

- Local camera translation is interpolated between the deterministic 20 Hz movement steps; look input remains immediate.
- Keyboard and touch jump are briefly latched so a short button press cannot be missed between simulation ticks. Jump arc is more visible, and walking speed is closer to a typical voxel survival game.
- Remote player arms and legs animate while walking. The first-person arm is smaller, moved further from the camera, and now has a clearer sleeve, cuff, palm and thumb with walking/mining motion.
- The HUD is updated at 10 Hz instead of rewriting every slot on every display frame; the Three.js render target is capped at 1.25 device pixel ratio and the small PixiJS 3D preview at 30 FPS.

The project remains **Moddcraft V0.1 ALPHA**. These local changes have not been pushed to GitHub. Browser play and modd.io's official build/Security Check still need to be verified in the platform.


## Physics and survival improvements (V0.1 ALPHA.4)

This package integrates `@dimforge/rapier3d-deterministic-compat` through the modd.io SDK's Rapier physics driver. Player capsules and dropped item cubes use dynamic rigid bodies; the voxel world uses static collision trimeshes rebuilt only for edited 8×8 chunks. The simulation runs at 60 ticks per second, and the renderer uses the SDK's interpolated/predicted local pose directly instead of applying an extra camera-follow delay. Tick-based timers and mining durations are scaled to preserve their previous real-time duration.

Mining now progresses while a block remains targeted and the mine input is held. Block type and selected pickaxe determine break duration; broken blocks become physical drops which must be collected, and drops expire after a limited lifetime. The renderer includes slowly drifting voxel clouds and day/night sun and hemisphere lighting.

Note: test with the official modd.io build and `moddio test` after importing. Rapier's deterministic wrapper is configured in the project, but cross-engine and browser validation needs to be run by the platform's build/test environment.

## bitECS integration (Alpha 0.1.17)

The project pins `bitecs` 0.4.0. Player identity, position, velocity, input and vitals are represented in ECS components and active players are enumerated through an ECS query while retaining stable player-ID ordering. Dropped items are now ECS entities with stable drop IDs, item type, Rapier body handle, position and age; the ECS query drives their pickup/expiration lifecycle. Rapier still simulates the physical bodies, while `state.drops` remains a plain serializable snapshot for rendering and multiplayer state. Terrain blocks remain stored in per-chunk arrays rather than one ECS entity per block. ECS registries are held in `WeakMap`s outside serializable state and rebuilt from plain records if the state object is restored. This is a staged integration; it does not replace Three.js, Rapier or modd.io networking, and it does not by itself guarantee higher FPS or eliminate movement/network bugs. See `README-BITECS-C17.txt`.


## Multiplayer latency pass (Alpha 0.1.19)

The simulation now uses the SDK's `predict: 'world'` mode, which draws a shared predicted world including remote players instead of relying only on remote snapshot interpolation. This trades higher CPU use and possible correction snaps for reduced remote input playout delay. The client draws `state` directly without redundant `mergeSelf` work. `inputLead: false` remains for immediate input propagation; simulation tick rate stays at 20 Hz until live performance can be measured. See `README-MULTIPLAYER-C19.txt`.

## Multiplayer latency pass (Alpha 0.1.18)

`client/main.ts` passes `inputLead: false` to `playInWorker` to avoid adaptive future-frame scheduling and prioritize prompt remote response. Local `predict: 'self'` remains configured in `sim.ts`; because disabling input lead trades some jitter tolerance for faster propagation, verify PC + phone movement and check the in-game PING/LEAD/DESYNC diagnostics after import. `client/renderer.ts` now trusts the remote player positions already interpolated by the SDK, removing a second position-easing layer and directly applying the shortest yaw delta. The simulation remains at 20 ticks/s and retains the existing voxel movement, Rapier physics and bitECS data. See `README-MULTIPLAYER-C18.txt`.


## V0.1 ALPHA.20 — infinite chunk terrain and world polish

- Replaced the fixed 64×64 terrain with an unbounded horizontal chunk world generated deterministically from a shared seed and global coordinates. Terrain heights, climate-based biomes, caves, coal ore and trees are consistent across chunk seams.
- Added sparse per-chunk block edits so mined/placed blocks persist when distant generated chunks leave the active cache.
- Renderer creates only nearby chunks, builds at most three meshes per display frame, unloads distant mesh and voxel caches, and keeps Three.js frustum culling enabled.
- Dropped-item Rapier terrain colliders are now limited to chunks near drops and adjacent chunks only when needed around chunk borders.
- Clouds are fully opaque white, use a basic unlit material, have varied blocky silhouettes and sizes, and follow the camera across the infinite world.
- Stone can be broken by hand after eight seconds but does not drop a stone item; coal ore still requires a pickaxe.
- Retained the modd.io SDK world prediction and immediate input settings, while keeping the 20 Hz room clock.
- This source package was statically checked; the actual modd.io build and live multiplayer test remain to be run after import.


## Alpha 0.1.25 — gameplay fixes

- Inventory remains open for quick recipes and supports drag/drop plus click-to-move across the 36 slots and 2×2 crafting grid.
- Item and block slots now use generated pixel-art textures, including quick-recipe icons.
- Water is constrained to the sea/lake surface level; lakes have lower floors and matched shore elevations.
- Players sink while submerged unless SPACE is held to swim up.
- Cactus contact damages players; damage causes a red flash and local camera shake.
- Left-click/Mine attacks players and animals under the crosshair. Hits cause damage, a red flash and knockback; solid blocks stop player attacks.

The C25 source has not been built or tested in a live modd.io room in this environment; import and compile both client and simulation before publishing.


### Alpha 0.1.27
This version adds an air-bubble HUD, animated tiled water, mining-crack visuals, deterministic rain/storm/lighting effects, larger weather-colored clouds, more offshore islands, and stronger melee knockback. The developer profiler is no longer visible in the lower-left corner. A published modd.io build still needs to verify SDK compatibility and visual behavior.


## Alpha 0.1.28 — additional generation, raycast acceleration and wildlife steering

- Added `fastnoise-lite@1.1.1` to the shared deterministic `worldgen.ts`; OpenSimplex2 profiles contribute to continent, mountain, lake/island and terrain-height fields. Samples are quantized and noise-generator caching is bounded.
- Added `three-mesh-bvh@0.9.18` for chunk geometry bounds trees and accelerated `THREE.Mesh.raycast`. The server's authoritative voxel-DDA block selection remains unchanged to avoid client/server targeting mismatch.
- Added `yuka@0.7.8` for client-only `Vehicle` + `ArriveBehavior` visual steering on animals. Authoritative animal movement and state still come from `sim.ts`; Yuka objects never enter modd.io replicated state, preserving deterministic server simulation.
- Dependencies and integrity-pinned npm lock entries updated.
- This package is not yet verified by the official modd.io build or live multiplayer session in this environment.


## V0.1 ALPHA.29 — combat, placement, collision and world-generation fixes

- Added descending mid-air critical hits: players take 4 damage instead of 2 and receive a stronger horizontal impulse; animals receive a stronger knockback and flee.
- Strengthened player/player contact impulses and kept player/animal collision resolution authoritative on the simulation side.
- Rain continues to use textured water-drop particles in a compact Points render pass.
- First-person held block/item rendering follows the selected hotbar item and disappears for an empty slot; remote avatars also show their selected item.
- Added monotonic 16-bit `placeAction` input sequencing end-to-end. A physical right click places at most one block, even if a button state is repeated across several simulation frames. Mining cancels a queued placement action.
- Re-queue unsupported sand for all block edits that leave a non-solid support cell; falling sand is stored as deterministic coordinate state.
- Added granite, obsidian, diamond ore, copper ore, diamond and raw-copper content with generation, mining requirements, item metadata and textures.
- Added extra mining requirements for ores and adjusted XP rewards. Stone drops cobblestone; diamond ore drops diamond.
- Chunk edits replace sparse maps and increment dirty neighbour versions; renderer signatures also detect stale chunk mesh/data so removing or placing blocks does not leave visible ghost blocks.

Static checks were completed for TypeScript syntax, JSON manifests, ID consistency, input schema wiring and ZIP integrity. The official modd.io SDK build and live multiplayer still need testing in the editor; no GitHub files were changed and nothing was published.


## Alpha 0.1.30 — security validation isolation

The authoritative simulation no longer imports FastNoise Lite through worldgen.ts. Terrain generation uses stateless deterministic hash/value noise; FastNoise Lite remains client-only for decorative cloud variation, while three-mesh-bvh and Yuka are also client-only. This isolates client rendering helpers from the deterministic sim dependency graph. Static validation passed, but the official modd.io CLI and Security Check could not be run in this environment.


## V0.1 ALPHA.32 — audio, effects, pathfinding and stack transfers

- Added Howler.js 2.2.4 with locally bundled WAV cues for core gameplay actions and looping rain/storm ambience. Sound is unlocked from a user gesture and muted while the tab is hidden.
- Added postprocessing 6.39.5 with a restrained vignette effect. Three.js is pinned to 0.186.0 to remain inside the postprocessing peer dependency range.
- Added Recast Navigation JS 0.44.0 (core, generators and WASM). The client builds a bounded walkable-surface patch around the player and uses successful paths only as gentle animal turn hints; movement and collision remain authoritative in the deterministic server simulation.
- Inventory-to-crafting movement carries an entire stack up to the destination limit, with any remainder staying in the source slot.
- All dependencies are pinned in `npm/package.json` and `npm/package-lock.json`. Official modd.io test/build and live browser validation still need to run after import.


### Alpha 0.1.41
Optional Comlink terrain workers, Dexie/meshoptimizer chunk caching, greedy meshing, rabbit/fox mobs, third-person camera (V), more biomes and materials, lava/magma, ice sliding, stronger visual postprocessing and original ambient music. Worker/IndexedDB/meshopt features degrade to synchronous/raw fallbacks if unavailable.
