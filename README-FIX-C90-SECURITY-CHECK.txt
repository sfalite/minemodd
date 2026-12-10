HISTORICAL NOTE — ALPHA.93 supersedes the Babylon lazy-loading approach described here: the Babylon dependency/adapter was removed from the active runtime while recovering the Security Check, and the previous manifest entrypoint fields were restored.

Moddcraft V0.1 ALPHA.90 — security-check and renderer startup audit

Changes made
- Removed FastNoiseLite from worldgen.ts, which is imported by sim.ts. The authoritative simulation now uses stateless seed/coordinate hash-value noise. FastNoiseLite stays as a client-only dependency for decorative noise in client/visual-noise.ts.
- Changed Babylon.js to a lazy-loaded optional renderer. The Babylon module is imported only after the player chooses Babylon.js in Settings; normal Three.js/Voxolith startup no longer evaluates the optional engine module. If loading fails, the renderer stays on its existing Three.js drawing path and reports the Babylon import error in the status area.
- Audited the sim/server restricted API patterns, transitive worldgen imports, package and lockfile dependency consistency, project entry points, and remote URL usage in runtime HTML/client sources.
- Updated the title/version metadata to ALPHA.90. Texture/image/audio assets were not changed.

Why this was worth fixing
- A previous security-fix note documented that the authoritative sim graph should not import FastNoiseLite or keep generator instances in a module-level cache. The current worldgen.ts had later reintroduced both. It was a concrete deterministic-simulation compatibility risk and has now been removed.
- Babylon.js had been statically imported by client/renderer.ts, so its engine module was evaluated even when Three.js or Voxolith was selected. It is now isolated until explicitly chosen.

Validation/limits
- Static source checks and JSON/dependency checks can be run locally; archive integrity is checked after packaging.
- The official modd.io CLI could not be downloaded/executed in this environment because DNS resolution for registry.npmjs.org failed (EAI_AGAIN). Therefore this package does not claim that the platform-owned Security Check panel has been executed or can be forced to appear by source code. Confirm the actual check in the modd.io editor or official CLI after import.
