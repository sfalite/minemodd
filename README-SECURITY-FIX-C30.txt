MODDCRAFT ALPHA 0.1.30 — SIMULATION DEPENDENCY ISOLATION

Findings and changes
- Audited the entire C29 archive: moddio.json, package manifests/lockfile, server.ts, sim.ts, worldgen.ts and every client TypeScript module.
- Found a new dependency in the authoritative sim import graph: worldgen.ts imported FastNoise Lite and kept mutable class instances in a module-level LRU Map. This was not part of the C23 version the user confirmed passed the platform's Security Check. It is a plausible determinism/replay risk because the cache is outside serialized simulation state.
- Removed FastNoise Lite from worldgen.ts. Authoritative terrain fields now use stateless hash/value noise, whose output depends only on seed + coordinates + scale + salt. Terrain remains procedural and deterministic, including oceans, lakes, rivers, islands, biomes, caves, ore and vegetation.
- Kept the fastnoise-lite dependency and use it only in client/visual-noise.ts for decorative cloud height/size variation. sim.ts does not import that module, directly or transitively.
- Kept three-mesh-bvh and Yuka confined to client/renderer.ts. The sim continues to import the existing Rapier deterministic package and bitECS.
- Verified npm/package.json equals the root dependency section of npm/package-lock.json. Root CLI pin remains moddio 0.13.0 and moddio.json retains the existing game slug minemodd.

Local validation
- TypeScript syntax/strip check for every source TS file.
- JSON validation of moddio.json and package manifests/lockfile.
- Static check that sim.ts -> worldgen.ts no longer reaches fastnoise-lite; restricted nondeterministic APIs absent in sim.ts/worldgen.ts/server.ts.
- Deterministic terrain probe repeats chunk bytes for positive/negative coordinates.
- Archive integrity check.

Unverified
- The official `moddio test`, `moddio play`, and `moddio publish` were not run because this environment cannot resolve registry.npmjs.org. The platform-owned Security Check panel cannot be forced by source code; this change removes the strongest new simulation dependency/rollback risk found in the C29 source, but the panel must still be confirmed in the actual editor.

No GitHub changes and no publish performed.
