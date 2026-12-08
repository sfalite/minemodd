MODDCRAFT — MULTIPLAYER C19 (ALPHA 0.1.19)

Goal
Reduce remote-player delay using the native modd.io SDK prediction mode while avoiding a second renderer merge.

Changes
- `sim.ts` uses `predict: 'world'` instead of `predict: 'self'`. Official modd.io documentation describes self prediction as drawing other players from interpolated room state; world prediction draws the shared predicted world and can reduce that remote playout delay.
- `client/main.ts` continues to use `inputLead: false` for immediate changed-input propagation and draws `state` directly, without `mergeSelf`.
- Kept 20 ticks/s to avoid increasing server and client CPU at the same time as enabling the SDK's more expensive whole-world prediction.
- Preserved Three.js, Rapier item physics, bitECS, the world, movement rules, and the network state format.

Trade-offs
The SDK documentation warns that world prediction costs more CPU and remote players may snap when the authoritative room corrects a prediction. Poor real-world network latency cannot be removed by game code. Check in-game PING / DESYNC, FPS, and STATE AGE when testing. If the game begins freezing or corrections become frequent, revert `predict: 'self'` as a stability fallback.

Import
1. Back up the current project.
2. Import the complete ZIP, keeping `sim.ts`, `moddio.json`, `server.ts`, `client/`, and `npm/` in the project root.
3. Recompile both client and simulation.
4. Confirm `V0.1 ALPHA.19` and `MULTIPLAYER C19` appear.
5. Test PC and phone in the same room, especially start/stop, turn, jump, and tab resume.

No GitHub changes were made and the game was not published. This package has not been tested in a live modd.io room.
