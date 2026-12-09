/**
 * Experimental WebGPU terrain host for the Moddcraft <-> Voxolith snapshot protocol.
 *
 * This is a small native WebGPU compatibility renderer, not a vendored copy of the upstream
 * Voxolith raymarcher. It lets us validate WebGPU device/canvas setup and consume the same
 * deterministic voxel snapshots while the official Voxolith packages still require their own
 * Bun/Vite workspace. It is opt-in (F8 or ?webgpu=1) and always leaves Three.js/WebGL as fallback.
 */
import type { VoxolithCameraFrame, VoxolithHost, VoxolithSnapshot } from './voxolith-bridge.js';

type ChunkRecord = VoxolithSnapshot['chunks'][number];
type GpuChunk = { source: ChunkRecord; vertexBuffer: any | null; vertexCount: number; min: [number, number, number]; max: [number, number, number] };
type GpuContext = { gpu: any; adapter: any; device: any; context: any; format: string; pipeline: any; uniformBuffer: any; bindGroup: any; depthTexture: any | null; atlasTexture: any; atlasSampler: any; cloudBuffer: any | null; cloudVertexCount: number };

const SHADER = /* wgsl */ `
struct FrameUniforms {
  viewProjection: mat4x4<f32>,
  skyAndDay: vec4<f32>,
};
@group(0) @binding(0) var<uniform> frame: FrameUniforms;
@group(0) @binding(1) var blockAtlas: texture_2d<f32>;
@group(0) @binding(2) var blockSampler: sampler;
struct VertexOut {
  @builtin(position) position: vec4<f32>,
  @location(0) uv: vec2<f32>,
  @location(1) tint: vec3<f32>,
};
@vertex fn vsMain(@location(0) position: vec3<f32>, @location(1) uv: vec2<f32>, @location(2) tint: vec3<f32>) -> VertexOut {
  var out: VertexOut;
  out.position = frame.viewProjection * vec4<f32>(position, 1.0);
  out.uv = uv;
  out.tint = tint;
  return out;
}
@fragment fn fsMain(@location(0) uv: vec2<f32>, @location(1) tint: vec3<f32>) -> @location(0) vec4<f32> {
  let daylight = clamp(frame.skyAndDay.w, 0.0, 1.0);
  let isCloud = uv.x < 0.0;
  var texel = vec3<f32>(1.0, 1.0, 1.0);
  if (!isCloud) {
    texel = textureSample(blockAtlas, blockSampler, uv).rgb;
  } else {
    // Clouds use solid voxel puffs in the same WebGPU depth pass as the blocks,
    // so a roof or mountain reliably hides the cloud behind it.
    texel = mix(vec3<f32>(0.48, 0.54, 0.63), vec3<f32>(1.0, 1.0, 1.0), clamp(daylight + 0.22, 0.0, 1.0));
  }
  let light = select(0.24 + daylight * 0.72, 0.78 + daylight * 0.22, isCloud);
  return vec4<f32>(texel * tint * light, 1.0);
}
`;

const FACE_DATA = [
  { d: [1, 0, 0], shade: 0.80, p: [[1,0,0],[1,1,0],[1,1,1],[1,0,1]] },
  { d: [-1, 0, 0], shade: 0.74, p: [[0,0,1],[0,1,1],[0,1,0],[0,0,0]] },
  { d: [0, 1, 0], shade: 1.00, p: [[0,1,0],[0,1,1],[1,1,1],[1,1,0]] },
  { d: [0, -1, 0], shade: 0.58, p: [[0,0,1],[0,0,0],[1,0,0],[1,0,1]] },
  { d: [0, 0, 1], shade: 0.86, p: [[1,0,1],[1,1,1],[0,1,1],[0,0,1]] },
  { d: [0, 0, -1], shade: 0.72, p: [[0,0,0],[0,1,0],[1,1,0],[1,0,0]] },
] as const;
const TRIANGLE_CORNERS = [0, 1, 2, 0, 2, 3] as const;

function chunkKey(cx: number, cz: number): string { return `${cx},${cz}`; }
function floorMod(n: number, m: number): number { return ((n % m) + m) % m; }

export function createVoxolithWebGpuHost(referenceCanvas: HTMLCanvasElement): VoxolithHost & {
  setEnabled: (enabled: boolean) => void;
  setVisible: (visible: boolean) => void;
  setFrame: (frame: VoxolithCameraFrame) => void;
  isRendering: () => boolean;
  isPrimaryRenderer: () => boolean;
  getStatus: () => string;
} {
  const canvas = document.createElement('canvas');
  canvas.id = 'moddcraft-webgpu-terrain';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;inset:0;display:none;width:100vw;height:100vh;pointer-events:none;z-index:0;';
  const canvasParent = referenceCanvas.parentElement || document.body;
  canvasParent.insertBefore(canvas, referenceCanvas);

  const chunkMap = new Map<string, ChunkRecord>();
  const gpuChunks = new Map<string, GpuChunk>();
  const dirtyQueue: string[] = [];
  const dirtySet = new Set<string>();
  let snapshot: VoxolithSnapshot | null = null;
  let gpu: GpuContext | null = null;
  let devicePromise: Promise<void> | null = null;
  let enabled = false;
  let pageVisible = document.visibilityState === 'visible';
  let failed = false;
  let ready = false;
  let initMessage = 'WebGPU experimental renderer is off. Press F8 to try it.';
  let pumpScheduled = false;
  let frame: VoxolithCameraFrame | null = null;
  let resizeKey = '';
  let lastSubmittedFrame = 0;
  let atlasUploaded = false;
  let lastVisibleChunkDrawCount = 0;
  let lastVisibleVertexCount = 0;
  const visibleChunksToDraw: GpuChunk[] = [];
  let atlasSource: CanvasImageSource | null = null;
  let cloudTransforms: Float32Array | null = null;

  function updateCanvasVisibility(): void {
    // Never cover the proven WebGL terrain until WebGPU has a real atlas and has
    // successfully submitted at least one visible, non-empty terrain chunk. Merely
    // owning empty GPU buffers used to make the scene transparent and appear black.
    const frameFresh = lastSubmittedFrame > 0 && performance.now() - lastSubmittedFrame < 600;
    const show = enabled && pageVisible && ready && atlasUploaded &&
      lastVisibleChunkDrawCount > 0 && lastVisibleVertexCount > 0 && frameFresh && !failed;
    canvas.style.display = show ? 'block' : 'none';
  }

  function markDirty(key: string): void {
    if (!dirtySet.has(key)) { dirtySet.add(key); dirtyQueue.push(key); }
  }
  function markWithNeighbours(cx: number, cz: number): void {
    markDirty(chunkKey(cx, cz));
    markDirty(chunkKey(cx - 1, cz)); markDirty(chunkKey(cx + 1, cz));
    markDirty(chunkKey(cx, cz - 1)); markDirty(chunkKey(cx, cz + 1));
  }

  async function initGpu(): Promise<void> {
    if (devicePromise) return devicePromise;
    devicePromise = (async () => {
      try {
        const nav = navigator as Navigator & { gpu?: any };
        if (!nav.gpu || !window.isSecureContext) throw new Error('WebGPU requires a secure context and navigator.gpu.');
        const adapter = await nav.gpu.requestAdapter({ powerPreference: 'high-performance' });
        if (!adapter) throw new Error('No compatible WebGPU adapter was found.');
        const device = await adapter.requestDevice();
        const context = (canvas as any).getContext('webgpu');
        if (!context) throw new Error('The browser could not create a WebGPU canvas context.');
        const format = nav.gpu.getPreferredCanvasFormat();
        context.configure({ device, format, alphaMode: 'opaque' });
        const shader = device.createShaderModule({ code: SHADER, label: 'Moddcraft Voxolith WebGPU shader' });
        const pipeline = device.createRenderPipeline({
          label: 'Moddcraft textured Voxolith-compatible WebGPU terrain',
          layout: 'auto',
          vertex: { module: shader, entryPoint: 'vsMain', buffers: [{
            arrayStride: 32,
            attributes: [
              { shaderLocation: 0, offset: 0, format: 'float32x3' },
              { shaderLocation: 1, offset: 12, format: 'float32x2' },
              { shaderLocation: 2, offset: 20, format: 'float32x3' },
            ],
          }] },
          fragment: { module: shader, entryPoint: 'fsMain', targets: [{ format }] },
          primitive: { topology: 'triangle-list', cullMode: 'none' },
          depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
        });
        const uniformBuffer = device.createBuffer({ size: 80, usage: 0x40 | 0x08 }); // UNIFORM | COPY_DST
        // Until the renderer supplies its exact atlas, show a neutral fallback texture.
        let atlasTexture = device.createTexture({ size: { width: 1, height: 1, depthOrArrayLayers: 1 }, format: 'rgba8unorm', usage: 0x04 | 0x02 });
        device.queue.writeTexture({ texture: atlasTexture }, new Uint8Array([190, 190, 190, 255]), { bytesPerRow: 4, rowsPerImage: 1 }, { width: 1, height: 1, depthOrArrayLayers: 1 });
        const atlasSampler = device.createSampler({ magFilter: 'nearest', minFilter: 'nearest', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
        const bindGroup = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [
          { binding: 0, resource: { buffer: uniformBuffer } },
          { binding: 1, resource: atlasTexture.createView() },
          { binding: 2, resource: atlasSampler },
        ] });
        gpu = { gpu: nav.gpu, adapter, device, context, format, pipeline, uniformBuffer, bindGroup, depthTexture: null, atlasTexture, atlasSampler, cloudBuffer: null, cloudVertexCount: 0 };
        if (atlasSource) uploadTextureAtlas(atlasSource);
        if (cloudTransforms) uploadCloudGeometry(cloudTransforms);
        device.lost?.then(() => {
          failed = true; ready = false; devicePromise = null;
          initMessage = 'WebGPU device was lost; use Three.js/WebGL or press F8 to retry.';
          disposeGpuBuffers(); updateCanvasVisibility();
        }).catch(() => undefined);
        ready = true;
        failed = false;
        initMessage = 'WebGPU is ready. Building voxel terrain from Voxolith snapshots.';
        resizeCanvas();
        scheduleBuildPump();
        updateCanvasVisibility();
      } catch (error) {
        failed = true; ready = false;
        initMessage = `WebGPU unavailable (${error instanceof Error ? error.message : String(error)}); Three.js/WebGL remains active.`;
        // A manual F8 retry may succeed after a browser/device transient failure.
        devicePromise = null;
        updateCanvasVisibility();
      }
    })();
    return devicePromise;
  }

  function disposeGpuBuffers(): void {
    for (const entry of gpuChunks.values()) entry.vertexBuffer?.destroy?.();
    gpuChunks.clear();
    lastSubmittedFrame = 0;
    lastVisibleChunkDrawCount = 0;
    lastVisibleVertexCount = 0;
    if (gpu?.depthTexture) gpu.depthTexture.destroy?.();
    if (gpu?.atlasTexture) gpu.atlasTexture.destroy?.();
    if (gpu?.cloudBuffer) gpu.cloudBuffer.destroy?.();
    gpu = gpu ? { ...gpu, depthTexture: null, cloudBuffer: null, cloudVertexCount: 0 } : null;
  }

  function resizeCanvas(): void {
    if (!gpu || !frame) return;
    const dpr = Math.max(0.5, Math.min(frame.pixelRatio || 1, 1.0));
    const width = Math.max(1, Math.floor(frame.viewportWidth * dpr));
    const height = Math.max(1, Math.floor(frame.viewportHeight * dpr));
    const key = `${width}x${height}`;
    if (resizeKey === key) return;
    resizeKey = key;
    canvas.width = width; canvas.height = height;
    if (gpu.depthTexture) gpu.depthTexture.destroy?.();
    gpu.depthTexture = gpu.device.createTexture({ size: { width, height, depthOrArrayLayers: 1 }, format: 'depth24plus', usage: 0x10 }); // RENDER_ATTACHMENT
  }

  function rebuildBindGroup(): void {
    if (!gpu) return;
    gpu.bindGroup = gpu.device.createBindGroup({ layout: gpu.pipeline.getBindGroupLayout(0), entries: [
      { binding: 0, resource: { buffer: gpu.uniformBuffer } },
      { binding: 1, resource: gpu.atlasTexture.createView() },
      { binding: 2, resource: gpu.atlasSampler },
    ] });
  }

  function uploadTextureAtlas(source: CanvasImageSource): void {
    if (!gpu) return;
    const anySource = source as any;
    const width = Math.max(1, Math.floor(Number(anySource.width) || Number(anySource.videoWidth) || 1));
    const height = Math.max(1, Math.floor(Number(anySource.height) || Number(anySource.videoHeight) || 1));
    if (width <= 1 || height <= 1) {
      atlasUploaded = false; lastSubmittedFrame = 0; updateCanvasVisibility(); return;
    }
    try {
      const nextTexture = gpu.device.createTexture({ size: { width, height, depthOrArrayLayers: 1 }, format: 'rgba8unorm', usage: 0x04 | 0x02 });
      gpu.device.queue.copyExternalImageToTexture({ source: anySource }, { texture: nextTexture }, { width, height, depthOrArrayLayers: 1 });
      const oldTexture = gpu.atlasTexture;
      gpu.atlasTexture = nextTexture;
      rebuildBindGroup();
      if (oldTexture) oldTexture.destroy?.();
      atlasUploaded = true;
      initMessage = `WebGPU atlas loaded (${width}×${height}); waiting for visible terrain.`;
      updateCanvasVisibility();
    } catch (error) {
      atlasUploaded = false; lastSubmittedFrame = 0;
      initMessage = `WebGPU texture upload failed; Three.js/WebGL remains active (${error instanceof Error ? error.message : String(error)}).`;
      updateCanvasVisibility();
    }
  }

  function uploadCloudGeometry(transforms: Float32Array): void {
    cloudTransforms = transforms.slice();
    if (!gpu) return;
    const faces = FACE_DATA;
    const cornerOrder = TRIANGLE_CORNERS;
    const values: number[] = [];
    // transforms contain world-space x,y,z,sx,sy,sz tuples. UV x=-1 selects a flat cloud
    // material in the fragment shader; it still shares the terrain's depth buffer.
    for (let i = 0; i + 5 < transforms.length; i += 6) {
      const x = transforms[i], y = transforms[i + 1], z = transforms[i + 2];
      const sx = transforms[i + 3], sy = transforms[i + 4], sz = transforms[i + 5];
      for (let fi = 0; fi < faces.length; fi++) {
        const face = faces[fi];
        for (const corner of cornerOrder) {
          const point = face.p[corner];
          values.push(x + (point[0] - 0.5) * sx, y + (point[1] - 0.5) * sy, z + (point[2] - 0.5) * sz,
            -1, -1, face.shade * 0.96, face.shade * 0.98, face.shade);
        }
      }
    }
    const data = new Float32Array(values);
    const nextBuffer = data.length ? gpu.device.createBuffer({ size: Math.max(4, Math.ceil(data.byteLength / 4) * 4), usage: 0x20 | 0x08 }) : null;
    if (nextBuffer) gpu.device.queue.writeBuffer(nextBuffer, 0, data);
    if (gpu.cloudBuffer) gpu.cloudBuffer.destroy?.();
    gpu.cloudBuffer = nextBuffer;
    gpu.cloudVertexCount = data.length / 8;
  }

  function tileForBlock(id: number, faceIndex: number): number {
    // IDs 33-35 are flowing-water levels in worldgen, but atlas cells 33-35 are
    // reserved for grass/log variants; tile 116 contains dedicated water texture.
    if (id >= 32 && id <= 35) return 116;
    if (id === 1) return faceIndex === 2 ? 34 : faceIndex === 3 ? 2 : 33;
    if (id === 4 && (faceIndex === 2 || faceIndex === 3)) return 35;
    return Math.max(0, Math.min(127, id));
  }

  function atlasUvForFace(tileId: number, point: readonly number[], faceIndex: number): [number, number] {
    const columns = 8, rows = 16, tileSize = 64, inset = 1;
    let localU: number, localV: number;
    if (faceIndex === 2 || faceIndex === 3) { localU = point[0]; localV = point[2]; }
    else if (faceIndex === 0 || faceIndex === 1) { localU = point[2]; localV = 1 - point[1]; }
    else { localU = point[0]; localV = 1 - point[1]; }
    const col = tileId % columns, row = Math.floor(tileId / columns);
    const px = col * tileSize + inset + localU * (tileSize - inset * 2);
    const py = row * tileSize + inset + localV * (tileSize - inset * 2);
    return [px / (columns * tileSize), py / (rows * tileSize)];
  }

  function getWorldBlock(x: number, y: number, z: number): number {
    if (!snapshot || y < 0 || y >= snapshot.worldHeight) return 0;
    const size = snapshot.chunkSize;
    const cx = Math.floor(x / size), cz = Math.floor(z / size);
    const chunk = chunkMap.get(chunkKey(cx, cz));
    if (!chunk) return 0;
    const lx = floorMod(x, size), lz = floorMod(z, size);
    return chunk.blocks[(y * size + lz) * size + lx] || 0;
  }

  function paletteColor(type: number): [number, number, number] {
    const palette = snapshot?.paletteRGBA;
    const offset = Math.max(0, Math.min(255, type)) * 4;
    if (palette && palette[offset + 3] > 0) return [palette[offset], palette[offset + 1], palette[offset + 2]];
    // Deterministic fallback tint keeps new/unknown block IDs visibly distinct.
    const h = Math.imul(type + 17, 2654435761) >>> 0;
    return [0.24 + ((h & 255) / 255) * 0.42, 0.24 + (((h >>> 8) & 255) / 255) * 0.42, 0.24 + (((h >>> 16) & 255) / 255) * 0.42];
  }

  function buildChunkVertices(chunk: ChunkRecord): Float32Array {
    const size = snapshot?.chunkSize || 8;
    const height = snapshot?.worldHeight || 96;
    const startX = chunk.cx * size, startZ = chunk.cz * size;
    const values: number[] = [];
    for (let y = 0; y < height; y++) {
      for (let z = 0; z < size; z++) {
        for (let x = 0; x < size; x++) {
          const id = chunk.blocks[(y * size + z) * size + x] || 0;
          if (!id) continue;
          const currentIsWater = id >= 32 && id <= 35;
          const isLava = id === 88 || id === 89;
          const tint: [number, number, number] = currentIsWater ? [0.53, 0.78, 1.0] : isLava ? [1.0, 0.64, 0.36] : [1, 1, 1];
          for (let faceIndex = 0; faceIndex < FACE_DATA.length; faceIndex++) {
            const face = FACE_DATA[faceIndex];
            const neighbour = getWorldBlock(startX + x + face.d[0], y + face.d[1], startZ + z + face.d[2]);
            const neighbourIsWater = neighbour >= 32 && neighbour <= 35;
            // Keep exposed voxel faces only, but never cull the terrain shore next to water.
            if (currentIsWater ? neighbour !== 0 : (neighbour !== 0 && !neighbourIsWater)) continue;
            const tile = tileForBlock(id, faceIndex);
            const worldPoints = face.p.map((point) => [startX + x + point[0], y + point[1], startZ + z + point[2]] as const);
            for (const corner of TRIANGLE_CORNERS) {
              const point = worldPoints[corner];
              const uv = atlasUvForFace(tile, face.p[corner], faceIndex);
              values.push(point[0], point[1], point[2], uv[0], uv[1], tint[0] * face.shade, tint[1] * face.shade, tint[2] * face.shade);
            }
          }
        }
      }
    }
    return new Float32Array(values);
  }

  function buildOneChunk(key: string): void {
    if (!gpu || !snapshot || !enabled) return;
    const source = chunkMap.get(key);
    const old = gpuChunks.get(key);
    if (!source) {
      old?.vertexBuffer?.destroy?.(); gpuChunks.delete(key); updateCanvasVisibility(); return;
    }
    // The snapshot blocks are immutable and versioned, so skip uploads if nothing changed.
    if (old && old.source.revision === source.revision && old.source.editSignature === source.editSignature) return;
    const vertices = buildChunkVertices(source);
    old?.vertexBuffer?.destroy?.();
    let vertexBuffer: any | null = null;
    if (vertices.length > 0) {
      vertexBuffer = gpu.device.createBuffer({ size: Math.max(4, Math.ceil(vertices.byteLength / 4) * 4), usage: 0x20 | 0x08 }); // VERTEX | COPY_DST
      gpu.device.queue.writeBuffer(vertexBuffer, 0, vertices);
    }
    gpuChunks.set(key, { source, vertexBuffer, vertexCount: vertices.length / 8, min: [source.cx * (snapshot.chunkSize), 0, source.cz * snapshot.chunkSize], max: [(source.cx + 1) * snapshot.chunkSize, snapshot.worldHeight, (source.cz + 1) * snapshot.chunkSize] });
    updateCanvasVisibility();
  }

  function scheduleBuildPump(): void {
    if (pumpScheduled || !enabled || !ready || !dirtyQueue.length) return;
    pumpScheduled = true;
    const process = (deadline?: { timeRemaining: () => number }): void => {
      pumpScheduled = false;
      let built = 0;
      // Keep each idle task bounded; a snapshot can contain many chunks around the player.
      while (dirtyQueue.length && built < 2 && (built === 0 || !deadline || deadline.timeRemaining() > 3)) {
        const key = dirtyQueue.shift()!; dirtySet.delete(key);
        try { buildOneChunk(key); } catch (error) { failed = true; initMessage = `WebGPU chunk build failed: ${error instanceof Error ? error.message : String(error)}`; updateCanvasVisibility(); return; }
        built++;
      }
      if (dirtyQueue.length) scheduleBuildPump();
    };
    const idle = (window as Window & { requestIdleCallback?: (cb: (deadline: { timeRemaining: () => number }) => void, options?: { timeout: number }) => number }).requestIdleCallback;
    if (idle) idle(process, { timeout: 180 }); else window.setTimeout(() => process(), 0);
  }

  function intersectsFrustum(chunk: GpuChunk, planes: Float32Array): boolean {
    if (planes.length < 24) return true;
    for (let i = 0; i < 6; i++) {
      const j = i * 4, nx = planes[j], ny = planes[j + 1], nz = planes[j + 2], d = planes[j + 3];
      const x = nx >= 0 ? chunk.max[0] : chunk.min[0];
      const y = ny >= 0 ? chunk.max[1] : chunk.min[1];
      const z = nz >= 0 ? chunk.max[2] : chunk.min[2];
      if (nx * x + ny * y + nz * z + d < 0) return false;
    }
    return true;
  }

  function hasProjectedTerrain(chunk: GpuChunk, matrix: Float32Array): boolean {
    // A stale/invalid but finite matrix can otherwise pass the old health check and
    // switch the visible Three.js terrain off even though WebGPU draws all vertices
    // outside the viewport. Project the AABB corners plus center using WebGPU's 0..1 Z.
    if (matrix.length < 16) return false;
    const e = matrix;
    const xs = [chunk.min[0], chunk.max[0], (chunk.min[0] + chunk.max[0]) * 0.5];
    const ys = [chunk.min[1], chunk.max[1], (chunk.min[1] + chunk.max[1]) * 0.5];
    const zs = [chunk.min[2], chunk.max[2], (chunk.min[2] + chunk.max[2]) * 0.5];
    for (const x of xs) for (const y of ys) for (const z of zs) {
      const cx = e[0] * x + e[4] * y + e[8] * z + e[12];
      const cy = e[1] * x + e[5] * y + e[9] * z + e[13];
      const cz = e[2] * x + e[6] * y + e[10] * z + e[14];
      const cw = e[3] * x + e[7] * y + e[11] * z + e[15];
      if (!(cw > 1e-5) || !Number.isFinite(cx + cy + cz + cw)) continue;
      const nx = cx / cw, ny = cy / cw, nz = cz / cw;
      if (nx >= -1.1 && nx <= 1.1 && ny >= -1.1 && ny <= 1.1 && nz >= -0.05 && nz <= 1.05) return true;
    }
    return false;
  }

  function renderFrame(): void {
    if (!gpu || !frame || !enabled || !pageVisible || failed || !gpuChunks.size || !atlasUploaded) {
      lastVisibleChunkDrawCount = 0; lastVisibleVertexCount = 0;
      updateCanvasVisibility(); return;
    }
    // Validate the camera data before touching the WebGPU canvas. A malformed matrix or
    // an empty snapshot must leave Three.js/WebGL responsible for the visible terrain.
    if (frame.viewProjection.length < 16 || !Array.from(frame.viewProjection).every(Number.isFinite) ||
        !frame.sky.every(Number.isFinite) || !Number.isFinite(frame.daylight)) {
      lastSubmittedFrame = 0; lastVisibleChunkDrawCount = 0; lastVisibleVertexCount = 0;
      initMessage = 'WebGPU is waiting for a valid camera frame; Three.js/WebGL terrain remains active.';
      updateCanvasVisibility(); return;
    }
    try {
      resizeCanvas();
      const { device, context, pipeline, uniformBuffer, bindGroup } = gpu;
      visibleChunksToDraw.length = 0;
      let visibleVertices = 0;
      for (const chunk of gpuChunks.values()) {
        if (!chunk.vertexBuffer || chunk.vertexCount <= 0) continue;
        if (frame.frustumPlanes.length >= 24 && !intersectsFrustum(chunk, frame.frustumPlanes)) continue;
        visibleChunksToDraw.push(chunk);
        visibleVertices += chunk.vertexCount;
      }
      const projectedTerrainExists = visibleChunksToDraw.some((chunk) => hasProjectedTerrain(chunk, frame!.viewProjection));
      // Empty/out-of-view chunk buffers or a matrix that projects all terrain away from the
      // viewport are not proof that the WebGPU terrain is usable. Keep the legacy renderer
      // visible until at least one non-empty chunk is projected into the current view.
      if (!visibleChunksToDraw.length || visibleVertices <= 0 || !projectedTerrainExists) {
        lastSubmittedFrame = 0; lastVisibleChunkDrawCount = 0; lastVisibleVertexCount = 0;
        initMessage = `WebGPU has ${gpuChunks.size} chunk buffers but no projected terrain for this camera; using Three.js/WebGL for this view.`;
        updateCanvasVisibility(); return;
      }
      const uniformData = new Float32Array(20);
      uniformData.set(frame.viewProjection, 0);
      uniformData.set([frame.sky[0], frame.sky[1], frame.sky[2], frame.daylight], 16);
      device.queue.writeBuffer(uniformBuffer, 0, uniformData);
      const command = device.createCommandEncoder({ label: 'Moddcraft WebGPU voxel frame' });
      const view = context.getCurrentTexture().createView();
      const pass = command.beginRenderPass({
        colorAttachments: [{ view, clearValue: { r: Math.max(0.015, Math.min(1, frame.sky[0])), g: Math.max(0.02, Math.min(1, frame.sky[1])), b: Math.max(0.03, Math.min(1, frame.sky[2])), a: 1 }, loadOp: 'clear', storeOp: 'store' }],
        depthStencilAttachment: { view: gpu.depthTexture.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' },
      });
      pass.setPipeline(pipeline); pass.setBindGroup(0, bindGroup);
      for (const chunk of visibleChunksToDraw) {
        pass.setVertexBuffer(0, chunk.vertexBuffer);
        pass.draw(chunk.vertexCount, 1, 0, 0);
      }
      // Clouds share the exact WebGPU depth buffer with blocks, so solid voxels occlude them.
      if (gpu.cloudBuffer && gpu.cloudVertexCount > 0) {
        pass.setVertexBuffer(0, gpu.cloudBuffer);
        pass.draw(gpu.cloudVertexCount, 1, 0, 0);
      }
      pass.end(); device.queue.submit([command.finish()]);
      lastVisibleChunkDrawCount = visibleChunksToDraw.length;
      lastVisibleVertexCount = visibleVertices;
      lastSubmittedFrame = performance.now();
      initMessage = `WebGPU terrain active: ${lastVisibleChunkDrawCount} visible chunks, ${lastVisibleVertexCount.toLocaleString()} vertices, textured atlas.`;
      updateCanvasVisibility();
    } catch (error) {
      failed = true; lastSubmittedFrame = 0; lastVisibleChunkDrawCount = 0; lastVisibleVertexCount = 0;
      initMessage = `WebGPU render failed; reverted to Three.js/WebGL (${error instanceof Error ? error.message : String(error)}).`;
      updateCanvasVisibility();
    }
  }

  const host: VoxolithHost & { setEnabled: (enabled: boolean) => void; setVisible: (visible: boolean) => void; setFrame: (frame: VoxolithCameraFrame) => void; setTextureAtlas: (source: CanvasImageSource) => void; setClouds: (clouds: Float32Array) => void; isRendering: () => boolean; isPrimaryRenderer: () => boolean; getStatus: () => string } = {
    protocolVersion: 2,
    canRender: () => enabled && ready && !failed && !!gpu,
    initialize: (config) => { if (config.protocolVersion !== 2) throw new Error(`Unsupported Voxolith bridge protocol ${config.protocolVersion}`); },
    consumeSnapshot: (next) => {
      if (!enabled || failed) return;
      if (snapshot && snapshot.seed !== next.seed) {
        for (const entry of gpuChunks.values()) entry.vertexBuffer?.destroy?.();
        gpuChunks.clear(); chunkMap.clear(); dirtyQueue.length = 0; dirtySet.clear();
        lastSubmittedFrame = 0; lastVisibleChunkDrawCount = 0; lastVisibleVertexCount = 0;
      }
      snapshot = next;
      const incoming = new Map<string, ChunkRecord>();
      for (const chunk of next.chunks) incoming.set(chunkKey(chunk.cx, chunk.cz), chunk);
      const changed: Array<[number, number]> = [];
      for (const [key, previous] of chunkMap) {
        if (!incoming.has(key)) { chunkMap.delete(key); gpuChunks.get(key)?.vertexBuffer?.destroy?.(); gpuChunks.delete(key); changed.push([previous.cx, previous.cz]); }
      }
      for (const [key, chunk] of incoming) {
        const previous = chunkMap.get(key);
        if (!previous || previous.revision !== chunk.revision || previous.editSignature !== chunk.editSignature) {
          chunkMap.set(key, chunk); changed.push([chunk.cx, chunk.cz]);
        }
      }
      // Faces at chunk borders depend on the neighbours. Remesh adjacent chunks whenever
      // a chunk arrives, disappears, or receives edits, preventing transient seams.
      for (const [cx, cz] of changed) markWithNeighbours(cx, cz);
      if (gpu) scheduleBuildPump();
      updateCanvasVisibility();
    },
    setEnabled: (value) => {
      enabled = value;
      if (!value) { lastSubmittedFrame = 0; lastVisibleChunkDrawCount = 0; lastVisibleVertexCount = 0; }
      if (value) { void initGpu(); scheduleBuildPump(); }
      else { updateCanvasVisibility(); }
      updateCanvasVisibility();
    },
    setVisible: (value) => { pageVisible = value; updateCanvasVisibility(); },
    setFrame: (nextFrame) => { frame = nextFrame; if (enabled && !ready && !failed) void initGpu(); if (ready && enabled) renderFrame(); },
    setTextureAtlas: (source) => { atlasSource = source; if (gpu) uploadTextureAtlas(source); },
    setClouds: (transforms) => { uploadCloudGeometry(transforms); },
    isRendering: () => enabled && pageVisible && ready && !failed && atlasUploaded &&
      lastVisibleChunkDrawCount > 0 && lastVisibleVertexCount > 0 && lastSubmittedFrame > 0 &&
      performance.now() - lastSubmittedFrame < 600,
    // This in-package renderer is an experimental compatibility pass, not the full upstream
    // @voxolith/renderer. Never let it suppress the textured Three.js voxel meshes.
    isPrimaryRenderer: () => false,
    getStatus: () => {
      const text = initMessage;
      return text.includes('terrain active') ? `${text}\nHybrid safety: Three.js textured terrain remains enabled.` : text;
    },
    dispose: () => {
      enabled = false; updateCanvasVisibility();
      disposeGpuBuffers();
      if (gpu) { gpu.uniformBuffer.destroy?.(); gpu.device.destroy?.(); }
      gpu = null; ready = false; canvas.remove();
    },
  };
  return host;
}
