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
type GpuContext = { gpu: any; adapter: any; device: any; context: any; format: string; pipeline: any; uniformBuffer: any; bindGroup: any; depthTexture: any | null };

const SHADER = /* wgsl */ `
struct FrameUniforms {
  viewProjection: mat4x4<f32>,
  skyAndDay: vec4<f32>,
};
@group(0) @binding(0) var<uniform> frame: FrameUniforms;
struct VertexOut {
  @builtin(position) position: vec4<f32>,
  @location(0) color: vec3<f32>,
};
@vertex fn vsMain(@location(0) position: vec3<f32>, @location(1) color: vec3<f32>) -> VertexOut {
  var out: VertexOut;
  out.position = frame.viewProjection * vec4<f32>(position, 1.0);
  out.color = color;
  return out;
}
@fragment fn fsMain(@location(0) color: vec3<f32>) -> @location(0) vec4<f32> {
  let daylight = clamp(frame.skyAndDay.w, 0.0, 1.0);
  let ambient = 0.24 + daylight * 0.72;
  return vec4<f32>(color * ambient, 1.0);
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

  function updateCanvasVisibility(): void {
    const show = enabled && pageVisible && ready && gpuChunks.size > 0 && !failed;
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
          label: 'Moddcraft Voxolith WebGPU terrain',
          layout: 'auto',
          vertex: { module: shader, entryPoint: 'vsMain', buffers: [{
            arrayStride: 24,
            attributes: [
              { shaderLocation: 0, offset: 0, format: 'float32x3' },
              { shaderLocation: 1, offset: 12, format: 'float32x3' },
            ],
          }] },
          fragment: { module: shader, entryPoint: 'fsMain', targets: [{ format }] },
          primitive: { topology: 'triangle-list', cullMode: 'none' },
          depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
        });
        const uniformBuffer = device.createBuffer({ size: 80, usage: 0x40 | 0x08 }); // UNIFORM | COPY_DST
        const bindGroup = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: uniformBuffer } }] });
        gpu = { gpu: nav.gpu, adapter, device, context, format, pipeline, uniformBuffer, bindGroup, depthTexture: null };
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
    if (gpu?.depthTexture) gpu.depthTexture.destroy?.();
    gpu = gpu ? { ...gpu, depthTexture: null } : null;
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
    const faces = FACE_DATA;
    for (let y = 0; y < height; y++) {
      for (let z = 0; z < size; z++) {
        for (let x = 0; x < size; x++) {
          const id = chunk.blocks[(y * size + z) * size + x] || 0;
          if (!id) continue;
          const currentIsWater = id >= 32 && id <= 35;
          const base = paletteColor(id);
          // Give water/lava their own stronger tint in the experimental palette renderer.
          if (id >= 32 && id <= 35) { base[0] = 0.10; base[1] = 0.36; base[2] = 0.82; }
          else if (id === 70 || id === 71 || id === 72 || id === 73) { base[0] = 0.97; base[1] = 0.28; base[2] = 0.055; }
          for (const face of faces) {
            const neighbour = getWorldBlock(startX + x + face.d[0], y + face.d[1], startZ + z + face.d[2]);
            const neighbourIsWater = neighbour >= 32 && neighbour <= 35;
            // The compatibility WebGPU path uses a deliberately simplified opaque water
            // material. It still must keep internal water faces hidden and preserve solid
            // shore faces at water/terrain boundaries.
            if (currentIsWater ? neighbour !== 0 : (neighbour !== 0 && !neighbourIsWater)) continue;
            const shade = face.shade;
            const color = [base[0] * shade, base[1] * shade, base[2] * shade];
            const worldPoints = face.p.map((point) => [startX + x + point[0], y + point[1], startZ + z + point[2]] as const);
            for (const corner of TRIANGLE_CORNERS) {
              const point = worldPoints[corner];
              values.push(point[0], point[1], point[2], color[0], color[1], color[2]);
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
    gpuChunks.set(key, { source, vertexBuffer, vertexCount: vertices.length / 6, min: [source.cx * (snapshot.chunkSize), 0, source.cz * snapshot.chunkSize], max: [(source.cx + 1) * snapshot.chunkSize, snapshot.worldHeight, (source.cz + 1) * snapshot.chunkSize] });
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

  function renderFrame(): void {
    if (!gpu || !frame || !enabled || !pageVisible || failed || !gpuChunks.size) { updateCanvasVisibility(); return; }
    try {
      resizeCanvas();
      const { device, context, pipeline, uniformBuffer, bindGroup } = gpu;
      const uniformData = new Float32Array(20);
      uniformData.set(frame.viewProjection, 0);
      uniformData.set([frame.sky[0], frame.sky[1], frame.sky[2], frame.daylight], 16);
      device.queue.writeBuffer(uniformBuffer, 0, uniformData);
      const command = device.createCommandEncoder({ label: 'Moddcraft WebGPU voxel frame' });
      const view = context.getCurrentTexture().createView();
      const pass = command.beginRenderPass({
        colorAttachments: [{ view, clearValue: { r: frame.sky[0], g: frame.sky[1], b: frame.sky[2], a: 1 }, loadOp: 'clear', storeOp: 'store' }],
        depthStencilAttachment: { view: gpu.depthTexture.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' },
      });
      pass.setPipeline(pipeline); pass.setBindGroup(0, bindGroup);
      for (const chunk of gpuChunks.values()) {
        if (!chunk.vertexBuffer || chunk.vertexCount <= 0) continue;
        if (frame.frustumPlanes.length >= 24 && !intersectsFrustum(chunk, frame.frustumPlanes)) continue;
        pass.setVertexBuffer(0, chunk.vertexBuffer);
        pass.draw(chunk.vertexCount, 1, 0, 0);
      }
      pass.end(); device.queue.submit([command.finish()]);
      lastSubmittedFrame = performance.now();
      updateCanvasVisibility();
    } catch (error) {
      failed = true;
      initMessage = `WebGPU render failed; reverted to Three.js/WebGL (${error instanceof Error ? error.message : String(error)}).`;
      updateCanvasVisibility();
    }
  }

  const host: VoxolithHost & { setEnabled: (enabled: boolean) => void; setVisible: (visible: boolean) => void; setFrame: (frame: VoxolithCameraFrame) => void; isRendering: () => boolean; getStatus: () => string } = {
    protocolVersion: 2,
    canRender: () => enabled && ready && !failed && !!gpu,
    initialize: (config) => { if (config.protocolVersion !== 2) throw new Error(`Unsupported Voxolith bridge protocol ${config.protocolVersion}`); },
    consumeSnapshot: (next) => {
      if (!enabled || failed) return;
      if (snapshot && snapshot.seed !== next.seed) {
        for (const entry of gpuChunks.values()) entry.vertexBuffer?.destroy?.();
        gpuChunks.clear(); chunkMap.clear(); dirtyQueue.length = 0; dirtySet.clear();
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
      if (value) { void initGpu(); scheduleBuildPump(); }
      else { updateCanvasVisibility(); }
      updateCanvasVisibility();
    },
    setVisible: (value) => { pageVisible = value; updateCanvasVisibility(); },
    setFrame: (nextFrame) => { frame = nextFrame; if (enabled && !ready && !failed) void initGpu(); if (ready && enabled) renderFrame(); },
    isRendering: () => enabled && pageVisible && ready && !failed && gpuChunks.size > 0 && lastSubmittedFrame > 0,
    getStatus: () => initMessage,
    dispose: () => {
      enabled = false; updateCanvasVisibility();
      disposeGpuBuffers();
      if (gpu) { gpu.uniformBuffer.destroy?.(); gpu.device.destroy?.(); }
      gpu = null; ready = false; canvas.remove();
    },
  };
  return host;
}
