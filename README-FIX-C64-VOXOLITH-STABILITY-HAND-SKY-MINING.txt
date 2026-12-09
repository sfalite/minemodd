Moddcraft C64 — renderer latch, viewmodel and block-mining texture

Renderer transition stability
- WebGPU's primary latch is no longer gated by a recent-frame timestamp. Once three validated terrain frames complete, chunk remeshes and temporary invalid-camera/snapshot windows retain the last complete WebGPU image.
- The renderer makes its primary decision from one function, instead of combining it with a second per-frame availability query; the latched selector no longer depends on ephemeral frame/snapshot references. Explicit disable, device loss, uncaptured GPU errors, queue validation errors, shader/pipeline failure and fatal chunk-build errors still expose Three.js/WebGL.
- A real fatal error is not automatically retried in a loop. Use the in-game retry action after the error has been corrected.

First-person hand
- Local-player hand/tool vertices are uploaded to a dedicated buffer.
- A dedicated depth texture lets the fingers and held item occlude each other, while the viewmodel remains visible over nearby world geometry.
- The viewmodel follows camera right/up/forward, includes sleeve, cuff highlight, palm, thumb, knuckle ridge, finger tips and hand swing/hurt tint.

Block breaking texture
- The renderer forwards the generated 32x32 transparent pixel-art crack canvas to the WebGPU host.
- The WGSL shader samples this texture with textureSampleLevel, so no implicit-derivative call is made inside a non-uniform mining branch.
- Texture alpha controls the visible crack lines and mining progress gradually reveals additional segments.
- X/Z values may be negative in the infinite world; only invalid/negative vertical positions are rejected.

Voxolith-inspired atmosphere/materials
- More layered projected cloud noise, cirrus and middle-deck clouds, night nebula tint, twinkling stars, sun rays and a lunar halo.
- Maintains distance/storm haze, emissive block response, animated water/lava and GPU post-processing.
- This remains Moddcraft's native WebGPU compatibility renderer with Voxolith-inspired features, not the full upstream Voxolith renderer source package.

Validation limits
- TypeScript syntax and strict checks are run for the bridge/WebGPU host.
- This environment cannot perform the final browser/GPU integration test. Import the complete ZIP into modd.io and confirm WebGPU promotion, mining overlay, hand and atmosphere in a real supported browser.
