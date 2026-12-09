
## Alpha 0.1.41 (C41) — Renderer startup fix

Fixed the SSAOEffect constructor arguments: postprocessing requires a Camera and a NormalPass texture, not a Scene and Camera. Added a low-cost fallback effect chain and a direct Three.js rendering fallback if postprocessing initialization or rendering fails on a device.

## Alpha 0.1.41

- Added optional Comlink worker prefetch with deterministic synchronous fallback.
- Added Dexie IndexedDB base-chunk cache and meshoptimizer compression for cached voxel buffers.
- Added third-person camera toggle (V), local avatar visibility, jump posture animation, low-cost SSAO/SMAA postprocessing.
- Added ice friction, lava/magma, more trees/wood plank variants, rabbit/fox mobs, music and expanded biomes/caves/ravines.
- Strengthened the fixed spawn platform and camera snap after respawn.

# Moddcraft Alpha 0.1.39 (C39)

- Respawn always uses the same central safe-spawn selector as joining, choosing an unoccupied, clear position rather than reusing the death location.
- Sand and red sand collapse in smooth deterministic steps; removing support queues every sand block in the entire unsupported pillar from bottom to top.
- Flowing water loses surface height as it travels: each new flow step increases the level stage vertically and horizontally (100%, 75%, 50%, 25%), while its timed frontier keeps spread gradual.
- Added limestone, marble, glowstone, amber ore/amber, glow berries, blue orchids, pine cones, brown/red mushrooms, ferns, copper ingots and sulfur crystals.
- Expanded deterministic terrain generation with mushroom fields, alpine ridges, tropical forest and salt flats, plus biome-specific surface layers, vegetation, cave deposits and materials.

# Moddcraft Alpha 0.1.38 (C38)

- Rain drops stop at terrain/water surfaces and emit small water splash particles.
- Critical hits emit synchronized amber/orange impact particles for players and mobs.
- Waterfall impact is absorbed by water for player fall damage; wildlife has no separate fall-damage rule in this simulation.
- Water flow is throttled, capped to a shorter distance, and follows narrower downward-first runnels.
- Jump audio now follows a replicated jump serial raised only when a jump is actually executed.
- Rain and storms are substantially less frequent; tree-leaf apple drop chance increased.
- Unsupported sand now becomes a falling entity, moves at a deterministic rate, renders smoothly, and is scheduled when unsupported sand is placed.
- Respawn continues to choose the central spawn region rather than the death position.

## V0.1 ALPHA.37 — mobs share the death animation

- Added deterministic animal-death events to the replicated simulation snapshot.
- Pig, sheep, cow and chicken now redden, fall over, shrink away and emit white particles after disappearing.
- Death visuals stay client-only; authoritative mob removal, XP and drops are unchanged.

## V0.1 ALPHA.36 — death fall and white particles

- Players now visibly turn red when death begins, tip over onto the ground, shrink/fade away, then emit a burst of white death motes.
- Remote players see the complete death sequence at the last authoritative death position; a fast respawn does not cut off the old corpse animation.
- The local player briefly switches to a death-view camera while the death animation runs, with a local avatar rendered for the same sequence. Respawn returns the view to first person.
- Added a bounded, single-draw-call white particle system for death effects and dispose its buffers/material on renderer teardown.
- Death is visual-only on the client; server authority, inventory drops, respawn action, and deterministic simulation remain unchanged.
- Local source syntax and package integrity checks were run; the official modd.io build/Security Check was not run in this environment.

## V0.1 ALPHA.30 — Security validation isolation

- Removed FastNoise Lite class instances and their module-level LRU cache from the authoritative simulation dependency graph.
- Replaced shared terrain noise samples with stateless deterministic hash/value noise to reduce cross-engine replay risk.
- Preserved FastNoise Lite as a client-only visual-noise helper for cloud shape variation; sim.ts does not import it.
- Confirmed package.json/lockfile dependency parity and retained the previous modd.io project slug and SDK pin.
- The environment could not run the official modd.io CLI because npm registry DNS resolution failed. Security Check restoration is not claimed as confirmed.

## V0.1 ALPHA.24 — inventory mouse, water bodies, grass, mountain and animal direction fixes

- Opening the inventory immediately releases pointer lock; mouse movement over an open panel no longer rotates the world or interferes with drag-to-move item slots.
- World generation now has a more balanced continent field, offshore oceans/shelves, deterministic islands, inland lake basins, stronger multi-scale mountain ridges, short and tall grass.
- Water is rendered in a separate translucent chunk mesh, is non-solid, allows mining rays to reach blocks below, and provides light buoyancy and slower horizontal movement while swimming.
- Tall grass and short grass are visual plants rather than collision cubes; terrain collider generation excludes water and decorative plants.
- Fixed animal yaw signs to align the model's local forward (-Z) direction with its movement vector; improved diagonal leg gait so animals no longer appear to moonwalk.
- Preserved the C23 determinism fixes, the existing SDK entrypoints, `predict: 'world'`, bitECS, Rapier and 20 Hz room tick rate.
- Local validation: TypeScript syntax checks, deterministic chunk generation/repeat probes, water/lake/ocean and grass feature probes, spawn safety, package JSON validation and ZIP integrity.
- Not verified: official `moddio test`/published browser session, because the SDK dependencies cannot be installed in this environment.

## V0.1 ALPHA.23 — deterministic rollback and SDK audit

- Replaced mutable per-world generated chunks with a bounded immutable base-terrain cache keyed only by world seed and chunk coordinates. All player-made edits live in the serializable sparse `state.blocks.modified` table and are applied on reads, so rollback cannot leave a future-frame edit in cached terrain bytes.
- Sorted bitECS dropped-item entities by persistent game drop ID before physics, pickup and removal. Internal ECS entity allocation order no longer controls the order of the serialized `state.drops` array.
- Sorted terrain-collider removals as well as creations, preventing object-property insertion history from deciding Rapier collider-removal order.
- Audited configuration, entry paths, imports, lockfile consistency and common forbidden/non-deterministic APIs in simulation-owned files. Removed the C22 local Node-only preflight helper and its custom scripts from the package; they were not the platform Security Check and could confuse import/build steps.
- Preserved existing gameplay, all pinned npm dependency versions, the `minemodd` target, Three.js/Rapier/bitECS and the modd.io SDK's current prediction / 20 Hz setup.
- Local TypeScript syntax, JSON/lock consistency, generator determinism probes and archive integrity passed. The official `moddio test`, headless `moddio play` and publish review could not run here because `registry.npmjs.org` did not resolve. The platform-owned Security Check panel has not been confirmed in the editor.

## V0.1 ALPHA.22 — local preflight experiment (removed in C23)

- Added a custom local Node-only preflight helper and package scripts in C22 to help inspect manifests and SDK paths.
- This helper was not part of the modd.io platform Security Check and did not control the editor panel. C23 removes it from the import package and returns to the standard SDK package scripts/dependencies.

## V0.1 ALPHA.21 — inventory, crafting, wildlife and biome improvements

- Expanded player inventory from 9 slots to 36 slots while preserving the 9-slot hotbar and selection.
- Added an E-toggle classic-style inventory panel with equipment/character preview, a live 2×2 crafting grid, result slot, item moving/swapping and the existing quick recipes.
- Added item definitions for cactus, flowers, wool, raw pork, raw beef, leather, raw chicken, feathers, seeds and raw mutton.
- Added pigs, sheep, cows and chickens with low-cost wandering behavior, distance cleanup, a bounded population, species-specific drops and XP rewards.
- Reduced apple drops to a 0.5% chance per mined leaf and made a second apple only a further 0.1% conditional chance.
- Desert terrain now generates cacti instead of trees; added sparse flowers in grassland/forest, with decorative flower meshes and no flower collision.
- Removed the persistent “Hold left click…” help HUD and added an XP progress bar below health/hunger and above the hotbar.
- Improved hills, forest distribution, desert/snow biome selection and deterministic vegetation while retaining infinite horizontal 8×8 chunks, local chunk cache, bounded rendering and the C20 world/network architecture.
- Static TypeScript syntax and archive checks are performed; the official modd.io build and live gameplay need to be verified after importing the package.

## V0.1 ALPHA.20 — infinite chunk world, clouds and mining

- Replaced the finite 64×64 map with an endless horizontal world built from deterministic 8×8 chunks. Global coordinate-based terrain generation makes chunk borders consistent and creates varied hills, plains/desert/snow biomes, caves, coal ore and forests.
- Added sparse chunk-local edit persistence so blocks survive chunk unloading/reloading. The simulation keeps only nearby terrain cache entries around players and drops.
- The renderer streams chunks around the local player, builds a small number of meshes per frame to avoid startup freezes, unloads distant geometry/data, and retains frustum culling.
- Limited Rapier terrain colliders to dropped-item neighborhoods instead of building physics meshes for every loaded chunk.
- Clouds are now opaque pure white with multiple silhouettes and scales and follow the camera to remain present across the infinite terrain.
- Stone can be broken with an empty hand after eight seconds, but hand mining produces no stone drop; coal ore still needs a pickaxe.
- Kept the modd.io SDK world prediction (`predict: 'world'`), immediate input flow and 20 ticks/s. Generated voxel arrays now live in a non-serialized per-world WeakMap cache, so the replicated state only needs the seed, sparse edits, chunk versions, players and drops.
- TypeScript syntax/manifest checks and deterministic chunk-generation checks were run; no live modd.io build/publish was available here.

## V0.1 ALPHA.19 — shared-world prediction for lower remote latency

- Switched the modd.io simulation from `predict: 'self'` to `predict: 'world'` so remote player movement is drawn from the SDK's shared predicted world instead of only the self-mode interpolated room snapshots.
- Kept `inputLead: false` so changed inputs are sent immediately instead of targeted at a future adaptive frame.
- Removed `mergeSelf` from the per-display-frame renderer callback because the official SDK documentation states that `state` and `self` are the same world in `predict: 'world'` mode.
- Kept simulation tick rate at 20 Hz to limit the extra CPU cost of world prediction; no second change to voxel movement, Rapier physics, or bitECS lifecycle.
- Trade-offs: the SDK documents higher CPU use and potential visible corrections when its authoritative room corrects a predicted world. Package/static checks do not replace a live PC + phone room test.

## V0.1 ALPHA.18 — lower-latency multiplayer rendering

- Set `playInWorker({ inputLead: false })` so changed inputs are sent to the room immediately instead of targeting an adaptive future frame; local `predict: 'self'` remains enabled.
- Removed the second position-easing layer from remote avatars. The modd.io SDK already interpolates remote snapshots, and the extra easing caused remote movement to trail behind that interpolated stream.
- Remote yaw now follows the shortest angular delta directly from the SDK-interpolated state, avoiding an additional exponential turn delay.
- Kept simulation tick rate at 20 Hz, the existing authoritative voxel movement, Rapier item physics, bitECS data, and the existing network state shape.
- Validation is static only; an actual two-device published-room test is still needed.

## V0.1 ALPHA.17 — dropped items use bitECS

- Migrated dropped-item lifecycle data into bitECS entities with stable drop IDs and components for item type, Rapier body handle, position, age and active state.
- `spawnDrop` now registers an ECS entity, and trimming the 192-drop cap removes both the ECS entity and its Rapier body.
- The simulation now queries bitECS to update drop positions from Rapier, age drops, process pickup/expiration, and remove entities when collected or expired.
- The client-facing `state.drops` remains a plain serializable snapshot, so renderer and network format stay compatible; the ECS registry stays in a per-state WeakMap and can be rebuilt after state restoration.
- Block storage remains per-chunk arrays; no ECS entity is created for each terrain block.
- Static checks and archive integrity can be verified locally, but the official modd.io build and live multiplayer behavior still need testing after import.

## V0.1 ALPHA.16 — bitECS player data layer

- Added bitECS 0.4.0 to the modd.io npm dependency manifest and lockfile.
- Created a per-simulation ECS registry in a WeakMap, outside the serializable game state, to avoid sending ECS internals through state snapshots.
- Added ECS components for player identity, position, velocity, input and vitals, with automatic registration/removal when players join or leave.
- The simulation queries active player entities in bitECS and keeps the prior stable player-ID order for deterministic multiplayer interactions.
- The voxel movement calculation now reads position, velocity and movement input through ECS component arrays, then writes the authoritative result back to the existing serializable player records.
- Kept Three.js, Rapier, the modd.io SDK, current voxel collision, 20 ticks/s, and existing gameplay rules. This staged integration is architectural groundwork; it is not claimed as an automatic FPS or teleport fix.
- Static TypeScript/package checks are performed locally, but the official modd.io build and published multiplayer test still need to be run.

## V0.1 ALPHA.15 — input resume and heartbeat guard

- Re-focus the canvas over several bounded retries after startup, focus return, page show, and pointer-lock loss.
- After blur/hidden-tab changes, clear stale keyboard, mouse, touch, and one-shot action state, then send one neutral input sample before accepting movement again.
- On desktop, movement comes from the direct keyboard listener; the SDK movement vector is used only while a real left-side touch joystick contact is active.
- Add a lightweight 250 ms input heartbeat. The simulation releases held movement/mining/place/jump state if no input update arrives for 1.25 seconds, avoiding stuck movement while a tab is suspended.
- Make the collider-free Rapier player fingerprint anchor self-heal if its body handle is missing, instead of silently skipping player updates.
- Keep 20 Hz simulation and `predict: 'self'`; no player speed, world collision, or gameplay balance changes.

## V0.1 ALPHA.14 — multiplayer stability attempt
- Removed player-player movement blocking because local prediction can see remote player poses at a different point in time than the authority; block/world collision and separated spawn selection remain.
- Restored direct drawing inside the SDK `onFrame` callback, which already delivers interpolated display frames; removed the redundant independent RAF queue introduced in C11.
- Large non-respawn local and remote position corrections now ease instead of snapping across the map; explicit respawn notices still snap.
- Added optional ping/lead/desync HUD diagnostics from `game.inspect()`.
- Static validation only; live multiplayer must still be tested on modd.io.

## V0.1 ALPHA.13 — first click reaches canvas
- Changed the startup prompt from an interactive button to a visual-only overlay with `pointer-events: none`.
- The first click now targets the canvas itself, giving the embedded game frame a real user gesture for browser focus and pointer-lock activation.
- Removed the click-interception handlers from the startup prompt.
- Preserves the C11 render-loop smoothing and the C10 movement/simulation logic.
- Static validation only; live modd.io behavior remains unverified.

## V0.1 ALPHA.12 — attempted keyboard-focus fix (superseded)

- Starts the game from the initial pointer-down gesture, preventing the temporary start button from taking keyboard focus after it is removed.
- The first start gesture focuses the game but does not request pointer lock at the same time; pointer lock remains available from a later click on the world.
- Restores canvas focus on frame focus/pageshow and after pointer lock is released with Escape, without needing to switch browser tabs.
- Preserves C11 render smoothing and C10 movement/simulation behavior.

# Moddcraft V0.1 ALPHA — update notes

## V0.1 ALPHA.11 — smooth rendering at display refresh rate

- Decoupled Three.js drawing from state collection: the latest read-only SDK snapshot is rendered in its own `requestAnimationFrame` loop, allowing visual easing to progress at the monitor's refresh rate even when the room advances at 20 ticks/s.
- Kept the C10 voxel movement, collision, 20 Hz simulation clock, input mapping and jump behavior unchanged.
- Tuned visual correction to a slightly longer ease for small local/remote position corrections and smoothed remote-player facing angles.
- Added frame-by-frame visual easing for dropped items. Large relocations/respawns still snap instead of interpolating across the map.
- Added `SMOOTH RENDER C11` and `V0.1 ALPHA.11` labels to verify the updated client is active.

## 0.1-alpha.9 — Startup input and voxel movement audit

- Prime canvas focus at runtime startup and after the first state frame; do not require a browser-tab visibility change to attempt input focus.
- Preserve held-key state across `focus` so startup focus cannot erase an input between keydown and the next input sample. Blur/hidden events still clear stale keys.
- Relax the generated terrain height field so neighboring ground columns differ by at most one block; add a grounded one-block step assist to the voxel movement controller.
- Smooth only abrupt local/remote pose corrections in the renderer. Normal movement remains un-delayed, and large respawn/room changes snap instead of interpolating across the map.
- Full project validation: TypeScript syntax checks passed; source-extracted voxel tests passed for 12,000 terrain movement ticks and 2,400 jump ticks. The modd.io authenticated editor, multiplayer publish, and official `moddio test` were unavailable in this environment.


## World, survival HUD and controls

- Removed jump cooldown behavior; jump input is buffered briefly and gets a short coyote-time grace window.
- Rebuilt terrain generation around smooth, interpolated height fields instead of independent random column heights.
- Expanded the world to 64 × 64 blocks with a 32-block build height and a flat central spawn clearing.
- Improved desert, plains and snowy regions, spread trees apart to avoid overlapping trunks/canopies, and refined the outer bedrock rim.
- Added a 20-point health bar (10 hearts) and a 20-point hunger bar above the hotbar.
- Hunger gradually decreases; leaves can drop apples, and right-clicking with an apple selected restores hunger.
- Added a blocky first-person arm/hand that follows the camera and reacts while mining or placing.
- Kept all block dimensions at exactly 1 × 1 × 1.

The GitHub repository is intentionally unchanged. Import the full project ZIP manually. The official modd.io build/review still needs to be run after importing because this development environment did not install the npm dependencies.

## Server browser and project validation

- Added a dedicated server browser reachable with the M key and an in-game Servers button.
- Added region tabs populated from the platform response, with the nearest region first.
- Added live refresh, current server status, occupancy/full labels, Join actions, Quick Play, and New Server actions scoped to the chosen region.
- Added a local-dev fallback so the single regionless dev room is visible and unsupported region switching is explained instead of showing an empty list.
- Added playersPerRoom and tickRate to moddio.json to match the simulation settings.
- No GitHub files were changed. Platform-side Security Check/review still must be triggered by modd.io after import/publish; source files cannot force the platform UI to launch it.

## Security Check packaging fix

- Added the previously missing `npm/package-lock.json` for PixiJS 3D, PixiJS, Three.js, and their transitive dependencies.
- Pinned package tarball locations and integrity hashes; verified that the lockfile matches `npm/package.json` using `npm install --package-lock-only --offline`.
- Validated the JSON manifests, required paths, simulation/server restricted-API scan, and TypeScript syntax/transpile checks.
- The actual modd.io build and server-side Security Check have not been run from this environment; the platform still needs to process the imported project.

## Moddcraft V0.1 ALPHA — movement hotfix

- Latched short keyboard/touch jump requests to avoid losing button taps between 20 Hz simulation ticks.
- Adjusted jump impulse and gravity for a more visible jump arc, and increased walking speed to 3.6 blocks/second.
- Smoothed first-person camera translation and added subtle walk bob without smoothing mouse-look.
- Added arm/leg walk animation to other players and redrew the first-person arm at a smaller scale with a cleaner palm/thumb silhouette.
- Throttled inventory/HUD DOM updates, reused Three.js sky/camera objects, lowered the maximum world render pixel ratio to 1.25, and capped the small PixiJS 3D preview to 30 FPS.


## V0.1 ALPHA.3 — Physics and world polish

- Added the deterministic Rapier 3D physics driver for player capsules, voxel-chunk collision meshes, and dropped item rigid bodies.
- Raised simulation rate from 30 to 60 ticks per second and removed the extra camera-follow easing layer that added input lag on top of SDK interpolation.
- Added real block mining progress with material-dependent break durations, visible progress HUD, physical block drops, and proximity pickup.
- Added slowly drifting voxel clouds and a moving sun with a day/night lighting cycle.
- Kept the Three.js world renderer and PixiJS 3D item preview separate; no external runtime CDN assets were introduced.


## V0.1 ALPHA.4 — Responsive physics and mining polish

- Moved the simulation and Rapier world to 60 ticks per second to reduce the gap between physics updates and rendered frames.
- Preserved real-time hunger, day/night, drop lifetime, pickup delay, notices and material-specific mining durations while changing tick rate.
- Removed the extra camera-follow easing layer; the camera follows the SDK-interpolated/predicted local pose directly, with only a subtle walking bob.
- Kept collision geometry at one static trimesh per terrain chunk, rebuilding only dirty chunks after block edits instead of creating one collider per block.
- Kept physical dropped blocks, mining-progress HUD, drifting voxel clouds, and changing daylight/sky illumination.
- Updated the simulation's internal rules version to 0.1-alpha.4.


## V0.1 ALPHA.10 — room-clock and terrain-update fix

- Matched sim.ts, moddio.json, Rapier timestep, movement integration, and in-game clocks to the 20 ticks/s measured in the live runtime. Adjusted hunger, starvation, regeneration, coyote time, jump buffer, cooldowns, notices, drop pickup delay, and day/night duration to retain real-time timings.
- Replaced one global 64×64 terrain collider with per-chunk colliders. Editing a block now rebuilds only dirty chunks (and edge neighbours) instead of regenerating the complete world collider in one simulation tick.
- Removed the redundant Rapier capsule collider from the player: the voxel controller remains authoritative for player-vs-block and player-vs-player checks, so the Rapier solver cannot modify the player pose. The kinematic body remains as the prediction/fingerprint anchor.
- Removed repeated programmatic focus attempts at load; keyboard/mouse interaction is activated by a real click, and the first movement key received by the iframe dismisses the start overlay immediately.
- Preserved the existing FPS profiler and renderer-side correction smoothing.


## Alpha 0.1.25 — inventory, textures, swimming and combat

- Added generated pixel-art atlas and item icons for blocks, tools, food and collected resources. Quick recipe icons use the same textures.
- Hardened inventory interactions: panel clicks and recipe buttons do not bubble into game input; inventory stays open while quick-crafting; mouse capture is not reacquired while a panel is open.
- Lowered inland lake water level to sea level and lowered lake floors; shore blocks and water surfaces now meet at the same surface height.
- Player sinks when submerged unless SPACE is held to swim upward.
- Added periodic cactus contact damage, red hurt flashes and local camera shake on damage.
- Left click / Mine can punch other players and wildlife; successful hits reduce health, flash red and apply deterministic knockback.
- Player punch ray uses actual block-hit distance so walls block attacks.

Validation: TypeScript files syntax-parsed; JSON manifests parsed; world-generation/water-height checks and ZIP integrity checks passed. Official modd.io build and two-client gameplay still require testing in the editor.


## Alpha 0.1.27 — Weather, Water, Breaking & Survival
- Added air bubbles to the HUD while underwater, linked to authoritative air state.
- Added animated repeating water texture and a block-crack texture overlay tied to the current mine target/progress.
- Added deterministic seed/time-based rain, storm clouds, darker night/rain cloud colors, rain streaks, and lightning flashes; all clients derive weather from the same seed and state time.
- Enlarged cloud silhouettes and increased player/animal knockback; hit animals flee more quickly.
- Added deterministic offshore islands in ocean basins while preserving chunk-coordinate generation.
- Removed the bottom-left runtime-profiler overlay from the player-facing page.
- Kept the existing fixed water surface height, water-flow queue, air drain/refill, sand falling, block-change chunk versioning, sun/moon cycle, and shadow mapping.


## Alpha 0.1.28 — FastNoise Lite, BVH and Yuka

- Integrated FastNoise Lite OpenSimplex2 into the world-generation fields with quantized samples and a bounded immutable profile cache.
- Integrated `three-mesh-bvh` accelerated raycasting and built BVH indexes for sufficiently large terrain chunk meshes; disposed the tree with the chunk geometry. The authoritative server voxel DDA stays intact.
- Integrated Yuka `Vehicle` + `ArriveBehavior` into client-only animal visualization to smooth animal motion between the authoritative modd.io states without changing server simulation or replicated data.
- Added pinned dependencies and official registry integrity hashes to `npm/package-lock.json`.


## V0.1 ALPHA.29 — combat, placement, collision and world-generation fixes
- Added descending critical hits and stronger bounded knockback against players and animals, plus player/player body-contact impulses.
- Replaced rain line streaks with textured water-drop particles and kept selected held-item rendering for local and remote players.
- Added rising-edge input sequence IDs to guarantee one block placement per right-click input action.
- Strengthened chunk cache invalidation and requeued unsupported sand after edits leave non-solid cells underneath.
- Added granite, obsidian, diamond ore, copper ore, diamond and raw copper with textures, generation, drops, mining requirements and item metadata.


## V0.1 ALPHA.32 — audio, postprocessing, navigation and full-stack inventory

- Added Howler.js 2.2.4 with local, bundled WAV sounds for mining, breaking, placing, jumping, damage, pickup, crafting, attacks, water, bubbles, rain and storms. Audio unlocks only after a real user gesture and ambient loops pause while the tab is hidden.
- Added `postprocessing@6.39.5` with a subtle low-cost vignette pass after Three.js rendering; resize and destroy handlers manage the composer target. Three.js is pinned to 0.186.0 to satisfy postprocessing's peer range.
- Integrated Recast Navigation JS (`@recast-navigation/core`, `@recast-navigation/generators`, and WASM 0.44.0) client-side. A small local navmesh is generated around the player and consulted for optional animal turn hints. Server-authoritative animal coordinates and deterministic sim are unchanged.
- Inventory-to-crafting transfers now move the full stack up to the destination stack limit rather than one item at a time; existing drag/drop and output actions remain connected to the authoritative sim.
- Added local Howler typing shim; all sound assets are bundled under `assets/sfx/` and no external URLs are used.
- Local syntax, dependency manifest/lock consistency and ZIP integrity are checked. Official modd.io CLI build, deterministic multi-engine test and live audio/effects test have not been run because dependencies cannot be installed in this environment.


## C33 — Death drops, respawn and footsteps
- Added authoritative death state, inventory/crafting-grid stack drops, and explicit Respawn action.
- Respawn restores player survival stats but starts with an empty inventory.
- Added 3D dropped item models and a 360-degree rain volume around the player.
- Added a local original footsteps WAV sample and grounded walking playback.
- Kept sand falling as block movement rather than an item drop.
- Increased drop capacity and skipped late-step damage/state updates for dead players.
- Tuned client-only postprocessing slightly.


## C34 — Crafting quantities, item splitting, break particles and water terrain

- Crafting output now repeats the recipe according to stack counts: four logs yield sixteen planks on one result pickup; ingredient stacks decrement by the number of recipe runs instead of being deleted whole.
- Quick-crafting buttons repeat while ingredients and inventory capacity allow.
- Click-select inventory transfers move one unit per target click; drag-and-drop remains whole-stack movement.
- Added deterministic visual block-break particle events replicated in simulation state and rendered in a bounded single draw call.
- Deepened lake/ocean/river beds and redesigned river cross-sections so water channels meet the bank at the waterline; water keeps its animated flow texture.
- Official modd.io build and multiplayer test still require validation in the modd.io editor.


## C35 — 3D items in player hands
- Replaced the flat icon planes used for many held items with the actual 3D item models already used by dropped items.
- Blocks remain cubes; pickaxes and sticks use tool-like geometry; apples and generic loot use 3D meshes; plants retain intersecting 3D planes.
- Local first-person hand and remote player avatars both update held models when the selected hotbar slot changes.
- Empty slots and dead players hide the held object; replaced models are removed and their geometries/materials disposed.
- Bumped UI, simulation and project title to Alpha 0.1.35.


## Alpha 0.1.41 (C40)
- Added optional Comlink terrain worker with synchronous deterministic fallback.
- Added a Dexie IndexedDB cache of immutable base chunks, with optional meshoptimizer encoding and raw-data fallback.
- Added greedy meshing for solid voxel faces, preserving individual geometry for plants and transparent water.
- Expanded the biome and resource set, including lava/magma, acacia, cherry, mangrove, bamboo and additional wood planks; added rabbit and fox mobs.
- Added third-person toggle (V), expanded postprocessing, animations, ice sliding, cave/terrain variety and original ambient music.
- Added/retained central safe spawn pad and a shared spawn finder for join/respawn.
- Security Check and published build still require confirmation in the official modd.io editor.
