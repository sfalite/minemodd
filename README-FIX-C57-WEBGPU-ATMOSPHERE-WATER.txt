C57 — WebGPU black-screen handoff, atmosphere, postprocessing, terrain and flowing water

- The WebGL fallback is only made transparent after rechecking the current WebGPU frame submission. A fresh failure restores WebGL terrain and sky immediately.
- The WebGPU compatibility host has an offscreen scene texture, an inverse-view-projection sky pass with Voxolith classic-sky behavior, and a highlight-bloom/contrast/vignette pass. WGSL diagnostics and asynchronous pipeline validation happen before promotion; frame validation plus GPU queue completion are required to count a successful primary frame.
- The upstream Voxolith renderer is not included. Atmosphere behavior has been adapted from Voxolith's MIT-licensed classic sky/time-of-day implementation.
- Deterministic domain warping adds more organic relief and widens river channels without introducing chunk seams.
- Generated terrain cache namespace bumped to c57 so pre-update chunks are not reused from IndexedDB.
- Water runs in a capped deterministic queue: eight cells per four-tick pulse, at most 128 frontier cells, full-height falling columns and horizontal flow-level falloff.
- Full modd.io SDK build, Security Check, browser WebGPU and live multiplayer verification are still required in the editor before publishing.
