## ALPHA.113 — Natural worlds, ecology, survival, shaders and multiplayer

- Made forests more organic with deterministic grove density and broad clearings, keeping generation repeatable across chunk boundaries.
- Expanded the wildlife ecosystem: wolves and foxes hunt suitable small animals, bears hunt larger prey, prey species flee, and owls are more active at night. Wildlife respawning has more retries, valid-surface checks and a bounded population cap.
- Added survival hydration: thirst drains over time, sprinting and swimming increase consumption, dehydration slows the player and eventually deals damage, and **F** drinks near water. Some foods also restore hydration.
- Improved water movement: the player slowly sinks when not swimming, **Space** adds upward swimming force, and **Ctrl** dives faster. The underwater view remains dark blue.
- Player names use clean white labels in Three.js and the Voxolith WebGPU compatibility renderer. Hybrid Global Illumination now has a dedicated bounce-light contribution independent of the day/night hemisphere light.
- Improved multiplayer input robustness with movement/angle validation and stale-input release; pending drink actions cannot fire after a background-tab pause.
- Preserved the existing Three.js PBR block shader, textures and audio files. Three.js, Voxolith, Yuka and Rapier dependencies remain in place.

Validation is source-level: TypeScript syntax/transpilation, local imports, JSON/lockfile consistency, deterministic chunk generation and original media hashes were checked. A live modd.io browser session and GPU gameplay test were not run in this environment.

## ALPHA.110 — Main server menu, slower walking, sprint/crouch and attack recharge

- Added the uploaded Moddcraft logo to a full-screen start menu with a repeating dirt-block texture created by the game's own atlas texture painter.
- The title screen contains only the modd.io server browser: platform regions, Quick Play, New Server, refresh and the current room's Play action. Picking the current server starts gameplay; joining a different room uses the platform's room switch API.
- Reduced base walking speed from 6.2 to 4.25 world units/sec. Hold **Shift** to sprint at 5.9 units/sec; hold **Ctrl** to crouch at 2.1 units/sec, lower the camera, and use a 1.5-block collision height. Standing up is blocked when there is not enough vertical clearance. Crouching and sprinting states replicate to remote players.
- Increased the player/mob melee recharge window to 0.6 seconds and added a sword-shaped progress indicator above the crosshair while the server-replicated attack cooldown is active.
- Preserved the complete Three.js/PBR block shaders, graphics presets, wolf behavior, added content and original music tracks.
- Manifest/simulation version bumped to ALPHA.110. The uploaded logo is stored at `assets/ui/moddcraft-logo.png`.
## ALPHA.109 — Wolves, new blocks/items and melodic music

- Attacked wolves now target the attacker, chase for up to 25 seconds and bite for 2 HP on a cooldown; added wolf fang drops.
- Added calcite/deepslate materials, ore deposits (salt, tin, rose quartz), dark oak trees and beehives, plus decorative blocks such as smooth sandstone, terracotta, prismarine, sea lantern, marble bricks and polished basalt.
- Added resource items and quick-craft recipes for tin ingots/blocks, deepslate bricks, honey bottles and dog treats. Honey and treats restore hunger. Craft-grid preview recognizes the added block recipes.
- Integrated three new original melodic music pieces in a sequential playlist with fade-ins; rain and storm remain separate ambience/SFX loops. No Minecraft soundtrack music is copied.
## ALPHA.108 — Sharper reflections and more realistic water

- Fixed the visible blur in Ultra/Extreme SSR by disabling the SSR blur pass and using a higher reflection-buffer resolution (86% for Ultra; full drawing-buffer resolution for Extreme). Three.js documents the blur option as enabled by default and documents resolutionScale=1 as full quality.
- Ensured the new SSR resolution scale is set before pass size allocation, and reallocated targets when the graphics tier changes; this avoids the old low-resolution target surviving a profile switch.
- Limited screen-space reflection output to streamed water meshes so rough voxel blocks do not receive an artificial mirror-like/soft overlay. The water selection is refreshed as chunks stream in and out.
- Added low-strength output sharpening after tone mapping to restore crisp reflected silhouettes without applying temporal blur.
- Increased the dynamic reflection cubemap to 512 px (Ultra) and 1024 px (Extreme), with more frequent refresh and finer water normal detail at high tiers.
- Improved physically based water roughness, clearcoat and reflectivity; the original block atlas and full PBR block shader are unchanged.
- Bumped manifest/simulation version to ALPHA.108. No original textures, audio, world generation, mobs or items were changed.
## ALPHA.107 — Fix dynamic irradiance NaNs (root cause of black world)

- Fixed the SH LightProbe type mismatch introduced in ALPHA.102: spherical-harmonic coefficients are `THREE.Vector3`, but the irradiance update passed `THREE.Color` to vector math. This could produce `NaN` lighting values and make PBR materials render black. Color values are explicitly mapped from r/g/b to x/y/z.
- Added a defensive guard that zeros any non-finite SH coefficient before the probe is used.
- Kept the full block PBR shader and foliage-wind injection intact; no shader simplification or media changes.
- Bumped manifest and simulation version to ALPHA.107.
## ALPHA.106 — Restore rich block shader without undoing black-world safeguards

- Restored the block material's custom foliage-wind shader so atlas tiles for leaves, flowers and grass move subtly with the wind; stone, wood and terrain stay rigid.
- Kept the full PBR block material: original atlas, generated normal/roughness/metalness atlases, vertex colors, roughness response to weather and environment lighting remain enabled.
- Kept ALPHA.105 recovery protections: Three.js WebGL starts first, experimental renderer selection is manual, post-processing starts disabled, and fallback rendering restores opaque sky and terrain color writes.
- Bumped manifest and simulation version to ALPHA.106. No original textures, audio, world generation, mobs or items were changed.
## ALPHA.105 — Whole-world black screen recovery

- Reset graphics persistence to `moddcraft.graphics-settings.v4`; no renderer is restored from local storage. Every load explicitly starts on Three.js WebGL, and the experimental Voxolith canvas is hidden unless manually selected.
- Post-processing starts disabled for this recovery build, so the base Three.js scene is drawn directly before players opt into bloom/SSAO/SMAA/SSR. All post-processing controls and implementation remain available.
- Removed the custom `onBeforeCompile` foliage injection from the shared terrain material because it changed the shader program used by every block/chunk; the standard Three.js PBR shader is used again.
- Added a stable-WebGL visibility guard and opaque sky/block-write restoration on the direct-render fallback path.
- No original textures, audio, world-generation rules, mobs, items, or simulation logic were changed.
## ALPHA.104 — Black world hotfix

- The Three.js world now stays visible unless Voxolith is explicitly selected in Settings; a stale/late WebGPU host can no longer hide the terrain or force a transparent black canvas.
- Reset graphics preference storage to v3 so stale Ultra/Extreme and experimental renderer selections from older releases are not restored. The game starts at Medium with Three.js WebGL.
- Disabled the new irradiance probe by default; it remains available as an opt-in setting.
- Corrected voxel block PBR metalness to a non-metallic value suitable for dirt, stone, wood, foliage and similar materials, helping prevent near-black reflections.
## ALPHA.103 — Black-world recovery and stable renderer startup
- Fixed a black/transparent world after upgrade by resetting renderer persistence to the stable Three.js/WebGL startup path.
- Graphics settings storage moved to `moddcraft.graphics-settings.v2`; prior Voxolith/WebGPU selection cannot auto-activate in this release.
- Removed implicit renderer selection via the `?webgpu=1` query string. Experimental renderers remain selectable manually in Settings.
- No original textures or audio assets were modified.
## ALPHA.102 — Advanced Three.js shader-style rendering

- Added five explicit quality presets: Low, Medium (default), High, Ultra and Extreme (experimental), with shadow-map resolution/distance scaled by tier and high-cost SSR/cubemap targets released when switching to lower tiers or other renderers.
- Added a dynamic spherical-harmonic diffuse irradiance probe that adapts to daylight and weather, alongside the existing procedural HDR environment and PBR materials. This is hybrid environment/global-illumination approximation, not path tracing. Foliage/grass receive subtle wind sway and wet weather adjusts the block-surface roughness.
- Added ray-marched volumetric cloud layers with procedural density, wind drift, cloud cover, vertical shaping, absorption and approximate sun scattering in Three.js WebGL for Ultra/Extreme.
- Added a dedicated Three.js SSR pipeline with SSAO, bloom, SMAA and output transform for Ultra/Extreme; reflections are screen-space and therefore limited by visible scene pixels.
- Added a dynamic cubemap reflection probe for water, updated periodically and only in Ultra/Extreme, to capture surrounding scenery outside the current screen.
- Added persistent independent toggles for hybrid global illumination and volumetric clouds. The advanced volumetric/SSR pipeline is specific to Three.js WebGL; alternate renderers preserve their native path.
- Extended the Voxolith preset tier values and culling profiles while retaining Three.js WebGL as the default renderer.
- PlayCanvas stays fully removed. Original texture/audio files remain unchanged.
## ALPHA.101 — Three.js shader-pack atmosphere

- Added a restrained screen-space sun-scattering effect and warm-highlight/cool-shadow grading to Three.js WebGL post-processing.
- Switched the world haze to exponential depth fog, refined the moving sun/shadow alignment through the day cycle, and improved procedural IBL/water specular response.
- Kept original media intact and PlayCanvas absent from the runtime/dependency graph. Eco skips full-screen processing; Balanced/High use restrained shader-like effects.
- Validation remains static; no live modd.io publish, hosted Security Check, or physical-GPU test was available.
## ALPHA.100 — Three.js visual overhaul, PlayCanvas removed

- Removed PlayCanvas from the renderer selector, client code, npm dependency manifest and lockfile. Three.js WebGL remains the default; Three.js WebGPU and Voxolith remain manually selected alternatives.
- Added a procedural gradient atmosphere dome with sky/horizon color transitions, a soft sun halo and subtle night stars; changed the cloud puffs to lit, rounded meshes for more volumetric-looking clouds.
- Improved Three.js post-processing with balanced SSAO, restrained bloom, ACES tone mapping, contrast correction, SMAA and a subtle convolution-based sharpening effect.
- Added a generated water normal map with independently scrolling waves and improved clearcoat/specular response. Existing textures and media were preserved.
- Raised the medium/high atmosphere fog distances to produce a cleaner, less abruptly clipped horizon.

Validation note: source syntax, JSON/lockfile consistency, imports, archive integrity and original media preservation are checked in this build. Actual browser/GPU rendering, performance on Vega 11, and the hosted modd.io Security Check still require a real publish/test and are not claimed as verified here.
## ALPHA.99 — PlayCanvas renderer, richer world ecology and fauna

- Added PlayCanvas Engine 2.24.4 as a fourth manually selected renderer beside Three.js WebGL, Three.js WebGPU and the Voxolith compatibility renderer. It mirrors the existing Three.js scene and reuses the current voxel geometry/texture atlas, with PBR materials, WebGPU-first device creation, WebGL2 fallback, directional PCF shadows, procedural environment lighting, HDR exposure/tone mapping and PlayCanvas CameraFrame bloom/SSAO where supported.
- Kept renderer selection manual. PlayCanvas is initialized only when chosen in Settings; failure logs a warning and returns to the existing Three.js path.
- Refined terrain macro-relief and ridge preservation so hills and mountains have clearer large-scale structure without changing world-generation settings or seed-driven determinism.
- Changed trees, flowers, short/tall grass, rocks and shrubs from near-uniform distributions to seed-deterministic density fields that form cleaner groves, clearings and natural patches. Added reed-like vegetation along compatible shorelines and increased small geomorphology detail in suitable biomes.
- Added ducks and turtles with deterministic biome-based spawning, custom voxel-style models, movement/collision parameters and drops. Added Turtle Shell, Duck Feather and Reed Seeds item definitions.
- Preserved original artwork, textures, sound and music files. The additions use the current asset/material pipeline and do not replace the original texture atlas.
- Kept the ALPHA.97 recovery manifest/entry-path structure and the root CLI pinned to modd.io 0.13.4.

Validation notes: TypeScript transpilation/syntax, JSON manifests, root and game-package dependency/lockfile consistency, local import targets, ZIP integrity and byte-for-byte media comparisons were checked. A real PlayCanvas WebGPU/WebGL2 run, gameplay balance, performance on the user's GPU/mobile devices, and the hosted modd.io Security Check were not executable from this workspace and still require confirmation after import.
## ALPHA.112
- Fixed wildlife spawning with wider surface validation, more retries, and guaranteed common-animal fallbacks.
- Added bear and owl wildlife; bears retaliate when attacked and drop bear hides. Owls drop owl feathers.
- Fixed soundtrack loading after the first user gesture; original exploration tracks now play sequentially at low volume.
- Added mossy oak planks, slate tiles, bear hide, owl feather, and blueberries, plus quick-craft recipes for the new building blocks.
- Added player nameplates, punch and swim motion, vertical third-person camera tracking, buoyant swimming with Space, and a dark-blue underwater overlay.
- Increased the visible effect of Hybrid Global Illumination while retaining finite-safe irradiance coefficients.


## ALPHA.115 — Skins, snow, tools and third-person camera
- Added Jack as the only available player skin and the in-game Skins panel.
- Added snow-pine leaves, ice bricks, packed snow, copper lantern, frozen dirt and snow bricks, plus copper tools, fishing rod, berry syrup, snowball, seal pelt and reindeer antler.
- Added seal and reindeer wildlife models and biome-appropriate spawning/loot.
- Added snow particle weather in snow, glacier, taiga and alpine biomes, with cold sky/ambient response in Three.js WebGL.
- Fixed the foliage wind shader atlas-row calculation for the 25-row atlas and included snow-pine leaves in the foliage mask.
- Third-person camera supports horizontal orbit; the head follows the camera, and the body turns smoothly when the head reaches its yaw limit.
