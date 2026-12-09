C51 notes
- WebGPU textured terrain now receives the generated block atlas via `setVoxolithTextureAtlas`.
- Fixed-world cloud puffs are passed to the WebGPU host once through `setVoxolithClouds`, not recalculated relative to the camera.
- Clouds share the WebGPU terrain depth buffer and are hidden behind solid blocks.
- Three.js/WebGL remains the fallback; the upstream Voxolith package is not vendored into the Modd.io build.
- Import the ZIP and run the official modd.io build/Security Check before publishing.
