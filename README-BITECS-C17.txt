MODDCRAFT — BIT ECS C17 (ALPHA 0.1.17)

Full project package for manual import. No GitHub repository was edited and no game was published.

What changed from C16
- Kept the C16 player ECS layer: position, velocity, input, vitals and stable player IDs.
- Added a per-simulation bitECS registry for dropped items. Every item drop has an ECS entity with active state, stable drop ID, item type, Rapier body handle, position (x/y/z) and age.
- `spawnDrop` registers the item in both bitECS and the plain `state.drops` render snapshot. When the 192-drop cap evicts an item, both its ECS entity and Rapier body are removed.
- The simulation queries ECS entities each tick to update item position from Rapier, advance age, attempt pickup, expire old items and remove collected/expired entities.
- Client-facing `state.drops` remains a plain data snapshot, keeping the renderer/network shape unchanged. If a state object is reconstructed, the non-serializable ECS registry is rebuilt from the plain dropped-item records.
- Blocks remain stored in `Uint8Array` chunk/world storage. No entity is allocated for every voxel; only interactive, independently simulated drops are ECS entities.

Architecture
- bitECS: identity/data and query-driven lifecycle for players and dropped items.
- Rapier: physical motion/collisions of dropped-item rigid bodies.
- Three.js: drawing the world and dropped item representations.
- modd.io SDK: networking and simulation host.

Validation notes
- This is a staged integration, not a full ECS rewrite. It does not guarantee an FPS increase or independently fix teleport/input/network problems.
- The archive can be checked for integrity and TypeScript syntax can be checked locally, but the official modd.io dependency build and a live multiplayer session still need testing after import.

Import
1. Back up the current project.
2. Import the complete ZIP and preserve `moddio.json`, `sim.ts`, `server.ts`, `client/` and `npm/` at the project root.
3. Rebuild the client and simulation in modd.io.
4. Confirm `V0.1 ALPHA.17` and `BIT ECS C17`.
5. Test mining blocks, collecting drops with an inventory slot available, stacking items, despawning/expiry, and two clients collecting nearby drops.
