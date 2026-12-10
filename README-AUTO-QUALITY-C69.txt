MODDCRAFT C69 — ADAPTIVE DEVICE QUALITY

This update makes the renderer adapt automatically to device capacity without displaying a resolution label.

What changes by tier:
- Internal framebuffer pixel ratio is budgeted by viewport pixel count and devicePixelRatio. Source texture atlases, 64x64 texels, nearest filtering and no-mipmap setup remain unchanged.
- Eco tier: shorter camera/fog distance, dynamic shadow pass disabled, fewer cloud instances, fewer visible chunks, fewer chunk builds in flight, and direct rendering without full-screen post-processing.
- Balanced tier: medium pixel budget, view distance, cloud density and shadow cadence.
- High tier: allows the largest pixel budget and full cloud/shadow/effect settings, gated by stronger hardware hints and sustained frame rate.
- GPU queue completion timings from the WebGPU/Voxolith host can request a lower tier if the GPU is slow. It does not switch renderers; it only changes workload.
- Quality upgrades have a longer stability window than downgrades to avoid oscillation.

Validation notes: a real WebGPU benchmark requires a browser with a functioning GPU; the adaptive logic cannot guarantee performance on every device.
