MODDCRAFT ALPHA 0.1.22 — SOURCE / SDK PREFLIGHT PATCH

Changes:
- scripts/moddio-preflight.mjs validates manifest paths, JSON, lockfile version agreement, restricted APIs in sim/server and client entry path.
- package.json exposes preflight, security-check (official moddio test), multiplayer play and publish scripts.
- Wildlife movement now uses fixed directions and integer-grid spawn candidates to reduce cross-engine simulation drift.
- Existing game slug minemodd and third-party dependency pins are preserved.

Important: this preflight does not impersonate or bypass modd.io Security Check. To start official SDK test/review through the CLI, the project needs Node.js 22+, npm dependencies and an authorized modd.io login. The platform editor's Security Check panel itself is not controlled by a game source file.
