# Third-party notices

## Voxolith renderer and engine atmosphere behavior

Project references:
- https://github.com/voxolith/renderer
- https://github.com/voxolith/engine

The C58 WebGPU compatibility host adapts the public `classicSky` / `timeOfDay` atmosphere behavior (sky gradient, celestial directions, stars and drifting cloud field) to this project's WGSL full-screen pass. The upstream Voxolith renderer's raymarching engine is **not** included; Moddcraft's host is an independent compatibility renderer that communicates via the local snapshot bridge.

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
