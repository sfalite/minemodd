Moddcraft Alpha 0.1.44 (C44) — Hotbar item dropping and full hunger on respawn

- Added a server-authoritative G action for the selected hotbar item. G drops one unit; Shift+G drops the full stack.
- Spawned drops in front of the player with physics, while preserving stack counts and clearing an emptied hotbar slot.
- Prevented a drop action received while dead from being queued until after respawn.
- Explicitly reset pending drop state on respawn and restore health, hunger, air, and drowning counters.
- Updated the HUD/version labels and the local chunk-cache namespace to C44.

Validation: TypeScript syntax and JSON structure checked locally; SDK build and published multiplayer test were not run in this environment.
