Moddcraft C73 — WebGPU startup and AMD/GCN recovery

The previous startup timeout had two independent ways to persist:
1. The player-centred snapshot could already exist in cache with the correct byte length but contain only zeros. The old bootstrap only regenerated when the key was missing, so it could send a syntactically-sized but unrenderable chunk forever.
2. The renderer required the full texture atlas upload before drawing anything, even though a neutral 1×1 fallback texture had already been created. A delayed/failed external-image upload could keep the startup validation gate closed.

Changes in C73:
- Validate the actual player-chunk payload for non-air voxels, regenerate a bad cache payload, and replace the invalid snapshot instead of skipping repair when a key exists.
- Host rejects zero-filled snapshots because generated chunks include bedrock.
- Added a top-surface recovery mesh for non-empty chunk data if the normal face builder unexpectedly returns zero vertices.
- Neutral GPU atlas is render-ready immediately; real atlas upload retries on subsequent frames and swaps in without requiring a device restart.
- Send camera frames while the host requests snapshots even if capability status briefly changes during initialization.
- Restrict pre-promotion snapshots to the player chunk and its immediate neighbours; cap GCN/Vega-like hardware at low render scale and reduce distant cloud/animal geometry.
- Status diagnostics now distinguish actual texture upload from fallback-atlas readiness and include received/accepted/rejected snapshot counts.

Validation performed: TypeScript syntax checks, strict type-check for the WebGPU host and bridge, JSON validation, and ZIP integrity. No live modd.io session or physical GPU test was available, so the runtime still needs confirmation in the target browser.
