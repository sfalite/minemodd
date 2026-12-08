MODDCRAFT — COLLISION EDGE + STARTUP INPUT FIX

Files in this overlay
- sim.ts (replace the project-root file)
- main.ts (replace client/main.ts)

What changed compared with the previous patch
- The previous patch welded the terrain vertices but omitted Rapier's TriMeshFlags.FIX_INTERNAL_EDGES. Vertex sharing alone does not clamp contact normals across adjoining triangles. This version passes that specific Rapier flag to ColliderDesc.trimesh, which is intended to reduce incorrect bumps on triangle edges, especially on flat surfaces.
- Gameplay input remains neutral until the game has a valid state AND the player activates it with a real user gesture. This makes CLICK TO PLAY / CLICK TO RESUME functional rather than decorative and avoids trying to force window focus inside the modd.io sandbox.
- Keeps the single terrain collision mesh and cooldown-controlled hop. It does not enable sendEveryBeat.

How to apply
1. Extract the ZIP.
2. Replace sim.ts at the project root.
3. Replace client/main.ts with the included main.ts.
4. Recompile/reimport BOTH the client and simulation in modd.io.
5. On the first screen, click CLICK TO PLAY once. When returning from another tab, click CLICK TO RESUME if it appears. Test WASD/Space and walk across flat ground and terrain with different heights.

Validation
- The current patched simulation passed `moddio test --no-engines`: 18,365 frame hashes compared, 0 mismatches.
- A local `moddio dev` run built/started with no reported compilation error.
- This validates deterministic simulation and client build, NOT live movement in the user's published game. The published game still needs a gameplay confirmation; no claim is made that the teleport is definitively gone before that.
- No GitHub files were changed and nothing was published.
