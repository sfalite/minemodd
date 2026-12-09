Moddcraft Alpha 0.1.55 — WebGPU black-screen guard

The experimental WebGPU canvas is not allowed to cover the existing Three.js/WebGL scene based only on the presence of any GPU buffer. Promotion now requires at least three consecutive successful frames with current, non-empty chunk geometry that overlaps the actual view frustum and projects into the viewport. Before promotion, the host checks that every visible chunk has a current or safely reusable mesh. If a visible chunk has not been built yet, WebGL remains visible while that chunk is built. Empty/air chunks count as built but cannot authorize renderer promotion on their own.

When a visible chunk is edited, the previous non-empty GPU mesh can remain visible until its replacement is ready. The host resets primary-renderer confirmation on invalid camera frames, missing/failed atlas upload, device loss, render failure, views without visible terrain, and disable/re-enable transitions. F8 retry after a failure resets the device lifecycle and requeues retained chunks.

The official Modd.io build and an actual WebGPU browser session still need to be tested in the editor.
