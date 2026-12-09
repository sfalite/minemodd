import { ITEMS, itemInfo } from './items.js';

const ATLAS_COLUMNS = 8;
const ATLAS_ROWS = 16;
const TILE_SIZE = 32;
const BLOCK_ATLAS_OVERRIDES: Record<number, string> = {
  33: '#765037', // grass block side (top border painted green)
  34: '#67a94b', // grass block top
  35: '#9b6b3a', // log end grain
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

function paintBlockTexture(ctx: CanvasRenderingContext2D, id: number, size: number, forcedColor?: string): void {
  const info = itemInfo(id);
  const base = parseHex(forcedColor || info.color);
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = cssRgb(base);
  ctx.fillRect(0, 0, size, size);
  pixelNoise(ctx, id, base, size, Math.max(2, Math.floor(size / 16)));

  const s = size / 16;
  if (id === 1 || id === 34) {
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
  } else if (id === 69 || id === 71) {
    const leaf=id===69?'#64a95b':'#255c39'; ctx.fillStyle=leaf; ctx.fillRect(0,0,size,size); pixelNoise(ctx,id+47,parseHex(leaf),size,Math.max(2,Math.floor(s))); ctx.fillStyle=id===69?'#83c56a':'#17472e'; for(let i=0;i<8;i++) ctx.fillRect(((i*5+2)%15)*s,((i*11+1)%15)*s,s*2,s*2);
  }
}

function paintItemIcon(ctx: CanvasRenderingContext2D, id: number, size: number): void {
  const info = itemInfo(id);
  // Block items keep their complete voxel tile. Hand-held/collected items have a transparent background.
  const blockItems = new Set([1,2,3,4,5,6,7,8,9,10,11,17,18,19,20,21,29,30,32,40,41,42,43,44,45,46,47,50,51,52,53,56,57,58,59,60,61,62,63,68,69,70,71,75,76,77,78,81,83,84,85,112,113,114,115]);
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
  if (id === 14 || id === 15) {
    ctx.fillStyle = '#754b29';
    for (let i = 0; i < 19; i++) ctx.fillRect((8 + i * 0.72) * s, (23 - i * 0.72) * s, 3 * s, 3 * s);
    ctx.fillStyle = id === 14 ? '#bd8c4e' : '#aab0b4';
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

export function createItemIconCanvas(id: number, size = 32): HTMLCanvasElement {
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
  const url = createItemIconCanvas(id, 32).toDataURL('image/png');
  urlCache.set(id, url);
  return url;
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
