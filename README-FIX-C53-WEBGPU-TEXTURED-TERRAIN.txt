Moddcraft Alpha 0.1.53 (C53) — WebGPU black map/textures safety fix

Root cause addressed:
- The renderer treated any successful WebGPU compatibility pass as a complete terrain replacement.
- It then set the Three.js terrain material colorWrite=false. If the compatibility renderer had incorrect/missing atlas output, players and mobs remained visible but all terrain color disappeared.

Changes:
- Added the explicit VoxolithHost.isPrimaryRenderer capability.
- The in-package compatibility host returns false because it is not the complete upstream @voxolith/renderer.
- Three.js terrain textures remain color-writing in hybrid mode. The transparent Three.js canvas can still composite over the WebGPU sky/cloud underlay.
- The compatibility host continues to receive chunk snapshots, palette, atlas, camera/frustum, clouds, and environment data.
- An upstream host can only suppress Three.js terrain if it implements isPrimaryRenderer() and successfully reports an active frame.

Truthful limitation:
- This fixes the black/untextured terrain regression by using Three.js as the safe visible terrain layer. It does NOT claim that the official Voxolith renderer has been fully vendored or made the primary renderer; upstream Voxolith still needs its source workspace and a bundler-compatible integration.
- The official modd.io build and Security Check were not run in this environment.
