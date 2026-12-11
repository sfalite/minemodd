## ALPHA.98 — Three.js PBR, procedural HDRI, WebGPU-native post-processing

- Added runtime-generated normal, roughness and metalness atlases to the existing block atlas; original texture assets remain unchanged.
- Added a procedural half-float equirectangular HDR environment map for image-based lighting, rotated and dimmed according to the simulation day/weather.
- Improved ACES tone mapping consistency, sRGB/linear color-space handling, high-tier shadow-map resolutions, SSAO, bloom and anti-aliasing.
- Converted player/hand/animal materials to MeshStandardMaterial and water to MeshPhysicalMaterial for more realistic light response.
- Added an explicit Three.js WebGPU renderer option. It uses Three.js r186's RenderPipeline + TSL bloom/FXAA; WebGPU initialization errors fall back to stable WebGL, and TSL post-processing errors fall back to direct WebGPURenderer rendering.
- Kept the ALPHA.97 manifest entry paths and root CLI version unchanged, and retained Babylon.js exclusion to avoid disturbing the working Security Check path.
- Original images, textures, sounds and music are not edited.

Validation notes: static TypeScript syntax, import-path/configuration checks and archive integrity were checked. A real WebGL/WebGPU GPU session and the modd.io hosted Security Check cannot be launched from this workspace, so visual output/performance remains to be confirmed after import.
