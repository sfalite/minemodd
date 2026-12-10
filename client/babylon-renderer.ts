/**
 * Babylon.js render backend for Moddcraft.
 * Reuses the game's already-built voxel chunk geometry and original block atlas so that
 * renderer changes do not regenerate terrain or replace the game's textures.
 */
import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/Builders/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline';

export type BabylonGeometryData = {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  colors?: Float32Array;
};
export type BabylonTerrainChunk = {
  key: string;
  signature: string;
  distanceSq: number;
  solid: BabylonGeometryData | null;
  water: BabylonGeometryData | null;
};
export type BabylonPlayerState = {
  x: number; y: number; z: number; yaw: number; health?: number; dead?: boolean;
  vx?: number; vz?: number; move?: [number, number]; grounded?: boolean;
  slots?: number[]; counts?: number[]; selected?: number;
};
export type BabylonAnimalState = {
  id: number; kind: string; x: number; y: number; z: number; yaw: number;
  dirX?: number; dirZ?: number; speed?: number; hurtTicks?: number;
};
export type BabylonDropState = { id: number; item: number; x: number; y: number; z: number; age?: number; count?: number };
export type BabylonWorldState = {
  players: Record<string, BabylonPlayerState>;
  animals: BabylonAnimalState[];
  drops: BabylonDropState[];
  time: number;
};
export type BabylonFrame = {
  cameraPosition: [number, number, number];
  cameraForward: [number, number, number];
  cameraUp: [number, number, number];
  sky: [number, number, number];
  daylight: number;
  sunDirection?: [number, number, number];
  storm?: boolean;
  tick?: number;
  viewportWidth: number;
  viewportHeight: number;
  qualityTier?: number;
  resolutionScale?: number;
  shadowsEnabled?: boolean;
  reflectionsEnabled?: boolean;
  texturesEnabled?: boolean;
  postProcessingEnabled?: boolean;
  thirdPerson?: boolean;
  localPlayerPosition?: [number, number, number];
  localPlayerYaw?: number;
};
export type BabylonGraphicsSettings = {
  qualityTier: number;
  resolutionScale: number;
  shadows: boolean;
  reflections: boolean;
  textures: boolean;
  postProcessing: boolean;
};

type CachedChunk = { signature: string; solid: Mesh | null; water: Mesh | null; distanceSq: number };
type AvatarRig = { root: TransformNode; parts: Mesh[]; legs: Mesh[]; lastYaw: number };
type AnimalRig = { root: TransformNode; parts: Mesh[]; legs: Mesh[] };

const V3 = (tuple: readonly [number, number, number]) => new Vector3(tuple[0], tuple[1], tuple[2]);
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function createBabylonViewport(referenceCanvas: HTMLCanvasElement) {
  const canvas = document.createElement('canvas');
  canvas.id = 'moddcraft-babylon-renderer';
  canvas.setAttribute('aria-label', 'Moddcraft Babylon.js 3D renderer');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;inset:0;display:none;width:100vw;height:100vh;pointer-events:none;z-index:1;outline:none;touch-action:none;';
  (referenceCanvas.parentElement || document.body).insertBefore(canvas, referenceCanvas);

  let engine: Engine | null = null;
  let scene: Scene | null = null;
  let camera: FreeCamera | null = null;
  let skyLight: HemisphericLight | null = null;
  let sunLight: DirectionalLight | null = null;
  let shadowGenerator: ShadowGenerator | null = null;
  let atlasTexture: DynamicTexture | null = null;
  let blockMaterial: PBRMaterial | null = null;
  let waterMaterial: PBRMaterial | null = null;
  let postProcessing: any = null;
  let enabled = false;
  let initStarted = false;
  let failed = false;
  let renderedFrame = false;
  let renderLoopRunning = false;
  let sceneReady = false;
  let lastCanvasSize = '';
  let activeQualityTier = 1;
  let manualShadows = true;
  let manualReflections = true;
  let manualTextures = true;
  let manualPostProcessing = true;
  let currentFrame: BabylonFrame | null = null;
  let currentWorld: BabylonWorldState | null = null;
  let currentLocalPlayerId = '';
  const terrainMeshes = new Map<string, CachedChunk>();
  const avatars = new Map<string, AvatarRig>();
  const animals = new Map<number, AnimalRig>();
  const drops = new Map<number, Mesh>();
  const materialCache = new Map<string, PBRMaterial>();
  const shadowCasters = new Set<Mesh>();
  let viewModelRoot: TransformNode | null = null;
  let viewModelParts: Mesh[] = [];
  let viewModelHeld: Mesh | null = null;
  let atlasSource: CanvasImageSource | null = null;
  let statusMessage = 'Babylon.js renderer is off. Select it in Settings to initialize it.';

  function setCanvasVisible(visible: boolean): void {
    const show = visible && enabled && !!engine && !!scene && !failed;
    const display = show ? 'block' : 'none';
    if (canvas.style.display !== display) canvas.style.display = display;
  }

  function colorMaterial(hex: number, name = `material-${hex.toString(16)}`): PBRMaterial {
    if (!scene) throw new Error('Babylon scene is not initialized');
    const key = `${name}:${hex}`;
    const cached = materialCache.get(key);
    if (cached) return cached;
    const material = new PBRMaterial(key, scene);
    material.albedoColor = Color3.FromHexString(`#${hex.toString(16).padStart(6, '0')}`);
    material.metallic = 0.015;
    material.roughness = 0.82;
    material.usePhysicalLightFalloff = true;
    materialCache.set(key, material);
    return material;
  }

  function makePart(root: TransformNode, size: [number, number, number], pos: [number, number, number], material: PBRMaterial, name: string): Mesh {
    if (!scene) throw new Error('Babylon scene is not initialized');
    const mesh = MeshBuilder.CreateBox(name, { width: size[0], height: size[1], depth: size[2] }, scene);
    mesh.parent = root;
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.material = material;
    mesh.isPickable = false;
    mesh.receiveShadows = true;
    mesh.checkCollisions = false;
    setShadowCaster(mesh, manualShadows);
    return mesh;
  }

  function createAvatarRig(id: string): AvatarRig {
    if (!scene) throw new Error('Babylon scene is not initialized');
    const root = new TransformNode(`babylon-player-${id}`, scene);
    const shirt = colorMaterial(0x487fb7, 'shirt');
    const skin = colorMaterial(0xd4a884, 'skin');
    const pants = colorMaterial(0x31476b, 'pants');
    const parts: Mesh[] = [];
    const legs: Mesh[] = [];
    parts.push(makePart(root, [0.48, 0.76, 0.30], [0, 1.0, 0], shirt, `${id}-torso`));
    parts.push(makePart(root, [0.38, 0.38, 0.38], [0, 1.56, 0], skin, `${id}-head`));
    parts.push(makePart(root, [0.17, 0.60, 0.19], [-0.325, 1.0, 0], shirt, `${id}-left-arm`));
    parts.push(makePart(root, [0.17, 0.60, 0.19], [0.325, 1.0, 0], shirt, `${id}-right-arm`));
    legs.push(makePart(root, [0.19, 0.58, 0.21], [-0.13, 0.30, 0], pants, `${id}-left-leg`));
    legs.push(makePart(root, [0.19, 0.58, 0.21], [0.13, 0.30, 0], pants, `${id}-right-leg`));
    parts.push(...legs);
    for (const mesh of parts) setShadowCaster(mesh, false);
    setShadowCaster(parts[0], manualShadows);
    setShadowCaster(parts[1], manualShadows);
    return { root, parts, legs, lastYaw: 0 };
  }

  const animalColors: Record<string, number> = {
    pig: 0xe28791, sheep: 0xe7e0d2, cow: 0x75553a, chicken: 0xe9dfc5,
    rabbit: 0xb7a18a, fox: 0xe26d2f, wolf: 0x77746e, deer: 0x976739,
    goat: 0x947353, frog: 0x4c9a37,
  };
  function createAnimalRig(id: number, kind: string): AnimalRig {
    if (!scene) throw new Error('Babylon scene is not initialized');
    const root = new TransformNode(`babylon-animal-${id}`, scene);
    const bodyMaterial = colorMaterial(animalColors[kind] ?? 0x9e947d, `animal-${kind}`);
    const headMaterial = colorMaterial(kind === 'pig' ? 0xd58a94 : animalColors[kind] ?? 0x9e947d, `animal-head-${kind}`);
    const legMaterial = colorMaterial(0x51402f, 'animal-leg');
    const small = ['chicken', 'rabbit', 'frog'].includes(kind);
    const body = small ? [0.42, 0.30, 0.50] as [number, number, number] : [0.64, 0.50, 0.82] as [number, number, number];
    const head = small ? [0.25, 0.22, 0.25] as [number, number, number] : [0.34, 0.33, 0.34] as [number, number, number];
    const parts: Mesh[] = [makePart(root, body, [0, body[1] * 0.72, 0], bodyMaterial, `animal-${id}-body`)];
    parts.push(makePart(root, head, [0, body[1] * 1.42, -body[2] * 0.48], headMaterial, `animal-${id}-head`));
    const legs: Mesh[] = [];
    const legY = small ? 0.12 : 0.20;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      legs.push(makePart(root, [0.12, small ? 0.23 : 0.32, 0.12], [sx * body[0] * 0.30, legY, sz * body[2] * 0.28], legMaterial, `animal-${id}-leg-${sx}-${sz}`));
    }
    parts.push(...legs);
    for (const mesh of parts) setShadowCaster(mesh, false);
    setShadowCaster(parts[0], manualShadows);
    setShadowCaster(parts[1], manualShadows);
    return { root, parts, legs };
  }

  function geometryMesh(name: string, data: BabylonGeometryData, material: PBRMaterial): Mesh | null {
    if (!scene || data.positions.length < 9) return null;
    const mesh = new Mesh(name, scene);
    const vertexData = new VertexData();
    vertexData.positions = data.positions;
    vertexData.normals = data.normals;
    vertexData.uvs = data.uvs;
    if (data.colors && data.colors.length) vertexData.colors = data.colors;
    vertexData.applyToMesh(mesh, false);
    mesh.material = material;
    mesh.isPickable = false;
    mesh.checkCollisions = false;
    mesh.receiveShadows = true;
    mesh.refreshBoundingInfo(true);
    return mesh;
  }

  function setShadowCaster(mesh: Mesh, shouldCast: boolean): void {
    mesh.receiveShadows = true;
    const active = shadowCasters.has(mesh);
    if (shouldCast && manualShadows && shadowGenerator && !active) {
      shadowGenerator.addShadowCaster(mesh, false);
      shadowCasters.add(mesh);
    } else if ((!shouldCast || !manualShadows || !shadowGenerator) && active) {
      try { shadowGenerator?.removeShadowCaster(mesh, false); } catch { /* Best effort for older Babylon builds. */ }
      shadowCasters.delete(mesh);
    }
  }

  function attachChunkShadow(mesh: Mesh | null, distanceSq: number): void {
    if (!mesh) return;
    const castRange = activeQualityTier <= 0 ? 20 : activeQualityTier === 1 ? 31 : 43;
    mesh.receiveShadows = true;
    setShadowCaster(mesh, distanceSq <= castRange * castRange);
  }

  function removeChunk(key: string): void {
    const cached = terrainMeshes.get(key);
    if (!cached) return;
    for (const mesh of [cached.solid, cached.water]) {
      if (!mesh) continue;
      setShadowCaster(mesh, false);
      mesh.dispose(false, false);
    }
    terrainMeshes.delete(key);
  }

  function syncTerrain(chunks: BabylonTerrainChunk[]): void {
    if (!sceneReady || !scene) return;
    const seen = new Set<string>();
    let terrainChanged = false;
    for (const source of chunks) {
      seen.add(source.key);
      const existing = terrainMeshes.get(source.key);
      if (existing && existing.signature === source.signature) {
        existing.distanceSq = source.distanceSq;
        attachChunkShadow(existing.solid, source.distanceSq);
        continue;
      }
      terrainChanged = true;
      if (existing) removeChunk(source.key);
      const solid = source.solid ? geometryMesh(`babylon-terrain-${source.key}`, source.solid, blockMaterial!) : null;
      const water = source.water ? geometryMesh(`babylon-water-${source.key}`, source.water, waterMaterial!) : null;
      attachChunkShadow(solid, source.distanceSq);
      if (water) water.receiveShadows = true;
      terrainMeshes.set(source.key, { signature: source.signature, solid, water, distanceSq: source.distanceSq });
    }
    for (const key of [...terrainMeshes.keys()]) {
      if (!seen.has(key)) { terrainChanged = true; removeChunk(key); }
    }
    if (terrainChanged && !renderedFrame) statusMessage = `Babylon.js terrain building: ${terrainMeshes.size} chunks.`;
    if (terrainMeshes.size > 0 && !statusMessage.includes('PBR materials and shadow maps enabled')) {
      statusMessage = `Babylon.js terrain ready: ${terrainMeshes.size} chunks; PBR materials and shadow maps enabled.`;
    }
  }

  function syncEntities(world: BabylonWorldState, localPlayerId: string, thirdPerson: boolean, localPosition?: [number, number, number], localYaw?: number): void {
    if (!sceneReady || !scene) return;
    currentWorld = world;
    currentLocalPlayerId = localPlayerId;
    const visiblePlayers = new Set<string>();
    for (const [id, player] of Object.entries(world.players || {})) {
      visiblePlayers.add(id);
      let rig = avatars.get(id);
      if (!rig) { rig = createAvatarRig(id); avatars.set(id, rig); }
      const isLocal = id === localPlayerId;
      const pos = isLocal && localPosition ? localPosition : [player.x, player.y, player.z] as [number, number, number];
      const yaw = isLocal && Number.isFinite(localYaw) ? (localYaw as number) : player.yaw || 0;
      rig.root.position.set(pos[0], pos[1], pos[2]);
      rig.root.rotation.y = -yaw;
      const show = !player.dead && (!isLocal || thirdPerson);
      rig.root.setEnabled(show);
      const speed = Math.min(1, Math.hypot(player.vx || 0, player.vz || 0) * 2.1);
      const phase = (world.time || 0) * 0.055 + pos[0] * 0.6 + pos[2] * 0.4;
      if (rig.legs[0]) rig.legs[0].rotation.x = Math.sin(phase) * 0.22 * speed;
      if (rig.legs[1]) rig.legs[1].rotation.x = -Math.sin(phase) * 0.22 * speed;
    }
    for (const [id, rig] of avatars) if (!visiblePlayers.has(id)) {
      for (const mesh of rig.parts) setShadowCaster(mesh, false);
      rig.root.dispose(false, false); avatars.delete(id);
    }

    const visibleAnimals = new Set<number>();
    for (const animal of world.animals || []) {
      visibleAnimals.add(animal.id);
      let rig = animals.get(animal.id);
      if (!rig) { rig = createAnimalRig(animal.id, animal.kind); animals.set(animal.id, rig); }
      rig.root.position.set(animal.x, animal.y, animal.z);
      const dirLength = Math.hypot(animal.dirX || 0, animal.dirZ || 0);
      rig.root.rotation.y = dirLength > 0.01 ? Math.atan2(-(animal.dirX || 0), -(animal.dirZ || 0)) : -(animal.yaw || 0);
      rig.root.setEnabled(true);
      const gait = Math.sin((world.time || 0) * 0.045 + animal.id * 1.7) * Math.min(1, Math.abs(animal.speed || 0) * 2.3) * 0.20;
      rig.legs.forEach((leg, index) => { leg.rotation.x = (index % 2 ? -1 : 1) * gait; });
    }
    for (const [id, rig] of animals) if (!visibleAnimals.has(id)) {
      for (const mesh of rig.parts) setShadowCaster(mesh, false);
      rig.root.dispose(false, false); animals.delete(id);
    }

    const visibleDrops = new Set<number>();
    for (const drop of world.drops || []) {
      visibleDrops.add(drop.id);
      let mesh = drops.get(drop.id);
      if (!mesh) {
        const tint = drop.item === 12 ? 0x242424 : drop.item === 16 ? 0xd64a35 : drop.item === 45 ? 0xf2b647 : 0xd0c6a6;
        mesh = MeshBuilder.CreateBox(`babylon-drop-${drop.id}`, { size: 0.22 }, scene);
        mesh.material = colorMaterial(tint, `drop-${tint.toString(16)}`);
        mesh.isPickable = false;
        mesh.receiveShadows = true;
        setShadowCaster(mesh, manualShadows);
        drops.set(drop.id, mesh);
      }
      mesh.position.set(drop.x, drop.y + 0.12 + Math.sin((drop.age || world.time || 0) * 0.08) * 0.045, drop.z);
      mesh.rotation.y = (drop.age || 0) * 0.035;
    }
    for (const [id, mesh] of drops) if (!visibleDrops.has(id)) {
      setShadowCaster(mesh, false);
      mesh.dispose(false, false); drops.delete(id);
    }
    updateViewModel(world.players[localPlayerId], thirdPerson);
  }

  function updateViewModel(player: BabylonPlayerState | undefined, thirdPerson: boolean): void {
    if (!sceneReady || !scene || !camera || !player) return;
    if (!viewModelRoot) {
      viewModelRoot = new TransformNode('babylon-first-person-viewmodel', scene);
      viewModelRoot.parent = camera;
      viewModelParts.push(makePart(viewModelRoot, [0.235, 0.43, 0.22], [0.40, -0.43, -0.68], colorMaterial(0x3b6a9b, 'view-sleeve'), 'view-arm'));
      viewModelParts.push(makePart(viewModelRoot, [0.245, 0.08, 0.24], [0.40, -0.63, -0.76], colorMaterial(0x244b75, 'view-cuff'), 'view-cuff'));
      viewModelParts.push(makePart(viewModelRoot, [0.21, 0.18, 0.20], [0.40, -0.75, -0.82], colorMaterial(0xd4a884, 'view-skin'), 'view-hand'));
      for (const mesh of viewModelParts) setShadowCaster(mesh, false);
      viewModelHeld = MeshBuilder.CreateBox('babylon-view-held-item', { size: 0.23 }, scene);
      viewModelHeld.parent = viewModelRoot;
      viewModelHeld.position.set(0.51, -0.55, -0.80);
      viewModelHeld.material = colorMaterial(0x9d8a61, 'view-held-item');
      viewModelHeld.isPickable = false;
      setShadowCaster(viewModelHeld, false);
    }
    const heldIndex = clamp(Math.trunc(player.selected || 0), 0, 8);
    const hasHeldItem = (player.slots?.[heldIndex] || 0) > 0 && (player.counts?.[heldIndex] || 0) > 0;
    for (const part of viewModelParts) part.setEnabled(!thirdPerson);
    if (viewModelHeld) viewModelHeld.setEnabled(!thirdPerson && hasHeldItem);
    if (viewModelRoot) viewModelRoot.setEnabled(!thirdPerson);
  }

  function updateFrame(nextFrame: BabylonFrame): void {
    currentFrame = nextFrame;
    if (!sceneReady || !scene || !camera) return;
    const [cx, cy, cz] = nextFrame.cameraPosition;
    const [fx, fy, fz] = nextFrame.cameraForward;
    camera.position.set(cx, cy, cz);
    camera.setTarget(new Vector3(cx + fx * 12, cy + fy * 12, cz + fz * 12));
    const sky = new Color3(clamp(nextFrame.sky[0], 0, 1), clamp(nextFrame.sky[1], 0, 1), clamp(nextFrame.sky[2], 0, 1));
    scene.clearColor = new Color4(sky.r, sky.g, sky.b, 1);
    scene.fogColor = sky;
    scene.fogDensity = nextFrame.qualityTier === 0 ? 0.006 : nextFrame.qualityTier === 2 ? 0.0028 : 0.0038;
    const daylight = clamp(nextFrame.daylight || 0, 0, 1);
    if (skyLight) skyLight.intensity = 0.32 + daylight * 0.74;
    if (sunLight) {
      const sd = nextFrame.sunDirection || [0.45, 0.82, 0.35];
      sunLight.direction = new Vector3(-sd[0], -Math.max(0.08, sd[1]), -sd[2]).normalize();
      sunLight.position.set(cx + sd[0] * 38, cy + Math.max(0.15, sd[1]) * 38, cz + sd[2] * 38);
      sunLight.intensity = 0.06 + daylight * 1.85;
      sunLight.diffuse = Color3.Lerp(Color3.FromHexString('#ffc38c'), new Color3(1.0, 0.96, 0.84), clamp(sd[1] * 1.8, 0, 1));
    }
    if (shadowGenerator?.getShadowMap()) {
      shadowGenerator.getShadowMap()!.refreshRate = activeQualityTier === 0 ? 4 : activeQualityTier === 1 ? 2 : 1;
    }
  }

  function applySettings(settings: BabylonGraphicsSettings): void {
    activeQualityTier = clamp(Math.trunc(settings.qualityTier), 0, 2);
    manualShadows = settings.shadows;
    manualReflections = settings.reflections;
    manualTextures = settings.textures;
    manualPostProcessing = settings.postProcessing;
    if (engine) {
      const scale = clamp(settings.resolutionScale, 0.5, 1.5);
      const pixelRatioBudget = activeQualityTier === 0 ? 0.88 : activeQualityTier === 1 ? 1.0 : 1.15;
      engine.setHardwareScalingLevel(1 / Math.min(1.5, scale * pixelRatioBudget));
      engine.resize();
    }
    if (blockMaterial) {
      blockMaterial.albedoTexture = manualTextures ? atlasTexture : null;
      blockMaterial.useVertexColors = true;
    }
    if (waterMaterial) {
      waterMaterial.albedoTexture = manualTextures ? atlasTexture : null;
      waterMaterial.metallic = manualReflections ? 0.18 : 0.02;
      waterMaterial.roughness = manualReflections ? 0.22 : 0.58;
    }
    if (sunLight) sunLight.shadowEnabled = manualShadows;
    if (shadowGenerator) {
      shadowGenerator.bias = activeQualityTier === 0 ? 0.00075 : 0.00032;
      shadowGenerator.normalBias = activeQualityTier === 0 ? 0.038 : activeQualityTier === 1 ? 0.020 : 0.012;
      const mapSize = activeQualityTier === 0 ? 384 : activeQualityTier === 1 ? 768 : 1280;
      if (shadowGenerator.getShadowMap() && shadowGenerator.getShadowMap()!.getSize().width !== mapSize) {
        shadowGenerator.dispose();
        shadowGenerator = new ShadowGenerator(mapSize, sunLight!, { usePercentageCloserFiltering: true });
        shadowGenerator.usePercentageCloserFiltering = true;
        shadowGenerator.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
        shadowGenerator.darkness = 0.55;
        shadowGenerator.bias = activeQualityTier === 0 ? 0.00075 : 0.00032;
        shadowGenerator.normalBias = activeQualityTier === 0 ? 0.038 : activeQualityTier === 1 ? 0.020 : 0.012;
        for (const mesh of shadowCasters) shadowGenerator.addShadowCaster(mesh, false);
      }
      for (const entry of terrainMeshes.values()) attachChunkShadow(entry.solid, entry.distanceSq);
      for (const rig of avatars.values()) for (const mesh of rig.parts) setShadowCaster(mesh, manualShadows);
      for (const rig of animals.values()) for (const mesh of rig.parts) setShadowCaster(mesh, manualShadows);
      for (const mesh of drops.values()) setShadowCaster(mesh, manualShadows);
    }
    if (postProcessing) {
      postProcessing.fxaaEnabled = manualPostProcessing;
      postProcessing.bloomEnabled = manualPostProcessing && activeQualityTier >= 2;
      postProcessing.bloomWeight = 0.16;
      postProcessing.bloomThreshold = 0.88;
    }
  }

  function initialize(): void {
    if (initStarted || failed || !enabled) return;
    initStarted = true;
    try {
      // Babylon's WebGL2 engine is chosen here for predictable support in embedded modd.io and
      // mobile browsers. The dedicated canvas means it never competes for the Three.js context.
      engine = new Engine(canvas, true, {
        preserveDrawingBuffer: false,
        stencil: false,
        disableWebGL2Support: false,
        powerPreference: 'high-performance',
        doNotHandleContextLost: false,
      }, true);
      engine.enableOfflineSupport = false;
      scene = new Scene(engine);
      scene.useRightHandedSystem = true;
      scene.clearColor = new Color4(0.42, 0.62, 0.78, 1);
      scene.fogMode = Scene.FOGMODE_EXP2;
      scene.fogDensity = 0.0038;
      scene.imageProcessingConfiguration.toneMappingEnabled = true;
      scene.imageProcessingConfiguration.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
      scene.imageProcessingConfiguration.exposure = 1.08;
      scene.imageProcessingConfiguration.contrast = 1.12;
      camera = new FreeCamera('babylon-player-camera', new Vector3(0, 4, 6), scene);
      camera.fov = 74 * Math.PI / 180;
      camera.minZ = 0.05;
      camera.maxZ = activeQualityTier === 0 ? 112 : activeQualityTier === 1 ? 152 : 190;
      camera.inertia = 0;
      camera.angularSensibility = 0;
      camera.detachControl();
      scene.activeCamera = camera;
      skyLight = new HemisphericLight('babylon-sky-fill', new Vector3(0, 1, 0), scene);
      skyLight.intensity = 0.9;
      skyLight.diffuse = new Color3(0.78, 0.86, 1.0);
      skyLight.groundColor = new Color3(0.29, 0.24, 0.18);
      sunLight = new DirectionalLight('babylon-sun', new Vector3(-0.45, -1, -0.35), scene);
      sunLight.position = new Vector3(30, 55, -20);
      sunLight.intensity = 1.55;
      shadowGenerator = new ShadowGenerator(768, sunLight, { usePercentageCloserFiltering: true });
      shadowGenerator.usePercentageCloserFiltering = true;
      shadowGenerator.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
      shadowGenerator.darkness = 0.55;
      shadowGenerator.bias = 0.00045;
      shadowGenerator.normalBias = 0.028;
      shadowGenerator.getShadowMap()!.refreshRate = 2;

      if (atlasSource) {
        const width = Math.max(1, Number((atlasSource as any).width) || Number((atlasSource as any).videoWidth) || 512);
        const height = Math.max(1, Number((atlasSource as any).height) || Number((atlasSource as any).videoHeight) || 1408);
        atlasTexture = new DynamicTexture('moddcraft-original-block-atlas', { width, height }, scene, false, Texture.NEAREST_SAMPLINGMODE);
        const context = atlasTexture.getContext();
        context.imageSmoothingEnabled = false;
        context.drawImage(atlasSource as CanvasImageSource, 0, 0, width, height);
        atlasTexture.update(false);
        atlasTexture.wrapU = Texture.CLAMP_ADDRESSMODE;
        atlasTexture.wrapV = Texture.CLAMP_ADDRESSMODE;
        atlasTexture.anisotropicFilteringLevel = 1;
        atlasTexture.hasAlpha = true;
      }
      blockMaterial = new PBRMaterial('moddcraft-babylon-voxel-pbr', scene);
      blockMaterial.albedoColor = Color3.White();
      blockMaterial.albedoTexture = atlasTexture;
      blockMaterial.useVertexColors = true;
      blockMaterial.metallic = 0.015;
      blockMaterial.roughness = 0.86;
      blockMaterial.useAlphaFromAlbedoTexture = true;
      blockMaterial.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
      blockMaterial.alphaCutOff = 0.12;
      blockMaterial.backFaceCulling = false;
      waterMaterial = new PBRMaterial('moddcraft-babylon-water-pbr', scene);
      waterMaterial.albedoColor = new Color3(0.74, 0.89, 1.0);
      waterMaterial.albedoTexture = atlasTexture;
      waterMaterial.useVertexColors = true;
      waterMaterial.metallic = 0.18;
      waterMaterial.roughness = 0.22;
      waterMaterial.alpha = 0.76;
      waterMaterial.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
      waterMaterial.useAlphaFromAlbedoTexture = true;
      waterMaterial.backFaceCulling = false;
      postProcessing = null;
      // FXAA and a restrained bloom only run when requested and only at the high preset.
      // Avoiding a full pipeline by default keeps the renderer workable on integrated GPUs.
      try {
        postProcessing = new DefaultRenderingPipeline('moddcraft-babylon-pipeline', true, scene, [camera]);
        postProcessing.fxaaEnabled = true;
        postProcessing.bloomEnabled = false;
      } catch { postProcessing = null; }
      sceneReady = true;
      if (currentFrame) updateFrame(currentFrame);
      if (currentWorld) syncEntities(currentWorld, currentLocalPlayerId, !!currentFrame?.thirdPerson, currentFrame?.localPlayerPosition, currentFrame?.localPlayerYaw);
      applySettings({ qualityTier: activeQualityTier, resolutionScale: 1, shadows: manualShadows, reflections: manualReflections, textures: manualTextures, postProcessing: manualPostProcessing });
      statusMessage = 'Babylon.js WebGL2 initialized; original voxel geometry and texture atlas retained.';
      if (!renderLoopRunning) {
        engine.runRenderLoop(() => {
          if (!enabled || !sceneReady || !scene || !engine) return;
          const width = Math.max(1, canvas.clientWidth || window.innerWidth);
          const height = Math.max(1, canvas.clientHeight || window.innerHeight);
          const key = `${width}x${height}`;
          if (key !== lastCanvasSize) {
            lastCanvasSize = key;
            engine.resize();
          }
          try {
            scene.render();
            renderedFrame = true;
          } catch (error) {
            failed = true;
            statusMessage = `Babylon.js rendering failed: ${error instanceof Error ? error.message : String(error)}`;
            console.warn(statusMessage, error);
          }
          setCanvasVisible(renderedFrame && terrainMeshes.size > 0);
        });
        renderLoopRunning = true;
      }
      setCanvasVisible(false);
    } catch (error) {
      failed = true;
      statusMessage = `Babylon.js could not initialize: ${error instanceof Error ? error.message : String(error)}. Three.js remains available.`;
      console.warn(statusMessage, error);
      setCanvasVisible(false);
    }
  }

  function setEnabled(value: boolean): void {
    enabled = value;
    if (value) initialize();
    else {
      // Keep the single render-loop callback registered and idle. Stopping it here would make
      // switching back to Babylon fail because initialize() correctly runs only once.
      setCanvasVisible(false);
    }
  }

  function setTextureAtlas(source: CanvasImageSource): void {
    atlasSource = source;
    if (!sceneReady || !scene) return;
    const width = Math.max(1, Number((source as any).width) || Number((source as any).videoWidth) || 512);
    const height = Math.max(1, Number((source as any).height) || Number((source as any).videoHeight) || 1408);
    try {
      if (atlasTexture) atlasTexture.dispose();
      atlasTexture = new DynamicTexture('moddcraft-original-block-atlas', { width, height }, scene, false, Texture.NEAREST_SAMPLINGMODE);
      const context = atlasTexture.getContext();
      context.imageSmoothingEnabled = false;
      context.drawImage(source, 0, 0, width, height);
      atlasTexture.update(false);
      atlasTexture.wrapU = Texture.CLAMP_ADDRESSMODE;
      atlasTexture.wrapV = Texture.CLAMP_ADDRESSMODE;
      atlasTexture.hasAlpha = true;
      if (blockMaterial) blockMaterial.albedoTexture = manualTextures ? atlasTexture : null;
      if (waterMaterial) waterMaterial.albedoTexture = manualTextures ? atlasTexture : null;
    } catch (error) {
      console.warn('Moddcraft: Babylon atlas upload failed; flat PBR materials remain available.', error);
    }
  }

  function setGraphicsSettings(settings: BabylonGraphicsSettings): void {
    applySettings(settings);
  }

  function setFrame(frame: BabylonFrame): void {
    updateFrame(frame);
    setCanvasVisible(enabled && sceneReady && renderedFrame && terrainMeshes.size > 0);
  }

  function syncWorld(world: BabylonWorldState, localPlayerId: string, thirdPerson: boolean, localPosition: [number, number, number], localYaw: number): void {
    syncEntities(world, localPlayerId, thirdPerson, localPosition, localYaw);
  }

  function isReady(): boolean {
    return enabled && sceneReady && !failed && renderedFrame && terrainMeshes.size > 0;
  }

  function getStatus(): string {
    return `${statusMessage} chunks=${terrainMeshes.size}; players=${avatars.size}; animals=${animals.size}; shadows=${manualShadows ? 'on' : 'off'}; ready=${isReady()}.`;
  }

  function dispose(): void {
    enabled = false;
    try { if (engine && renderLoopRunning) engine.stopRenderLoop(); } catch { /* Best effort. */ }
    renderLoopRunning = false;
    for (const key of [...terrainMeshes.keys()]) removeChunk(key);
    for (const rig of avatars.values()) { for (const mesh of rig.parts) setShadowCaster(mesh, false); rig.root.dispose(false, false); }
    for (const rig of animals.values()) { for (const mesh of rig.parts) setShadowCaster(mesh, false); rig.root.dispose(false, false); }
    for (const mesh of drops.values()) { setShadowCaster(mesh, false); mesh.dispose(false, false); }
    avatars.clear(); animals.clear(); drops.clear();
    for (const mesh of viewModelParts) setShadowCaster(mesh, false);
    if (viewModelHeld) setShadowCaster(viewModelHeld, false);
    viewModelParts = []; viewModelHeld = null;
    viewModelRoot?.dispose(false, false);
    viewModelRoot = null;
    try { shadowGenerator?.dispose(); } catch {}
    try { postProcessing?.dispose?.(); } catch {}
    try { scene?.dispose(); } catch {}
    try { engine?.dispose(); } catch {}
    for (const material of materialCache.values()) material.dispose();
    materialCache.clear();
    shadowCasters.clear();
    atlasTexture?.dispose();
    canvas.remove();
    scene = null; engine = null; camera = null; shadowGenerator = null; skyLight = null; sunLight = null;
  }

  return {
    setEnabled, setTextureAtlas, setGraphicsSettings, setFrame, syncTerrain, syncWorld, isReady, getStatus, dispose,
  };
}
