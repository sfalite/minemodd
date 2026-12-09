C53 notes
- Keep textures visible in hybrid mode: WebGL Three.js block material colorWrite remains true unless an upstream host declares isPrimaryRenderer() and currently renders a valid frame.
- Official Voxolith renderer sources are not bundled in this package, so the in-package WebGPU host must remain non-primary.
