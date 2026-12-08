Moddcraft — input startup + performance correction

This overlay contains:
- client/main.ts
  * removes sendEveryBeat, which sent redundant inputs continuously;
  * keeps input neutral until the first valid local-player state arrives, then the current held keys are sampled and sent normally;
  * tries to focus the canvas at startup and again when the first player frame arrives.
- client/pixi-preview.ts
  * lowers the decorative secondary PixiJS/WebGL block preview to 12 FPS and disables its antialiasing to reduce GPU contention.

How to apply:
1. Extract this ZIP.
2. Replace only client/main.ts and client/pixi-preview.ts in the project.
3. Rebuild/reimport the client on modd.io so main.js is regenerated.
4. Keep sim.ts and the other modules as they are; this patch does not change movement speed, jump or gravity values.
5. Test movement immediately after entering the game (no switching tabs), then observe FPS while walking and mining.

This package has not been published and does not change GitHub. The source changes and ZIP structure were checked locally, but the exact performance improvement still needs confirmation in the user's modd.io runtime.
