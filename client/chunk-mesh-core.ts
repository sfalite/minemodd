/** Pure chunk meshing core. Safe to run in a worker: no DOM, WebGL or Three.js objects. */
import {
  TERRAIN_CHUNK_SIZE, TERRAIN_WORLD_HEIGHT, SHORT_GRASS_BLOCK, TALL_GRASS_BLOCK, BAMBOO_BLOCK,
  isWaterBlockType, waterFillForBlock,
} from '../worldgen.js';

type Point = [number, number, number];
type Color = [number, number, number];
const CHUNK = TERRAIN_CHUNK_SIZE;
const WORLD_H = TERRAIN_WORLD_HEIGHT;
export type ChunkMeshData = { positions: Float32Array; colors: Float32Array; normals: Float32Array; uvs: Float32Array };
function toMeshData(positions: number[], colors: number[], normals: number[], uvs: number[]): ChunkMeshData {
  return { positions: new Float32Array(positions), colors: new Float32Array(colors), normals: new Float32Array(normals), uvs: new Float32Array(uvs) };
}
const FACE_NORMALS: Point[] = [
  [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
];
const FACE_LIGHT = [0.77, 0.74, 1.0, 0.49, 0.83, 0.69];
const TRIANGLE_ORDER = [0, 1, 2, 0, 2, 3];

function facePoints(x: number, y: number, z: number, face: number): Point[] {
  const x0 = x, x1 = x + 1, y0 = y, y1 = y + 1, z0 = z, z1 = z + 1;
  if (face === 0) return [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]];
  if (face === 1) return [[x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0]];
  if (face === 2) return [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]];
  if (face === 3) return [[x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1]];
  if (face === 4) return [[x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [x0, y0, z1]];
  return [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]];
}

const ATLAS_COLUMNS = 8;
const ATLAS_ROWS = 22;
const ATLAS_TILE_SIZE = 64;
const ATLAS_WIDTH = ATLAS_COLUMNS * ATLAS_TILE_SIZE;
const ATLAS_HEIGHT = ATLAS_ROWS * ATLAS_TILE_SIZE;

function atlasUv(tileId: number, corner: number): [number, number] {
  const tile = Math.max(0, Math.min(ATLAS_COLUMNS * ATLAS_ROWS - 1, Math.floor(tileId)));
  const col = tile % ATLAS_COLUMNS;
  const row = Math.floor(tile / ATLAS_COLUMNS);
  const inset = 1;
  const u0 = (col * ATLAS_TILE_SIZE + inset) / ATLAS_WIDTH;
  const u1 = ((col + 1) * ATLAS_TILE_SIZE - inset) / ATLAS_WIDTH;
  const vTop = 1 - (row * ATLAS_TILE_SIZE + inset) / ATLAS_HEIGHT;
  const vBottom = 1 - ((row + 1) * ATLAS_TILE_SIZE - inset) / ATLAS_HEIGHT;
  const corners: [number, number][] = [[u0, vBottom], [u0, vTop], [u1, vTop], [u1, vBottom]];
  return corners[corner] || corners[0];
}

function appendBox(positions: number[], colors: number[], normals: number[], uvs: number[], x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: Color, tileId: number): void {
  const faces: Point[][] = [
    [[x1,y0,z0],[x1,y1,z0],[x1,y1,z1],[x1,y0,z1]],
    [[x0,y0,z1],[x0,y1,z1],[x0,y1,z0],[x0,y0,z0]],
    [[x0,y1,z0],[x0,y1,z1],[x1,y1,z1],[x1,y1,z0]],
    [[x0,y0,z1],[x0,y0,z0],[x1,y0,z0],[x1,y0,z1]],
    [[x1,y0,z1],[x1,y1,z1],[x0,y1,z1],[x0,y0,z1]],
    [[x0,y0,z0],[x0,y1,z0],[x1,y1,z0],[x1,y0,z0]],
  ];
  for (let face = 0; face < 6; face++) {
    for (const vertexIndex of TRIANGLE_ORDER) {
      const point = faces[face][vertexIndex];
      positions.push(point[0], point[1], point[2]);
      colors.push(FACE_LIGHT[face], FACE_LIGHT[face], FACE_LIGHT[face]);
      normals.push(FACE_NORMALS[face][0], FACE_NORMALS[face][1], FACE_NORMALS[face][2]);
      const uv = atlasUv(tileId, vertexIndex); uvs.push(uv[0], uv[1]);
    }
  }
}

function appendPlantBlade(positions: number[], colors: number[], normals: number[], uvs: number[], points: Point[], normal: Point, tileId: number, tint: Color = [1, 1, 1]): void {
  const tri = [0, 1, 2, 0, 2, 3];
  const back = [0, 2, 1, 0, 3, 2];
  for (let side = 0; side < 2; side++) {
    const order = side === 0 ? tri : back;
    const n: Point = side === 0 ? normal : [-normal[0], -normal[1], -normal[2]];
    for (const index of order) {
      const p = points[index];
      positions.push(p[0], p[1], p[2]);
      const brightness = normal[1] === 0 ? 0.86 : 1.0;
      colors.push(brightness * tint[0], brightness * tint[1], brightness * tint[2]);
      normals.push(n[0], n[1], n[2]);
      const uv = atlasUv(tileId, index); uvs.push(uv[0], uv[1]);
    }
  }
}

function appendGrassPlant(positions: number[], colors: number[], normals: number[], uvs: number[], x: number, y: number, z: number, height: number, tileId: number): void {
  const y0 = y + 0.02, y1 = y + height;
  appendPlantBlade(positions, colors, normals, uvs, [
    [x + 0.16, y0, z + 0.18], [x + 0.84, y0, z + 0.82],
    [x + 0.84, y1, z + 0.82], [x + 0.16, y1, z + 0.18],
  ], [0.68, 0, -0.73], tileId);
  appendPlantBlade(positions, colors, normals, uvs, [
    [x + 0.82, y0, z + 0.16], [x + 0.18, y0, z + 0.84],
    [x + 0.18, y1, z + 0.84], [x + 0.82, y1, z + 0.16],
  ], [-0.73, 0, -0.68], tileId);
}

function appendVoxelGrass(positions: number[], colors: number[], normals: number[], uvs: number[], x: number, y: number, z: number, height: number, variety = 0): void {
  // Three tapered, double-sided blades use an opaque grass tile. This preserves crisp pixel
  // texture detail while avoiding alpha-card cutouts and keeping vertex count low.
  const bladeA: Point[] = [[x+0.31,y+0.02,z+0.34],[x+0.43,y+0.02,z+0.39],[x+0.57,y+height*0.76,z+0.53],[x+0.48,y+height*0.44,z+0.47]];
  const bladeB: Point[] = [[x+0.59,y+0.02,z+0.33],[x+0.70,y+0.02,z+0.39],[x+0.48,y+height*0.65,z+0.56],[x+0.57,y+height*0.34,z+0.50]];
  const bladeC: Point[] = [[x+0.43,y+0.02,z+0.60],[x+0.54,y+0.02,z+0.64],[x+0.39,y+height,z+0.45],[x+0.46,y+height*0.50,z+0.54]];
  appendPlantBlade(positions, colors, normals, uvs, bladeA, [0.35,0,-0.94], 34, [0.72,0.94,0.50]);
  appendPlantBlade(positions, colors, normals, uvs, bladeB, [-0.50,0,-0.86], 34, variety % 2 ? [0.58,0.84,0.41] : [0.65,0.89,0.46]);
  appendPlantBlade(positions, colors, normals, uvs, bladeC, [0.73,0,-0.68], 34, [0.78,0.96,0.56]);
}

function appendFlowerModel(positions: number[], colors: number[], normals: number[], uvs: number[], x: number, y: number, z: number, type: number, height: number): void {
  const stemTop = type === 165 ? height * 0.60 : height * 0.78;
  appendBox(positions, colors, normals, uvs, x+0.475,y+0.025,z+0.475,x+0.525,y+stemTop,z+0.525,[0.58,0.84,0.43],34);
  appendPlantBlade(positions,colors,normals,uvs,[[x+0.36,y+height*0.34,z+0.47],[x+0.48,y+height*0.37,z+0.49],[x+0.53,y+height*0.49,z+0.50],[x+0.43,y+height*0.42,z+0.47]],[0.4,0.1,-0.91],5,[0.70,0.92,0.49]);
  appendPlantBlade(positions,colors,normals,uvs,[[x+0.52,y+height*0.45,z+0.50],[x+0.64,y+height*0.48,z+0.53],[x+0.59,y+height*0.59,z+0.54],[x+0.51,y+height*0.53,z+0.51]],[-0.2,0.1,-0.97],5,[0.61,0.88,0.42]);
  if (type === 165) {
    appendBox(positions,colors,normals,uvs,x+0.30,y+height*0.58,z+0.30,x+0.70,y+height*0.78,z+0.70,[0.38,0.88,0.77],21);
    appendBox(positions,colors,normals,uvs,x+0.42,y+height*0.73,z+0.40,x+0.47,y+height*0.78,z+0.45,[0.93,1.0,0.95],21);
    return;
  }
  const petal: Color = type === 19 ? [1.0,0.84,0.20] : type === 20 ? [0.96,0.28,0.31] : type === 81 ? [0.48,0.65,1.0] : type === 163 ? [0.98,0.95,0.86] : [0.76,0.51,0.98];
  const cy = y + height*0.79;
  // Three opaque diamond petals make a compact flower head without transparent square textures.
  appendPlantBlade(positions,colors,normals,uvs,[[x+0.36,cy-0.045,z+0.50],[x+0.50,cy-0.065,z+0.40],[x+0.64,cy+0.015,z+0.50],[x+0.50,cy+0.065,z+0.60]],[0.0,1.0,0.0],21,petal);
  appendPlantBlade(positions,colors,normals,uvs,[[x+0.50,cy-0.045,z+0.36],[x+0.60,cy-0.065,z+0.50],[x+0.50,cy+0.015,z+0.64],[x+0.40,cy+0.065,z+0.50]],[0.0,1.0,0.0],21,petal);
  appendBox(positions,colors,normals,uvs,x+0.46,cy-0.04,z+0.46,x+0.54,cy+0.045,z+0.54,type === 163 ? [0.95,0.75,0.18] : [1.0,0.86,0.30],6);
}

export function makeChunkGeometry(getBlockAt: (x: number, y: number, z: number) => number, chunkX: number, chunkZ: number): ChunkMeshData {
  // The caller supplies a compact typed-array sampler for the chunk plus its cardinal border.
  // Avoid allocating a string-keyed Map entry for every block coordinate during meshing.
  const getBlockCached = getBlockAt;
  const positions: number[] = [];
  const colors: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const startX = chunkX * CHUNK;
  const startZ = chunkZ * CHUNK;

  for (let y = 0; y < WORLD_H; y++) {
    for (let z = startZ; z < startZ + CHUNK; z++) {
      for (let x = startX; x < startX + CHUNK; x++) {
        const type = getBlockCached(x, y, z);
        if (type === 0 || isWaterBlockType(type)) continue;
        if (type === 19 || type === 20 || type === 81 || type === 163 || type === 164 || type === 165) {
          // Opaque compact plant meshes keep alpha-cutout atlas cards out of world geometry.
          appendFlowerModel(positions, colors, normals, uvs, x, y, z, type, type === 165 ? 0.62 : type === 164 ? 0.87 : type === 163 ? 0.82 : 0.78);
          continue;
        }
        if (type === SHORT_GRASS_BLOCK) {
          appendVoxelGrass(positions, colors, normals, uvs, x, y, z, 0.62, type);
          continue;
        }
        if (type === TALL_GRASS_BLOCK) {
          appendVoxelGrass(positions, colors, normals, uvs, x, y, z, 0.92, type);
          continue;
        }
        if (type === 85) {
          appendVoxelGrass(positions, colors, normals, uvs, x, y, z, 0.78, type);
          continue;
        }
        if (type === BAMBOO_BLOCK) {
          // Thin segmented bamboo stalk: narrow stem plus a darker node ring.
          appendBox(positions, colors, normals, uvs, x + 0.415, y + 0.015, z + 0.415, x + 0.585, y + 0.985, z + 0.585, [0.78, 0.94, 0.59], BAMBOO_BLOCK);
          appendBox(positions, colors, normals, uvs, x + 0.395, y + 0.19, z + 0.395, x + 0.605, y + 0.235, z + 0.605, [0.39, 0.64, 0.31], BAMBOO_BLOCK);
          continue;
        }
        if (type === 156) {
          // Copper grate: frame and narrow bars with visible gaps rather than a filled cube.
          const copper: Color = [0.66, 0.43, 0.29];
          appendBox(positions, colors, normals, uvs, x + 0.04, y + 0.04, z + 0.04, x + 0.14, y + 0.96, z + 0.14, copper, 156);
          appendBox(positions, colors, normals, uvs, x + 0.86, y + 0.04, z + 0.04, x + 0.96, y + 0.96, z + 0.14, copper, 156);
          appendBox(positions, colors, normals, uvs, x + 0.04, y + 0.04, z + 0.86, x + 0.14, y + 0.96, z + 0.96, copper, 156);
          appendBox(positions, colors, normals, uvs, x + 0.86, y + 0.04, z + 0.86, x + 0.96, y + 0.96, z + 0.96, copper, 156);
          for (let k = 1; k <= 3; k++) {
            const p = 0.19 + k * 0.15;
            appendBox(positions, colors, normals, uvs, x + p, y + 0.04, z + 0.04, x + p + 0.045, y + 0.96, z + 0.96, copper, 156);
            appendBox(positions, colors, normals, uvs, x + 0.04, y + p, z + 0.04, x + 0.96, y + p + 0.045, z + 0.96, copper, 156);
          }
          continue;
        }
        if (type === 151) {
          // Glow lichen is a thin, non-solid patch on cave walls, never a full cube.
          const side = ((x + y + z) & 1) === 0;
          if (side) appendBox(positions, colors, normals, uvs, x + 0.06, y + 0.12, z + 0.94, x + 0.94, y + 0.82, z + 0.985, [0.30, 0.82, 0.62], 5);
          else appendBox(positions, colors, normals, uvs, x + 0.015, y + 0.12, z + 0.06, x + 0.055, y + 0.82, z + 0.94, [0.30, 0.82, 0.62], 5);
          continue;
        }
        if (type === 149) {
          // Pointed dripstone uses tapered segments instead of a solid full-block cube.
          appendBox(positions, colors, normals, uvs, x + 0.36, y + 0.02, z + 0.36, x + 0.64, y + 0.36, z + 0.64, [0.65, 0.45, 0.32], 149);
          appendBox(positions, colors, normals, uvs, x + 0.41, y + 0.34, z + 0.41, x + 0.59, y + 0.70, z + 0.59, [0.68, 0.48, 0.34], 149);
          appendBox(positions, colors, normals, uvs, x + 0.46, y + 0.68, z + 0.46, x + 0.54, y + 0.96, z + 0.54, [0.73, 0.52, 0.37], 149);
          continue;
        }
        if (type === 159) {
          // A cluster has separate crystal shards rather than a complete cube.
          appendBox(positions, colors, normals, uvs, x + 0.25, y + 0.04, z + 0.25, x + 0.75, y + 0.30, z + 0.75, [0.45, 0.30, 0.68], 159);
          appendBox(positions, colors, normals, uvs, x + 0.34, y + 0.25, z + 0.36, x + 0.47, y + 0.88, z + 0.49, [0.74, 0.53, 0.96], 159);
          appendBox(positions, colors, normals, uvs, x + 0.52, y + 0.24, z + 0.46, x + 0.64, y + 0.72, z + 0.60, [0.55, 0.38, 0.81], 159);
          continue;
        }
        if (type === 83 || type === 84) {
          // Dedicated atlas tiles prevent stem/cap/spot textures from contaminating
          // one another. Each part gets a matching tile rather than reusing the full
          // flat inventory icon on every side of each cuboid.
          const capColor = type === 83 ? [0.49, 0.29, 0.16] as Color : [0.83, 0.16, 0.15] as Color;
          appendBox(positions, colors, normals, uvs, x + 0.43, y + 0.02, z + 0.43, x + 0.57, y + 0.34, z + 0.57, [0.92, 0.84, 0.68], 112);
          appendBox(positions, colors, normals, uvs, x + 0.25, y + 0.28, z + 0.25, x + 0.75, y + 0.51, z + 0.75, capColor, type === 83 ? 113 : 114);
          if (type === 84) {
            for (const dot of [[0.36,0.43,0.36],[0.58,0.45,0.42],[0.47,0.46,0.61]] as const) {
              appendBox(positions, colors, normals, uvs, x+dot[0],y+dot[1],z+dot[2],x+dot[0]+0.055,y+dot[1]+0.015,z+dot[2]+0.055,[1.0,0.96,0.82],115);
            }
          }
          continue;
        }
        if (type === 45) {
          // Torch is a non-solid decoration: draw a small stem and flame, not a collision cube.
          appendBox(positions, colors, normals, uvs, x + 0.43, y + 0.08, z + 0.43, x + 0.57, y + 0.66, z + 0.57, [0.46, 0.28, 0.14], 4);
          appendBox(positions, colors, normals, uvs, x + 0.34, y + 0.58, z + 0.34, x + 0.66, y + 0.86, z + 0.66, [1.0, 0.72, 0.28], 21);
          continue;
        }
        // Full cube faces are emitted by the greedy mesher below; special plants above
        // retain their own compact textured geometry because they are non-cubic.
        continue;
      }
    }
  }

  // Atlas-safe voxel meshing: cull internal faces, but do not stretch one tile over
  // multiple adjacent blocks. One quad per exposed block face keeps each pixel texture
  // on its own tile. This costs more vertices than greedy merging but prevents textures
  // from appearing smeared or mixed across neighbouring blocks.
  const transparentForFaces = (id: number): boolean => id === 0 || isWaterBlockType(id) ||
    id === SHORT_GRASS_BLOCK || id === TALL_GRASS_BLOCK || id === BAMBOO_BLOCK || id === 19 || id === 20 || id === 45 || id === 81 || id === 83 || id === 84 || id === 85 || id === 149 || id === 151 || id === 156 || id === 159 || id === 163 || id === 164 || id === 165;
  const emitGreedyQuad = (face: number, slice: number, uStart: number, vStart: number, width: number, height: number, type: number) => {
    const gx = startX, gz = startZ;
    let points: Point[];
    if (face === 0) { const px = gx + slice + 1, y = vStart, z = gz + uStart; points = [[px,y,z],[px,y+height,z],[px,y+height,z+width],[px,y,z+width]]; }
    else if (face === 1) { const px = gx + slice, y = vStart, z = gz + uStart; points = [[px,y,z+width],[px,y+height,z+width],[px,y+height,z],[px,y,z]]; }
    else if (face === 2) { const py = slice + 1, x = gx + uStart, z = gz + vStart; points = [[x,py,z],[x,py,z+height],[x+width,py,z+height],[x+width,py,z]]; }
    else if (face === 3) { const py = slice, x = gx + uStart, z = gz + vStart; points = [[x,py,z+height],[x,py,z],[x+width,py,z],[x+width,py,z+height]]; }
    else if (face === 4) { const pz = gz + slice + 1, x = gx + uStart, y = vStart; points = [[x+width,y,pz],[x+width,y+height,pz],[x,y+height,pz],[x,y,pz]]; }
    else { const pz = gz + slice, x = gx + uStart, y = vStart; points = [[x,y,pz],[x,y+height,pz],[x+width,y+height,pz],[x+width,y,pz]]; }
    let textureId = type;
    if (type === 162) textureId = 5;
    if (type === 1) textureId = face === 2 ? 34 : face === 3 ? 2 : 33;
    if (type === 4 && (face === 2 || face === 3)) textureId = 35;
    const normal = FACE_NORMALS[face];
    for (const corner of TRIANGLE_ORDER) {
      const point = points[corner]; positions.push(point[0], point[1], point[2]);
      const lighting = FACE_LIGHT[face]; colors.push(lighting, lighting, lighting);
      normals.push(normal[0], normal[1], normal[2]);
      const uv = atlasUv(textureId, corner); uvs.push(uv[0], uv[1]);
    }
  };
  for (let face = 0; face < 6; face++) {
    const slices = (face === 0 || face === 1 || face === 4 || face === 5) ? CHUNK : WORLD_H;
    const maskWidth = CHUNK;
    const maskHeight = (face === 0 || face === 1 || face === 4 || face === 5) ? WORLD_H : CHUNK;
    for (let slice = 0; slice < slices; slice++) {
      const mask = new Int16Array(maskWidth * maskHeight);
      for (let v = 0; v < maskHeight; v++) for (let u = 0; u < maskWidth; u++) {
        let x: number, y: number, z: number;
        if (face === 0 || face === 1) { x = startX + slice; y = v; z = startZ + u; }
        else if (face === 2 || face === 3) { x = startX + u; y = slice; z = startZ + v; }
        else { x = startX + u; y = v; z = startZ + slice; }
        const type = getBlockCached(x, y, z);
        if (type === 0 || isWaterBlockType(type) || type === SHORT_GRASS_BLOCK || type === TALL_GRASS_BLOCK || type === BAMBOO_BLOCK || type === 19 || type === 20 || type === 45 || type === 81 || type === 83 || type === 84 || type === 85 || type === 149 || type === 151 || type === 156 || type === 159 || type === 163 || type === 164 || type === 165) continue;
        let nx = x, ny = y, nz = z;
        if (face === 0) nx++; else if (face === 1) nx--; else if (face === 2) ny++; else if (face === 3) ny--; else if (face === 4) nz++; else nz--;
        if (transparentForFaces(getBlockCached(nx, ny, nz))) mask[v * maskWidth + u] = type;
      }
      for (let v = 0; v < maskHeight; v++) for (let u = 0; u < maskWidth;) {
        const type = mask[v * maskWidth + u];
        if (!type) { u++; continue; }
        // Keep one atlas tile per visible block face. Merging adjacent cells stretches
        // a single tile over multiple blocks and makes textures look mixed/smeared.
        // Internal faces are still culled above, so only exposed faces are emitted.
        const width = 1;
        const height = 1;
        emitGreedyQuad(face, slice, u, v, width, height, type);
        mask[v * maskWidth + u] = 0;
        u++;
      }
    }
  }

  return toMeshData(positions, colors, normals, uvs);
}

export function makeWaterGeometry(getBlockAt: (x: number, y: number, z: number) => number, chunkX: number, chunkZ: number): ChunkMeshData {
  const positions: number[] = [], colors: number[] = [], normals: number[] = [], uvs: number[] = [];
  const startX = chunkX * CHUNK, startZ = chunkZ * CHUNK;
  const isPlant = (type: number) => type === SHORT_GRASS_BLOCK || type === TALL_GRASS_BLOCK || type === 19 || type === 20 || type === 45 || type === 81 || type === 83 || type === 84 || type === 85 || type === 149 || type === 151 || type === 156 || type === 159 || type === 163 || type === 164 || type === 165 || type === BAMBOO_BLOCK;
  const sidePoints = (x: number, y: number, z: number, face: number, low: number, high: number): Point[] => {
    const y0 = y + low, y1 = y + high;
    if (face === 0) return [[x + 1,y0,z],[x + 1,y1,z],[x + 1,y1,z + 1],[x + 1,y0,z + 1]];
    if (face === 1) return [[x,y0,z + 1],[x,y1,z + 1],[x,y1,z],[x,y0,z]];
    if (face === 4) return [[x + 1,y0,z + 1],[x + 1,y1,z + 1],[x,y1,z + 1],[x,y0,z + 1]];
    return [[x,y0,z],[x,y1,z],[x + 1,y1,z],[x + 1,y0,z]];
  };
  for (let y = 0; y < WORLD_H; y++) for (let z = startZ; z < startZ + CHUNK; z++) for (let x = startX; x < startX + CHUNK; x++) {
    const current = getBlockAt(x, y, z);
    if (!isWaterBlockType(current)) continue;
    const fill = waterFillForBlock(current);
    if (fill <= 0) continue;
    const neighbors = [getBlockAt(x + 1,y,z),getBlockAt(x - 1,y,z),getBlockAt(x,y + 1,z),getBlockAt(x,y - 1,z),getBlockAt(x,y,z + 1),getBlockAt(x,y,z - 1)];
    for (let face = 0; face < 6; face++) {
      const neighbor = neighbors[face], neighborWater = isWaterBlockType(neighbor);
      if ((face === 2 || face === 3) && neighborWater) continue;
      if (face !== 2 && face !== 3 && neighborWater && waterFillForBlock(neighbor) >= fill) continue;
      if (!neighborWater && neighbor !== 0 && !isPlant(neighbor)) continue;
      let points: Point[];
      if (face === 2) {
        const top = y + fill; points = [[x,top,z],[x,top,z + 1],[x + 1,top,z + 1],[x + 1,top,z]];
      } else if (face === 3) points = facePoints(x, y, z, 3);
      else points = sidePoints(x, y, z, face, neighborWater ? waterFillForBlock(neighbor) : 0, fill);
      const normal = FACE_NORMALS[face];
      for (const pointIndex of TRIANGLE_ORDER) {
        const point = points[pointIndex]; positions.push(point[0], point[1], point[2]);
        const brightness = FACE_LIGHT[face]; colors.push(brightness, brightness, brightness); normals.push(normal[0], normal[1], normal[2]);
        const uv: [number, number] = face === 2 || face === 3 ? [point[0] * 0.45, point[2] * 0.45] : face === 0 || face === 1 ? [point[2] * 0.45, point[1] * 0.45] : [point[0] * 0.45, point[1] * 0.45];
        uvs.push(uv[0], uv[1]);
      }
    }
  }
  return toMeshData(positions, colors, normals, uvs);
}

