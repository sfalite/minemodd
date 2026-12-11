## ALPHA.97 — security recovery / renderer isolation

- Pinned the root CLI dependency to `moddio@0.13.4`.
- Set explicit supported manifest entry paths and removed the duplicate tick-rate metadata; the sim remains the source of truth for tick rate and player count.
- Synchronized the deterministic simulation version with ALPHA.97.
- Removed Babylon.js from the active client bundle/dependency graph while investigating the missing hosted Security Check. The prior dynamic import was not a separate bundle with the current CLI bundler settings.
- Preserved Three.js, the Voxolith compatibility path, original textures, images, audio and music.
- Removed a stale audit report from the uploaded source set.
- A successful static audit does not itself start or certify the hosted modd.io review.
