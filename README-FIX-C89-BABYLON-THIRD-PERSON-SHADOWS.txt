HISTORICAL NOTE — describes ALPHA.89, not the active ALPHA.93 package. Babylon.js was added in ALPHA.89 and intentionally removed from the active runtime in ALPHA.93 to isolate the missing Security Check regression. The current package has only Three.js and Voxolith in Settings.

Moddcraft V0.1 ALPHA.89 — renderer update

1. Import the complete ZIP into modd.io, keeping the project structure intact.
2. Open Settings → Renderer and choose one of:
   - Three.js (default)
   - Voxolith WebGPU (experimental; requires WebGPU in the current browser/frame)
   - Babylon.js (experimental; uses its own WebGL2 context)
3. Shadow, textures, reflection, post-processing, quality and resolution controls remain manual. Changing renderers does not silently change those settings.

Fixes/features:
- Voxolith local third-person player has an independent tiny GPU vertex buffer so it updates with camera-interpolated position/yaw instead of the 30 Hz bulk entity stream; its ground shadow follows that same pose.
- Voxolith corner/ledge ambient occlusion was strengthened. This is block-local shading plus character/animal contact shadows, not full dynamic sun-shadow mapping across every world block.
- Three.js uses PBR block materials, ACES tone mapping and refined directional soft shadows.
- Babylon.js 9.39.0 is a third selectable renderer. It reuses existing voxel chunk geometry and the original block texture atlas, uses PBR materials/softened directional shadow maps, and supports optional FXAA / restrained bloom. Entity models are simplified block models in this first backend. Three.js remains the fallback if Babylon initialization fails.

Validation completed:
- TypeScript transpilation checks on client/main.ts, client/renderer.ts, client/babylon-renderer.ts and client/voxolith-webgpu-host.ts.
- JSON parse and dependency/lockfile consistency checks.
- ZIP integrity and comparison of image/audio/asset files against ALPHA.88.

Not validated in this environment: a real published modd.io session, a WebGPU GPU render, a Babylon/WebGL2 hardware run, or a mobile-device test. In particular, confirm Babylon's visual results and switching behavior after import.
