Moddcraft C72 fixes two independent startup stalls.

1. WebGPU adapter/device and WGSL/pipeline initialization have bounded timeouts. A hung request transitions to an explicit failure/fallback status instead of remaining at the adapter initialization message.
2. Retry now invalidates older asynchronous initialization attempts, destroys stale device state, resets the current chunk build queue, and restarts from a clean adapter/device.
3. Chunk building is ordered by camera distance and does not enqueue neighbour keys whose data have not arrived. WebGPU may become primary after at least one current, non-empty camera-near terrain mesh is drawn; other visible chunks continue building in the background.
4. A 22-second watchdog restores Three.js/WebGL if the scene never validates terrain.

Validation note: the package can be statically checked here, but a real browser GPU and modd.io iframe are needed to verify adapter/pipeline behavior and production rendering. This remains a local Voxolith-compatible WebGPU renderer, not the complete upstream Voxolith engine.
