import { ITEMS, itemInfo } from './items.js';

const ATLAS_COLUMNS = 8;
const ATLAS_ROWS = 25;
const TILE_SIZE = 64;
const BLOCK_ATLAS_OVERRIDES: Record<number, string> = {
  33: '#765037', // grass block side (top border painted green)
  34: '#67a94b', // grass block top
  35: '#9b6b3a', // log end grain
  116: '#2a8fd2', // dedicated WebGPU water atlas tile
};
const urlCache = new Map<number, string>();

function parseHex(hex: string): [number, number, number] {
  const value = hex.replace('#', '');
  return [parseInt(value.slice(0, 2), 16), parseInt(value.slice(2, 4), 16), parseInt(value.slice(4, 6), 16)];
}
function cssRgb(rgb: [number, number, number]): string { return `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`; }
function adjust(rgb: [number, number, number], delta: number): [number, number, number] {
  return [0, 1, 2].map((i) => Math.max(0, Math.min(255, Math.round(rgb[i] + delta)))) as [number, number, number];
}
function pixelNoise(ctx: CanvasRenderingContext2D, id: number, base: [number, number, number], size: number, step: number): void {
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      let n = (id + 1) * 1103515245 + (x + 7) * 374761393 + (y + 13) * 668265263;
      n = Math.imul(n ^ (n >>> 13), 1274126177);
      n ^= n >>> 16;
      const r = (n >>> 0) % 100;
      if (r < 22) ctx.fillStyle = cssRgb(adjust(base, -22 - (r % 15)));
      else if (r > 82) ctx.fillStyle = cssRgb(adjust(base, 14 + (r % 12)));
      else continue;
      ctx.fillRect(x, y, step, step);
    }
  }
}

const TRANSPARENT_BLOCK_TEXTURES = new Set([19, 20, 29, 30, 45, 81, 83, 84, 85, 151, 162, 163, 164, 165, 183]);
const SOLID_BLOCK_TEXTURES = new Set([
  1,2,3,4,5,6,7,8,9,10,11,17,18,21,33,34,35,40,41,42,43,44,46,47,
  50,51,52,53,56,57,58,59,60,61,62,63,68,69,70,71,75,76,77,78,88,89,
  90,91,92,93,94,95,96,97,100,101,102,103,104,105,110,111,144,145,146,
  147,148,149,150,152,153,154,155,156,159,162,166,167,
  117,118,119,120,121,122,123,124,125,126,127,128,129,131,134,135,136,137,139,184,185,186,187,194
]);
function textureHash(id: number, x: number, y: number): number {
  let n = Math.imul((id + 1) | 0, 0x9e3779b1) ^ Math.imul((x + 17) | 0, 0x85ebca6b) ^ Math.imul((y + 29) | 0, 0xc2b2ae35);
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return (n ^ (n >>> 16)) >>> 0;
}

/** Adds finer-grained material cues while keeping all atlas drawing deterministic. */
function paintFineMaterialDetails(ctx: CanvasRenderingContext2D, id: number, size: number): void {
  if (!SOLID_BLOCK_TEXTURES.has(id) || TRANSPARENT_BLOCK_TEXTURES.has(id) || size < 32) return;
  const step = size >= 64 ? 2 : 1;
  const wood = [4,35,68,70,90,92,94,126,9,100,101,102,103,104,105,128,147].includes(id);
  const stone = [3,7,11,17,41,43,44,46,47,50,51,52,53,59,63,75,76,78,97,110,117,118,119,120,123,124,129,131,134,135,136,137,144,145,148,149,152,153,155,156,159].includes(id);
  const sand = [6,40,61,121,122,154].includes(id);
  const foliage = [5,69,71,91,93,95,60,127,150,151,162,183].includes(id);
  for (let y = step; y < size - step; y += step) {
    for (let x = step; x < size - step; x += step) {
      const h = textureHash(id, x, y) % 1000;
      if (h < 24) {
        ctx.fillStyle = 'rgba(15,19,20,0.18)';
        ctx.fillRect(x, y, step, step);
      } else if (h > 965) {
        ctx.fillStyle = 'rgba(255,255,235,0.20)';
        ctx.fillRect(x, y, step, step);
      } else if (stone && h > 850 && h < 872) {
        ctx.fillStyle = id === 52 || id === 97 ? 'rgba(125,255,245,0.60)' : 'rgba(40,43,47,0.26)';
        ctx.fillRect(x, y, step * 2, step);
      } else if (sand && h > 830 && h < 855) {
        ctx.fillStyle = 'rgba(255,245,194,0.36)';
        ctx.fillRect(x, y, step, step);
      } else if (foliage && h > 820 && h < 845) {
        ctx.fillStyle = (h & 1) ? 'rgba(22,74,36,0.34)' : 'rgba(183,229,106,0.28)';
        ctx.fillRect(x, y, step * 2, step);
      } else if (wood && h > 900 && h < 910) {
        ctx.fillStyle = 'rgba(49,29,16,0.26)';
        ctx.fillRect(x, y, step, Math.min(size - y, step * 4));
      }
    }
  }
  // Material-specific fine features that remain visible at ordinary viewing distance.
  if (wood) {
    ctx.strokeStyle = 'rgba(52,31,18,0.30)';
    ctx.lineWidth = Math.max(1, size / 64);
    if (id === 35) {
      // Log end grain: concentric rings, not vertical bark streaks.
      ctx.strokeStyle = 'rgba(93,59,31,0.42)';
      for (let r = size * 0.10; r < size * 0.48; r += size * 0.105) {
        ctx.beginPath(); ctx.ellipse(size * 0.50, size * 0.50, r, r * (0.88 + (r % 3) * 0.02), 0, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(80,48,26,0.35)'; ctx.fillRect(size * 0.47, size * 0.46, size * 0.07, size * 0.08);
    } else if ([9,100,101,102,103,104,105].includes(id)) {
      for (let y = size * 0.23; y < size; y += size * 0.25) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.bezierCurveTo(size * 0.22, y - 2, size * 0.68, y + 2, size, y); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(240,209,145,0.30)';
      ctx.strokeRect(size * 0.18, size * 0.20, size * 0.22, size * 0.13);
    } else {
      for (let x = size * 0.18; x < size; x += size * 0.22) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + (x % 5), size); ctx.stroke();
      }
    }
  }
  if (stone) {
    ctx.strokeStyle = 'rgba(27,31,35,0.24)'; ctx.lineWidth = Math.max(1, size / 64);
    const paths = [
      [[size * 0.13, size * 0.26], [size * 0.24, size * 0.34], [size * 0.20, size * 0.46]],
      [[size * 0.66, size * 0.57], [size * 0.74, size * 0.66], [size * 0.86, size * 0.62]],
    ];
    for (const path of paths) { ctx.beginPath(); ctx.moveTo(path[0][0], path[0][1]); for (const point of path.slice(1)) ctx.lineTo(point[0], point[1]); ctx.stroke(); }
  }
}

function paintCutoutSprite(ctx: CanvasRenderingContext2D, id: number, size: number): void {
  ctx.clearRect(0, 0, size, size);
  const u = size / 16;
  const px = (x: number, y: number, w: number, h: number, color: string) => { ctx.fillStyle = color; ctx.fillRect(x*u,y*u,w*u,h*u); };
  if (id === 19 || id === 20 || id === 163 || id === 164 || id === 81) {
    const petals = id === 19 ? '#f4d53f' : id === 20 ? '#de4652' : id === 163 ? '#f6f1df' : id === 164 ? '#b68aec' : '#7899ff';
    px(7,7,2,8,'#327c3d'); px(4,10,4,2,'#3e9a49'); px(8,12,3,2,'#2f7438');
    if (id === 81) {
      px(5,4,3,3,petals); px(8,2,3,4,petals); px(10,5,3,3,petals); px(7,6,4,3,'#e1e5ff'); px(8,7,2,2,'#f0d65a');
    } else {
      px(6,2,3,3,petals); px(4,4,3,3,petals); px(9,4,3,3,petals); px(6,6,3,3,petals); px(7,4,2,2,id === 163 ? '#dfb94e' : id === 164 ? '#f1d8ff' : '#85542e');
      if (id === 163) { px(6,3,1,1,'#ffffff'); px(9,5,1,1,'#ffffff'); }
      if (id === 164) { px(5,5,1,1,'#e4c9ff'); px(9,4,1,2,'#7852b7'); }
    }
  } else if (id === 29 || id === 30 || id === 85) {
    const green = id === 85 ? '#4d8d46' : '#4e9a3b';
    for (let i=0;i<7;i++) {
      const x = 2 + (i*2)%12; const h = (id===30?7: id===85?5:4) + ((i*3)%5);
      px(x,16-h,1+(i%3===0?1:0),h,green);
    }
    px(4,12,2,2,'#77bc51'); px(9,10,1,3,'#7abf52');
  } else if (id === 45) {
    px(7,5,2,10,'#79502d'); px(6,11,4,2,'#5c3b25'); px(6,3,4,4,'#ffb83e'); px(7,1,2,4,'#ffe78a'); px(5,4,2,2,'#f47b29'); px(9,4,2,2,'#f47b29');
  } else if (id === 83 || id === 84 || id === 165) {
    px(7,8,2,7,'#e8dcc0'); px(6,11,4,2,'#d3c4a6');
    const cap = id === 83 ? '#98613e' : id === 84 ? '#d94141' : '#3c9e91';
    px(3,5,10,4,cap); px(5,3,6,3,cap); px(4,4,8,4,cap);
    if (id === 84) { px(5,5,2,1,'#fff2d5'); px(9,6,2,1,'#fff2d5'); px(7,7,1,1,'#fff2d5'); }
    if (id === 165) { px(5,5,1,1,'#a6fff0'); px(9,4,1,1,'#a6fff0'); px(7,6,2,1,'#d2fff6'); }
  } else if (id === 151) {
    for (let i=0;i<35;i++) {
      const x=(i*7+2)%15, y=(i*11+4)%15;
      px(x,y,1+(i%4===0?1:0),1,'#43bca1');
      if (i%5===0) px(x,y+1,1,1,'#b4ffe0');
    }
  } else if (id === 162 || id === 183) {
    if (id === 183) { px(0,0,16,5,'#eaf7ff'); px(1,1,14,2,'#ffffff'); }
    for (let y=1;y<16;y+=3) for (let x=1+(y%2);x<16;x+=3) if (((x*7+y*13)%5)!==0) {
      px(x,y,2,2,((x+y)%3===0)?'#204e30':'#3e844d');
    }
    if (id === 183) { px(1,0,14,2,'#f5fbff'); px(3,5,10,2,'#d8edfa'); }
  }
}

function paintBlockTexture(ctx: CanvasRenderingContext2D, id: number, size: number, forcedColor?: string): void {
  const info = itemInfo(id);
  const base = parseHex(forcedColor || info.color);
  ctx.clearRect(0, 0, size, size);
  if (TRANSPARENT_BLOCK_TEXTURES.has(id)) {
    paintCutoutSprite(ctx, id, size);
    return;
  }
  ctx.fillStyle = cssRgb(base);
  ctx.fillRect(0, 0, size, size);
  pixelNoise(ctx, id, base, size, Math.max(2, Math.floor(size / 16)));

  const s = size / 16;
  if (id === 116) {
    // Dedicated water tile for the WebGPU voxel pass; flowing-water IDs 32–35
    // otherwise collide with the grass/log variants reserved in atlas cells 33–35.
    ctx.fillStyle = '#2584c8'; ctx.fillRect(0, 0, size, size);
    pixelNoise(ctx, id + 417, parseHex('#2584c8'), size, Math.max(2, Math.floor(size / 16)));
    ctx.fillStyle = '#55b7eb';
    for (let y = 5; y < size; y += 13) {
      const offset = (y * 7) % 17;
      ctx.fillRect(offset, y, Math.max(7, size * 0.35), 2);
      ctx.fillRect(Math.min(size - 5, offset + 26), y + 4, Math.max(5, size * 0.20), 2);
    }
    ctx.fillStyle = 'rgba(12,54,120,0.45)';
    for (let y = 11; y < size; y += 19) ctx.fillRect(0, y, size, 2);
  } else if (id === 33) {
    // Grass side: lush cap over a layered dirt face, with tiny soil flecks.
    ctx.fillStyle = '#765037'; ctx.fillRect(0, 0, size, size);
    pixelNoise(ctx, id + 331, parseHex('#765037'), size, Math.max(2, Math.floor(size / 32)));
    ctx.fillStyle = '#4e8935'; ctx.fillRect(0, 0, size, size * 0.12);
    ctx.fillStyle = '#72b84a'; ctx.fillRect(0, 0, size, size * 0.075);
    ctx.fillStyle = '#8bc957';
    for (let x = 2; x < size; x += 9) ctx.fillRect(x, size * 0.08, 3, 4 + (x % 3));
    ctx.fillStyle = '#9b6b3a';
    for (let i = 0; i < 24; i++) { const x = (i * 17 + 3) % size; const y = size * 0.18 + ((i * 11 + 9) % Math.max(1, Math.floor(size * 0.76))); ctx.fillRect(x, y, 2 + (i % 3), 2); }
  } else if (id === 1 || id === 34) {
    ctx.fillStyle = '#73ba4b'; ctx.fillRect(0, 0, size, size);
    pixelNoise(ctx, id + 91, parseHex('#69ad43'), size, Math.max(2, Math.floor(s)));
    if (id === 1) {
      ctx.fillStyle = '#795236'; ctx.fillRect(0, size * 0.27, size, size * 0.73);
      ctx.fillStyle = '#4e8935'; ctx.fillRect(0, size * 0.22, size, size * 0.08);
      for (let x = 0; x < size; x += s * 2) {
        const height = s * (1 + ((x / s) % 3));
        ctx.fillStyle = x % (s * 4) ? '#579a38' : '#80c851';
        ctx.fillRect(x, size * 0.18, s, height);
      }
      pixelNoise(ctx, id + 2, parseHex('#795236'), size, Math.max(2, Math.floor(s)));
    }
  } else if (id === 2) {
    pixelNoise(ctx, id + 5, parseHex('#8b5e3b'), size, Math.max(2, Math.floor(s)));
  } else if (id === 3 || id === 7 || id === 11 || id === 17) {
    pixelNoise(ctx, id + 7, base, size, Math.max(2, Math.floor(s * 0.75)));
    if (id === 7) {
      ctx.fillStyle = '#24282b';
      for (let i = 0; i < 9; i++) {
        const x = ((i * 11 + 5) % 16) * s, y = ((i * 7 + 2) % 16) * s;
        ctx.fillRect(x, y, s * (i % 3 + 1), s * (i % 2 + 1));
      }
    }
    if (id === 11) {
      ctx.strokeStyle = '#555b60'; ctx.lineWidth = Math.max(1, s * 0.7);
      for (let y = s * 5; y < size; y += s * 5) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size, y); ctx.stroke(); }
      for (let y = 0; y < size; y += s * 5) {
        ctx.beginPath(); ctx.moveTo(y % (s * 10) ? size * 0.48 : size * 0.16, y); ctx.lineTo(y % (s * 10) ? size * 0.48 : size * 0.16, y + s * 5); ctx.stroke();
      }
    }
    if (id === 17) {
      ctx.fillStyle = '#171a1d';
      for (let i = 0; i < 16; i++) ctx.fillRect(((i * 13) % 16) * s, ((i * 9 + 3) % 16) * s, s * 2, s);
    }
  } else if (id === 4) {
    ctx.fillStyle = '#80552e'; ctx.fillRect(0, 0, size, size);
    for (let x = 0; x < size; x += s * 3) { ctx.fillStyle = x % (s * 2) ? '#6e4828' : '#a67842'; ctx.fillRect(x, 0, s, size); }
    ctx.fillStyle = '#56381f'; ctx.fillRect(s * 7, 0, s, size);
  } else if (id === 35) {
    ctx.fillStyle = '#b1844a'; ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#704624'; ctx.lineWidth = Math.max(1, s);
    ctx.strokeRect(s * 2, s * 2, size - s * 4, size - s * 4);
    ctx.strokeRect(s * 5, s * 5, size - s * 10, size - s * 10);
    ctx.fillStyle = '#7d502d'; ctx.fillRect(size * 0.45, size * 0.45, s * 2, s * 2);
  } else if (id === 5) {
    ctx.fillStyle = '#39834c'; ctx.fillRect(0, 0, size, size);
    pixelNoise(ctx, id + 18, parseHex('#39834c'), size, Math.max(2, Math.floor(s * 1.2)));
    ctx.fillStyle = '#286d3b';
    for (let i = 0; i < 10; i++) ctx.fillRect(((i * 5 + 2) % 16) * s, ((i * 11 + 1) % 16) * s, s * 2, s * 2);
  } else if (id === 6) {
    pixelNoise(ctx, id + 21, base, size, Math.max(2, Math.floor(s)));
  } else if (id === 8) {
    pixelNoise(ctx, id + 22, base, size, Math.max(2, Math.floor(s)));
  } else if (id === 75 || id === 76) {
    pixelNoise(ctx, id + 27, base, size, Math.max(2, Math.floor(s * 0.75)));
    ctx.strokeStyle = id === 75 ? '#9a9583' : '#aab4bd'; ctx.lineWidth = Math.max(1, s * 0.55);
    ctx.beginPath(); ctx.moveTo(0, size * 0.35); ctx.lineTo(size * 0.48, size * 0.32); ctx.lineTo(size * 0.68, size * 0.56); ctx.lineTo(size, size * 0.52); ctx.stroke();
  } else if (id === 77) {
    ctx.fillStyle = '#f5d87b'; ctx.fillRect(0, 0, size, size); pixelNoise(ctx, id + 28, parseHex('#efb84a'), size, Math.max(2, Math.floor(s * 1.2)));
    ctx.fillStyle = '#fff0af'; for (let i = 0; i < 5; i++) ctx.fillRect(((i * 7 + 2) % 15) * s, ((i * 11 + 4) % 15) * s, s * 2, s * 2);
  } else if (id === 78) {
    pixelNoise(ctx, id + 29, parseHex('#9a6b41'), size, Math.max(2, Math.floor(s)));
    ctx.fillStyle = '#f0a541'; for (let i = 0; i < 6; i++) ctx.fillRect(((i * 5 + 2) % 14) * s, ((i * 9 + 1) % 14) * s, s * 2, s * 2);
  } else if (id === 88) {
    ctx.fillStyle = '#ff5a13'; ctx.fillRect(0,0,size,size); pixelNoise(ctx,id+201,parseHex('#ff5a13'),size,Math.max(2,Math.floor(s)));
    ctx.fillStyle='#ffd34d'; for(let i=0;i<7;i++) ctx.fillRect(((i*5+2)%14)*s,((i*7+1)%14)*s,s*2,s*2);
  } else if (id === 89) {
    ctx.fillStyle='#3d2926'; ctx.fillRect(0,0,size,size); ctx.strokeStyle='#fb5621'; ctx.lineWidth=s*1.5; for(let i=0;i<6;i++){ctx.beginPath();ctx.moveTo((i*3%15)*s,0);ctx.lineTo((i*5+4)%16*s,size);ctx.stroke();}
  } else if (id >= 90 && id <= 95) {
    const bases: Record<number,string> = {90:'#674932',91:'#397a4d',92:'#a66b3e',93:'#78a94a',94:'#906046',95:'#e48db1'};
    ctx.fillStyle=bases[id] || '#777777'; ctx.fillRect(0,0,size,size); pixelNoise(ctx,id+207,parseHex(bases[id] || '#777777'),size,Math.max(2,Math.floor(s)));
    if ([90,92,94].includes(id)) {ctx.strokeStyle='#49352a';ctx.lineWidth=s;for(let i=2;i<15;i+=4){ctx.beginPath();ctx.moveTo(i*s,0);ctx.lineTo(i*s,size);ctx.stroke();}}
    if (id===95) {ctx.fillStyle='#ffd4e6';for(let i=0;i<6;i++)ctx.fillRect(((i*5+1)%14)*s,((i*7+3)%14)*s,s*2,s*2);}
  } else if (id === 96) {
    ctx.fillStyle='#8eb64b';ctx.fillRect(0,0,size,size);ctx.fillStyle='#d4d986';for(let y=0;y<size;y+=s*4)ctx.fillRect(s*6,y,s*3,s*2);ctx.fillStyle='#54762f';ctx.fillRect(s*4,0,s,size);ctx.fillRect(s*11,0,s,size);
  } else if (id === 97 || id === 107 || id === 109) {
    ctx.fillStyle=id===109?'#ff4d14':'#2e6974';ctx.fillRect(0,0,size,size);pixelNoise(ctx,id+217,parseHex(id===109?'#ff4d14':'#2e6974'),size,Math.max(2,Math.floor(s)));
    ctx.fillStyle=id===109?'#ffce4f':'#9df8ff';for(let i=0;i<7;i++)ctx.fillRect(((i*5+2)%15)*s,((i*9+1)%15)*s,s*2,s*2);
  } else if (id >= 100 && id <= 105) {
    const bases: Record<number,string> = {100:'#ded0a5',101:'#795239',102:'#92614b',103:'#c7814b',104:'#d89aa8',105:'#c2b36b'};
    ctx.fillStyle=bases[id];ctx.fillRect(0,0,size,size);ctx.strokeStyle='#5f4630';ctx.lineWidth=Math.max(1,s);for(let y=s*4;y<size;y+=s*4){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(size,y);ctx.stroke();}
  } else if (id === 110 || id === 111) {
    ctx.fillStyle=id===110?'#9eab9a':'#826b56';ctx.fillRect(0,0,size,size);pixelNoise(ctx,id+231,parseHex(id===110?'#9eab9a':'#826b56'),size,Math.max(2,Math.floor(s)));
  } else if (id >= 144 && id <= 182) {
    const baseById: Record<number, string> = {
      144:'#777d75',145:'#666c64',146:'#70452f',147:'#ac7449',148:'#8a5e4a',149:'#a57557',
      150:'#79523b',151:'#70bda0',152:'#1a343c',153:'#315760',154:'#d5bd82',155:'#858b8a',
      156:'#a77756',157:'#9f364c',158:'#8b9d45',159:'#a778de',160:'#c5a879',161:'#82756a',162:'#356c43',166:'#60785a',167:'#757b7e',168:'#e7e0d4',169:'#b96f48',170:'#9ed8f3',177:'#7e6042',178:'#737d89',182:'#4d7138'
    };
    const baseHex = baseById[id] || '#777777';
    ctx.fillStyle = baseHex; ctx.fillRect(0, 0, size, size);
    pixelNoise(ctx, id + 701, parseHex(baseHex), size, Math.max(2, Math.floor(s * 0.9)));
    if (id === 166) {
      // Mossy bricks: offset masonry courses plus small irregular moss patches.
      ctx.strokeStyle = '#3f5740'; ctx.lineWidth = Math.max(1, s * 0.72);
      for (let row = 0; row < 4; row++) {
        const y = row * s * 4;
        ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(size,y); ctx.stroke();
        const offset = row % 2 ? s * 4 : 0;
        for (let x = offset; x < size; x += s * 8) { ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(x,y + s*4); ctx.stroke(); }
      }
      ctx.fillStyle = '#82a36c';
      for (let i=0;i<11;i++) { const x=((i*7+2)%15)*s, y=((i*11+1)%15)*s; ctx.fillRect(x,y,Math.max(1,s*(1+(i%2))),Math.max(1,s*(i%3===0?2:1))); }
      ctx.fillStyle = '#3d6846';
      for (let i=0;i<7;i++) ctx.fillRect(((i*9+4)%15)*s,((i*5+7)%15)*s,Math.max(1,s*2),Math.max(1,s));
    } else if (id === 177) {
      // Mossy oak planks: long wood grain with moss in seams, still crisp pixel art.
      ctx.fillStyle = '#55402a'; ctx.fillRect(0, 0, size, size);
      for (let row = 0; row < 4; row++) { const y = row * s * 4; ctx.fillStyle = row % 2 ? '#806044' : '#8b6947'; ctx.fillRect(0, y + s * 0.3, size, s * 3.2); ctx.fillStyle = '#4b3a29'; ctx.fillRect(0, y, size, Math.max(1, s * 0.45)); ctx.fillStyle = '#657d42'; for (let x = (row % 2) * s * 3; x < size; x += s * 8) ctx.fillRect(x, y + s * 2.6, s * 3, s * 1.1); }
      pixelNoise(ctx, id + 733, parseHex('#7e6042'), size, Math.max(1, Math.floor(s * 0.7)));
    } else if (id === 178) {
      // Slate tiles: staggered dark mortar and blue-grey stone slabs.
      ctx.fillStyle = '#414852'; ctx.fillRect(0, 0, size, size);
      for (let row = 0; row < 4; row++) { const y = row * s * 4; ctx.fillStyle = row % 2 ? '#69727d' : '#747d88'; ctx.fillRect(0, y + s * 0.35, size, s * 3.25); ctx.fillStyle = '#343b44'; ctx.fillRect(0, y, size, Math.max(1, s * 0.5)); const offset = row % 2 ? s * 4 : 0; for (let x = offset; x < size; x += s * 8) ctx.fillRect(x, y, Math.max(1, s * 0.55), s * 4); }
      pixelNoise(ctx, id + 737, parseHex('#737d89'), size, Math.max(1, Math.floor(s * 0.65)));
    } else if (id === 182) {
      ctx.fillStyle = '#34512d'; ctx.fillRect(0, 0, size, size);
      pixelNoise(ctx, id + 743, parseHex('#4d7138'), size, Math.max(1, Math.floor(s * 0.65)));
      ctx.fillStyle = '#67964a'; for (let i = 0; i < 28; i++) { const x = ((i * 7 + 2) % 16) * s, y = ((i * 11 + 3) % 16) * s; ctx.fillRect(x, y, s * (1 + (i % 2)), s * (1 + (i % 3 === 0))); }
      ctx.fillStyle = '#526fc0'; for (let i = 0; i < 7; i++) { const x = ((i * 5 + 3) % 14 + 1) * s, y = ((i * 7 + 5) % 14 + 1) * s; ctx.fillRect(x, y, s * 1.3, s * 1.3); }
    } else if (id === 167) {
      // Cracked stone bricks: clear mortar courses and a jagged fracture in one brick.
      ctx.strokeStyle = '#484f53'; ctx.lineWidth = Math.max(1, s * 0.72);
      for (let row = 0; row < 4; row++) {
        const y = row * s * 4;
        ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(size,y); ctx.stroke();
        const offset = row % 2 ? s * 4 : 0;
        for (let x = offset; x < size; x += s * 8) { ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(x,y + s*4); ctx.stroke(); }
      }
      ctx.strokeStyle = '#30373b'; ctx.lineWidth = Math.max(1, s * 0.9);
      ctx.beginPath(); ctx.moveTo(size*0.48,size*0.18); ctx.lineTo(size*0.40,size*0.34); ctx.lineTo(size*0.55,size*0.47); ctx.lineTo(size*0.43,size*0.64); ctx.lineTo(size*0.52,size*0.84); ctx.stroke();
      ctx.strokeStyle = '#adb2b3'; ctx.lineWidth = Math.max(1, s*0.45);
      ctx.beginPath(); ctx.moveTo(size*0.50,size*0.18); ctx.lineTo(size*0.43,size*0.34); ctx.lineTo(size*0.58,size*0.47); ctx.lineTo(size*0.46,size*0.64); ctx.lineTo(size*0.55,size*0.84); ctx.stroke();
    } else if (id === 168) {
      ctx.strokeStyle = '#c7bfb2'; ctx.lineWidth = Math.max(1, s * 0.7);
      for (let y = s * 4; y < size; y += s * 5) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size, y); ctx.stroke(); }
      ctx.fillStyle = '#faf6eb'; ctx.fillRect(s * 2, s * 2, s * 4, s * 2); ctx.fillRect(s * 10, s * 9, s * 3, s * 2);
    } else if (id === 169) {
      ctx.strokeStyle = '#7f4936'; ctx.lineWidth = Math.max(1, s * 0.7);
      for (let y = s * 4; y < size; y += s * 4) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size, y); ctx.stroke(); }
      ctx.fillStyle = '#e3a077'; ctx.fillRect(s * 2, s * 2, s * 3, s * 2); ctx.fillRect(s * 10, s * 10, s * 4, s * 2);
    } else if (id === 170) {
      ctx.strokeStyle = '#e5f9ff'; ctx.lineWidth = Math.max(1, s * 0.8);
      ctx.beginPath(); ctx.moveTo(s * 2, s * 4); ctx.lineTo(s * 7, s * 6); ctx.lineTo(s * 5, s * 12); ctx.stroke();
      ctx.fillStyle = '#d9f5ff'; ctx.fillRect(s * 9, s * 2, s * 4, s); ctx.fillRect(s * 8, s * 10, s * 5, s * 2);
    } else if (id === 145 || id === 155) {
      ctx.strokeStyle = id === 145 ? '#494e49' : '#5d6260'; ctx.lineWidth = Math.max(1, s * 0.8);
      for (let y = s * 4; y < size; y += s * 4) { ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(size,y); ctx.stroke(); }
      for (let x = s * 4; x < size; x += s * 4) { ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,size); ctx.stroke(); }
    } else if (id === 146 || id === 147) {
      ctx.strokeStyle = '#4c3023'; ctx.lineWidth = Math.max(1, s);
      for (let x = s * 2; x < size; x += s * 4) { ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x + s,size); ctx.stroke(); }
      if (id === 146) { ctx.strokeStyle = '#c18a59'; ctx.beginPath(); ctx.arc(size/2,size/2,size*0.28,0,Math.PI*2); ctx.stroke(); }
    } else if (id === 148 || id === 149) {
      ctx.strokeStyle = '#634332'; ctx.lineWidth = Math.max(1, s);
      for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(i*s*3,0); ctx.lineTo((i*3+2)*s,size); ctx.stroke(); }
      if (id === 149) { ctx.fillStyle = '#c49a75'; ctx.fillRect(size*0.42,0,size*0.16,size); }
    } else if (id === 151) {
      ctx.clearRect(0,0,size,size); ctx.fillStyle = '#46a987';
      for (let i=0;i<30;i++) ctx.fillRect(((i*13+3)%30)*s/2, ((i*7+5)%30)*s/2, s*1.4, s*0.8);
      ctx.fillStyle = '#b1f5ce'; for(let i=0;i<8;i++) ctx.fillRect(((i*7+1)%15)*s,((i*11+2)%15)*s,s*1.2,s*1.2);
    } else if (id === 152 || id === 153) {
      ctx.strokeStyle = '#397a83'; ctx.lineWidth = Math.max(1, s);
      for (let i=0;i<7;i++){ctx.beginPath();ctx.moveTo(((i*5+2)%15)*s,0);ctx.lineTo(((i*7+4)%15)*s,size);ctx.stroke();}
      ctx.fillStyle = '#5fe0c6'; if(id===153) ctx.fillRect(size*0.32,size*0.32,size*0.36,size*0.36);
    } else if (id === 154) {
      ctx.strokeStyle = '#b59b69'; ctx.lineWidth = Math.max(1,s);
      for(let i=0;i<8;i++){ctx.beginPath();ctx.moveTo(0,i*s*2);ctx.lineTo(size,(i*2+1)*s);ctx.stroke();}
    } else if (id === 156) {
      ctx.strokeStyle = '#6e4a34'; ctx.lineWidth = Math.max(1,s*1.2);
      for(let i=0;i<5;i++){ctx.beginPath();ctx.moveTo(i*size/4,0);ctx.lineTo(i*size/4,size);ctx.stroke();ctx.beginPath();ctx.moveTo(0,i*size/4);ctx.lineTo(size,i*size/4);ctx.stroke();}
    } else if (id === 157) {
      ctx.clearRect(0,0,size,size); ctx.fillStyle='#3b8a45'; ctx.fillRect(size*0.45,0,size*0.12,size*0.4);
      ctx.fillStyle='#a83250'; ctx.fillRect(size*0.28,size*0.32,size*0.42,size*0.56); ctx.fillStyle='#d75a70'; ctx.fillRect(size*0.34,size*0.38,size*0.13,size*0.13);
    } else if (id === 158) {
      ctx.clearRect(0,0,size,size); ctx.fillStyle='#778b3c'; for(let i=0;i<24;i++) ctx.fillRect(((i*7+3)%30)*s/2,((i*11+2)%30)*s/2,s,s*0.8);
    } else if (id === 159) {
      ctx.fillStyle='#bd94f5'; for(let i=0;i<7;i++) ctx.fillRect((4+(i%3)*7)*s,(2+i*2)*s,s*2,s*5); ctx.fillStyle='#f0ddff'; for(let i=0;i<5;i++) ctx.fillRect((5+i*5)*s,(4+(i%3)*4)*s,s,s*2);
    } else if (id === 162) {
      ctx.fillStyle='#1d6038'; for(let i=0;i<14;i++) ctx.fillRect(((i*5+1)%15)*s,((i*9+2)%15)*s,s*2,s*2);
      ctx.fillStyle='#539653'; for(let i=0;i<9;i++) ctx.fillRect(((i*7+2)%14)*s,((i*3+5)%14)*s,s,s*2);
    } else if (id === 166) {
      ctx.fillStyle='#60785a'; ctx.fillRect(0,0,size,size); pixelNoise(ctx,id+811,parseHex('#60785a'),size,Math.max(2,Math.floor(s)));
      ctx.strokeStyle='#343f32'; ctx.lineWidth=Math.max(1,s*0.8);
      for(let y=s*4;y<size;y+=s*4){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(size,y);ctx.stroke();}
      for(let row=0;row<4;row++){ctx.beginPath();ctx.moveTo((row%2)*s*4,row*s*4);ctx.lineTo((row%2)*s*4,row*s*4+s*4);ctx.stroke();}
      ctx.fillStyle='#8db47a'; for(let i=0;i<12;i++)ctx.fillRect(((i*7+2)%15)*s,((i*11+3)%15)*s,s*2,s);
    } else if (id === 167) {
      ctx.fillStyle='#757b7e';ctx.fillRect(0,0,size,size);pixelNoise(ctx,id+823,parseHex('#757b7e'),size,Math.max(2,Math.floor(s)));
      ctx.strokeStyle='#4e5559';ctx.lineWidth=Math.max(1,s*0.75);
      for(let y=s*4;y<size;y+=s*4){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(size,y);ctx.stroke();}
      for(let row=0;row<4;row++){const start=(row%2)*s*4;ctx.beginPath();ctx.moveTo(start,row*s*4);ctx.lineTo(start,row*s*4+s*4);ctx.stroke();}
      ctx.strokeStyle='#33393d';ctx.lineWidth=Math.max(1,s*0.9);ctx.beginPath();ctx.moveTo(size*0.65,size*0.04);ctx.lineTo(size*0.56,size*0.27);ctx.lineTo(size*0.70,size*0.43);ctx.lineTo(size*0.48,size*0.61);ctx.lineTo(size*0.55,size*0.96);ctx.stroke();
    }
  } else if (id === 112) {
    // Mushroom stem: pale ivory with subtle vertical beige fibers.
    ctx.fillStyle = '#e8dcc0'; ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#c8b995';
    for (let x = 4; x < size; x += 8) ctx.fillRect(x, 0, 2, size);
    ctx.fillStyle = '#f8efd9'; ctx.fillRect(6, 0, 4, size); ctx.fillRect(22, 0, 3, size);
  } else if (id === 113) {
    // Brown mushroom cap, mottled but isolated from the stem tile.
    ctx.fillStyle = '#85502e'; ctx.fillRect(0, 0, size, size);
    pixelNoise(ctx, id + 311, parseHex('#85502e'), size, Math.max(2, Math.floor(s)));
    ctx.fillStyle = '#b17a4d'; ctx.fillRect(4, 4, 10, 4); ctx.fillRect(19, 13, 8, 3);
    ctx.fillStyle = '#633b27'; ctx.fillRect(0, 25, size, 7);
  } else if (id === 114) {
    // Red mushroom cap texture; white spots are separate 3D patches/tile 115.
    ctx.fillStyle = '#c82f36'; ctx.fillRect(0, 0, size, size);
    pixelNoise(ctx, id + 313, parseHex('#c82f36'), size, Math.max(2, Math.floor(s)));
    ctx.fillStyle = '#ed5148'; ctx.fillRect(4, 3, 12, 4); ctx.fillRect(17, 7, 8, 4);
    ctx.fillStyle = '#92252b'; ctx.fillRect(0, 26, size, 6);
  } else if (id === 115) {
    ctx.fillStyle = '#fff3d7'; ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#e3d4b5'; ctx.fillRect(3, 3, 5, 3); ctx.fillRect(21, 16, 6, 4);
  } else if (id === 81 || id === 83 || id === 84 || id === 85) {
    ctx.clearRect(0,0,size,size); ctx.fillStyle = id === 81 ? '#4b9c4f' : id === 85 ? '#3d8c4b' : '#478a3b';
    for (let i = 0; i < 5; i++) { const xx = (3 + i * 3) * s; ctx.fillRect(xx, (id === 85 ? 4 : 8) * s, s, (id === 85 ? 12 : 7) * s); }
    if (id === 81) { ctx.fillStyle = '#7088f5'; [[5,4],[8,2],[10,5],[7,7]].forEach(([xx,yy])=>ctx.fillRect(xx*s,yy*s,3*s,3*s)); }
    if (id === 83 || id === 84) { ctx.fillStyle = id === 83 ? '#98613e' : '#d94141'; ctx.fillRect(3*s,4*s,10*s,4*s); ctx.fillRect(5*s,2*s,6*s,3*s); ctx.fillStyle = '#e7d9b7'; ctx.fillRect(7*s,8*s,2*s,5*s); }
  } else if (id === 9) {
    ctx.fillStyle = '#bd8e4b'; ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#805b31'; ctx.lineWidth = Math.max(1, s * 0.75);
    for (let y = s * 5; y < size; y += s * 5) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size, y); ctx.stroke(); }
    ctx.fillStyle = '#d2a15a'; ctx.fillRect(s * 2, s * 2, s * 4, s);
  } else if (id === 10) {
    ctx.fillStyle = '#8f5b32'; ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#c58c48'; ctx.fillRect(0, 0, size, s * 4); ctx.fillRect(0, size - s * 4, size, s * 4);
    ctx.strokeStyle = '#3f2d1c'; ctx.lineWidth = s;
    ctx.strokeRect(s * 3, s * 4, size - s * 6, size - s * 8);
    ctx.fillStyle = '#d7aa60'; ctx.fillRect(s * 6, s * 7, s * 4, s * 4);
  } else if (id === 18) {
    ctx.fillStyle = '#318947'; ctx.fillRect(s * 4, 0, s * 8, size);
    ctx.fillStyle = '#66b85a'; ctx.fillRect(s * 5, 0, s * 2, size);
    ctx.fillStyle = '#1e6835';
    for (let y = s * 2; y < size; y += s * 4) { ctx.fillRect(s * 3, y, s, s * 2); ctx.fillRect(s * 12, y + s, s, s * 2); }
  } else if (id === 21) {
    pixelNoise(ctx, id + 27, parseHex('#f1eee5'), size, Math.max(2, Math.floor(s)));
    ctx.fillStyle = '#ffffff'; ctx.fillRect(s * 2, s * 2, s * 4, s * 3);
  } else if (id === 40) {
    ctx.fillStyle = '#c8ad72'; ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#e0c68d'; ctx.fillRect(0, s * 2, size, s * 3); ctx.fillRect(0, s * 10, size, s * 3);
    ctx.fillStyle = '#a88c57'; ctx.fillRect(0, s * 5, size, s); ctx.fillRect(0, s * 13, size, s);
  } else if (id === 41 || id === 46) {
    const stone = id === 46 ? '#65785c' : '#777c80';
    ctx.fillStyle = stone; ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = id === 46 ? '#354d31' : '#50565b'; ctx.lineWidth = Math.max(1, s);
    for (let i = 0; i < 7; i++) {
      const x = ((i * 7 + 2) % 16) * s, y = ((i * 11 + 3) % 16) * s;
      ctx.strokeRect(x, y, s * (2 + i % 3), s * (1 + i % 2));
    }
    if (id === 46) {
      ctx.fillStyle = '#4c9a44';
      for (let i = 0; i < 12; i++) ctx.fillRect(((i * 5 + 1) % 16) * s, ((i * 9 + 2) % 16) * s, s * (1 + i % 2), s);
    }
  } else if (id === 42) {
    ctx.fillStyle = '#a34e3e'; ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#67352e'; ctx.lineWidth = Math.max(1, s * 0.8);
    for (let y = s * 4; y < size; y += s * 4) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size, y); ctx.stroke(); }
    for (let y = 0; y < size; y += s * 8) for (let x = ((y / s) % 8 ? 0 : s * 4); x < size; x += s * 8) {
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + s * 4); ctx.stroke();
    }
  } else if (id === 43 || id === 44) {
    const rock = '#777c80'; ctx.fillStyle = rock; ctx.fillRect(0, 0, size, size);
    pixelNoise(ctx, id + 41, parseHex(rock), size, Math.max(2, Math.floor(s)));
    ctx.fillStyle = id === 43 ? '#c5a68c' : '#edc34c';
    for (let i = 0; i < 8; i++) ctx.fillRect(((i * 7 + 3) % 15) * s, ((i * 11 + 4) % 15) * s, s * (1 + i % 2), s * (1 + (i + 1) % 2));
  } else if (id === 45) {
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#8d5c31'; ctx.fillRect(s * 7, s * 7, s * 2, s * 8); ctx.fillRect(s * 6, s * 6, s * 4, s * 2);
    ctx.fillStyle = '#ffb82e'; ctx.fillRect(s * 5, s * 2, s * 6, s * 5);
    ctx.fillStyle = '#fff0a1'; ctx.fillRect(s * 7, s, s * 3, s * 4); ctx.fillStyle = '#ee6d28'; ctx.fillRect(s * 6, s * 5, s * 4, s * 2);
  } else if (id === 47) {
    ctx.fillStyle = '#626970'; ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#34393e'; ctx.lineWidth = Math.max(1, s); ctx.strokeRect(s, s, size - s * 2, size - s * 2);
    ctx.fillStyle = '#30343a'; ctx.fillRect(s * 4, s * 4, s * 8, s * 7);
    ctx.fillStyle = '#aeb6bc'; ctx.fillRect(s * 5, s * 12, s * 2, s * 2); ctx.fillRect(s * 9, s * 12, s * 2, s * 2);
  } else if (id === 50) {
    ctx.fillStyle = '#a77b72'; ctx.fillRect(0, 0, size, size); pixelNoise(ctx, id + 57, parseHex('#a77b72'), size, Math.max(2, Math.floor(s)));
    ctx.fillStyle = '#d0a39a'; for (let i = 0; i < 8; i++) ctx.fillRect(((i * 7 + 1) % 15) * s, ((i * 11 + 2) % 15) * s, s * 2, s);
  } else if (id === 51) {
    ctx.fillStyle = '#28243d'; ctx.fillRect(0, 0, size, size); pixelNoise(ctx, id + 61, parseHex('#28243d'), size, Math.max(2, Math.floor(s)));
    ctx.fillStyle = '#4d3d71'; for (let i = 0; i < 7; i++) ctx.fillRect(((i * 5 + 2) % 14) * s, ((i * 9 + 1) % 14) * s, s * 2, s * 2);
    ctx.fillStyle = '#74609a'; ctx.fillRect(s * 4, s * 3, s, s * 4); ctx.fillRect(s * 11, s * 10, s, s * 3);
  } else if (id === 52 || id === 53 || id === 63) {
    const rock = '#777c80'; ctx.fillStyle = rock; ctx.fillRect(0, 0, size, size); pixelNoise(ctx, id + 67, parseHex(rock), size, Math.max(2, Math.floor(s)));
    ctx.fillStyle = id === 52 ? '#55e6df' : id === 63 ? '#bd79ee' : '#c87949';
    for (let i = 0; i < 9; i++) { const x = ((i * 7 + 3) % 15) * s, y = ((i * 11 + 4) % 15) * s; ctx.fillRect(x, y, s * (1 + i % 2), s * (1 + (i + 1) % 2)); }
  } else if (id === 56) {
    ctx.fillStyle='#aa7772'; ctx.fillRect(0,0,size,size); pixelNoise(ctx,id+31,parseHex('#aa7772'),size,Math.max(2,Math.floor(s))); ctx.fillStyle='#d8aaa0'; for(let i=0;i<6;i++) ctx.fillRect(((i*5+1)%15)*s,((i*7+3)%15)*s,s*2,s);
  } else if (id === 57) {
    ctx.fillStyle='#594735'; ctx.fillRect(0,0,size,size); pixelNoise(ctx,id+33,parseHex('#594735'),size,Math.max(2,Math.floor(s))); ctx.fillStyle='#796047'; for(let i=0;i<7;i++) ctx.fillRect(((i*7+2)%15)*s,((i*9+1)%15)*s,s*2,s);
  } else if (id === 58) {
    ctx.fillStyle='#b6e5f5'; ctx.fillRect(0,0,size,size); ctx.fillStyle='#e9fbff'; ctx.fillRect(s*2,s*2,s*5,s); ctx.fillRect(s*8,s*7,s*6,s); ctx.fillStyle='#85c8e2'; ctx.fillRect(s*3,s*11,s*8,s);
  } else if (id === 59) {
    ctx.fillStyle='#34343a'; ctx.fillRect(0,0,size,size); pixelNoise(ctx,id+35,parseHex('#34343a'),size,Math.max(2,Math.floor(s))); ctx.fillStyle='#4e4d54'; for(let i=0;i<6;i++) ctx.fillRect(((i*7+1)%14)*s,((i*5+3)%14)*s,s*2,s*2);
  } else if (id === 60) {
    ctx.fillStyle='#537c3d'; ctx.fillRect(0,0,size,size); pixelNoise(ctx,id+37,parseHex('#537c3d'),size,Math.max(2,Math.floor(s))); ctx.fillStyle='#2e6433'; for(let i=0;i<9;i++) ctx.fillRect(((i*7+1)%15)*s,((i*9+2)%15)*s,s*2,s*2);
  } else if (id === 61) {
    ctx.fillStyle='#c56e4d'; ctx.fillRect(0,0,size,size); pixelNoise(ctx,id+39,parseHex('#c56e4d'),size,Math.max(2,Math.floor(s))); ctx.fillStyle='#e18a62'; for(let i=0;i<8;i++) ctx.fillRect(((i*7+2)%15)*s,((i*11+1)%15)*s,s,s);
  } else if (id === 62) {
    ctx.fillStyle='#8b714b'; ctx.fillRect(0,0,size,size); pixelNoise(ctx,id+41,parseHex('#8b714b'),size,Math.max(2,Math.floor(s))); ctx.strokeStyle='#6b5538'; ctx.lineWidth=Math.max(1,s); ctx.strokeRect(s*2,s*2,size-s*4,size-s*4);
  } else if (id === 68 || id === 70) {
    const wood=id===68?'#d7c79a':'#62432b'; ctx.fillStyle=wood; ctx.fillRect(0,0,size,size); for(let x=0;x<size;x+=s*3){ctx.fillStyle=id===68?'#eee1b5':'#4a3222';ctx.fillRect(x,0,s,size);} ctx.fillStyle=id===68?'#a89465':'#38271c';ctx.fillRect(s*7,0,s,size);
  } else if (id === 69 || id === 71 || id === 183 || id === 127) {
    const leaf=id===69?'#64a95b':id===127?'#274c34':'#255c39'; ctx.fillStyle=leaf; ctx.fillRect(0,0,size,size); pixelNoise(ctx,id+47,parseHex(leaf),size,Math.max(2,Math.floor(s))); ctx.fillStyle=id===69?'#83c56a':id===127?'#182f24':'#17472e'; for(let i=0;i<10;i++) ctx.fillRect(((i*5+2)%15)*s,((i*11+1)%15)*s,s*2,s*2);
  } else if (id === 117) {
    ctx.fillStyle='#dedbd0'; ctx.fillRect(0,0,size,size); pixelNoise(ctx,id+741,parseHex('#dedbd0'),size,Math.max(2,Math.floor(s)));
    ctx.fillStyle='#f5f2e8'; for(let i=0;i<10;i++) ctx.fillRect(((i*7+2)%14)*s,((i*9+1)%14)*s,s*2,s*2);
    ctx.fillStyle='#b6b8b3'; for(let i=0;i<6;i++) ctx.fillRect(((i*5+1)%15)*s,((i*11+4)%15)*s,s,s*2);
  } else if (id === 118 || id === 119 || id === 120 || id === 135) {
    const base=id===118?'#45494f':id===119?'#3b3f45':id===120?'#596e51':'#c9d0d5';
    ctx.fillStyle=base;ctx.fillRect(0,0,size,size);pixelNoise(ctx,id+743,parseHex(base),size,Math.max(2,Math.floor(s)));
    ctx.strokeStyle=id===135?'#a3b0b9':'#292e33';ctx.lineWidth=Math.max(1,s*0.8);
    for(let y=4*s;y<size;y+=4*s){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(size,y);ctx.stroke();}
    for(let row=0;row<4;row++){const start=(row%2)*4*s;ctx.beginPath();ctx.moveTo(start,row*4*s);ctx.lineTo(start,row*4*s+4*s);ctx.stroke();}
    if(id===120){ctx.fillStyle='#7e9b65';for(let i=0;i<16;i++)ctx.fillRect(((i*7+2)%15)*s,((i*11+1)%15)*s,s*1.3,s);}
    if(id===135){ctx.strokeStyle='#e5e9eb';for(let y=2*s;y<size;y+=5*s){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(size,y);ctx.stroke();}}
  } else if (id === 121 || id === 122) {
    const base=id===121?'#ddc68a':'#bb725a';ctx.fillStyle=base;ctx.fillRect(0,0,size,size);pixelNoise(ctx,id+745,parseHex(base),size,Math.max(2,Math.floor(s)));
    ctx.strokeStyle=id===121?'#b8a36f':'#965742';ctx.lineWidth=Math.max(1,s*0.7);for(let y=4*s;y<size;y+=6*s){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(size,y);ctx.stroke();}
    ctx.fillStyle=id===121?'#f0dda5':'#d38a70';ctx.fillRect(2*s,2*s,4*s,s);ctx.fillRect(10*s,9*s,4*s,s);
  } else if (id === 123 || id === 124) {
    const base=id===123?'#559d91':'#b5e4cf';ctx.fillStyle=base;ctx.fillRect(0,0,size,size);pixelNoise(ctx,id+747,parseHex(base),size,Math.max(2,Math.floor(s)));
    ctx.strokeStyle=id===123?'#38796e':'#7dbda8';ctx.lineWidth=Math.max(1,s*0.8);
    for(let y=1*s;y<size;y+=5*s){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(size,y+s);ctx.stroke();}
    for(let x=2*s;x<size;x+=6*s){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x+s,size);ctx.stroke();}
    if(id===124){ctx.fillStyle='#e4fff0';for(let i=0;i<8;i++)ctx.fillRect(((i*5+2)%14)*s,((i*7+3)%14)*s,s*2,s*2);}
  } else if (id === 125) {
    ctx.fillStyle='#acd9ed';ctx.fillRect(0,0,size,size);ctx.fillStyle='#e8fbff';ctx.fillRect(s*2,s*3,s*6,s);ctx.fillRect(s*8,s*8,s*6,s);ctx.fillStyle='#7ebbd5';ctx.lineWidth=Math.max(1,s*0.65);ctx.strokeStyle='#7ebbd5';ctx.beginPath();ctx.moveTo(s*3,s*13);ctx.lineTo(s*6,s*9);ctx.lineTo(s*9,s*12);ctx.lineTo(s*12,s*5);ctx.stroke();
  } else if (id === 126 || id === 128) {
    const base=id===126?'#493022':'#69462e';ctx.fillStyle=base;ctx.fillRect(0,0,size,size);pixelNoise(ctx,id+749,parseHex(base),size,Math.max(2,Math.floor(s)));
    ctx.strokeStyle=id===126?'#2d201b':'#4c3324';ctx.lineWidth=Math.max(1,s*0.85);for(let x=3*s;x<size;x+=4*s){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x+s,size);ctx.stroke();}
    ctx.strokeStyle=id===126?'#79553b':'#8d6446';for(let x=1*s;x<size;x+=6*s){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x+s*0.4,size);ctx.stroke();}
  } else if (id === 129 || id === 131 || id === 137) {
    const base=id===129?'#9c9d9a':id===131?'#747b7c':'#9a718b';ctx.fillStyle=base;ctx.fillRect(0,0,size,size);pixelNoise(ctx,id+751,parseHex(base),size,Math.max(2,Math.floor(s)));
    const ore=id===129?'#eff3ef':id===131?'#d0d8d6':'#f0a9d5';ctx.fillStyle=ore;for(let i=0;i<10;i++){const x=((i*7+3)%14)*s,y=((i*11+5)%14)*s;ctx.fillRect(x,y,s*(i%2+1),s*(i%3+1));}
    ctx.fillStyle=id===137?'#ffd5ed':'#f9ffff';for(let i=0;i<4;i++)ctx.fillRect(((i*5+2)%13)*s,((i*7+1)%13)*s,s,s*2);
  } else if (id === 134) {
    ctx.fillStyle='#aab8b8';ctx.fillRect(0,0,size,size);ctx.strokeStyle='#647779';ctx.lineWidth=Math.max(1,s*0.8);ctx.strokeRect(2*s,2*s,size-4*s,size-4*s);ctx.fillStyle='#e6eeee';ctx.fillRect(4*s,3*s,8*s,2*s);ctx.fillRect(3*s,9*s,3*s,5*s);ctx.fillStyle='#8f9d9d';ctx.fillRect(10*s,10*s,4*s,4*s);
  } else if (id === 136) {
    ctx.fillStyle='#49494f';ctx.fillRect(0,0,size,size);pixelNoise(ctx,id+753,parseHex('#49494f'),size,Math.max(2,Math.floor(s)));ctx.fillStyle='#606168';for(let y=2*s;y<size;y+=5*s)ctx.fillRect(0,y,size,s);ctx.fillStyle='#373940';ctx.fillRect(2*s,3*s,4*s,s);ctx.fillRect(10*s,10*s,4*s,s);
  } else if (id === 139) {
    ctx.fillStyle='#ce9d43';ctx.fillRect(0,0,size,size);ctx.fillStyle='#855c2d';ctx.strokeStyle='#855c2d';ctx.lineWidth=Math.max(1,s*0.9);for(let row=0;row<4;row++)for(let col=0;col<4;col++){const x=col*4*s+(row%2)*2*s;ctx.strokeRect(x+s,row*4*s+s,3*s,3*s);}ctx.fillStyle='#f3cf74';ctx.fillRect(3*s,2*s,3*s,s);ctx.fillRect(10*s,9*s,4*s,s);
  }
  if (id === 184 || id === 194) {
    const ice = id === 184;
    ctx.fillStyle = ice ? '#a7d9f3' : '#d4e4ee'; ctx.fillRect(0, 0, size, size);
    pixelNoise(ctx, id + 901, parseHex(ice ? '#a7d9f3' : '#d4e4ee'), size, Math.max(2, Math.floor(s)));
    ctx.strokeStyle = ice ? '#6db5d8' : '#a5bfce'; ctx.lineWidth = Math.max(1, s * 0.8);
    for (let y = 0; y < size; y += s * 4) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size, y); ctx.stroke(); }
    for (let row = 0; row < 4; row++) { const x = (row % 2) * s * 4; ctx.beginPath(); ctx.moveTo(x, row * s * 4); ctx.lineTo(x, row * s * 4 + s * 4); ctx.stroke(); }
    ctx.fillStyle = '#ffffff'; ctx.fillRect(s * 2, s * 2, s * 3, s); ctx.fillRect(s * 10, s * 9, s * 4, s);
  } else if (id === 185) {
    ctx.fillStyle = '#e4f0f7'; ctx.fillRect(0, 0, size, size); pixelNoise(ctx, id + 903, parseHex('#e4f0f7'), size, Math.max(2, Math.floor(s)));
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, s * 3, size, s); ctx.fillRect(s * 2, s * 8, size - s * 4, s * 2);
    ctx.fillStyle = '#bfd7e6'; ctx.fillRect(s, s * 13, size - s * 2, s);
  } else if (id === 186) {
    ctx.fillStyle = '#664b32'; ctx.fillRect(s * 3, s * 2, s * 10, s * 12);
    ctx.fillStyle = '#b67a43'; ctx.fillRect(s * 4, s * 3, s * 8, s * 10);
    ctx.fillStyle = '#f6be5b'; ctx.fillRect(s * 5, s * 5, s * 6, s * 6);
    ctx.fillStyle = '#fff1b8'; ctx.fillRect(s * 7, s * 6, s * 2, s * 4);
    ctx.strokeStyle = '#d5a25a'; ctx.lineWidth = Math.max(1, s); ctx.strokeRect(s * 3, s * 2, s * 10, s * 12);
  } else if (id === 187) {
    ctx.fillStyle = '#8b674c'; ctx.fillRect(0, 0, size, size); pixelNoise(ctx, id + 905, parseHex('#8b674c'), size, Math.max(2, Math.floor(s)));
    ctx.fillStyle = '#dce8ee'; for (let i = 0; i < 12; i++) ctx.fillRect(((i * 7 + 2) % 15) * s, ((i * 11 + 1) % 15) * s, s * (1 + i % 2), s);
    ctx.fillStyle = '#b1c7d1'; ctx.fillRect(0, size * .12, size, size * .08);
  }
  paintFineMaterialDetails(ctx, id, size);
}

function paintItemIconBase(ctx: CanvasRenderingContext2D, id: number, size: number): void {
  const info = itemInfo(id);
  // Block items keep their complete voxel tile. Hand-held/collected items have a transparent background.
  const blockItems = new Set([1,2,3,4,5,6,7,8,9,10,11,17,18,19,20,21,29,30,32,40,41,42,43,44,45,46,47,50,51,52,53,56,57,58,59,60,61,62,63,68,69,70,71,75,76,77,78,81,83,84,85,90,91,92,93,94,95,96,97,100,101,102,103,104,105,110,111,117,118,119,120,121,122,123,124,125,126,127,128,129,131,134,135,136,137,139,144,145,146,147,148,149,150,151,152,153,154,155,156,159,162,163,164,165,166,167,168,169,170,177,178,182,183,184,185,186,187,194]);
  if (id === 83 || id === 84) {
    ctx.clearRect(0, 0, size, size);
    const unit = size / 16;
    // Transparent background, wide cap, short stem, with clearly separated pixels.
    ctx.fillStyle = '#e8dcc0'; ctx.fillRect(7 * unit, 8 * unit, 3 * unit, 6 * unit); ctx.fillRect(6 * unit, 11 * unit, 5 * unit, 2 * unit);
    if (id === 83) {
      ctx.fillStyle = '#704329'; ctx.fillRect(3 * unit, 6 * unit, 10 * unit, 3 * unit); ctx.fillRect(5 * unit, 4 * unit, 6 * unit, 3 * unit); ctx.fillRect(4 * unit, 5 * unit, 8 * unit, 3 * unit);
      ctx.fillStyle = '#b17a4d'; ctx.fillRect(5 * unit, 5 * unit, 5 * unit, unit); ctx.fillRect(8 * unit, 7 * unit, 3 * unit, unit);
    } else {
      ctx.fillStyle = '#bd2b34'; ctx.fillRect(3 * unit, 6 * unit, 10 * unit, 3 * unit); ctx.fillRect(5 * unit, 4 * unit, 6 * unit, 3 * unit); ctx.fillRect(4 * unit, 5 * unit, 8 * unit, 3 * unit);
      ctx.fillStyle = '#fff3d7'; ctx.fillRect(5 * unit, 5 * unit, 2 * unit, unit); ctx.fillRect(9 * unit, 6 * unit, 2 * unit, unit); ctx.fillRect(7 * unit, 7 * unit, unit, unit);
    }
    return;
  }
  if (blockItems.has(id)) {
    const s = size / 16;
    paintBlockTexture(ctx, id, size);
    if (id === 19 || id === 20) {
      ctx.clearRect(0, 0, size, size);
      ctx.fillStyle = '#32863a'; ctx.fillRect(s * 7, s * 7, s * 2, s * 8);
      ctx.fillStyle = id === 19 ? '#f3ce38' : '#d83d48';
      ctx.fillRect(s * 4, s * 2, s * 3, s * 3); ctx.fillRect(s * 7, s, s * 3, s * 3); ctx.fillRect(s * 9, s * 3, s * 3, s * 3); ctx.fillRect(s * 6, s * 4, s * 4, s * 3);
      ctx.fillStyle = '#8d5f2d'; ctx.fillRect(s * 7, s * 3, s * 2, s * 2);
    }
    if (id === 29 || id === 30) {
      ctx.clearRect(0, 0, size, size);
      ctx.fillStyle = '#4b9d36';
      const height = id === 29 ? 8 : 15;
      for (let i = 0; i < 6; i++) { const x = (2 + i * 2) * s; ctx.fillRect(x, size - height * s, s, height * s); }
    }
    return;
  }
  ctx.clearRect(0, 0, size, size);
  const s = size / 32;
  if (id === 14 || id === 15 || id === 171 || id === 188 || id === 195) {
    ctx.fillStyle = '#754b29';
    for (let i = 0; i < 19; i++) ctx.fillRect((8 + i * 0.72) * s, (23 - i * 0.72) * s, 3 * s, 3 * s);
    ctx.fillStyle = id === 14 ? '#bd8c4e' : id === 188 ? '#c27b50' : id === 195 ? '#b7c6cd' : id === 171 ? '#d9e0e2' : '#aab0b4';
    ctx.fillRect(5 * s, 3 * s, 19 * s, 4 * s); ctx.fillRect(18 * s, 7 * s, 4 * s, 7 * s); ctx.fillRect(9 * s, 7 * s, 4 * s, 5 * s);
    ctx.fillStyle = '#3f4448'; ctx.fillRect(6 * s, 7 * s, 3 * s, 4 * s);
    return;
  }
  if (id === 13) {
    ctx.fillStyle = '#916036'; ctx.fillRect(8 * s, 22 * s, 17 * s, 3 * s); ctx.fillRect(12 * s, 18 * s, 15 * s, 3 * s); ctx.fillRect(16 * s, 14 * s, 10 * s, 3 * s); return;
  }
  if (id === 16) {
    ctx.fillStyle = '#bd292a'; ctx.fillRect(8*s,8*s,16*s,17*s); ctx.fillRect(5*s,12*s,4*s,10*s); ctx.fillRect(12*s,5*s,9*s,4*s); ctx.fillStyle = '#ef4b40'; ctx.fillRect(9*s,9*s,5*s,7*s); ctx.fillRect(13*s,6*s,7*s,3*s); ctx.fillStyle = '#438d39'; ctx.fillRect(17*s,3*s,8*s,3*s); ctx.fillRect(20*s,1*s,3*s,3*s); return;
  }
  if (id === 172) { ctx.clearRect(0, 0, size, size); ctx.fillStyle = '#a18b63'; ctx.fillRect(9*s, 5*s, 7*s, 4*s); ctx.fillRect(13*s, 8*s, 7*s, 4*s); ctx.fillRect(17*s, 11*s, 5*s, 4*s); ctx.fillStyle = '#e1d1ad'; ctx.fillRect(7*s, 4*s, 4*s, 7*s); return; }
  if (id === 173) { ctx.clearRect(0, 0, size, size); ctx.fillStyle = '#4f9a41'; ctx.fillRect(7*s, 11*s, 18*s, 13*s); ctx.fillRect(5*s, 14*s, 22*s, 8*s); ctx.fillStyle = '#8dda62'; ctx.fillRect(10*s, 8*s, 12*s, 6*s); ctx.fillStyle = '#d6ff9f'; ctx.fillRect(11*s, 10*s, 4*s, 4*s); ctx.fillRect(19*s, 10*s, 4*s, 4*s); ctx.fillStyle = '#284b24'; ctx.fillRect(12*s, 11*s, 2*s, 3*s); ctx.fillRect(20*s, 11*s, 2*s, 3*s); return; }
  if (id === 174) { ctx.clearRect(0, 0, size, size); ctx.fillStyle = '#415b31'; ctx.fillRect(7*s, 8*s, 18*s, 16*s); ctx.fillStyle = '#78964c'; ctx.fillRect(9*s, 6*s, 14*s, 17*s); ctx.fillRect(5*s, 11*s, 4*s, 9*s); ctx.fillRect(23*s, 11*s, 4*s, 9*s); ctx.fillStyle = '#b7c57a'; ctx.fillRect(12*s, 9*s, 8*s, 3*s); ctx.fillRect(10*s, 14*s, 12*s, 3*s); return; }
  if (id === 175) { ctx.clearRect(0, 0, size, size); ctx.fillStyle = '#c8b88f'; ctx.fillRect(11*s, 3*s, 7*s, 6*s); ctx.fillRect(8*s, 8*s, 13*s, 5*s); ctx.fillRect(6*s, 13*s, 17*s, 5*s); ctx.fillRect(9*s, 18*s, 12*s, 5*s); ctx.fillRect(12*s, 23*s, 6*s, 5*s); ctx.fillStyle = '#fff5dd'; ctx.fillRect(13*s, 5*s, 3*s, 20*s); ctx.fillRect(7*s, 14*s, 14*s, 2*s); return; }
  if (id === 176) { ctx.clearRect(0, 0, size, size); ctx.fillStyle = '#5a7839'; [[8,8],[15,6],[21,11],[10,17],[18,20],[24,23],[6,24]].forEach(([x,y])=>ctx.fillRect(x*s,y*s,4*s,5*s)); ctx.fillStyle = '#bfd47a'; [[9,9],[16,7],[22,12],[11,18],[19,21]].forEach(([x,y])=>ctx.fillRect(x*s,y*s,2*s,2*s)); ctx.fillStyle = '#9b7144'; ctx.fillRect(7*s,27*s,17*s,2*s); return; }
  if (id === 179) { ctx.clearRect(0,0,size,size); ctx.fillStyle='#62432d'; ctx.fillRect(6*s,7*s,20*s,18*s); ctx.fillStyle='#8b5a36'; ctx.fillRect(8*s,5*s,16*s,18*s); ctx.fillStyle='#b37a4c'; ctx.fillRect(10*s,8*s,7*s,5*s); ctx.fillRect(17*s,17*s,5*s,4*s); return; }
  if (id === 180) { ctx.clearRect(0,0,size,size); ctx.fillStyle='#bba987'; ctx.fillRect(13*s,3*s,6*s,6*s); ctx.fillRect(9*s,8*s,14*s,5*s); ctx.fillRect(6*s,13*s,20*s,5*s); ctx.fillRect(9*s,18*s,14*s,5*s); ctx.fillRect(12*s,23*s,8*s,4*s); ctx.fillStyle='#f1e6c9'; ctx.fillRect(14*s,5*s,3*s,19*s); return; }
  if (id === 181) { ctx.clearRect(0,0,size,size); ctx.fillStyle='#3e4e9a'; [[7,8],[15,5],[20,12],[9,17],[17,21],[24,18]].forEach(([x,y])=>{ctx.fillRect(x*s,y*s,6*s,6*s);}); ctx.fillStyle='#879be9'; ctx.fillRect(8*s,9*s,2*s,2*s); ctx.fillRect(16*s,6*s,2*s,2*s); ctx.fillRect(21*s,13*s,2*s,2*s); ctx.fillStyle='#456d38'; ctx.fillRect(13*s,3*s,8*s,3*s); return; }
  if (id === 189) { ctx.clearRect(0,0,size,size); ctx.fillStyle='#815a36'; ctx.fillRect(14*s,15*s,4*s,14*s); ctx.fillStyle='#bd7850'; ctx.fillRect(6*s,5*s,16*s,10*s); ctx.fillRect(3*s,8*s,7*s,7*s); ctx.fillStyle='#f0ba8c'; ctx.fillRect(8*s,6*s,7*s,3*s); return; }
  if (id === 190) { ctx.clearRect(0,0,size,size); ctx.strokeStyle='#9a6939'; ctx.lineWidth=2.6*s; ctx.beginPath(); ctx.moveTo(5*s,28*s); ctx.lineTo(24*s,5*s); ctx.stroke(); ctx.strokeStyle='#d4c5a0'; ctx.lineWidth=s; ctx.beginPath(); ctx.moveTo(24*s,5*s); ctx.lineTo(26*s,21*s); ctx.stroke(); ctx.strokeStyle='#c8d9e0'; ctx.beginPath(); ctx.moveTo(26*s,21*s); ctx.lineTo(23*s,25*s); ctx.stroke(); return; }
  if (id === 191) { ctx.clearRect(0,0,size,size); ctx.fillStyle='#704c62'; ctx.fillRect(9*s,7*s,14*s,20*s); ctx.fillStyle='#b34283'; ctx.fillRect(11*s,10*s,10*s,15*s); ctx.fillStyle='#e68ac1'; ctx.fillRect(12*s,11*s,3*s,7*s); ctx.fillStyle='#9c7950'; ctx.fillRect(10*s,4*s,12*s,3*s); return; }
  if (id === 192) { ctx.clearRect(0,0,size,size); ctx.fillStyle='#202b36'; ctx.fillRect(14*s,4*s,5*s,6*s); ctx.fillRect(9*s,9*s,14*s,5*s); ctx.fillRect(7*s,14*s,18*s,5*s); ctx.fillRect(10*s,19*s,12*s,5*s); ctx.fillRect(13*s,24*s,6*s,4*s); ctx.fillStyle='#ffffff'; ctx.fillRect(15*s,6*s,2*s,16*s); return; }
  if (id === 193) { ctx.clearRect(0,0,size,size); ctx.fillStyle='#d9eaf4'; ctx.fillRect(8*s,8*s,16*s,16*s); ctx.fillStyle='#ffffff'; ctx.fillRect(11*s,6*s,10*s,4*s); ctx.fillRect(6*s,12*s,4*s,9*s); ctx.fillRect(12*s,12*s,6*s,5*s); return; }
  if (id === 130 || id === 132 || id === 133 || id === 138 || id === 140 || id === 141 || id === 142 || id === 143) {
    ctx.clearRect(0,0,size,size);
    if (id === 130) { ctx.fillStyle='#c5d8dc'; [[10,3,8,8],[6,10,7,9],[15,13,8,10],[11,20,7,7]].forEach(([x,y,w,h])=>ctx.fillRect(x*s,y*s,w*s,h*s)); ctx.fillStyle='#ffffff';ctx.fillRect(12*s,5*s,3*s,5*s); }
    else if (id === 132 || id === 133) { const c=id===132?'#a0acab':'#d0d8d6';ctx.fillStyle='#6b7777';ctx.fillRect(6*s,10*s,20*s,13*s);ctx.fillStyle=c;ctx.fillRect(8*s,7*s,17*s,14*s);ctx.fillStyle='#f0f5f3';ctx.fillRect(10*s,8*s,7*s,4*s); }
    else if (id === 138) { ctx.fillStyle='#c75d9e';ctx.fillRect(12*s,3*s,7*s,5*s);ctx.fillRect(8*s,8*s,15*s,6*s);ctx.fillRect(6*s,14*s,19*s,6*s);ctx.fillRect(10*s,20*s,12*s,5*s);ctx.fillStyle='#ffd8ee';ctx.fillRect(13*s,7*s,4*s,11*s); }
    else if (id === 140) { ctx.fillStyle='#f0ba4b';ctx.strokeStyle='#a7762b';ctx.lineWidth=Math.max(1,s*0.8);for(let row=0;row<4;row++)for(let col=0;col<4;col++){const x=(3+col*3.4+(row%2)*1.4)*s,y=(3+row*3)*s;ctx.strokeRect(x,y,3*s,3*s);}ctx.fillStyle='#ffe28a';ctx.fillRect(6*s,6*s,5*s,2*s); }
    else if (id === 141) { ctx.fillStyle='#79572c';ctx.fillRect(9*s,5*s,14*s,22*s);ctx.fillRect(12*s,2*s,8*s,4*s);ctx.fillStyle='#e7b13f';ctx.fillRect(11*s,9*s,10*s,14*s);ctx.fillStyle='#fff0a1';ctx.fillRect(12*s,10*s,3*s,7*s); }
    else if (id === 142) { ctx.fillStyle='#d5ccb8';ctx.fillRect(9*s,4*s,11*s,20*s);ctx.fillRect(6*s,10*s,15*s,13*s);ctx.fillStyle='#fff7e6';ctx.fillRect(11*s,6*s,4*s,11*s);ctx.fillStyle='#9c9280';ctx.fillRect(7*s,21*s,4*s,4*s); }
    else { ctx.fillStyle='#8d6949';ctx.fillRect(5*s,12*s,22*s,11*s);ctx.fillRect(8*s,8*s,16*s,5*s);ctx.fillStyle='#d7b17e';ctx.fillRect(8*s,13*s,14*s,4*s);ctx.fillStyle='#a77d53';ctx.fillRect(12*s,18*s,9*s,2*s); }
    return;
  }
  if (id === 64) { ctx.fillStyle='#b67f79'; [[8,12],[14,8],[18,17],[10,21],[21,12]].forEach(([x,y])=>ctx.fillRect(x*s,y*s,5*s,4*s)); return; }
  if (id === 65) { ctx.fillStyle='#8e55c9'; ctx.fillRect(13*s,3*s,7*s,6*s); ctx.fillRect(9*s,9*s,13*s,8*s); ctx.fillRect(12*s,17*s,6*s,8*s); ctx.fillStyle='#e2b8ff'; ctx.fillRect(13*s,7*s,4*s,7*s); return; }
  if (id === 79) { ctx.fillStyle='#c97818'; ctx.fillRect(8*s,9*s,17*s,14*s); ctx.fillStyle='#ffc45b'; ctx.fillRect(10*s,7*s,12*s,14*s); ctx.fillStyle='#fff0a3'; ctx.fillRect(12*s,9*s,5*s,7*s); return; }
  if (id === 80) { ctx.fillStyle='#d64f94'; for(let i=0;i<7;i++) ctx.fillRect((5+(i*7)%20)*s,(5+(i*11)%21)*s,4*s,4*s); ctx.fillStyle='#f8a5d0'; ctx.fillRect(11*s,8*s,5*s,5*s); return; }
  if (id === 82) { ctx.fillStyle='#6e452d'; ctx.fillRect(9*s,7*s,14*s,18*s); ctx.fillStyle='#9b6c43'; for(let i=0;i<5;i++) ctx.fillRect((10+i%3*4)*s,(9+i*3)*s,4*s,3*s); return; }
  if (id === 86) { ctx.fillStyle='#a9653f'; ctx.fillRect(7*s,8*s,18*s,16*s); ctx.fillStyle='#e2a16c'; ctx.fillRect(10*s,6*s,12*s,13*s); ctx.fillStyle='#f4c08b'; ctx.fillRect(12*s,8*s,5*s,5*s); return; }
  if (id === 87) { ctx.fillStyle='#b7a83d'; [[8,7],[14,5],[18,11],[11,16],[20,20],[7,23]].forEach(([x,y])=>ctx.fillRect(x*s,y*s,5*s,6*s)); ctx.fillStyle='#f5eb8a'; ctx.fillRect(10*s,8*s,3*s,3*s); return; }
  if (id === 66 || id === 67) { ctx.fillStyle=id===66?'#a6284b':'#db5b57'; for(let i=0;i<6;i++){const x=(6+(i*7)%19)*s, y=(7+(i*11)%18)*s; ctx.beginPath(); ctx.arc(x,y,3.2*s,0,Math.PI*2); ctx.fill();} ctx.fillStyle='#4e963b'; ctx.fillRect(15*s,4*s,7*s,3*s); return; }
  if (id === 12) {
    ctx.fillStyle = '#24272a'; ctx.fillRect(7*s,13*s,17*s,12*s); ctx.fillRect(10*s,8*s,12*s,5*s); ctx.fillRect(4*s,17*s,4*s,5*s); ctx.fillStyle = '#53585e'; ctx.fillRect(11*s,10*s,5*s,4*s); ctx.fillRect(18*s,15*s,3*s,3*s); return;
  }
  if ([22,23,25,28].includes(id)) {
    const meat = id === 23 ? '#aa3d40' : id === 25 ? '#dfc3ab' : id === 28 ? '#c96e77' : '#df8996';
    ctx.fillStyle = meat; ctx.fillRect(6*s,9*s,20*s,15*s); ctx.fillRect(9*s,6*s,14*s,4*s); ctx.fillStyle = '#f2b9b6'; ctx.fillRect(8*s,11*s,7*s,4*s); ctx.fillRect(18*s,18*s,6*s,3*s); ctx.fillStyle = '#f6e4d7'; ctx.fillRect(5*s,18*s,4*s,5*s); return;
  }
  if (id === 24) {
    ctx.fillStyle = '#94663e'; ctx.fillRect(7*s,5*s,18*s,5*s); ctx.fillRect(5*s,10*s,22*s,15*s); ctx.fillRect(9*s,25*s,5*s,3*s); ctx.fillRect(19*s,25*s,5*s,3*s); ctx.fillStyle = '#b58956'; ctx.fillRect(9*s,12*s,5*s,8*s); return;
  }
  if (id === 26) {
    ctx.fillStyle = '#ecece5'; ctx.fillRect(14*s,3*s,4*s,25*s); ctx.fillRect(10*s,7*s,4*s,14*s); ctx.fillRect(18*s,8*s,4*s,12*s); ctx.fillRect(7*s,13*s,3*s,6*s); ctx.fillStyle = '#c3c8c9'; ctx.fillRect(14*s,22*s,4*s,6*s); return;
  }
  if (id === 27) {
    ctx.fillStyle = '#9ca64a'; [[8,9],[18,7],[12,18],[22,20],[6,23],[17,14]].forEach(([x,y])=>ctx.fillRect(x*s,y*s,4*s,3*s)); ctx.fillStyle = '#d0ce77'; ctx.fillRect(9*s,9*s,2*s,1*s); return;
  }
  if (id === 54) {
    ctx.fillStyle = '#178eaa'; ctx.fillRect(12*s, 3*s, 8*s, 3*s); ctx.fillRect(8*s, 6*s, 16*s, 5*s); ctx.fillRect(5*s, 11*s, 22*s, 5*s); ctx.fillRect(8*s, 16*s, 16*s, 5*s); ctx.fillRect(11*s, 21*s, 10*s, 4*s); ctx.fillStyle = '#6ff7ec'; ctx.fillRect(13*s, 6*s, 5*s, 9*s); return;
  }
  if (id === 55) {
    ctx.fillStyle = '#85563b'; ctx.fillRect(7*s, 10*s, 18*s, 14*s); ctx.fillStyle = '#c87949'; ctx.fillRect(9*s, 8*s, 14*s, 13*s); ctx.fillStyle = '#e8a46d'; ctx.fillRect(12*s, 9*s, 6*s, 4*s); return;
  }
  if (id === 157 || id === 158) {
    ctx.clearRect(0, 0, size, size);
    const s = size / 16;
    if (id === 157) {
      ctx.fillStyle = '#6f263b'; ctx.fillRect(4*s, 5*s, 8*s, 8*s); ctx.fillRect(6*s, 3*s, 5*s, 10*s);
      ctx.fillStyle = '#bd4058'; ctx.fillRect(5*s, 5*s, 5*s, 5*s); ctx.fillRect(7*s, 9*s, 3*s, 3*s);
      ctx.fillStyle = '#4d9b48'; ctx.fillRect(6*s, 1*s, 2*s, 4*s); ctx.fillRect(8*s, 2*s, 4*s, 2*s);
    } else {
      ctx.fillStyle = '#a8b457'; ctx.fillRect(4*s, 4*s, 2*s, 2*s); ctx.fillRect(10*s, 5*s, 2*s, 2*s);
      ctx.fillRect(7*s, 9*s, 2*s, 2*s); ctx.fillRect(3*s, 11*s, 2*s, 2*s); ctx.fillRect(12*s, 12*s, 2*s, 2*s);
    }
    return;
  }
  if (id === 48 || id === 49) {
    const metal = id === 48 ? '#b8b9b4' : '#edc34c';
    ctx.fillStyle = id === 48 ? '#74797d' : '#956c25';
    ctx.fillRect(8*s,8*s,17*s,14*s); ctx.fillRect(5*s,12*s,7*s,8*s);
    ctx.fillStyle = metal; ctx.fillRect(9*s,7*s,13*s,12*s); ctx.fillRect(12*s,4*s,8*s,5*s);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(11*s,8*s,5*s,3*s); return;
  }
  // Fallback still gives every registered item a distinct pixel-art material tile.
  paintBlockTexture(ctx, id, size, info.color);
}

/** Adds a crisp outline and directional pixel shading to every item icon. */
function paintItemIcon(ctx: CanvasRenderingContext2D, id: number, size: number): void {
  paintItemIconBase(ctx, id, size);
  if (size < 24) return;
  const image = ctx.getImageData(0, 0, size, size);
  const data = image.data;
  const original = new Uint8ClampedArray(data);
  const index = (x: number, y: number) => (y * size + x) * 4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = index(x, y);
      if (original[i + 3] === 0) continue;
      const left = x > 0 ? original[index(x - 1, y) + 3] : 0;
      const right = x + 1 < size ? original[index(x + 1, y) + 3] : 0;
      const up = y > 0 ? original[index(x, y - 1) + 3] : 0;
      const down = y + 1 < size ? original[index(x, y + 1) + 3] : 0;
      const edge = left === 0 || right === 0 || up === 0 || down === 0;
      let factor = 1;
      if (up === 0 || left === 0) factor = 1.08;
      if (down === 0 || right === 0) factor = 0.78;
      if (edge && (id % 3 === 0)) factor *= 0.94;
      data[i] = Math.max(0, Math.min(255, Math.round(original[i] * factor)));
      data[i + 1] = Math.max(0, Math.min(255, Math.round(original[i + 1] * factor)));
      data[i + 2] = Math.max(0, Math.min(255, Math.round(original[i + 2] * factor)));
    }
  }
  ctx.putImageData(image, 0, 0);
}

export function createItemIconCanvas(id: number, size = 64): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.imageSmoothingEnabled = false;
  paintItemIcon(ctx, id, size);
  return canvas;
}

export function itemIconDataUrl(id: number): string {
  const cached = urlCache.get(id);
  if (cached) return cached;
  const url = createItemIconCanvas(id, 64).toDataURL('image/png');
  urlCache.set(id, url);
  return url;
}

/** Creates a single crisp block tile using the exact texture painter used by the world atlas. */
export function createBlockTextureCanvas(id: number, size = 64): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.imageSmoothingEnabled = false;
  paintBlockTexture(ctx, id, size, BLOCK_ATLAS_OVERRIDES[id]);
  return canvas;
}

export function createBlockAtlasCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_COLUMNS * TILE_SIZE;
  canvas.height = ATLAS_ROWS * TILE_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.imageSmoothingEnabled = false;
  for (let id = 0; id < ATLAS_COLUMNS * ATLAS_ROWS; id++) {
    const x = (id % ATLAS_COLUMNS) * TILE_SIZE;
    const y = Math.floor(id / ATLAS_COLUMNS) * TILE_SIZE;
    ctx.save(); ctx.translate(x, y);
    paintBlockTexture(ctx, id, TILE_SIZE, BLOCK_ATLAS_OVERRIDES[id]);
    ctx.restore();
  }
  // Explicitly paint the grass side fringe and log end grain on the special tiles.
  return canvas;
}
