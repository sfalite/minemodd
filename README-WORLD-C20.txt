MODDCRAFT — ALPHA 0.1.20 (C20)

This package introduces an infinite horizontal chunk world and world rendering optimizations.

CHANGES
- Terrain is generated in deterministic 8×8 chunks from a shared world seed and world coordinates. There is no east/west/north/south map boundary. The build height remains 32 blocks.
- Hills, biomes, tree cover, caves and coal are generated consistently at chunk edges.
- Player edits are saved separately by chunk/index, so chunks can be unloaded and regenerated without restoring mined or replaced blocks. Generated voxel arrays remain in a local WeakMap side-cache, not the replicated state, reducing unnecessary snapshot/network data.
- The renderer streams chunks around the local player, builds at most three chunk meshes per display frame, unloads distant meshes and data, and uses frustum culling.
- Cloud material is pure white and opaque; shapes and sizes vary, and clouds follow the camera into newly generated areas.
- Stone can be broken by hand in eight seconds but yields no drop. Coal ore remains pickaxe-only.
- Dropped items retain Rapier physics; terrain colliders are generated around drops instead of around every chunk.
- The modd.io SDK shared-world prediction and immediate-input configuration remain enabled; the simulation still runs at 20 ticks/s. The shared state carries the world seed, edited blocks, per-chunk versions, players and drops rather than generated chunk buffers.

IMPORT
1. Keep a backup of the current project.
2. Import the full ZIP into modd.io, preserving the root-level worldgen.ts and sim.ts, client/, npm/ and moddio.json.
3. Recompile the client and simulation. Confirm V0.1 ALPHA.20 and WORLD C20 in the profiler panel.
4. Test walking across chunk borders in both directions, mining/replacing blocks then leaving and returning, two players in one room, dropped-item collisions, and performance on phone and PC.

STATUS
The package passed static source, JSON, ZIP and deterministic chunk checks in this environment. The official modd.io build and live multiplayer have not been run here. No GitHub edit or publish was made.
