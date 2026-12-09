Moddcraft C49 — chunk visibility and frame-spike reduction

Changes
- Reuses a THREE.Frustum, Matrix4 and Box3 to avoid per-frame allocation while testing chunk bounds.
- Sets solid and water chunk visibility from the current camera frustum after the first-/third-person camera transform is finalized.
- The normal Three.js mesh-level frustum culling remains enabled as a second, tighter culling stage.
- Off-screen chunks beyond a 2-chunk warm ring are not queued for mesh generation until they are visible.
- Visible jobs are sorted before off-screen/near jobs; chunk mesh uploads are paced to one per display frame and may skip every other frame when the last measured frame was over 27 ms.
- Chunk arrivals no longer set sun.shadow.needsUpdate directly; the existing periodic shadow scheduler refreshes in batches with lower cadence.
- Chunk radius is adaptive: 5 on eco quality, 7 balanced, 8 high.

Validation notes
- TypeScript syntax and JSON format validation should be run on import/build.
- Official modd.io SDK build, Security Check, and live gameplay FPS measurement were not run in this environment.
