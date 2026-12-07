/** Lightweight WebGL renderer: block faces are generated per 8x8 chunk and cached. */
const WORLD_W = 48;
const WORLD_D = 48;
const WORLD_H = 24;
const CHUNK = 8;
const CHUNKS = WORLD_W / CHUNK;
const FOG_NEAR = 24;
const FOG_FAR = 43;

type PlayerView = { x: number; y: number; z: number; yaw: number; pitch: number; name: string; health: number };
type RenderState = { blocks: Uint8Array; players: Record<string, PlayerView>; chunkVersions: number[]; time: number };
type ChunkCache = { buffer: WebGLBuffer | null; count: number; version: number };
type Point = [number, number, number];
type Color = [number, number, number];

const BLOCK_COLORS: Record<number, Color> = {
  1: [0.38, 0.67, 0.26], // grass
  2: [0.43, 0.28, 0.16], // dirt
  3: [0.48, 0.51, 0.53], // stone
  4: [0.43, 0.27, 0.12], // log
  5: [0.16, 0.43, 0.23], // leaves
  6: [0.81, 0.72, 0.48], // sand
  7: [0.28, 0.30, 0.31], // coal ore
  8: [0.88, 0.93, 0.95], // snow
  9: [0.70, 0.49, 0.24], // planks
  10: [0.54, 0.32, 0.15], // crafting table
  11: [0.43, 0.46, 0.48], // stone bricks
  17: [0.13, 0.14, 0.15], // bedrock
};

const VS = `
attribute vec3 aPosition;
attribute vec3 aColor;
uniform mat4 uProjection;
uniform mat4 uView;
uniform mat4 uModel;
varying vec3 vColor;
varying float vDistance;
void main() {
  vec4 viewPos = uView * uModel * vec4(aPosition, 1.0);
  gl_Position = uProjection * viewPos;
  vColor = aColor;
  vDistance = length(viewPos.xyz);
}`;
const FS = `
precision mediump float;
uniform vec3 uTint;
uniform vec3 uFogColor;
uniform float uLight;
varying vec3 vColor;
varying float vDistance;
void main() {
  float fog = smoothstep(${FOG_NEAR.toFixed(1)}, ${FOG_FAR.toFixed(1)}, vDistance);
  vec3 lit = vColor * uTint * uLight;
  gl_FragColor = vec4(mix(lit, uFogColor, fog), 1.0);
}`;

function shader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader {
  const result = gl.createShader(type);
  if (!result) throw new Error('WebGL could not create a shader.');
  gl.shaderSource(result, source);
  gl.compileShader(result);
  if (!gl.getShaderParameter(result, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(result) || 'unknown shader error';
    gl.deleteShader(result);
    throw new Error(message);
  }
  return result;
}

function createProgram(gl: WebGLRenderingContext): WebGLProgram {
  const vertex = shader(gl, gl.VERTEX_SHADER, VS);
  const fragment = shader(gl, gl.FRAGMENT_SHADER, FS);
  const result = gl.createProgram();
  if (!result) throw new Error('WebGL could not create a program.');
  gl.attachShader(result, vertex);
  gl.attachShader(result, fragment);
  gl.linkProgram(result);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(result, gl.LINK_STATUS)) {
    const message = gl.getProgramInfoLog(result) || 'unknown program link error';
    gl.deleteProgram(result);
    throw new Error(message);
  }
  return result;
}

function getBlock(blocks: Uint8Array, x: number, y: number, z: number): number {
  if (x < 0 || x >= WORLD_W || z < 0 || z >= WORLD_D || y < 0 || y >= WORLD_H) return 0;
  return blocks[(y * WORLD_D + z) * WORLD_W + x] || 0;
}

function shade(color: Color, factor: number): Color {
  return [color[0] * factor, color[1] * factor, color[2] * factor];
}

function appendQuad(out: number[], points: Point[], color: Color): void {
  const order = [0, 1, 2, 0, 2, 3];
  for (const i of order) {
    const p = points[i];
    out.push(p[0], p[1], p[2], color[0], color[1], color[2]);
  }
}

function facePoints(x: number, y: number, z: number, face: number): Point[] {
  const x0 = x, x1 = x + 1, y0 = y, y1 = y + 1, z0 = z, z1 = z + 1;
  if (face === 0) return [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]]; // +X
  if (face === 1) return [[x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0]]; // -X
  if (face === 2) return [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]]; // +Y
  if (face === 3) return [[x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1]]; // -Y
  if (face === 4) return [[x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [x0, y0, z1]]; // +Z
  return [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]]; // -Z
}

function makeChunkVertices(blocks: Uint8Array, chunkX: number, chunkZ: number): Float32Array {
  const data: number[] = [];
  const startX = chunkX * CHUNK;
  const startZ = chunkZ * CHUNK;
  const light = [0.77, 0.74, 1.0, 0.49, 0.83, 0.69];
  for (let y = 0; y < WORLD_H; y++) {
    for (let z = startZ; z < startZ + CHUNK; z++) {
      for (let x = startX; x < startX + CHUNK; x++) {
        const type = getBlock(blocks, x, y, z);
        if (type === 0) continue;
        const base = BLOCK_COLORS[type] || [0.5, 0.5, 0.5];
        const neighbors = [
          getBlock(blocks, x + 1, y, z), getBlock(blocks, x - 1, y, z),
          getBlock(blocks, x, y + 1, z), getBlock(blocks, x, y - 1, z),
          getBlock(blocks, x, y, z + 1), getBlock(blocks, x, y, z - 1),
        ];
        for (let face = 0; face < 6; face++) {
          if (neighbors[face] !== 0) continue;
          let color: Color = shade(base, light[face]);
          // A grass block has a green top and earthy sides.
          if (type === 1 && face !== 2 && face !== 3) color = shade([0.42, 0.31, 0.18], light[face]);
          // Log end grain is lighter than its bark.
          if (type === 4 && (face === 2 || face === 3)) color = shade([0.66, 0.47, 0.25], light[face]);
          // Coal flecks are visible without using an external texture.
          appendQuad(data, facePoints(x, y, z, face), color);
        }
      }
    }
  }
  return new Float32Array(data);
}

function makeUnitCube(): Float32Array {
  const data: number[] = [];
  for (let face = 0; face < 6; face++) {
    appendQuad(data, facePoints(0, 0, 0, face), [0.92, 0.92, 0.92]);
  }
  return new Float32Array(data);
}

function uploadBuffer(gl: WebGLRenderingContext, data: Float32Array): WebGLBuffer {
  const buffer = gl.createBuffer();
  if (!buffer) throw new Error('WebGL could not allocate a mesh buffer.');
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  return buffer;
}

function vecNormalize(a: number[]): number[] {
  const length = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1;
  return [a[0] / length, a[1] / length, a[2] / length];
}
function vecCross(a: number[], b: number[]): number[] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function vecDot(a: number[], b: number[]): number { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }

function lookAt(eye: number[], center: number[], up: number[]): Float32Array {
  const z = vecNormalize([eye[0] - center[0], eye[1] - center[1], eye[2] - center[2]]);
  const x = vecNormalize(vecCross(up, z));
  const y = vecCross(z, x);
  return new Float32Array([
    x[0], y[0], z[0], 0,
    x[1], y[1], z[1], 0,
    x[2], y[2], z[2], 0,
    -vecDot(x, eye), -vecDot(y, eye), -vecDot(z, eye), 1,
  ]);
}

function perspective(fovy: number, aspect: number, near: number, far: number): Float32Array {
  const f = 1 / Math.tan(fovy / 2);
  const nf = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ]);
}

function modelMatrix(x: number, y: number, z: number, sx: number, sy: number, sz: number): Float32Array {
  return new Float32Array([
    sx, 0, 0, 0,
    0, sy, 0, 0,
    0, 0, sz, 0,
    x, y, z, 1,
  ]);
}

function playerTint(id: string): Color {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0;
  const palette: Color[] = [
    [0.28, 0.68, 0.95], [0.94, 0.45, 0.28], [0.70, 0.48, 0.90],
    [0.93, 0.72, 0.25], [0.27, 0.78, 0.54], [0.94, 0.45, 0.66],
  ];
  return palette[Math.abs(hash) % palette.length];
}

export function createRenderer(canvas: HTMLCanvasElement) {
  const glContext = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!glContext) throw new Error('WebGL is unavailable in this browser. Try enabling hardware acceleration.');
  const gl: WebGLRenderingContext = glContext;
  const program = createProgram(gl);
  const aPosition = gl.getAttribLocation(program, 'aPosition');
  const aColor = gl.getAttribLocation(program, 'aColor');
  const uProjection = gl.getUniformLocation(program, 'uProjection');
  const uView = gl.getUniformLocation(program, 'uView');
  const uModel = gl.getUniformLocation(program, 'uModel');
  const uTint = gl.getUniformLocation(program, 'uTint');
  const uFogColor = gl.getUniformLocation(program, 'uFogColor');
  const uLight = gl.getUniformLocation(program, 'uLight');
  const cubeBuffer = uploadBuffer(gl, makeUnitCube());
  const chunks: ChunkCache[] = Array.from({ length: CHUNKS * CHUNKS }, () => ({ buffer: null, count: 0, version: -1 }));
  let projection = perspective(Math.PI / 3, 1, 0.05, 90);
  let view = new Float32Array(16);
  let canvasWidth = 0;
  let canvasHeight = 0;

  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.disable(gl.CULL_FACE);
  gl.clearDepth(1);
  gl.enableVertexAttribArray(aPosition);
  gl.enableVertexAttribArray(aColor);

  function resize() {
    const cssWidth = Math.max(1, canvas.clientWidth || window.innerWidth);
    const cssHeight = Math.max(1, canvas.clientHeight || window.innerHeight);
    const ratio = Math.min(window.devicePixelRatio || 1, 1.7);
    const width = Math.max(1, Math.round(cssWidth * ratio));
    const height = Math.max(1, Math.round(cssHeight * ratio));
    if (width !== canvasWidth || height !== canvasHeight) {
      canvasWidth = width; canvasHeight = height;
      canvas.width = width; canvas.height = height;
      gl.viewport(0, 0, width, height);
      projection = perspective(Math.PI / 3, width / height, 0.05, 90);
    }
  }

  function syncChunks(blocks: Uint8Array, versions: number[]) {
    for (let cz = 0; cz < CHUNKS; cz++) {
      for (let cx = 0; cx < CHUNKS; cx++) {
        const i = cz * CHUNKS + cx;
        const version = Math.round(versions[i] || 0);
        if (chunks[i].buffer && chunks[i].version === version) continue;
        if (chunks[i].buffer) gl.deleteBuffer(chunks[i].buffer);
        const data = makeChunkVertices(blocks, cx, cz);
        chunks[i] = {
          buffer: uploadBuffer(gl, data),
          count: data.length / 6,
          version,
        };
      }
    }
  }

  function bindMesh(buffer: WebGLBuffer) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.vertexAttribPointer(aPosition, 3, gl.FLOAT, false, 24, 0);
    gl.vertexAttribPointer(aColor, 3, gl.FLOAT, false, 24, 12);
  }

  function drawBox(x: number, y: number, z: number, sx: number, sy: number, sz: number, tint: Color) {
    gl.uniformMatrix4fv(uModel, false, modelMatrix(x, y, z, sx, sy, sz));
    gl.uniform3fv(uTint, tint);
    bindMesh(cubeBuffer);
    gl.drawArrays(gl.TRIANGLES, 0, 36);
  }

  function draw(state: RenderState, localPlayerId: string) {
    resize();
    if (!state || !state.players || !state.blocks) return;
    syncChunks(state.blocks, state.chunkVersions || []);
    const self = state.players[localPlayerId];
    if (!self) return;

    const eye = [self.x, self.y + 1.62, self.z];
    const cp = Math.cos(self.pitch);
    const direction = [Math.sin(self.yaw) * cp, Math.sin(self.pitch), -Math.cos(self.yaw) * cp];
    const center = [eye[0] + direction[0], eye[1] + direction[1], eye[2] + direction[2]];
    view = lookAt(eye, center, [0, 1, 0]);

    const phase = (state.time % 24000) / 24000;
    const daylight = 0.15 + 0.85 * Math.max(0, Math.sin((phase + 0.25) * Math.PI * 2));
    const nightSky: Color = [0.018, 0.027, 0.075];
    const daySky: Color = [0.40, 0.69, 0.94];
    const sky: Color = [
      nightSky[0] + (daySky[0] - nightSky[0]) * daylight,
      nightSky[1] + (daySky[1] - nightSky[1]) * daylight,
      nightSky[2] + (daySky[2] - nightSky[2]) * daylight,
    ];

    gl.clearColor(sky[0], sky[1], sky[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(program);
    gl.uniformMatrix4fv(uProjection, false, projection);
    gl.uniformMatrix4fv(uView, false, view);
    gl.uniform3fv(uFogColor, sky);
    gl.uniform1f(uLight, 0.42 + 0.58 * daylight);
    gl.uniformMatrix4fv(uModel, false, modelMatrix(0, 0, 0, 1, 1, 1));
    gl.uniform3f(uTint, 1, 1, 1);
    for (const chunk of chunks) {
      if (!chunk.buffer || chunk.count === 0) continue;
      bindMesh(chunk.buffer);
      gl.drawArrays(gl.TRIANGLES, 0, chunk.count);
    }

    // Minimal blocky avatars for other people in the same room.
    for (const id of Object.keys(state.players).sort()) {
      if (id === localPlayerId) continue;
      const p = state.players[id];
      const tint = playerTint(id);
      drawBox(p.x - 0.24, p.y + 0.55, p.z - 0.16, 0.48, 0.82, 0.32, tint);
      drawBox(p.x - 0.20, p.y + 1.38, p.z - 0.20, 0.40, 0.40, 0.40, [0.77, 0.60, 0.43]);
      drawBox(p.x - 0.23, p.y + 0.05, p.z - 0.13, 0.18, 0.52, 0.25, [0.23, 0.28, 0.36]);
      drawBox(p.x + 0.05, p.y + 0.05, p.z - 0.13, 0.18, 0.52, 0.25, [0.23, 0.28, 0.36]);
    }
  }

  return { draw };
}
