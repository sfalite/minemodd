HISTORICAL NOTE — Moddcraft ALPHA.92

ALPHA.92 removed the explicit `sim`, `server` and `client` entry-point fields from `moddio.json` and added local CLI scripts. ALPHA.93 supersedes that configuration: it restores `sim.ts`, `server.ts` and `client/index.html` in the manifest and removes the root CLI scripts/Node engine declaration so this project can be imported without a local Node.js installation.

ALPHA.93 also removes `@babylonjs/core` and the Babylon adapter from the active runtime, because the Security Check stopped appearing after Babylon.js was introduced. The active renderer choices in ALPHA.93 are Three.js and Voxolith.

The actual hosted Security Check is platform-owned and could not be executed from this environment. ALPHA.93 removes the likely regression sources and passes static checks, but the hosted panel must still be observed after importing the package.
