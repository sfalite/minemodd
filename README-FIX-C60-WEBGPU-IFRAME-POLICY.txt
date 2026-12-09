Moddcraft Alpha 0.1.60 (C60) — WebGPU iframe policy diagnosis and retry

- Audited the project's browser entry, bridge, WebGPU device initialization, canvas configuration, shader compilation, frame validation, and fallback path.
- Detects when the browser's Permissions Policy explicitly denies `webgpu` to this frame and reports that the parent embedding iframe must allow `webgpu`; an embedded game cannot override an ancestor policy from its own TypeScript/HTML.
- Adds Compatibility Mode adapter attempts while retaining default/high-performance/low-power attempts.
- The host accepts initial chunk and camera data during asynchronous GPU initialization instead of waiting for the readiness gate to become true. The visible renderer promotion still requires multiple validated frames and actual terrain geometry.
- Adds a clickable user-gesture retry button and retains the stable Three.js/WebGL fallback.

Important limit: if the diagnostic says the parent iframe blocks WebGPU, there is no project-file-only method to force it on. The platform host must grant `allow="webgpu"` to the game iframe, or the game must run in a top-level secure browser context.

Validation: TypeScript syntax and JSON checks, strict isolated type checks for bridge/host/worldgen, and ZIP integrity checks. Runtime WebGPU and the modd.io Security Check still need an actual published/editor session.
