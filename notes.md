Moddcraft ALPHA.93: recovery package after the Security Check stopped appearing following the Babylon.js integration. Removed the @babylonjs/core dependency and adapter, restored explicit sim/server/client manifest paths, and removed the root CLI/scripts/Node engine declaration so importing the package does not require local Node.js. Three.js and Voxolith remain available, the original asset files are unchanged, and the hosted Security Check cannot be executed from this environment.

Moddcraft ALPHA.92: manifest cleanup for the current modd.io SDK and helper scripts for official CLI dev/test/publish. Hosted review still requires a successful `moddio publish` after CLI login. This environment could not resolve registry.npmjs.org (`EAI_AGAIN`), so official test/publish were not run.

Moddcraft ALPHA.91: simulation ruleset version bumped from stale alpha.56 to alpha.91; root CLI dependency uses the latest official release channel; documented moddio.json player/tick fields retained. Static checks passed, but the hosted Security Check remains unverified because registry DNS access was unavailable.

Moddcraft C74: WebGPU warm-up cost now triggers a single adaptive internal-resolution reduction rather than a startup rejection. Worldgen has calmer plains, gentler small-scale relief, softer ridges/ravines, and a fresh C74 terrain cache. Moddcraft Alpha 0.1.56 (C56)

- Corrected WebGPU atlas rows to match the shared 8×21 texture atlas.
- Uses conservative camera/frustum culling for steep pitch angles, preserving sky frames after terrain has been validated.
- Expanded world content with redwood forest, wolf/deer mobs, tuff, dripstone, sculk, glow lichen, amethyst clusters, beetroot and related item metadata/textures.
- Three.js/WebGL remains the safe fallback. The upstream Voxolith renderer package is not bundled; the local WebGPU compatibility host follows its snapshot bridge.
- Local checks performed: TypeScript syntax for implementation files, isolated types for worldgen/mesh/textures/bridge/host, deterministic chunk generation across positive/negative coordinates, JSON validation and ZIP integrity.
- Not verified here: official Modd.io build, Security Check, or published multiplayer runtime.

ALPHA.88: Voxolith contact shadows now sample the solid voxel surface beneath entities and refresh per frame; first-person hand/tool vertices update independently per frame to prevent camera-relative jitter. Textures unchanged. Live GPU visual validation remains pending.

ALPHA.90: security/initialization hardening. Removed FastNoiseLite from the authoritative `sim.ts` → `worldgen.ts` dependency graph by restoring stateless hash/value noise. Babylon.js is now dynamically loaded only when explicitly selected so its optional module does not execute during default Three.js/Voxolith startup. Audited sim/server restricted APIs and package/config references. Official modd.io CLI/review could not run because registry DNS resolution failed; live Security Check is still unverified.
