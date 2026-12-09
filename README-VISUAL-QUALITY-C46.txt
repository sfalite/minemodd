Moddcraft Alpha 0.1.46 (C46) — higher-quality textures, entity shadows, and adaptive rendering

- Increased the texture atlas from 32px to 64px per cell and aligned atlas UVs, preserving nearest-neighbor pixel-art sampling and avoiding mipmap bleeding.
- Added deterministic fine surface detail across solid block textures: small material grain, stone fractures, wood grain/end rings, mineral flecks, sand grains, and leaf texture accents.
- Upgraded item icons and dropped-item textures to 64px and added crisp directional edge shading/outline to make all item icons read more clearly at inventory scale.
- Improved light/shadow response on the existing casting/receiving meshes for chunk blocks, player avatars, and animal meshes. New chunk/avatar/mob creation requests a shadow-map refresh. Shadow map resolution, blur radius, and update cadence follow the quality profile.
- Added dynamic quality tiers (eco/balanced/high) based on hardware estimates and frame-time samples. Sustained low FPS lowers pixel ratio and shadow-map resolution; sustained high FPS may raise quality on capable devices. Thresholds include hysteresis to avoid rapid toggling.
- Quality profile also adjusts chunk builds per frame. Graphics profile is client-only; authoritative simulation/determinism is unchanged.

Validation: TypeScript syntax checks, isolated textures.ts/item metadata type-check, JSON parsing, atlas size/UV consistency checks, and ZIP integrity. The official modd.io build and published-game visual test were not available in this environment.
