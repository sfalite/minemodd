## Procedural-generation references and adaptations

The following public projects informed feature selection and algorithm design. Their standalone application source is not copied into Moddcraft; the compatible portions are independently implemented in the shared deterministic voxel generator.

- Hydraulic erosion reference demo: https://github.com/ctkrug/erosion — stream-power incision and sediment-deposition concepts are represented by `worldgen-hydraulic-erosion.ts`.
- TypeScript procedural-world reference: https://github.com/davudk/procedural-world-generation — tectonic boundaries, climate, hydrology and biome-stage concepts are represented by `worldgen-geology.ts`, `worldgen-climate.ts` and `worldgen.ts`.
- ProceduralTerrains: https://github.com/ZyFou/ProceduralTerrains — slope, shoreline and surface-material classification is adapted to voxel columns in `worldgen-surface.ts` and `worldgen.ts`; the competing surface-mesh renderer is not bundled.
- Voxolith generators: https://voxolith.github.io/docs/generators/ — terrain/rock/shrub/grass/building/creature roles are adapted to existing Moddcraft voxel blocks and animal simulation in `worldgen-voxolith-props.ts` and `sim.ts`. The full upstream Voxolith renderer/engine remains separate from this compatibility project.

These references are algorithm/design inspiration only; no implementation source from these four projects has been copied into the project. FastNoiseLite is the only terrain-generator library used directly as a dependency; its separate MIT license remains available in the package installation.

## FastNoiseLite

- Project: https://github.com/Auburn/FastNoiseLite
- The terrain generator uses the `fastnoise-lite` JavaScript package and OpenSimplex2 noise fields. FastNoiseLite is distributed under the MIT License; see the upstream `LICENSE` file for the full notice and terms. No source files from the separate erosion, ProceduralTerrains, or procedural-world demo applications are bundled in this project; their concepts are implemented as Moddcraft-specific deterministic CPU modules.

# Third-party notices

## Voxolith renderer and engine atmosphere behavior

Project references:
- https://github.com/voxolith/renderer
- https://github.com/voxolith/engine

The C64 WebGPU compatibility host adapts the public `classicSky` / `timeOfDay` atmosphere behavior (sky gradient, celestial directions, stars and drifting cloud field) to this project's WGSL full-screen pass. The upstream Voxolith renderer's raymarching engine is **not** included; Moddcraft's host is an independent compatibility renderer that communicates via the local snapshot bridge. C64 extends the independent atmospheric treatment with additional cloud layers, night-sky glow, sun/moon scattering and Voxolith-inspired material responses; it does not bundle upstream implementation source.

The referenced Voxolith renderer and engine repositories are distributed under the MIT License, Copyright (c) 2026 Voxolith contributors. The notice below is included to preserve attribution for the referenced/adapted atmosphere behavior.

MIT License

Copyright (c) 2026 Voxolith contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## C62 cloud rendering note

The elevated 3D clouds are generated procedurally inside Moddcraft and rendered via a single Three.js `InstancedMesh`; the WebGPU compatibility host receives the same world-space cloud transforms. No new third-party dependency was added for this cloud-density update.

## PlayCanvas Engine

- Package: `playcanvas@2.24.4`
- Project: https://github.com/playcanvas/engine
- Package: https://www.npmjs.com/package/playcanvas
- License: MIT
- The engine is imported from the npm registry and used as a rendering dependency. Moddcraft-specific renderer code mirrors scene geometry/material state and does not include a modified copy of the engine source.

PlayCanvas Engine is distributed under the MIT License. Copyright (c) 2011–2026 PlayCanvas Ltd. All rights reserved. The package's full license text is published in the `LICENSE` file at https://github.com/playcanvas/engine/blob/main/LICENSE.

Its type-only/runtime dependency entries are `@types/webxr@0.5.24` (MIT) and `@webgpu/types@0.1.74` (BSD-3-Clause), as recorded in `npm/package-lock.json`. Their full license notices are available from the respective npm packages: https://www.npmjs.com/package/@types/webxr and https://www.npmjs.com/package/@webgpu/types.
