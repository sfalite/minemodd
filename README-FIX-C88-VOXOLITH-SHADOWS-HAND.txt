Moddcraft V0.1 ALPHA.88 — Voxolith shadow/hand fix

Changes
- Contact shadows for players and wildlife are positioned on the nearest solid voxel surface below the entity, rather than assuming entity Y is an exact ground height.
- Contact shadows have stronger but soft-edged alpha, a slight surface offset and increased depth bias to reduce z-fighting. Exposed world faces also use lightweight local voxel occlusion near ledges and joins.
- Shadow vertices refresh each accepted camera frame so moving entities do not leave their contact shadows behind at the world-mesh 30 Hz update rate.
- First-person hand and held-item vertices are now built/uploaded separately at the camera-frame cadence. The larger entity/world stream remains throttled to preserve CPU performance.
- Original texture assets are unchanged.

Scope note
The Voxolith compatibility renderer implements contact shadows under players and wildlife plus inexpensive local voxel occlusion. This is not a full dynamic sun-shadow map projecting long shadows from every terrain block, tree or building.

Checks
- Standalone TypeScript semantic check on client/voxolith-webgpu-host.ts: no diagnostics.
- moddio.json and package.json parse successfully.
- ZIP integrity check is performed after packaging.
- No live modd.io/WebGPU game session or physical phone test was available, so visual behavior must still be verified in the game.
