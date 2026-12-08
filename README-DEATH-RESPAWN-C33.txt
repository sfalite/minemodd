MODDCRAFT ALPHA 0.1.33 — DEATH, RESPAWN, DROPS, WEATHER & FOOTSTEPS

Changes in this package
- On death, the authoritative simulation drops every occupied inventory stack and crafting-grid stack, preserving quantities, then clears the player's inventory.
- The player remains dead until the Respawn button sends an explicit input action. Respawning restores health/hunger/air at a clear deterministic spawn and leaves the inventory empty.
- Death drops are rendered as 3D objects with a visible stack-size scale; items include their count in authoritative drop state.
- Rain particles are distributed around the camera over a full 360-degree disk, from close range to a broad outer radius, using one points draw call.
- Howler.js plays a new locally generated footstep sound while the player walks on the ground.
- Sand columns settle down to support in deterministic order without producing item drops.
- Slightly tuned the client-only postprocessing for a more cinematic image while keeping the existing lightweight effects stack.

Import the complete ZIP, then build/test through the official modd.io editor. This package has not been validated by an official published-game session or official modd.io Security Check in this environment.
