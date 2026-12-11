# Moddcraft V0.1 ALPHA.98

Multiplayer voxel-survival sandbox for the modd.io SDK. The ZIP contains the complete source project and original assets; it does not contain `node_modules` or a prebuilt bundle.

## Renderers in this recovery build

- **Three.js WebGL** is the default renderer with runtime-generated normal/roughness/metalness atlas maps, a half-float procedural HDRI environment for image-based lighting, ACES tone mapping, higher-quality shadows, SSAO, bloom, vignette and SMAA.
- **Three.js WebGPU** is available as a separate manual option. It shares the PBR scene, uses Three.js r186 `RenderPipeline`/TSL for bloom + FXAA, applies ACES/output color management, and falls back to WebGL if WebGPU or TSL post-processing fails.
- **Voxolith WebGPU compatibility renderer** provides the experimental WebGPU terrain/atmosphere path through the local snapshot bridge; it is not the upstream Voxolith raymarching engine.

The Babylon.js renderer remains excluded from this recovery build to preserve the confirmed working Security Check path. The official modd.io CLI 0.13.4 bundles the client into one JavaScript output without enabling esbuild code-splitting, so the previous literal dynamic import did not guarantee a separate lazy chunk. Removing that dependency graph is the cleanest way to test whether it was contributing to the missing hosted review or an oversized client bundle. This is an isolation step, not proof that Babylon alone caused the platform issue.

## SDK layout

- `moddio.json` explicitly identifies `sim.ts`, `server.ts`, and `client/index.html`; the project keeps the 16-player room limit.
- `sim.ts` is the deterministic rules entry point and declares the 20 Hz simulation tick rate.
- `client/index.html` loads the bundled client entry as `main.js`, as expected by the SDK.
- `npm/package.json` and `npm/package-lock.json` contain the third-party game libraries used in the active client/simulation path.
- The root `package.json` pins the official `moddio` CLI/SDK dependency to `0.13.4`.

## Validation status

Static TypeScript syntax, manifest/package JSON, dependency paths and ZIP integrity are checked before delivery. A browser with a supported GPU is still needed to confirm the visual output, memory use and WebGPU driver behavior. The hosted modd.io Security Check is not triggered by editing local source; the user previously confirmed that the ALPHA.97 recovery package restored it, and this graphics update keeps that package's SDK entry-path structure.
