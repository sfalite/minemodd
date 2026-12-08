MODDCRAFT — MOVEMENT / STARTUP / STUTTER FIX

Files in this overlay
- sim.ts
- client/main.ts

What this patch changes
- Replaces 64 separate terrain collision meshes with one welded terrain mesh, so the player is less likely to snag or fall at collision-chunk seams.
- Keeps the existing faster walk/jump/gravity tuning and replaces repeated automatic step-jumps with a short, cooldown-controlled hop when climbing a one-block rise.
- Removes the separate PixiJS WebGL preview startup, which fails inside the modd.io sandbox, and keeps a lightweight colored block swatch instead.
- Adds a real CLICK TO PLAY prompt. When the game tab loses focus after play has started, it shows CLICK TO RESUME. Click it once to focus the embedded game again; switching tabs should no longer be the workaround for the initial input focus issue.
- Does not enable sendEveryBeat or send unnecessary input packets every frame.

How to apply
1. Extract this ZIP.
2. Replace the project's root sim.ts with the included sim.ts.
3. Replace client/main.ts with the included client/main.ts.
4. Rebuild/reimport BOTH the simulation and client in modd.io so the published simulation and compiled main.js use these files.
5. In the game, click CLICK TO PLAY once. After returning from another tab, click CLICK TO RESUME if that prompt appears. Test WASD, Space, and walking across terrain with different heights.

Validation / limitations
- The modd.io deterministic test passed: 18,367 frame hashes compared, 0 mismatches.
- The local modd.io dev server built and started without reporting a compilation error.
- The automated headless-browser play test could not confirm movement because its Chromium screenshot request stalled; therefore this is not claimed as verified on the published game.
- No GitHub files were changed and nothing was published by this patch.
