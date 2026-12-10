Moddcraft ALPHA.94 — optional Babylon.js renderer

Babylon.js is again available under Settings → Renderer, alongside Three.js and Voxolith.

The key change from the earlier integration is that client/renderer.ts does not import the Babylon runtime at module startup. It uses `import('./babylon-renderer.js')` only after the user chooses Babylon. The optional engine therefore should not run during standard Three.js/Voxolith startup, and failures keep Three.js visible.

Babylon is a WebGL2 renderer with physically based voxel materials, a shadow map for nearby terrain meshes and characters/animals, color tone mapping, FXAA and an optional restrained bloom effect. It reuses the existing voxel meshes and original texture atlas. Shadow casting and Babylon terrain distance are quality-tiered to limit cost on integrated GPUs; the radius is 2/3/4 chunks for Eco/Balanced/High. It is not a full path-tracing shader pack: the lighting uses real-time PBR and shadow maps.

The root moddio.json remains conventional and the Babylon dependency is defined only in npm/package.json and npm/package-lock.json. No Node.js installation on the player's PC is needed to import the ZIP.

Local checks performed: JSON parsing, TypeScript syntax transpilation for modified main/renderer/Babylon files, archive integrity and dependency-manifest consistency. Not verified: the hosted modd.io Security Check, a live published match, actual AMD Vega 11 GPU behavior or mobile WebGL rendering. The package being lazy-loaded does not itself guarantee that the modd.io-hosted Security Check will return; that service must be verified on the platform.
