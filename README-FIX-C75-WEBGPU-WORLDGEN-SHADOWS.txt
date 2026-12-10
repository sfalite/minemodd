Moddcraft C75 — startup performance, smoother terrain, faster Three.js shadows

WebGPU startup frame cost is now a quality signal, not a hard promotion rejection. After three measured terrain frames, a slow warm-up batch lowers the internal render scale to a low-power floor (0.28) and continues validating frames. Actual shader compilation errors, GPU validation errors and device loss still fall back to Three.js/WebGL. Promotion only happens after consecutive validated terrain frames.

The Three.js shadow scheduler now invalidates `renderer.shadowMap.needsUpdate` directly, including when a nearby chunk mesh is installed, and also refreshes the alternate Three.js WebGPU renderer when present. This fixes delayed shadows when `shadowMap.autoUpdate` is disabled for performance.

Terrain is less noisy and more organized: lower warp amplitude, reduced high-frequency detail, softer mountain spines and ravines, less pronounced dunes and volcanic uplift. The deterministic absolute-coordinate field and spawn plateau are preserved. Cache namespace is C75. Texture source files, atlas dimensions and sampling are unchanged.

Validation is static in this environment; no live modd.io match or physical GPU runtime test was available.
