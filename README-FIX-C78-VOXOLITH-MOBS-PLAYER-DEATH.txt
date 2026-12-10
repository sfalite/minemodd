Moddcraft V0.1 ALPHA.78

Changes:
- Voxolith mob yaw now uses the simulation yaw directly, matching local -Z forward and the authoritative ANIMAL_DIRECTIONS table.
- Player death animation is rendered once. The initial death tick remains stored while dead; it is cleared only when the player is alive again.
- After the body disappears, a short deterministic white particle burst appears for 16 render ticks. It is not restarted while the player remains dead.

Validation: source-level checks only; the modd.io runtime and live WebGPU rendering were not available for an in-game visual test.
