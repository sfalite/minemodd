Moddcraft C74 — WebGPU startup-cost adaptation and calmer terrain

WebGPU promotion no longer fails solely because the mean of the first five camera-near frame submissions exceeds 52 ms. Those first frames include pipeline warm-up, initial uploads, allocations, and queue startup. Once five valid terrain frames are observed, a slow startup sample lowers the internal render scale once (down to the low-power floor) and continues validating/promotion. Real device-loss or GPU validation errors still restore Three.js/WebGL. AMD GCN/Vega devices retain the conservative quality cap; texture source files and atlas sampling settings are unchanged.

World generation now emphasizes broad, readable plains and hills that gradually fade into mountains. The local warp and fine-detail amplitudes were reduced, ridge spines and micro-ravines softened, dune/badlands/volcanic variations toned down, and the 5x5 low-pass field strengthened while clamping its per-sample correction. All terrain samples still use absolute coordinates and deterministic seeds, preserving chunk seams. Cache namespace changed to C74.

Validation: source syntax, the core terrain type-check, JSON parsing, chunk height determinism and ZIP integrity were checked in this environment. A real modd.io/browser GPU session could not be run here, so production promotion/performance still needs confirmation on the target device.
