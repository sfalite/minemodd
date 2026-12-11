# Moddcraft V0.1 ALPHA.97

Multiplayer voxel-survival sandbox for the modd.io SDK. The ZIP contains the complete source project and original assets; it does not contain `node_modules` or a prebuilt bundle.

## Renderers in this recovery build

- **Three.js** is the default WebGL renderer with PBR materials, shadows and post-processing.
- **Voxolith WebGPU compatibility renderer** provides the experimental WebGPU terrain/atmosphere path through the local snapshot bridge; it is not the upstream Voxolith raymarching engine.

The Babylon.js renderer is intentionally excluded from this recovery build. The official modd.io CLI 0.13.4 bundles the client into one JavaScript output without enabling esbuild code-splitting, so the previous literal dynamic import did not guarantee a separate lazy chunk. Removing that dependency graph is the cleanest way to test whether it was contributing to the missing hosted review or an oversized client bundle. This is an isolation step, not proof that Babylon alone caused the platform issue.

## SDK layout

- `moddio.json` explicitly identifies `sim.ts`, `server.ts`, and `client/index.html`; the project keeps the 16-player room limit.
- `sim.ts` is the deterministic rules entry point and declares the 20 Hz simulation tick rate.
- `client/index.html` loads the bundled client entry as `main.js`, as expected by the SDK.
- `npm/package.json` and `npm/package-lock.json` contain the third-party game libraries used in the active client/simulation path.
- The root `package.json` pins the official `moddio` CLI/SDK dependency to `0.13.4`.

## Validation status

This build removes the Babylon dependency from the active bundle graph and cleans up the manifest/metadata. Local static checks and ZIP integrity are run before delivery. The platform-hosted Security Check still requires the modd.io publication/review service; it cannot be confirmed without that remote workflow.
