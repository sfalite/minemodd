Moddcraft V0.1 ALPHA.80 — Voxolith day/night phase correction

Problem
Voxolith showed nighttime lighting during Moddcraft daytime and daytime lighting at night.

Cause
The two systems use different normalized time conventions. Moddcraft's existing world clock starts with daylight (phase 0), while the Voxolith adapter interpreted phase 0 as midnight.

Fix
Convert the Moddcraft phase to Voxolith's documented convention before supplying snapshot timeOfDay/daylight and per-frame atmosphere inputs. The calculated solar elevation, sun and moon directions, sky gradient and lighting now follow the same phase.

Validation
Static source checks only. The WebGPU renderer was not run inside modd.io, so visual behavior still needs to be confirmed in the published game.
