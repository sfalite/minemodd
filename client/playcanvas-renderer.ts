// PlayCanvas mirror renderer. Loaded only when the player selects PlayCanvas in Settings.
// The SDK currently bundles client modules into one file, so this module deliberately remains
// client-only and never participates in the deterministic sim/server module graph.
// Named imports let the SDK's esbuild remove PlayCanvas systems this renderer never uses.
// @ts-ignore -- installed from the game's npm/ package by the modd.io SDK
import {
  createGraphicsDevice, DEVICETYPE_WEBGPU, DEVICETYPE_WEBGL2, AppBase, AppOptions, CameraFrame,
  GAMMA_SRGB, TONEMAP_ACES, SSAOTYPE_COMBINE, Color, FOG_LINEAR, FOG_NONE, ASPECT_AUTO, Entity,
  SHADOW_PCF3_32F, LAYERID_WORLD, Texture, PIXELFORMAT_R8_G8_B8_A8, EnvLighting,
  FILTER_NEAREST, FILTER_LINEAR, ADDRESS_CLAMP_TO_EDGE, StandardMaterial,
  BLEND_NONE, BLEND_NORMAL, CULLFACE_NONE, CULLFACE_FRONT, CULLFACE_BACK,
  Mesh, MeshInstance, GraphNode, PRIMITIVE_TRIANGLES, Quat,
  RenderComponentSystem, CameraComponentSystem, LightComponentSystem, FILLMODE_NONE, RESOLUTION_AUTO,
} from 'playcanvas';
const pc: Record<string, any> = {
  createGraphicsDevice, DEVICETYPE_WEBGPU, DEVICETYPE_WEBGL2, AppBase, AppOptions, CameraFrame,
  GAMMA_SRGB, TONEMAP_ACES, SSAOTYPE_COMBINE, Color, FOG_LINEAR, FOG_NONE, ASPECT_AUTO, Entity,
  SHADOW_PCF3_32F, LAYERID_WORLD, Texture, PIXELFORMAT_R8_G8_B8_A8, EnvLighting,
  FILTER_NEAREST, FILTER_LINEAR, ADDRESS_CLAMP_TO_EDGE, StandardMaterial,
  BLEND_NONE, BLEND_NORMAL, CULLFACE_NONE, CULLFACE_FRONT, CULLFACE_BACK,
  Mesh, MeshInstance, GraphNode, PRIMITIVE_TRIANGLES, Quat,
  RenderComponentSystem, CameraComponentSystem, LightComponentSystem, FILLMODE_NONE, RESOLUTION_AUTO,
};

type V3 = [number, number, number];
type Q4 = [number, number, number, number];
type AttrLike = { array: ArrayLike<number>; itemSize: number; version?: number; count?: number };
type GeometryLike = {
  uuid?: string;
  attributes: Record<string, AttrLike | undefined>;
  index?: AttrLike | null;
  getAttribute?: (name: string) => AttrLike | undefined;
};
type TextureLike = { uuid?: string; image?: any; magFilter?: number; minFilter?: number; colorSpace?: string; flipY?: boolean };
type ColorLike = { r: number; g: number; b: number };
type MaterialLike = {
  uuid?: string; color?: ColorLike; emissive?: ColorLike; map?: TextureLike | null; normalMap?: TextureLike | null;
  roughnessMap?: TextureLike | null; metalnessMap?: TextureLike | null; emissiveMap?: TextureLike | null; alphaMap?: TextureLike | null;
  roughness?: number; metalness?: number; opacity?: number; transparent?: boolean; alphaTest?: number; side?: number;
  depthWrite?: boolean; vertexColors?: boolean; isMeshBasicMaterial?: boolean; emissiveIntensity?: number;
  normalScale?: { x: number; y: number }; clearcoat?: number; clearcoatRoughness?: number; wireframe?: boolean;
  needsUpdate?: boolean;
};
export type PlayCanvasMeshSource = {
  id: string;
  geometry: GeometryLike;
  material: MaterialLike | MaterialLike[];
  position: V3;
  quaternion: Q4;
  scale: V3;
  visible: boolean;
  castShadow: boolean;
  receiveShadow: boolean;
  renderOrder?: number;
};
export type PlayCanvasSceneSource = {
  meshes: PlayCanvasMeshSource[];
  camera: { position: V3; quaternion: Q4; fov: number; near: number; far: number; aspect: number };
  background: V3;
  fog: { color: V3; near: number; far: number } | null;
  sun: { position: V3; target: V3; color: V3; intensity: number };
  time: number;
  qualityTier: number;
  shadowsEnabled: boolean;
  postProcessingEnabled: boolean;
};

type MeshRecord = { instance: any; mesh: any; node: any; geometrySignature: string; materialId: string; sourceVisible: boolean };
type MaterialRecord = { material: any; signature: string };

function asV3(color: ColorLike | null | undefined, fallback: V3 = [1, 1, 1]): V3 {
  return color && Number.isFinite(color.r) && Number.isFinite(color.g) && Number.isFinite(color.b)
    ? [color.r, color.g, color.b] : fallback;
}
function clamp01(value: number): number { return Math.max(0, Math.min(1, value)); }
function signatureOfGeometry(g: GeometryLike): string {
  const pos = g.getAttribute?.('position') || g.attributes.position;
  const normal = g.getAttribute?.('normal') || g.attributes.normal;
  const uv = g.getAttribute?.('uv') || g.attributes.uv;
  const color = g.getAttribute?.('color') || g.attributes.color;
  const index = g.index;
  return [g.uuid || '', pos?.version || 0, normal?.version || 0, uv?.version || 0, color?.version || 0, index?.version || 0,
    pos?.array?.length || 0, index?.array?.length || 0].join(':');
}
function materialSignature(m: MaterialLike): string {
  const c = asV3(m.color, [1, 1, 1]);
  const e = asV3(m.emissive, [0, 0, 0]);
  return [m.uuid || '', c.join(','), e.join(','), m.roughness ?? 0.82, m.metalness ?? 0, m.opacity ?? 1,
    m.transparent ? 1 : 0, m.alphaTest ?? 0, m.side ?? 0, m.vertexColors ? 1 : 0,
    m.map?.uuid || '', m.normalMap?.uuid || '', m.roughnessMap?.uuid || '', m.metalnessMap?.uuid || '', m.emissiveMap?.uuid || '', m.alphaMap?.uuid || '',
    m.emissiveIntensity ?? 1, m.clearcoat ?? 0, m.clearcoatRoughness ?? 0].join('|');
}

export class PlayCanvasRenderer {
  readonly canvas: HTMLCanvasElement;
  private readonly baseCanvas: HTMLCanvasElement;
  private app: any = null;
  private device: any = null;
  private layer: any = null;
  private cameraEntity: any = null;
  private cameraFrame: any = null;
  private sunEntity: any = null;
  private enabled = false;
  private ready = false;
  private failed = false;
  private initPromise: Promise<boolean> | null = null;
  private readonly meshes = new Map<string, MeshRecord>();
  private readonly materials = new Map<string, MaterialRecord>();
  private readonly textures = new Map<string, any>();
  private readonly convertedRoughness = new Map<string, HTMLCanvasElement>();
  private environmentAtlas: any = null;
  private environmentCube: any = null;
  private lastWidth = 0;
  private lastHeight = 0;
  private lastPostProcessingState: boolean | null = null;
  private lastQualityTier = -1;

  constructor(baseCanvas: HTMLCanvasElement) {
    this.baseCanvas = baseCanvas;
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'moddcraft-playcanvas';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.canvas.style.cssText = 'position:fixed;inset:0;display:none;width:100vw;height:100vh;pointer-events:none;z-index:3;outline:none;';
    (baseCanvas.parentElement || document.body).insertBefore(this.canvas, baseCanvas);
  }

  get isReady(): boolean { return this.ready; }
  get isFailed(): boolean { return this.failed; }

  initialize(): Promise<boolean> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = this.initializeInternal().catch((error) => {
      this.failed = true;
      this.ready = false;
      console.warn('Moddcraft: PlayCanvas could not initialize; Three.js remains available.', error);
      return false;
    });
    return this.initPromise;
  }

  private async initializeInternal(): Promise<boolean> {
    const options = {
      deviceTypes: [pc.DEVICETYPE_WEBGPU, pc.DEVICETYPE_WEBGL2],
      antialias: true,
      powerPreference: 'high-performance',
      preferWebGl2: true,
    };
    try {
      this.device = await pc.createGraphicsDevice(this.canvas, options);
    } catch (webgpuError) {
      // Explicit WebGL2 fallback is kept for mobile and older GPU drivers.
      console.warn('Moddcraft: PlayCanvas WebGPU initialization failed; trying WebGL2.', webgpuError);
      this.device = await pc.createGraphicsDevice(this.canvas, { ...options, deviceTypes: [pc.DEVICETYPE_WEBGL2] });
    }

    this.app = new pc.AppBase(this.canvas);
    const appOptions = new pc.AppOptions();
    appOptions.graphicsDevice = this.device;
    appOptions.componentSystems = [pc.RenderComponentSystem, pc.CameraComponentSystem, pc.LightComponentSystem];
    appOptions.resourceHandlers = [];
    this.app.init(appOptions);
    this.app.scene.gammaCorrection = pc.GAMMA_SRGB;
    this.app.scene.toneMapping = pc.TONEMAP_ACES;
    this.app.scene.exposure = 1.08;
    this.app.scene.ambientLight = new pc.Color(0.40, 0.46, 0.52);
    this.app.scene.fog = pc.FOG_LINEAR;
    this.app.scene.fogColor = new pc.Color(0.54, 0.69, 0.82);
    this.app.scene.fogStart = 28;
    this.app.scene.fogEnd = 78;

    this.cameraEntity = new pc.Entity('Moddcraft PlayCanvas Camera', this.app);
    this.cameraEntity.addComponent('camera', {
      clearColor: new pc.Color(0.42, 0.66, 0.84, 1),
      fov: 74,
      nearClip: 0.05,
      farClip: 190,
      aspectRatioMode: pc.ASPECT_AUTO,
    });
    this.app.root.addChild(this.cameraEntity);
    this.cameraFrame = new pc.CameraFrame(this.app, this.cameraEntity.camera);
    this.cameraFrame.enabled = true;

    this.sunEntity = new pc.Entity('Moddcraft Dynamic Sun', this.app);
    this.sunEntity.addComponent('light', {
      type: 'directional',
      color: new pc.Color(1.0, 0.94, 0.82),
      intensity: 1.25,
      castShadows: true,
      shadowType: pc.SHADOW_PCF3_32F,
      shadowResolution: 1024,
      normalOffsetBias: 0.035,
      bias: 0.00045,
    });
    this.app.root.addChild(this.sunEntity);
    this.layer = this.app.scene.layers.getLayerById(pc.LAYERID_WORLD);
    this.createProceduralEnvironment();
    this.configurePostProcessing(true, 1);
    this.app.setCanvasFillMode?.(pc.FILLMODE_NONE);
    this.app.setCanvasResolution?.(pc.RESOLUTION_AUTO);
    this.app.start();
    this.app.autoRender = true;
    this.ready = true;
    this.setEnabled(this.enabled);
    return true;
  }

  private configurePostProcessing(enabled: boolean, qualityTier: number): void {
    if (!this.cameraFrame) return;
    const frame = this.cameraFrame;
    frame.enabled = enabled;
    this.lastPostProcessingState = enabled;
    this.lastQualityTier = qualityTier;
    if (!enabled) return;

    // PlayCanvas CameraFrame runs HDR effects before ACES tone mapping. Voxel edges benefit
    // from moderate AO, while bloom and vignette remain deliberately restrained for pixel art.
    frame.rendering.toneMapping = pc.TONEMAP_ACES;
    frame.rendering.samples = qualityTier <= 0 ? 1 : qualityTier === 1 ? 2 : 4;
    frame.rendering.renderTargetScale = qualityTier <= 0 ? 0.72 : qualityTier === 1 ? 0.88 : 1;
    frame.rendering.sharpness = qualityTier <= 0 ? 0.15 : qualityTier === 1 ? 0.28 : 0.38;

    frame.bloom.intensity = qualityTier <= 0 ? 0.010 : qualityTier === 1 ? 0.018 : 0.026;
    frame.bloom.threshold = 1.25;
    frame.bloom.blurLevel = qualityTier <= 0 ? 4 : qualityTier === 1 ? 6 : 8;
    frame.ssao.type = pc.SSAOTYPE_COMBINE;
    frame.ssao.intensity = qualityTier <= 0 ? 0.24 : qualityTier === 1 ? 0.34 : 0.42;
    frame.ssao.radius = qualityTier <= 0 ? 8 : qualityTier === 1 ? 11 : 14;
    frame.ssao.samples = qualityTier <= 0 ? 4 : qualityTier === 1 ? 8 : 12;
    frame.ssao.scale = qualityTier <= 0 ? 0.5 : qualityTier === 1 ? 0.7 : 0.85;
    frame.ssao.blurEnabled = true;
    frame.vignette.intensity = qualityTier <= 0 ? 0 : 0.035;
    // TAA can ghost fast-moving voxel edges and animals; keep it off by default and use
    // the camera frame's spatial MSAA plus the canvas antialias flag instead.
    frame.taa.enabled = false;
    frame.update();
  }

  private createProceduralEnvironment(): void {
    // Six deterministic sky faces form a local environment; no remote HDR downloads or new assets.
    try {
      const colors: [string, string][] = [
        ['#8fbbe6', '#e0c0a0'], ['#88b7e7', '#dcb7a2'], ['#174b7b', '#93c6ed'],
        ['#70526d', '#251f38'], ['#82b1df', '#e7cfad'], ['#79a9d8', '#bcb4b2'],
      ];
      const faces = colors.map(([top, bottom], faceIndex) => {
        const image = document.createElement('canvas'); image.width = 64; image.height = 64;
        const ctx = image.getContext('2d');
        if (ctx) {
          const gradient = ctx.createLinearGradient(0, 0, 0, 64);
          gradient.addColorStop(0, top); gradient.addColorStop(1, bottom);
          ctx.fillStyle = gradient; ctx.fillRect(0, 0, 64, 64);
          if (faceIndex === 2) {
            const sunGlow = ctx.createRadialGradient(44, 22, 2, 44, 22, 15);
            sunGlow.addColorStop(0, 'rgba(255,245,211,0.95)'); sunGlow.addColorStop(1, 'rgba(255,245,211,0)');
            ctx.fillStyle = sunGlow; ctx.fillRect(26, 4, 36, 36);
          }
          for (let i = 0; i < 35; i++) {
            const x = (i * 29 + faceIndex * 7) % 64, y = (i * 17 + faceIndex * 11) % 64;
            ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(20,36,48,0.025)';
            ctx.fillRect(x, y, 2, 2);
          }
        }
        return image;
      });
      this.environmentCube = new pc.Texture(this.device, {
        name: 'Moddcraft Procedural Environment', width: 64, height: 64,
        format: pc.PIXELFORMAT_R8_G8_B8_A8, cubemap: true, mipmaps: false,
      });
      this.environmentCube.setSource(faces);
      if (pc.EnvLighting?.generateAtlas) {
        try {
          this.environmentAtlas = pc.EnvLighting.generateAtlas(this.environmentCube);
          if (this.environmentAtlas) {
            this.app.scene.envAtlas = this.environmentAtlas;
            this.app.scene.skyboxMip = 0;
          }
        } catch (error) {
          console.warn('Moddcraft: PlayCanvas environment prefiltering unavailable; using sky + dynamic lighting.', error);
        }
      }
    } catch (error) {
      console.warn('Moddcraft: Procedural PlayCanvas environment unavailable; using scene ambient light.', error);
    }
  }

  setEnabled(enabled: boolean): void {
    this.enabled = !!enabled;
    this.canvas.style.display = this.enabled && this.ready ? 'block' : 'none';
    if (this.app) this.app.autoRender = this.enabled;
  }

  private textureFromThree(texture: TextureLike | null | undefined, usage: 'color' | 'data' = 'color'): any | null {
    if (!texture?.image) return null;
    const image: any = texture.image;
    const width = Number(image.width || image.videoWidth || image.naturalWidth || 0);
    const height = Number(image.height || image.videoHeight || image.naturalHeight || 0);
    if (!width || !height || !('getContext' in image || 'src' in image || typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap)) return null;
    const key = `${texture.uuid || 'texture'}:${usage}`;
    let result = this.textures.get(key);
    if (result) return result;
    result = new pc.Texture(this.device, {
      name: `Moddcraft ${usage} ${key}`,
      width, height,
      format: pc.PIXELFORMAT_R8_G8_B8_A8,
      mipmaps: false,
      minFilter: texture.magFilter === 1003 || texture.minFilter === 1003 ? pc.FILTER_NEAREST : pc.FILTER_LINEAR,
      magFilter: texture.magFilter === 1003 ? pc.FILTER_NEAREST : pc.FILTER_LINEAR,
      addressU: pc.ADDRESS_CLAMP_TO_EDGE,
      addressV: pc.ADDRESS_CLAMP_TO_EDGE,
    });
    result.setSource(image);
    result.flipY = texture.flipY !== false;
    result.srgb = usage === 'color';
    this.textures.set(key, result);
    return result;
  }

  private invertedRoughnessTexture(texture: TextureLike | null | undefined): any | null {
    if (!texture?.image) return null;
    const image: any = texture.image;
    if (!(typeof HTMLCanvasElement !== 'undefined' && image instanceof HTMLCanvasElement)) return this.textureFromThree(texture, 'data');
    const key = texture.uuid || 'roughness';
    let canvas = this.convertedRoughness.get(key);
    if (!canvas) {
      canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
      const src = image.getContext('2d')?.getImageData(0, 0, image.width, image.height);
      const target = canvas.getContext('2d');
      if (!src || !target) return this.textureFromThree(texture, 'data');
      const pixels = src.data;
      for (let i = 0; i < pixels.length; i += 4) {
        pixels[i] = 255 - pixels[i]; pixels[i + 1] = 255 - pixels[i + 1]; pixels[i + 2] = 255 - pixels[i + 2];
      }
      target.putImageData(src, 0, 0);
      this.convertedRoughness.set(key, canvas);
    }
    const cacheKey = `${key}:gloss`;
    let result = this.textures.get(cacheKey);
    if (!result) {
      result = new pc.Texture(this.device, {
        name: `Moddcraft gloss ${cacheKey}`, width: canvas.width, height: canvas.height,
        format: pc.PIXELFORMAT_R8_G8_B8_A8, mipmaps: false,
        minFilter: pc.FILTER_NEAREST, magFilter: pc.FILTER_NEAREST,
        addressU: pc.ADDRESS_CLAMP_TO_EDGE, addressV: pc.ADDRESS_CLAMP_TO_EDGE,
      });
      result.setSource(canvas); result.srgb = false;
      this.textures.set(cacheKey, result);
    }
    return result;
  }

  private syncMaterial(sourceLike: MaterialLike | MaterialLike[]): { id: string; material: any } {
    const source = Array.isArray(sourceLike) ? sourceLike[0] : sourceLike;
    const sourceId = source.uuid || `anon:${String(source.color?.r || 1)}:${String(source.roughness || 0.8)}`;
    const signature = materialSignature(source);
    let record = this.materials.get(sourceId);
    if (!record) {
      record = { material: new pc.StandardMaterial(), signature: '' };
      this.materials.set(sourceId, record);
    }
    if (record.signature !== signature) {
      const material = record.material;
      const diffuse = asV3(source.color, [1, 1, 1]);
      const emissive = asV3(source.emissive, [0, 0, 0]);
      material.diffuse.set(diffuse[0], diffuse[1], diffuse[2]);
      material.useLighting = !source.isMeshBasicMaterial;
      material.useMetalness = true;
      material.metalness = clamp01(Number(source.metalness ?? 0));
      material.gloss = 1 - clamp01(Number(source.roughness ?? 0.78));
      material.diffuseMap = this.textureFromThree(source.map, 'color');
      material.normalMap = this.textureFromThree(source.normalMap, 'data');
      material.glossMap = this.invertedRoughnessTexture(source.roughnessMap);
      material.metalnessMap = this.textureFromThree(source.metalnessMap, 'data');
      material.emissiveMap = this.textureFromThree(source.emissiveMap, 'color');
      material.opacityMap = this.textureFromThree(source.alphaMap, 'data');
      material.emissive.set(emissive[0], emissive[1], emissive[2]);
      material.emissiveIntensity = Number(source.emissiveIntensity ?? 1);
      material.opacity = clamp01(Number(source.opacity ?? 1));
      material.blendType = source.transparent || material.opacity < 0.999 ? pc.BLEND_NORMAL : pc.BLEND_NONE;
      material.depthWrite = source.depthWrite !== false && material.opacity >= 0.999;
      material.alphaTest = clamp01(Number(source.alphaTest ?? 0));
      material.diffuseVertexColor = !!source.vertexColors;
      material.twoSidedLighting = source.side === 2;
      material.cull = source.side === 2 ? pc.CULLFACE_NONE : source.side === 1 ? pc.CULLFACE_FRONT : pc.CULLFACE_BACK;
      material.bumpiness = Math.max(Math.abs(source.normalScale?.x ?? 1), Math.abs(source.normalScale?.y ?? 1));
      material.clearCoat = clamp01(Number(source.clearcoat ?? 0));
      material.clearCoatGloss = 1 - clamp01(Number(source.clearcoatRoughness ?? 0.22));
      material.update();
      record.signature = signature;
    }
    return { id: sourceId, material: record.material };
  }

  private createMesh(source: PlayCanvasMeshSource, sourceMaterial: { id: string; material: any }): MeshRecord | null {
    const geometry = source.geometry;
    const position = geometry.getAttribute?.('position') || geometry.attributes.position;
    if (!position?.array || position.array.length < 9) return null;
    const mesh = new pc.Mesh(this.device);
    mesh.setPositions(position.array as any);
    const normal = geometry.getAttribute?.('normal') || geometry.attributes.normal;
    if (normal?.array) mesh.setNormals(normal.array as any);
    const uv = geometry.getAttribute?.('uv') || geometry.attributes.uv;
    if (uv?.array) mesh.setUvs(0, uv.array as any);
    const colors = geometry.getAttribute?.('color') || geometry.attributes.color;
    if (colors?.array && colors.itemSize >= 3) {
      const count = Math.floor(colors.array.length / colors.itemSize);
      const rgba = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) {
        const from = i * colors.itemSize, to = i * 4;
        rgba[to] = Number(colors.array[from]); rgba[to + 1] = Number(colors.array[from + 1]); rgba[to + 2] = Number(colors.array[from + 2]); rgba[to + 3] = colors.itemSize >= 4 ? Number(colors.array[from + 3]) : 1;
      }
      mesh.setColors(rgba);
    }
    if (geometry.index?.array) mesh.setIndices(geometry.index.array as any);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    const node = new pc.GraphNode(`Moddcraft mesh ${source.id}`);
    const instance = new pc.MeshInstance(node, mesh, sourceMaterial.material);
    instance.castShadows = source.castShadow;
    instance.receiveShadows = source.receiveShadow;
    instance.visible = source.visible;
    instance.drawOrder = Number.isFinite(source.renderOrder) ? source.renderOrder : 0;
    this.layer.addMeshInstances([instance]);
    return { instance, mesh, node, geometrySignature: signatureOfGeometry(geometry), materialId: sourceMaterial.id, sourceVisible: source.visible };
  }

  private removeMesh(id: string, record: MeshRecord): void {
    try { this.layer?.removeMeshInstances([record.instance]); } catch { /* already removed */ }
    try { record.instance?.destroy?.(); } catch { /* engine versions differ on ownership */ }
    try { record.mesh?.destroy?.(); } catch { /* best-effort cleanup */ }
    this.meshes.delete(id);
  }

  sync(source: PlayCanvasSceneSource): void {
    if (!this.ready || !this.app || !this.enabled) return;
    const width = Math.max(1, Math.floor(this.baseCanvas.clientWidth || window.innerWidth));
    const height = Math.max(1, Math.floor(this.baseCanvas.clientHeight || window.innerHeight));
    if (width !== this.lastWidth || height !== this.lastHeight) {
      this.lastWidth = width; this.lastHeight = height;
      this.canvas.width = Math.max(1, Math.floor(width * Math.min(1.5, window.devicePixelRatio || 1)));
      this.canvas.height = Math.max(1, Math.floor(height * Math.min(1.5, window.devicePixelRatio || 1)));
      this.canvas.style.width = `${width}px`; this.canvas.style.height = `${height}px`;
      this.device.resizeCanvas?.(this.canvas.width, this.canvas.height);
    }
    this.cameraEntity.setPosition(...source.camera.position);
    this.cameraEntity.setRotation(new pc.Quat(...source.camera.quaternion));
    this.cameraEntity.camera.fov = source.camera.fov;
    this.cameraEntity.camera.nearClip = Math.max(0.03, source.camera.near);
    this.cameraEntity.camera.farClip = Math.max(source.camera.far, 100);
    this.cameraEntity.camera.clearColor = new pc.Color(source.background[0], source.background[1], source.background[2], 1);

    const cameraX = source.camera.position[0], cameraY = source.camera.position[1], cameraZ = source.camera.position[2];
    const phase = ((source.time % 24000) + 24000) % 24000 / 24000;
    const sunAngle = (phase - 0.25) * Math.PI * 2;
    const elevation = Math.sin(sunAngle);
    const daylight = clamp01((elevation + 0.14) / 0.48);
    const smoothDay = daylight * daylight * (3 - 2 * daylight);
    this.app.scene.ambientLight.set(0.12 + smoothDay * 0.34, 0.16 + smoothDay * 0.35, 0.24 + smoothDay * 0.34);
    this.app.scene.exposure = 1.02 + smoothDay * 0.12;
    this.app.scene.fog = source.fog && source.fog.far > source.fog.near ? pc.FOG_LINEAR : pc.FOG_NONE;
    if (source.fog) {
      this.app.scene.fogColor.set(source.fog.color[0], source.fog.color[1], source.fog.color[2]);
      this.app.scene.fogStart = Math.max(0, source.fog.near);
      this.app.scene.fogEnd = Math.max(source.fog.near + 1, source.fog.far);
    }
    if (this.lastPostProcessingState !== source.postProcessingEnabled || this.lastQualityTier !== source.qualityTier) {
      this.configurePostProcessing(source.postProcessingEnabled, source.qualityTier);
    }

    const sun = this.sunEntity.light;
    sun.color.set(source.sun.color[0], source.sun.color[1], source.sun.color[2]);
    sun.intensity = Math.max(0.16, source.sun.intensity * (0.18 + smoothDay * 0.95));
    sun.castShadows = source.shadowsEnabled;
    const shadowResolution = source.qualityTier <= 0 ? 512 : source.qualityTier === 1 ? 1024 : 2048;
    if (sun.shadowResolution !== shadowResolution) sun.shadowResolution = shadowResolution;
    this.sunEntity.setPosition(cameraX + 24, cameraY + 52, cameraZ + 28);
    this.sunEntity.lookAt(cameraX, cameraY + 4, cameraZ);

    const seen = new Set<string>();
    for (const item of source.meshes) {
      seen.add(item.id);
      const geometrySignature = signatureOfGeometry(item.geometry);
      const sourceMaterial = this.syncMaterial(item.material);
      let record = this.meshes.get(item.id);
      if (!record || record.geometrySignature !== geometrySignature) {
        if (record) this.removeMesh(item.id, record);
        record = this.createMesh(item, sourceMaterial) || undefined;
        if (record) this.meshes.set(item.id, record);
        else continue;
      } else if (record.materialId !== sourceMaterial.id) {
        record.instance.material = sourceMaterial.material;
        record.materialId = sourceMaterial.id;
      }
      record.node.setLocalPosition(...item.position);
      record.node.setLocalRotation(new pc.Quat(...item.quaternion));
      record.node.setLocalScale(...item.scale);
      record.instance.visible = item.visible;
      record.instance.castShadows = item.castShadow;
      record.instance.receiveShadows = item.receiveShadow;
    }
    // Remove mirrors for meshes that were disposed or removed by the main Three.js scene.
    for (const [id, record] of this.meshes) if (!seen.has(id)) this.removeMesh(id, record);
  }

  destroy(): void {
    this.enabled = false;
    this.setEnabled(false);
    for (const [id, record] of this.meshes) this.removeMesh(id, record);
    for (const record of this.materials.values()) { try { record.material?.destroy?.(); } catch { /* best effort */ } }
    for (const texture of this.textures.values()) { try { texture?.destroy?.(); } catch { /* best effort */ } }
    try { this.cameraFrame?.destroy?.(); } catch { /* best effort */ }
    try { this.environmentAtlas?.destroy?.(); } catch { /* best effort */ }
    try { this.environmentCube?.destroy?.(); } catch { /* best effort */ }
    try { this.app?.destroy?.(); } catch { /* best effort */ }
    this.meshes.clear(); this.materials.clear(); this.textures.clear(); this.convertedRoughness.clear();
    this.canvas.remove();
    this.ready = false; this.failed = true;
  }
}
