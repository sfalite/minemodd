HISTORICAL NOTE — ALPHA.93 supersedes the `latest` CLI dependency change. The current import package removes local CLI metadata and does not ask the user to install Node.js.

MODDCRAFT V0.1 ALPHA.91 — ruleset version and validation workflow alignment

Changes
- Bumped the simulation ruleset identifier from the stale 0.1-alpha.56 to 0.1-alpha.91 so the ruleset version matches the updated project generation.
- Changed the root CLI devDependency from a fixed moddio 0.13.0 pin to the `latest` dist tag, matching the current official modd.io CLI instructions. This does not alter the `npm/` runtime dependency lockfile.
- Kept `playersPerRoom` and `tickRate` in moddio.json: the official current publishing-check documentation still lists these as supported metadata fields, while sim.ts also defines the simulation tick rate and player cap.
- Audited runtime imports: all local TS imports resolve, all external runtime package imports are declared in npm/package.json, and no external HTTP(S)/WebSocket URLs, eval/new Function, Math.random, Date/timer, browser globals, or forbidden network APIs were found in the authoritative sim/server import graph (scope note below).

Validation status
- Parsed moddio.json, package.json, npm/package.json and npm/package-lock.json. All runtime dependency versions match the lockfile entries.
- Checked every implementation TypeScript file for parse/transpile diagnostics; no syntax diagnostics were emitted.
- Checked local module resolution, entrypoint files, ZIP root structure, and archive integrity.
- The official modd.io CLI could not be downloaded here because registry.npmjs.org returned EAI_AGAIN (DNS lookup failure). Therefore `moddio test`, `moddio play`, `moddio publish`, and the platform-owned Security Check/review were not run. Updating the stale ruleset identifier and current CLI channel are grounded fixes, not a guarantee that a hosted UI/review panel will display.

Scope note
- Source/API checks are static only. A successful official CLI build and the actual site's Security Check/review status must be confirmed by the modd.io platform.
- No image, texture, sound, or music assets were modified.
