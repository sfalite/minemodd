## ALPHA.96 — modd.io CLI update

- Updated the root development dependency from `moddio@0.13.0` to `moddio@0.13.4`.
- Updated the game title and visible version label to ALPHA.96.
- Preserved the Three.js, Voxolith and Babylon.js renderers and original assets.
- This is a dependency update only; the hosted Security Check must still be triggered by an accepted build/publication workflow and has not been verified from this environment.

## ALPHA.95 — SDK packaging and security audit

- Restored the root `moddio` SDK/CLI dependency and standard scripts.
- Removed undocumented custom entry-path keys from `moddio.json`; conventional SDK entry files remain at the project root paths.
- Corrected the ruleset version to `0.1-alpha.95`.
- Converted Babylon.js to individual public-module imports and kept its renderer load-on-demand.
- Added official registry integrity hashes for all six lockfile entries that were missing them.
- Confirmed all 32 TypeScript files parse, relative imports resolve, package dependency declarations match the lockfile, and original assets remain unchanged.
- Static checks are not a substitute for the hosted modd.io build and Security Check; those have not been executed in this environment.

## ALPHA.95 — security/build configuration audit

- Restored the root `moddio` SDK/CLI dev dependency and standard scripts, which were absent from ALPHA.94 even though the source imports `@moddio/sim`, `@moddio/server`, and `@moddio/client/browser`.
- Normalized `moddio.json` to the current documented metadata keys and conventional entry-point paths; game slug, 16-player cap, and 20 Hz tick rate are unchanged.
- Bumped the simulation ruleset version to `0.1-alpha.95` so it no longer advertises the older alpha.93 ruleset.
- Replaced the broad `@babylonjs/core` barrel import with individual public module imports, reducing the optional renderer's import surface while retaining Babylon.js as the third render option.
- Removed obsolete historical README/AI notes from the upload source; runtime code, original textures, images, sounds and music remain.
- Static checks cover all TypeScript syntax, local import resolution, manifest/dependency consistency, the server/simulation restricted-API scan and ZIP integrity.
- The official remote build and hosted Security Check remain unverified: the npm registry could not resolve (`EAI_AGAIN`) in this environment, and no authenticated modd.io publish was performed.


## ALPHA.94
- Restored Babylon.js as a third optional render backend alongside Three.js and Voxolith.
- Made the Babylon implementation genuinely on-demand using a dynamic import; non-Babylon startup no longer executes Babylon engine code.
- Added Babylon PBR voxel materials, terrain shadow receiving/casting, ACES tone mapping, optional FXAA/bloom, and settings synchronization while preserving the original texture atlas.
- Keeps Three.js on screen until Babylon has rendered visible terrain, and retains Three.js as a fallback on dynamic import or initialization failures.
- No original images, textures, audio, or music were changed.

## ALPHA.93 — Security Check recovery after Babylon.js integration

- Temporarily removed Babylon.js 9.39.0 from the runtime dependency graph, its renderer adapter, and Settings. This isolates the regression introduced with the third renderer instead of leaving the dependency inside a lazy-loaded module that the build system may still need to resolve.
- Restored explicit `sim.ts`, `server.ts`, and `client/index.html` paths in `moddio.json`; those fields were deleted in ALPHA.92 and are restored for compatibility with the project's previous loading format.
- Removed the root CLI dependency, scripts, and local Node engine declaration; the supplied project can be imported without asking the user to install Node.js.
- Kept Three.js and Voxolith available. Ported the independent Three.js PBR/ACES/shadow improvements and kept Voxolith's interpolated local-player pose data.
- Original image, texture, audio, and music assets are unchanged.
- Static checks only; the hosted Security Check has not been run from this environment.

# Changelog

## ALPHA.92
- Removed redundant `sim`, `server` and `client` path fields from `moddio.json` to match the current modd.io SDK's conventional source paths.
- Added root npm scripts for `moddio dev`, `moddio test` and `moddio publish`.
- Synchronized the HTML title and visible version badge with ALPHA.92.
- The official CLI could not be executed in this environment because the npm registry DNS lookup failed (`EAI_AGAIN`). The hosted Security Check/review has not been triggered or verified here.

- Bumped the stale simulation ruleset identifier from `0.1-alpha.56` to `0.1-alpha.91`; retained the documented `playersPerRoom` / `tickRate` metadata in `moddio.json`.
- Bumped the deterministic simulation ruleset version to `0.1-alpha.91`.
- Set the root CLI devDependency to `moddio: latest` so the official current CLI is used for local test/publish workflows when installed.
- Audited all runtime TypeScript imports, package declarations, entrypoints, manifest/lockfile JSON and asset equality with ALPHA.90.
- Official `moddio test` / `publish` and the hosted Security Check were not executable in this environment because the npm registry DNS lookup failed. The ruleset-version and CLI-channel updates are grounded source fixes, not a guarantee that the platform panel will appear.
- Image, texture, audio and music assets remain unchanged.

## V0.1 ALPHA.90 — security-check/initialization hardening

- Removed FastNoiseLite from `worldgen.ts`, which is in the authoritative simulation import graph. Terrain noise now uses a stateless seed/coordinate hash-value function; FastNoiseLite remains limited to client-only cloud decoration.
- Made Babylon.js lazy-load on explicit selection instead of evaluating the optional engine module during the default Three.js/Voxolith startup. A load failure now leaves the Three.js canvas visible and reports a diagnostic rather than preventing the other renderers from starting.
- Audited the simulation/server restricted API surface, simulation import graph, package manifests and lockfile, modd.io entry points, and external runtime URL references.
- Updated the project title/version to ALPHA.90. No texture, image or audio assets were changed.
- Validation: static source and manifest checks plus archive-integrity checks. The official modd.io CLI and platform Security Check could not be run in this environment because the npm registry DNS lookup failed; the platform-owned check still requires a real editor/CLI session.

## V0.1 ALPHA.89 — third-person smoothing, voxel shadows and Babylon.js renderer

- Fixed the underlying Voxolith third-person avatar jitter: the local avatar is removed from the 30 Hz aggregate entity buffer and rendered from a dedicated, small vertex buffer updated with the same interpolated position/yaw as the camera on every submitted frame. The local avatar shadow is also built from that pose.
- Increased Voxolith's lightweight corner/ledge ambient occlusion to make block joins and overhangs read with more depth. Voxolith still uses local voxel shading plus soft contact shadows for characters/animals rather than a complete dynamic sun-shadow map over every world block.
- Improved Three.js's PBR appearance using standard physically based block materials, ACES filmic tone mapping, and tuned shadow-map resolutions/biases. Existing manual graphics controls remain authoritative.
- Added Babylon.js 9.39.0 as a third manually selectable renderer in Settings, alongside Three.js and the experimental Voxolith WebGPU compatibility renderer. Babylon reuses existing chunk geometry and the original block atlas, applies PBR materials, directional shadow maps, ACES tone mapping and optional FXAA/restrained bloom, and leaves Three.js available as a fallback if Babylon initialization fails. Babylon's entity models are currently simplified block models.
- Original texture, audio and other asset files were not intentionally modified.
- Checks completed: TypeScript transpilation for the changed renderer files; package/moddio JSON parsing; archive integrity; comparison of original asset files against the previous ALPHA.88 package. A live published modd.io/WebGPU/desktop/mobile visual test was not available.

## ALPHA.88 — visible Voxolith contact shadows and steady first-person hand

### Voxolith shadows and hand update
- Shadow decals now find the nearby solid voxel surface under each entity, use higher contrast/soft falloff, and refresh every accepted render frame. Terrain faces also apply lightweight local voxel occlusion near ledges/joins.
- The first-person hand and held-item geometry now gets its own per-frame upload, while the larger world/entity vertex stream remains throttled to about 30 Hz to avoid restoring the old CPU load.
- No texture assets were changed. These are contact shadows for players and wildlife rather than full dynamic sun shadows for world geometry.
- Verified: standalone TypeScript semantic check for the Voxolith host; JSON parse and ZIP integrity checks. A live modd.io/WebGPU visual run was not available.


## V0.1 ALPHA.87 — mobile controls, manual renderer selection and shadow improvements

- Removed F8 renderer toggle; Settings is the only renderer selection UI.
- Added touch camera-look drag on the right side of the screen, leaving left-side movement and action buttons available.
- Improved mobile layout with safe-area padding, compact controls and dynamic-height settings/inventory panels.
- Improved Voxolith contact-shadow visibility with softer falloff and depth-bias adjustments.
- Increased Three.js shadow-map detail at each manually selected quality tier and refined shadow bias.
- Original textures and assets remain unchanged.

## V0.1 ALPHA.86 — Browser freeze and rendering-thread performance fixes

- Removed a detached always-running profiler requestAnimationFrame loop, folding FPS sampling into the normal game frame callback.
- Avoided redundant canvas CSS display/opacity mutations during rendering to reduce style/layout/paint work.
- Added a deterministic step-based terrain generator. Simulation calls retain synchronous deterministic generation, while the client fallback processes chunks in short, yielded slices.
- Removed synchronous full-chunk regeneration from the Voxolith snapshot bootstrap, and made mesh fallback wait for required generated chunk data instead of triggering generation on the render thread.
- Throttled Voxolith dynamic vertex construction and GPU-buffer uploads to 30 Hz while keeping camera input updates at normal frame cadence.
- Preserved the user's manual Settings and original textures/assets.

## V0.1 ALPHA.85 — Locked manual graphics, Voxolith polish and more content

- Made the manual graphics controls authoritative across renderer selection, host registration and every Voxolith camera frame; graphics state is explicitly re-pushed so delayed/recreated hosts cannot silently revert shadows or post-processing.
- Kept GPU timing and FPS out of the settings path. The selected graphics are only changed when restored from saved Settings at startup or when the player edits a control.
- Removed hidden quality-tier scaling from the Voxolith internal resolution path; only the player's Resolution slider affects render scale. Eco no longer suppresses the player's post-processing toggle.
- Improved WebGPU color grading, soft contact shadow strength and creature lighting while keeping the original texture files unchanged.
- Added quartz, copper and blue-ice placeable blocks, an iron pickaxe, goat horn and frog slime, with quick recipes, inventory labels and render support.
- Added goat and frog mob models, biome-aware spawning and drops; frogs can spawn on swamp mud/moss as well as grassy ground.
- Texture/assets files were not changed.

## V0.1 ALPHA.84 — Voxolith graphics settings and held-item hand replacement

- Routed saved manual Settings to the Voxolith/WebGPU compatibility renderer before the first match frame and replayed settings when the host initializes. Graphics no longer change from FPS/GPU timing; only the saved settings at startup or player edits alter them.
- Applied quality tier, resolution scale, shadows, reflections, textures, and post-processing settings to the Voxolith frame/host. Quality tier also controls Voxolith cloud density and animal culling; resolution scale controls WebGPU render resolution.
- In first person, selecting a non-empty hotbar slot hides the entire bare hand model and shows the selected block/item in its place in both Three.js and Voxolith. Selecting an empty slot restores the hand.
- Original texture/asset files are unchanged.

## V0.1 ALPHA.83 — optional textureless graphics mode

- Added a **Textures** checkbox to Settings; the option applies immediately in Three.js and the Voxolith-compatible WebGPU renderer.
- Textureless mode uses one representative color per atlas tile for blocks and items, preserving alpha masks so plants and item silhouettes do not turn into solid rectangles. Water switches to a plain blue material.
- Reuses generated runtime-only canvases; original texture assets and source atlas canvases remain unchanged.

## V0.1 ALPHA.82 — Manual graphics settings and first-person grip

- Removed FPS-based automatic quality and internal-resolution adjustments from the main renderer and Voxolith host.
- Added a Settings panel with manual quality tier, resolution scale, shadows, water specular/reflections toggle, and post-processing controls.
- Repositioned held blocks/items above the first-person palm.

## V0.1 ALPHA.81 — Voxolith held-item grip and mob death effects

- Improved the first-person hand swing arc and made held blocks/tools follow the palm with a more readable tilt and impact motion.
- Added a one-shot Voxolith mob death sequence: brief tip-over/fade followed by species-tinted pixel particles with a few pale highlights.
- Death visuals are driven by replicated kill-event IDs and expire after a short fixed lifetime to avoid repeating or accumulating effects.
- No texture assets were modified.

## V0.1 ALPHA.80 — fix Voxolith day/night phase inversion

- Corrected the clock-convention mismatch between Moddcraft (phase 0 = daytime, phase .5 = midnight) and Voxolith (phase 0 = midnight, phase .5 = noon).
- Converts the authoritative world phase before sending snapshot `timeOfDay`/`daylight` and per-frame atmosphere values, keeping the sun, moon, sky colors and terrain lighting synchronized.
- No texture or asset files were changed.

## V0.1 ALPHA.79 — Voxolith vegetation occlusion, mob faces, contact shadows and 15 FPS quality gate

- Fixed missing voxel sides around non-cubic plants/props: full neighbouring blocks no longer cull their faces behind grass, flowers, bamboo, torches, mushrooms, lichen, dripstone, crystal or open lattice.
- Re-attached animal muzzles, eyes and ears to the front of the head instead of near the body; mob yaw is derived from the replicated movement direction so its gait and face stay aligned.
- Added soft, alpha-blended contact shadows under players and nearby animals in the WebGPU compatibility renderer, plus a subtle lighting/post-process polish. Texture assets are untouched.
- Automatic quality reductions now require measured FPS below 15 for a sustained interval; the GPU resolution controller additionally requires sustained GPU work above about 66.7 ms. Automatic recovery/quality-up oscillation is disabled, so settings are not silently shifted back and forth during normal FPS changes.

## V0.1 ALPHA.78 — Voxolith mob facing and one-shot player death (2026-12-10)

- Fixed Voxolith mob yaw: the simulation's yaw already matches each mob model's local -Z forward direction, so the renderer no longer reverses it.
- Fixed the WebGPU player death sequence restarting every 31 render ticks: the death start is retained for the entire dead state and reset only when the player respawns.
- Added one short, deterministic white pixel-particle burst after the body disappears; no repeated death animation or repeated burst while the player remains dead.

# Changelog

## V0.1 ALPHA.77 — Native-quality rendering and opaque voxel faces (2026-12-10)

- WebGPU now starts at full internal resolution; adapter names no longer impose an automatic 0.86 scale cap.
- Automatic WebGPU downscaling requires completed GPU work above 60 ms for at least 10 samples and changes scale in small 4% steps, with an 8-second cooldown. Resolution recovers slowly only after 90 fast samples.
- The render-quality tier controller now waits for a sustained drop below 28 FPS for 8 seconds before reducing graphics, and waits longer before changing tiers. Around 50 FPS is no longer sufficient to lower visual quality.
- Full voxel cube faces are explicitly marked opaque in the Voxolith-compatible WebGPU shader. Alpha cutouts remain available to small sprite/view-model geometry, while accidental transparent texels on full cube faces are filled from an opaque per-tile representative.
- The derived fallback palette is made opaque without changing the original texture atlas or assets.

## C76 — performance pass without texture changes

- Removed redundant WebGPU scene-geometry uploads while a prior frame is still in flight; the newest camera frame is kept for the next available submission.
- Dynamic entity snapshots are limited to 30 updates per second while camera/frustum uniforms remain current. When the WebGPU full-scene renderer is primary, the duplicate hidden Three.js entity/particle simulations are skipped.
- Cached deterministic rain-drop offsets per world seed, skipped the hidden Three.js rain field under WebGPU, and staggered terrain collision checks on the WebGL fallback.
- Throttled stable-world chunk maintenance to an 80 ms cadence and block-target raycasts to 30 Hz while preserving the existing SSAO settings.
- Fixed compounded WebGPU resolution scaling: it now receives the display pixel ratio rather than Three.js's already-budgeted ratio. Starts at 0.82 scale and adapts gradually from real queue timing; the detailed block atlas remains enabled after upload.
- Preserved `client/textures.ts` and all files in `assets/` byte-for-byte. No live modd.io session or physical Vega 11 benchmark was available, so in-game FPS still needs to be measured after import.

## C75 — low-power WebGPU promotion, terrain smoothing and immediate shadows

- Removed the startup-cost rejection path from automatic promotion: expensive warm-up frames now lower the internal render scale decisively and continue validation. Promotion still requires valid terrain frames; real device loss, shader compilation and validation failures continue to use Three.js/WebGL.
- Reduced the startup scale further on AMD GCN/Vega and clear the resize key after lowering resolution so the offscreen attachments are recreated at the new scale.
- Changed startup promotion to three validated terrain frames after the low-power adjustment, avoiding a prolonged wait on weak devices without accepting an unvalidated frame.
- Corrected throttled Three.js shadows to set `renderer.shadowMap.needsUpdate` (and the alternate Three.js WebGPU renderer's shadow map) rather than only setting a light-shadow flag. Newly installed nearby terrain now requests a refresh immediately.
- Smoothed terrain with lower domain warp, reduced high-frequency detail, gentler mountain spines, softer ravines, quieter dunes and reduced volcanic lift. Bumped the terrain cache namespace to C75.

## C74 — adaptive WebGPU promotion and calmer world generation

- Removed the startup-cost hard rejection that prevented WebGPU promotion after five slow warm-up frames; startup cost now lowers internal render scale once and continues validation. Actual shader/validation errors and device loss still use the safe Three.js/WebGL fallback.
- Kept the AMD GCN/Vega low-power scale cap and let the normal queue-completion sampler adapt rendering after promotion rather than treating shader/pipeline warm-up as a permanent capability failure.
- Reduced local terrain warp amplitude and high-frequency relief, expanded the scale of broad landforms, faded fine hills with the mountain mask to produce cleaner plains, and softened narrow ravine cuts, sharp ridges, dune variation, badlands stepping, and volcanic uplift.
- Strengthened deterministic low-pass terrain smoothing and limited the smoothing correction to four-and-a-half blocks per sample, preserving absolute-coordinate chunk seams and the central spawn plateau.
- Bumped the immutable terrain cache namespace to C74 so old chunk heights do not override the new landform profiles.

## C73 — recover WebGPU startup on legacy integrated GPUs

- Detect and regenerate a player-centred chunk when a correctly-sized cache entry is still all zeros; replace the invalid payload instead of treating its key as proof of a valid snapshot.
- Reject zero-filled chunk snapshots at the WebGPU host and add a top-surface recovery mesh if a non-empty chunk otherwise produces no vertices.
- Treat the neutral fallback atlas as render-ready so missing/delayed atlas dimensions cannot block the first terrain frame; retry the full texture upload without preventing rendering.
- Send camera frames whenever the enabled host requests snapshots, including transitional capability states, and reduce pre-promotion snapshot radius to the player chunk and immediate neighbours.
- Cap resolution and scene workload more aggressively on GCN/Vega-class adapters; reduce clouds and distant animal geometry for legacy GPUs.
- Expand timeout diagnostics to report snapshot validity, non-empty meshes, atlas fallback status and the pre-reset render-flight state.

## C72 — break WebGPU startup wait loops

- Bound adapter/device/shader/pipeline initialization so the status cannot wait forever on a never-settling browser promise.
- Make retry a real restart, invalidating old attempts and rebuilding retained chunk meshes.
- Prioritize chunk meshing by camera distance and stop queuing absent neighbor chunks.
- Allow WebGPU promotion once near-camera terrain is actually drawn, while remaining chunks continue to build.
- Add a startup watchdog that restores Three.js/WebGL if camera-near terrain is never validated.

## C71 — reliable snapshot bootstrap, underwater water culling, low-power textures

- Snapshot forwarding now follows explicit host snapshot interest during GPU initialization instead of being blocked by the browser capability status check.
- Camera/player chunk is guaranteed by actual emitted snapshot membership, with a last-resort deterministic chunk payload.
- Disabling WebGPU clears stale “waiting for snapshots” status; enabled state shows an accurate initialization status.
- Retains low-power flat-color tile palette without deleting or recompressing original textures, and discards water side panels underwater.

Moddcraft Alpha 0.1.71 (C71) — reliable snapshot bootstrap, underwater water culling, and low-power flat atlas

Moddcraft Alpha 0.1.70 (C70) — prevent WebGPU chunk snapshot starvation

- Add a deadline to terrain module-worker requests; if a hosted editor constructs a worker but never returns its Comlink response, terminate it and use the deterministic local generator.
- Put a deadline on IndexedDB reads so a blocked cache cannot hold the sole camera-chunk prefetch slot forever; after a cache timeout, skip further slow cache reads for this session.
- Prioritize player chunk and near neighbours for WebGPU snapshots, while retaining a single bounded generation task at a time; transient chunk failures get retry backoff so one task cannot starve every neighbour.
- Add richer snapshot diagnostics for counts received, accepted, rejected and payload age.
- Preserve Three.js/WebGL as the visible fallback until a complete WebGPU terrain frame is validated.

Moddcraft Alpha 0.1.69 (C69) — automatic device-aware rendering quality

- Scale internal rendering resolution according to viewport pixel count, devicePixelRatio, and eco/balanced/high tier. Texture atlas source resolution and nearest filtering are unchanged.
- Adapt camera far plane, fog distance, chunk radius, shadow map/resampling cadence, cloud instance count, and full-screen post-processing cost to active quality tier.
- Use real WebGPU queue-completion timings to recommend coordinated quality tiers while avoiding renderer switching.
- Keep automatic quality changes silent; no on-screen resolution label or debug overlay is added.

Moddcraft Alpha 0.1.68 (C68) — fix empty WebGPU chunk snapshot stream

- Populate effective chunk cache as worker mesh results arrive, so WebGPU receives real world snapshots.
- Snapshot producer now includes base-cache and prefetch buffers without generating missing chunks on the render thread.
- WebGPU host merges partial snapshots, validates chunk buffer sizes, and retains nearby terrain during cache warmup rather than deleting the whole terrain window.
- World-seed changes still clear the prior world completely; distant chunk buffers are pruned outside a bounded radius.

Moddcraft Alpha 0.1.67 (C67) — opaque plants, WebGPU terrain readiness and culling optimization

- Replaced transparent world-space square plant cards with compact, opaque, textured botanical geometry in the Three.js, worker and WebGPU paths; inventory/drop icons retain their transparent sprite textures.
- Added non-cube-aware face culling for flowers, glowcaps, lichen, dripstone, copper grates and crystal clusters; removed the duplicate opaque/alpha-textured cube pass for custom models.
- Mapped Redwood leaves, glow lichen and torch world geometry to opaque atlas tiles while retaining cutout sprites for inventory and dropped-item icons.
- Removed the redundant projected-AABB visibility test and temporary per-chunk bounds allocations from the WebGPU frame loop.
- Added a camera-local chunk safety ring, a nearest-source rebuild fallback for empty frustum results, and more specific readiness messages when chunk snapshots or meshes are not available.
- Kept atlas dimensions, nearest filtering, mipmap settings and source textures unchanged; adaptive GPU scaling continues to change render target resolution only, not texture detail.

Moddcraft Alpha 0.1.66 (C66) — Three.js WebGPU fallback, block models, biome wood and performance improvements

- Adds a separate Three.js `WebGPURenderer` canvas on eligible high-resource devices, with asynchronous initialization, compilation, and clean fallback to the existing WebGL scene. The older EffectComposer chain remains limited to WebGL, since it does not support `WebGPURenderer`.
- Keeps the Voxolith-compatible path as the preferred high-resource renderer, while throttling WebGPU frame submissions and adapting internal render scale from completion timings to reduce queue buildup. No numeric resolution overlay is shown.
- Corrects facing orientation in the Voxolith-compatible scene to match the camera yaw convention, adds eased death pose/fade for players, and culls distant entities to reduce geometry work.
- Improves transparency for flower/grass sprite atlases via alpha-cutout, adds specific meshes and atlas textures for new flowers/glowcap, a copper grate, and small crystal/lichen/dripstone models; adds items 163–167.
- Adds more natural mossy/cracked brick variations to ruins and crafting for cracked and mossy bricks. Tree-log conversion and common recipes preserve the plank species for oak, birch, pine, mangrove, acacia, cherry, bamboo and redwood.
- Adds a conservative automatic renderer eligibility gate (hardware threads, memory exposure, pointer type, viewport size), leaving WebGL primary on weaker devices.
- Static validation only: live modd.io gameplay and hardware-specific WebGPU execution still need in-browser confirmation.

---

Moddcraft Alpha 0.1.65 (C65) — WGSL noise fix, stable water displacement, bamboo and smoother terrain

- Fixes `valueNoise2` being called from the voxel fragment shader without a local WGSL declaration; each shader module now has its own hash/value-noise functions.
- Removes the patterned mining-stage gate that produced a blocky mask and draws the actual alpha-masked pixel-art crack texture.
- Prevents generated bamboo from spawning in wet or steep columns, and renders it as a thin stalk with visible segmented nodes in WebGPU and both Three.js mesh paths. Bamboo is non-solid/decorative for fluid flow and navigation.
- Fixes the upward water-flow scheduling bug: only water above the opened cell has gravity priority; water below no longer turns into a rising source. Side-source water can still spread laterally.
- Preserves displaced water when sand is placed directly into a water voxel and begins falling, preventing an air pocket at the initial location.
- Reduces fine terrain/ravine noise, increases the low-pass smoother slightly, and varies ocean/lake/river beds more widely while keeping them below the sea plane. The persistent terrain cache has a new C65 namespace.

Moddcraft Alpha 0.1.64 (C64) — stable WebGPU promotion, first-person viewmodel and textured block mining

- Fixes renderer ping-pong by keeping the validated WebGPU host as primary through temporary frame timestamps, chunk remeshes, and camera-visible snapshot gaps. Three.js/WebGL is exposed only on an explicit disable or a fatal GPU/shader/device failure; it no longer depends on a short frame freshness timer.
- Removes the second dynamic WebGL activity check from the renderer-selection decision so the main scene and WebGPU canvas use one authoritative primary-renderer latch.
- Sends the same pixel-art mining crack canvas used by Three.js into the WebGPU host as a separate texture binding. The WGSL shader samples the crack mask with an explicit LOD and reveals more of the texture as mining advances.
- Fixes mining overlays for negative X/Z world coordinates; those are valid coordinates in the infinite world and were incorrectly rejected as invalid targets.
- Builds the first-person sleeve, cuff, palm, thumb, knuckles, finger tips and held item into a separate viewmodel stream. The viewmodel uses an isolated depth buffer so it self-occludes correctly but does not disappear into nearby blocks.
- Enriches the WebGPU atmosphere with a more substantial middle cloud deck, high cirrus, a night-sky nebula band, twinkling stars, sun rays, moon halo, and smoother sun/cloud lighting. Keeps distance/storm fog, emissive block response, animated water/lava and restrained post-processing active.
- The upstream Voxolith renderer is still not vendored; C64 expands the independent WebGPU compatibility host using Voxolith-inspired atmosphere/material concepts while keeping Three.js available as the fatal-error fallback.

Moddcraft Alpha 0.1.63 (C63) — WebGPU destination usage and smoother terrain

- Fixed the reported Dawn error at its actual source: the atlas destination texture used by `copyExternalImageToTexture()` now has COPY_DST, TEXTURE_BINDING, and RENDER_ATTACHMENT; the placeholder atlas shares those compatible usages. The canvas and offscreen scene also declare COPY_DST for copy-compatible paths.
- Applies a deterministic weighted 5x5 height-field smoother to terrain while preserving the spawn platform and keeping wet columns below their water plane, reducing one-column spikes and abrupt joins without chunk seams.
- Reduces high-frequency height noise, sharp ravine depth, dune amplitude and ridge spikes; smooths volcanic/lake transitions and makes river/lake bed variation spatially coherent.
- Separates the base-height and smoothed-height caches and bumps the persisted terrain cache namespace to C63.

Moddcraft Alpha 0.1.62 (C62) — denser, higher cloud deck

- Streams a denser 19x19 cloud field with 72-block cell spacing and approximately 73% occupied cells, keeping clouds deterministic from absolute world coordinates.
- Raises the 3D cloud layer to Y=98–122, including persistent clouds around the spawn area, and increases the camera far plane to 190 so elevated cloud geometry can remain visible.
- Keeps cloud puffs batched in a single instanced mesh with a fixed 1,650-puff cap to limit draw calls and memory pressure.
- Increases clear-sky, rain and storm cloud coverage in the WebGPU/Voxolith-style atmosphere shader and adjusts projected sky-cloud placement.

Moddcraft Alpha 0.1.61 (C61) — WGSL shader fix and integrated procedural-generation pipeline

- Fixed the reported WGSL validation error by replacing divergent fragment-level `textureSample` calls with unconditional `textureSampleLevel` and selecting the sample only after the call. Explicit LOD does not require implicit derivative control flow.
- Integrated FastNoiseLite OpenSimplex2 into the shared deterministic terrain noise fields; the field cache is bounded and each field uses a seed/scale/salt-derived configuration.
- Added a deterministic tectonic-plate relief layer, climate fields (temperature, moisture, precipitation, aridity and windward/rain-shadow bias), and a stream-power hydraulic-erosion approximation with valley incision and alluvial deposition.
- Adapted heightfield surface classification to voxel columns for shorelines, submerged terrain, floodplains and rocky slopes, using a one-cell border so classification is continuous across chunk edges.
- Adapted Voxolith generator roles to existing voxel block IDs: biome-aware rocks and shrubs, clustered grass patches, rare compact stone ruins, and weighted wildlife species by biome.
- Applied the ProceduralTerrains-style slope/shoreline classification to actual block materials rather than adding an incompatible surface-only renderer. The original voxel/chunk system remains authoritative and destructible.
- Bumped the chunk cache namespace to C61 so previously generated terrain cannot mask the new generator.
- The upstream hydraulic erosion demo, TypeScript procedural-world app, ProceduralTerrains renderer and Voxolith role generators were not blindly bundled as standalone apps; their relevant generation ideas are adapted into the existing deterministic chunk pipeline to avoid replacing voxel simulation or adding competing renderers.

Moddcraft Alpha 0.1.60 (C60) — WebGPU iframe policy diagnosis and retry

- Audited the full project path from entry-point setup through the bridge, adapter/device acquisition, shaders, canvas context, and primary-renderer promotion.
- Added Permissions Policy inspection; when the embedding frame explicitly denies WebGPU, the in-game status now explains the required parent-iframe permission instead of making shader/terrain changes look like a fix.
- Added WebGPU Compatibility Mode adapter attempts in addition to default/high-performance/low-power options, with each failure retained in the error report.
- Allows snapshot and camera data to reach the host while GPU initialization is pending; visibility still requires completed, validated frames and real terrain.
- Added a clickable retry action that restarts failed GPU initialization from a user gesture while preserving the WebGL fallback.

Moddcraft Alpha 0.1.59 (C59) — extended vertical build and mining range

- Expands terrain world height from 40 to 96 voxel levels and elevates the original surface band by 24 blocks, increasing the space above hills/mountains and the depth down to bedrock.
- Lifts sea/lake levels and the historic ore layers alongside the landform band, preserving relative terrain/water/geology behavior.
- Normalizes biome thresholds after the elevation shift and adds sparse deep-stratum resources and volcanic pockets.
- Relocates the spawn platform/clearance to the new altitude and uses a C59 terrain cache namespace.

Moddcraft Alpha 0.1.58 (C58) — WebGPU adapter retries and advanced terrain generation

- Starts a WebGPU capability attempt by default (except `?webgpu=0`) so unsupported iframe/context states show a real diagnostic rather than remaining dormant.
- Tries high-performance, default, low-power and fallback adapters; validates the initial swapchain texture before building pipelines; logs precise initialization failures while preserving the WebGL fallback.
- Clarifies cases where `navigator.gpu` is missing or the context is insecure. If the modd.io parent frame blocks WebGPU, a child game script cannot grant its own permission.
- Creates more organic mountain chains and broken peaks with ridged multi-scale noise, gradual foothills, arid dunes, varied shallow ocean shelves and broader river valleys.
- Bumps the generated-world cache namespace to C58 to prevent old terrain data from masking the changes.

Moddcraft Alpha 0.1.57 (C57) — black-screen handoff, atmosphere and bounded water

- WebGPU promotion waits for multiple consecutive completed frames that contain valid visible terrain; a failed/stale frame restores the opaque Three.js fallback.
- Added the offscreen WebGPU scene, Voxolith-style directional sky/atmosphere and restrained post-processing.
- Recreates depth/color attachments after device loss and keeps the water frontier bounded to limit runaway simulation work.
- Added deterministic domain warping and improved channel shaping; changed terrain cache version to avoid stale generated chunks.
- The official Voxolith raymarcher remains outside this modd.io package; atmosphere behavior is an adaptation in the local compatibility host.

Moddcraft Alpha 0.1.56 (C56) — WebGPU camera stability, expanded block atlas and new world content

- WebGPU compatibility renderer uses the same 8×21 atlas as Three.js, including corrected UV row mapping for added blocks/items.
- Avoids false-negative culling when the camera looks sharply upward/downward; after a valid terrain frame, sky-only views remain visible instead of blanking the scene.
- Keeps the current chunk mesh visible while replacements are built; terrain, water, and entity streams remain separate and revisioned.
- Adds biome-aware wolf and deer mobs, redwood forest material, tuff/tuff bricks, dripstone, mangrove roots, glow lichen, sculk, suspicious sand, chiseled stone, copper grate, amethyst clusters, beetroot and seeds.
- Three.js/WebGL remains the recovery fallback. This is a Moddcraft WebGPU compatibility host following the Voxolith bridge protocol; upstream Voxolith source packages are not vendored into this bundle.

Moddcraft Alpha 0.1.56 (C56) — WebGPU camera stability, expanded block atlas and new world content

- WebGPU compatibility renderer uses the same 8×21 atlas as Three.js, including corrected UV row mapping for added blocks/items.
- Avoids false-negative culling when the camera looks sharply upward/downward; after a valid terrain frame, sky-only views remain visible instead of blanking the scene.
- Keeps the current chunk mesh visible while replacements are built; terrain, water, and entity streams remain separate and revisioned.
- Adds biome-aware wolf and deer mobs, redwood forest material, tuff/tuff bricks, dripstone, mangrove roots, glow lichen, sculk, suspicious sand, chiseled stone, copper grate, amethyst clusters, beetroot and seeds.
- Uses distinctive procedural pixel textures and special silhouettes for lichen, pointed dripstone, amethyst clusters, and the new redwood/tuff materials.
- Three.js/WebGL remains the recovery fallback. This is a Moddcraft WebGPU compatibility host following the Voxolith bridge protocol; upstream Voxolith source packages are not vendored into this bundle.

Moddcraft Alpha 0.1.53 (C53) — safe hybrid WebGPU/Voxolith and textured terrain fallback

- Fixed black/untextured map when the experimental WebGPU host is enabled.
- Added an explicit `isPrimaryRenderer()` contract; compatibility hosts cannot hide Three.js terrain.
- Kept Three.js block textures active while WebGPU supplies the underlay sky/cloud pass.
- Kept WebGPU/Voxolith chunks, palette, texture atlas, camera/frustum, clouds and environment snapshots integrated.
- Official Voxolith source package is still not fully embedded; do not describe the compatibility host as the upstream renderer.

Moddcraft Alpha 0.1.52 (C52) — WebGPU terrain visibility guard and black-screen fallback

- WebGPU no longer replaces Three.js terrain until a valid atlas and non-empty visible chunk geometry have been submitted.
- Empty, stale, invalid-camera, or out-of-frustum WebGPU frames leave Three.js/WebGL rendering terrain normally.
- The WebGPU status now reports visible chunk and vertex counts.
- Atlas upload failures do not blank the game.
- Frustum planes for the WebGPU host are refreshed from the current camera matrix every frame.
- The compatibility host remains opt-in; this does not claim to vendor the full upstream Voxolith renderer.

Moddcraft Alpha 0.1.52 (C52) — textured WebGPU terrain and fixed-world clouds

- WebGPU terrain now samples the same block atlas generated for Three.js using face-specific UVs, with special atlas mapping for grass tops/sides/bottoms, log ends, and flowing water.
- Added a bridge API to copy the block atlas to a WebGPU texture and provide the fixed-world cloud transforms to the optional WebGPU host.
- WebGPU clouds draw after terrain in the same depth pass, so solid blocks occlude clouds.
- Three.js clouds are anchored in absolute world coordinates and no longer translate or drift with the player. The clouds are also drawn after terrain with depth testing in WebGL mode.
- Three.js/WebGL remains the default and fallback. The experimental host remains WebGPU-compatible, but is not the complete upstream Voxolith renderer distribution.

Moddcraft Alpha 0.1.50 (C50) — stable chunk replacement and Voxolith/WebGPU bridge
- Preserved old chunk meshes until replacement geometry is prepared; swaps solid and water meshes atomically to avoid visual holes/flicker.
- Extended the Voxolith snapshot with entity movement, inventory item counts, falling sand, combat/death events, live camera matrix and frustum planes.
- Added an opt-in native WebGPU terrain compatibility host, with Three.js/WebGL fallback.

Moddcraft Alpha 0.1.49 (C49) — chunk culling and paced mesh installation
- Added camera frustum checks for chunk bounds, visible chunk job prioritization, paced mesh installation, delayed shadow refresh, adaptive render distance and exclusion of hidden chunks from targeting raycasts.

Moddcraft Alpha 0.1.48 (C48) — textures, entity shadows and adaptive rendering
- Improved atlas and item textures, adaptive graphics quality and shadow-map settings.
- Improved G drops and death-drop scattering.

Moddcraft Alpha 0.1.47 (C47) — workers and additional tooling
- Added worker-based chunk mesh generation, UI state management and instanced clouds.
