Moddcraft Alpha 0.1.42 (C42) — Atlas texture isolation and mushroom fixes

- Fixed texture smearing between neighbouring blocks: the chunk mesher still culls internal faces, but each exposed block face now receives its own atlas UVs rather than stretching a single 32x32 atlas tile over a multi-block greedy quad.
- Expanded the block atlas from 8x14 to 8x16 cells (128 tile slots), with nearest-neighbour filtering, no mipmaps, clamp wrapping, and bounded tile lookup.
- Added dedicated atlas cells for mushroom stems, brown caps, red caps and pale spots. World mushrooms now use separate textures for the stalk, cap and spots; inventory/held icons use clean mushroom silhouettes.
- Changed the local chunk-cache namespace to C42 so older cached data isn't reused after the rendering changes.

Validation: TypeScript syntax parsing, JSON validation, atlas-bound and source-invariant checks, and ZIP integrity. The official modd.io build and published visual test were unavailable in this environment.
