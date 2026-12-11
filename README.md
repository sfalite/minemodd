# Moddcraft V0.1 ALPHA.96

Multiplayer voxel-survival sandbox for the modd.io SDK. The ZIP contains the whole source project and original assets; it does not contain `node_modules` or a locally built bundle.

## Renderers

- **Three.js** is the default WebGL renderer with PBR materials, shadows and post-processing.
- **Voxolith WebGPU** is a local compatibility renderer with a snapshot bridge and Voxolith-inspired atmosphere/material shading; it is not the upstream Voxolith raymarching engine.
- **Babylon.js** is a third, selectable WebGL2 renderer. It reuses voxel chunk geometry and the original texture atlas. Its code is loaded only when selected, and it imports individual Babylon modules rather than the package-wide barrel.

Renderer selection remains manual. Texture and audio assets were preserved from ALPHA.94.

## SDK layout

- `moddio.json` uses the current documented metadata keys and targets the existing game slug `minemodd`.
- `sim.ts` contains deterministic world/player rules.
- `server.ts` contains optional server hooks.
- `client/index.html` and `client/main.ts` are the client entry points.
- `npm/package.json` and `npm/package-lock.json` list and pin third-party libraries used by the client/simulation.
- The root `package.json` restores the modd.io SDK/CLI dependency and standard `dev`, `test`, `play`, and `publish` scripts.

## Security Check status

The previous project-level audit for ALPHA.95 is preserved in `SECURITY-CHECK-AUDIT-ALPHA95.txt`. ALPHA.96 updates the root CLI dependency to `moddio@0.13.4`. Static source checks are not the same as the hosted modd.io Security Check. The current official SDK workflow starts the platform's automatic review when a version is successfully built and submitted through `moddio publish`; changing a source ZIP alone cannot command the hosted panel to appear. This environment cannot authenticate to the user's modd.io account or run the hosted review, and npm registry DNS was unavailable during this audit.


## ALPHA.96 — CLI update

The root development dependency is pinned to `moddio@0.13.4`, matching the latest published version verified in the official npm registry on December 10, 2026. The local scripts remain `dev`, `test`, `play`, and `publish`. This dependency update does not itself publish the game or trigger the modd.io-hosted Security Check.
