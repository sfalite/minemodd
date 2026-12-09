Moddcraft Alpha 0.1.52 (C52) — WebGPU black screen fallback

Issue: with the optional WebGPU path enabled, the scene could become transparent in Three.js before the WebGPU host had submitted usable terrain geometry. If the host had only empty/non-visible buffers, the background and blocks appeared black while entities remained visible.

Fixes:
- Atlas must be uploaded successfully before WebGPU can become the visible terrain layer.
- A frame must contain at least one non-empty visible chunk and nonzero vertices.
- Camera matrices must contain finite values; visible chunk bounds must project into the WebGPU viewport.
- Empty, stale, invalid, or failed WebGPU frames leave Three.js/WebGL terrain enabled.
- The frustum is refreshed from the current camera matrix rather than potentially stale chunk state.
- A runtime WebGPU failure hides the experimental canvas and returns to the normal renderer.

Voxolith status: the package contains Moddcraft’s optional WebGPU compatibility host and bridge protocol. It does not vendor the complete upstream Voxolith renderer. WebGL remains the safe default/fallback.

Validation: isolated TypeScript type check for voxolith-bridge.ts and voxolith-webgpu-host.ts, whole-project TypeScript syntax transpilation, JSON parse checks, and ZIP integrity check completed locally. The official modd.io build, Security Check and live browser render test remain unverified.
