Moddcraft V0.1 ALPHA.85

Changes in this package
- Graphics Settings are stored as the authoritative manual configuration and pushed into the Voxolith-compatible WebGPU host even when the selected value has not changed. The state is also applied to every camera frame, so a late/recreated host should not revert to default shadows or effects.
- Removed hidden quality-based scale from Voxolith internal resolution; only the user's Resolution slider changes render scale. The quality preset does not override the player's post-processing choice.
- Slightly improved WebGPU contrast/color grading and soft contact shadow strength.
- Added quartz, copper, and blue-ice blocks, iron pickaxe, goat horn, and frog slime, quick-craft UI, inventory names, and renderer atlas support.
- Added goat and frog models/biome spawning and their drops.

Validation
Syntax transpilation and JSON parsing are checked during packaging. This ZIP has not been tested in a live modd.io published session or on a physical GPU. The Voxolith path is Moddcraft's local WebGPU-compatible renderer/adapter, not a claim that the upstream Voxolith engine source is fully embedded. Original texture and binary asset files are left unchanged.
