MODDCRAFT V0.1 ALPHA.79 — VOXOLITH OCCLUSION, ANIMAL FACES, SHADOWS AND STRICT FPS GATE

Voxel visibility
- Neighbouring full blocks keep their exposed faces beside plant/sprite/prop voxel IDs that are drawn as non-cube geometry. This prevents the terrain behind plants, torches, mushrooms, bamboo, lichen, crystal and lattice from being culled and becoming invisible.

Animal models
- The muzzle, eyes and ears now use the actual head center as their local origin. Previously they were placed from the animal's body center, so the facial features could appear behind the head and make the animal look backwards.
- The visual yaw is derived from the authoritative direction vector so body orientation, face features and walking direction use the same heading.

Voxolith-compatible WebGPU visuals
- Added a small alpha-blended radial contact shadow under visible players and nearby animals. The shadow reuses the world depth buffer, so it is hidden by nearer blocks rather than painted over walls.
- Slightly refined ambient brightness, bloom/contrast balance and vignette while keeping the source texture atlas and all source texture files unchanged.
- The host remains a local WebGPU compatibility renderer with Voxolith-inspired atmosphere/materials; it is not the complete upstream Voxolith renderer.

Automatic graphics adjustment
- The quality tier can be reduced only after measured FPS stays below 15 for at least 8 seconds, with a 12-second cooldown.
- The WebGPU internal resolution can be reduced only if measured FPS is below 15 and at least 10 completed GPU timings exceed approximately 66.7 ms; a small 4% step is rate-limited to once per 8 seconds.
- Automatic quality recovery is disabled to avoid quality oscillation or upgrades/downgrades in normal play. The reduced tier/scale persists until the game is restarted.

Validation boundaries
- Texture source files were not edited. Source syntax transpilation, JSON parsing, and archive integrity are checked locally.
- No live modd.io run or physical GPU session is available here, so the appearance, WGSL acceptance on Edge and actual FPS must be confirmed after import.
