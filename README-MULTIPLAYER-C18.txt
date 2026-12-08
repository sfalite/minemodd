MODDCRAFT — MULTIPLAYER C18 (ALPHA 0.1.18)

Goal
Reduce software-added lag between players on separate devices while preserving the current simulation and ECS architecture.

Changes
- `playInWorker({ inputLead: false })` sends changed input to the room immediately rather than scheduling it into the SDK's adaptive future input lead. `predict: 'self'` remains enabled for responsive local movement.
- Remote avatar position now uses the modd.io SDK's interpolated position directly. The previous extra position easing layered another delay on top of the SDK interpolation.
- Remote rotation follows the shortest angular delta without a second exponential easing layer.
- Existing 20 Hz simulation, voxel player movement, Rapier dropped-item physics and bitECS registries are preserved.

Important limits
- Network propagation still depends on the connection and room/server region; zero real network latency is impossible.
- `inputLead: false` prioritizes faster remote response over adaptive input scheduling. It should be tested on PC + phone: watch the existing PING/LEAD/DESYNC HUD, and check whether local prediction corrections increase. If movement becomes more jittery, restore the default input lead.
- This package was not tested in a live modd.io room.

Import
1. Back up the current project.
2. Import this complete ZIP, keeping `sim.ts`, `moddio.json`, `server.ts`, `client/`, and `npm/` in the project root.
3. Recompile the client and simulation in modd.io.
4. Confirm `V0.1 ALPHA.18` and `MULTIPLAYER C18` appear.
5. Test a PC and phone in the same room. Walk, rotate, stop and resume. Watch PING and other HUD counters to distinguish network lag from rendering lag.

No GitHub changes were made and the game was not published.
