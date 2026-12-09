Moddcraft Alpha 0.1.47 — chunk worker meshing, screen state and AI bridge

- Added Mistreevous behavior trees for client-only mob animation intent; actual mob positions and combat remain server-authoritative.
- Added XState screen presentation machine for playing/inventory/menu/dead transitions.
- Batched cloud puffs into one Three.js InstancedMesh to reduce draw calls.
- Moved voxel sampling, solid/water mesh generation and base-terrain generation to a Comlink module worker when supported. Mesh uploads and raycast BVH generation are paced/deferred; the sync builder remains an environment fallback.
- Included an optional Voxolith host bridge and low-frequency local world snapshots. Upstream Voxolith packages are not yet available from npm and require Bun/Vite plus WebGPU; this package does not pretend to bundle the upstream renderer. Three.js/WebGL remains the production fallback.
- Added fixed dependencies mistreevous 4.3.1, xstate 5.33.5, and lotto-draw 1.0.2.
- Official Modd.io build and Security Check have not been run in this environment because package registry access was unavailable.
