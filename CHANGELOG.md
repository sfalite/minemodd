# Moddcraft V0.1 ALPHA — update notes

## World, survival HUD and controls

- Removed jump cooldown behavior; jump input is buffered briefly and gets a short coyote-time grace window.
- Rebuilt terrain generation around smooth, interpolated height fields instead of independent random column heights.
- Expanded the world to 64 × 64 blocks with a 32-block build height and a flat central spawn clearing.
- Improved desert, plains and snowy regions, spread trees apart to avoid overlapping trunks/canopies, and refined the outer bedrock rim.
- Added a 20-point health bar (10 hearts) and a 20-point hunger bar above the hotbar.
- Hunger gradually decreases; leaves can drop apples, and right-clicking with an apple selected restores hunger.
- Added a blocky first-person arm/hand that follows the camera and reacts while mining or placing.
- Kept all block dimensions at exactly 1 × 1 × 1.

The GitHub repository is intentionally unchanged. Import the full project ZIP manually. The official modd.io build/review still needs to be run after importing because this development environment did not install the npm dependencies.

## Server browser and project validation

- Added a dedicated server browser reachable with the M key and an in-game Servers button.
- Added region tabs populated from the platform response, with the nearest region first.
- Added live refresh, current server status, occupancy/full labels, Join actions, Quick Play, and New Server actions scoped to the chosen region.
- Added a local-dev fallback so the single regionless dev room is visible and unsupported region switching is explained instead of showing an empty list.
- Added playersPerRoom and tickRate to moddio.json to match the simulation settings.
- No GitHub files were changed. Platform-side Security Check/review still must be triggered by modd.io after import/publish; source files cannot force the platform UI to launch it.

## Security Check packaging fix

- Added the previously missing `npm/package-lock.json` for PixiJS 3D, PixiJS, Three.js, and their transitive dependencies.
- Pinned package tarball locations and integrity hashes; verified that the lockfile matches `npm/package.json` using `npm install --package-lock-only --offline`.
- Validated the JSON manifests, required paths, simulation/server restricted-API scan, and TypeScript syntax/transpile checks.
- The actual modd.io build and server-side Security Check have not been run from this environment; the platform still needs to process the imported project.
