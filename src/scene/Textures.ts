import * as THREE from 'three';
import { drawPaintings } from './Paintings';
import { fbm, seeded } from './Noise';

const TAU = Math.PI * 2;

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })!];
}

function canvasTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Cut-out texture whose transparent pixels keep a leaf colour. A plain canvas
 * texture has black there, which shows up as dark outlines around every leaf.
 */
function cutoutTexture(canvas: HTMLCanvasElement, fill: [number, number, number]): THREE.DataTexture {
  const { width: w, height: h } = canvas;
  const src = canvas.getContext('2d')!.getImageData(0, 0, w, h).data;
  const out = new Uint8Array(src.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const s = (y * w + x) * 4;
      const d = ((h - 1 - y) * w + x) * 4;
      const a = src[s + 3];
      for (let c = 0; c < 3; c++) out[d + c] = a > 40 ? src[s + c] : fill[c];
      out[d + 3] = a;
    }
  }
  const tex = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export interface ResortTextures {
  deck: THREE.Texture;
  deckN: THREE.Texture;
  stone: THREE.Texture;
  stoneN: THREE.Texture;
  oak: THREE.Texture;
  hinoki: THREE.Texture;
  roof: THREE.Texture;
  roofN: THREE.Texture;
  sand: THREE.Texture;
  sandN: THREE.Texture;
  cliff: THREE.Texture;
  cliffN: THREE.Texture;
  grass: THREE.Texture;
  reed: THREE.Texture;
  bark: THREE.Texture;
  plaster: THREE.Texture;
  tiles: THREE.Texture;
  poolWater: THREE.Texture;
  weave: THREE.Texture;
  jute: THREE.Texture;
  cloth: THREE.Texture;
  /** One picture per room, see Paintings.ts */
  paintings: THREE.Texture;
  palmFrond: THREE.Texture;
  leaves: THREE.Texture;
  blossom: THREE.Texture;
  duneGrass: THREE.Texture;
  water: THREE.Texture;
  clouds: THREE.Texture;
}

function drawFrond(): THREE.Texture {
  // Stem runs along +X (u = 0 at the crown). Many narrow leaflets with air between them
  const [c, ctx] = makeCanvas(1024, 256);
  const rnd = seeded(11);
  for (let x = 40; x < 1006; x += 11.5) {
    const t = x / 1024;
    const len = 124 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.84 + 0.13)), 0.55);
    for (const side of [-1, 1]) {
      const l = len * (0.8 + rnd() * 0.2);
      const root = x + (rnd() - 0.5) * 5;
      const tipX = root + l * (0.55 + t * 0.9) + rnd() * 10;
      const g = 88 + rnd() * 62;
      const half = 3.1 + rnd() * 1.1;
      ctx.fillStyle = `rgb(${g * 0.68}, ${g}, ${g * 0.42})`;
      ctx.beginPath();
      ctx.moveTo(root - half, 128);
      ctx.quadraticCurveTo(root + l * 0.2, 128 + side * l * 0.6, tipX, 128 + side * l);
      ctx.quadraticCurveTo(root + l * 0.36, 128 + side * l * 0.5, root + half, 128);
      ctx.fill();
    }
  }
  ctx.strokeStyle = '#8d8a4e';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(0, 128);
  ctx.lineTo(1000, 128);
  ctx.stroke();
  return cutoutTexture(c, [80, 116, 50]);
}

/** Sprays of small leaves or petals along twigs, open at the edges so sky shows through */
function drawLeaves(petals: boolean): THREE.Texture {
  const [c, ctx] = makeCanvas(512, 512);
  const rnd = seeded(petals ? 5 : 3);
  const sprays = petals ? 46 : 54;
  for (let i = 0; i < sprays; i++) {
    const depth = i / sprays;
    const a = i * 2.39996 + rnd() * 0.6;
    const reach = 110 + rnd() * 130;
    const bend = (rnd() - 0.5) * 1.1;
    const from = 20 + rnd() * 60;
    ctx.strokeStyle = petals ? '#6d7a45' : '#5d5238';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    const steps = petals ? 15 : 13;
    const at = (t: number) => {
      const d = from + (reach - from) * t;
      return [256 + Math.cos(a + bend * t) * d, 256 + Math.sin(a + bend * t) * d];
    };
    for (let k = 0; k <= steps; k++) {
      const [x, y] = at(k / steps);
      if (k) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.stroke();
    for (let k = 0; k < steps * (petals ? 3 : 2); k++) {
      const t = k / (steps * (petals ? 3 : 2));
      const [x, y] = at(t);
      const v = 0.5 + depth * 0.4 + rnd() * 0.22;
      const spread = petals ? 13 : 4;
      ctx.save();
      ctx.translate(x + (rnd() - 0.5) * spread, y + (rnd() - 0.5) * spread);
      ctx.rotate(a + bend * t + (k % 2 ? 0.8 : -0.8) + (rnd() - 0.5) * 0.7);
      if (petals && rnd() > 0.1) {
        ctx.fillStyle = `rgb(${255 * Math.min(1, v + 0.12)}, ${(96 + rnd() * 62) * v}, ${(172 + rnd() * 40) * v})`;
        ctx.beginPath();
        ctx.ellipse(4, 0, 4.5 + rnd() * 4, 3.2 + rnd() * 2.4, 0, 0, TAU);
        ctx.fill();
      } else {
        const len = 13 + rnd() * 12;
        ctx.fillStyle = `rgb(${(100 + rnd() * 30) * v}, ${(136 + rnd() * 26) * v}, ${(66 + rnd() * 24) * v})`;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(len * 0.45, -len * 0.3, len, 0);
        ctx.quadraticCurveTo(len * 0.45, len * 0.3, 0, 0);
        ctx.fill();
      }
      ctx.restore();
    }
  }
  return cutoutTexture(c, petals ? [222, 88, 152] : [82, 108, 52]);
}

/** Thin arching blades, and taller stalks with hanging seed heads */
function drawDuneGrass(): THREE.Texture {
  const [c, ctx] = makeCanvas(512, 512);
  const rnd = seeded(23);
  ctx.lineCap = 'round';
  for (let i = 0; i < 64; i++) {
    const stalk = i % 6 === 0;
    const bx = 256 + (rnd() - 0.5) * 120;
    const lean = (bx - 256) * 1.5 + (rnd() - 0.5) * 170;
    const tipX = Math.max(14, Math.min(498, bx + lean));
    const tipY = stalk ? 24 + rnd() * 60 : 120 + rnd() * 220;
    const midX = bx + lean * 0.22;
    const v = 0.62 + rnd() * 0.5;
    const blade = 2.4 + rnd() * 2.2;
    ctx.fillStyle = stalk ? '#a59a63' : `rgb(${146 * v}, ${154 * v}, ${66 * v})`;
    ctx.beginPath();
    ctx.moveTo(bx - (stalk ? 1.6 : blade), 514);
    ctx.quadraticCurveTo(midX - 1, (514 + tipY) / 2 - 50, tipX, tipY);
    ctx.quadraticCurveTo(midX + 2, (514 + tipY) / 2 - 46, bx + (stalk ? 1.6 : blade), 514);
    ctx.fill();
    if (!stalk) continue;
    for (let k = 0; k < 11; k++) {
      const t = 1 - k * 0.032;
      const q = 1 - t;
      const x = q * q * bx + 2 * q * t * midX + t * t * tipX;
      const y = q * q * 514 + 2 * q * t * ((514 + tipY) / 2 - 48) + t * t * tipY;
      ctx.fillStyle = k % 2 ? '#8f8259' : '#b3a673';
      ctx.beginPath();
      ctx.ellipse(x + (k % 2 ? 7 : -7), y + 7, 2.6, 6.5, k % 2 ? -0.5 : 0.5, 0, TAU);
      ctx.fill();
    }
  }
  return cutoutTexture(c, [132, 136, 66]);
}

/** RG: ripple slope, B: foam lace, A: soft noise. One tiling lookup replaces several noise functions per pixel. */
function bakeWater(): THREE.Texture {
  const N = 256;
  const P = 8;
  const height = new Float32Array(N * N);
  const soft = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      height[y * N + x] = fbm((x / N) * P, (y / N) * P * 2, 4, P);
      soft[y * N + x] = fbm((x / N) * 4 + 40, (y / N) * 4, 4, 4);
    }
  }
  const rnd = seeded(77);
  const G = 9;
  const cells = Array.from({ length: G * G }, () => [rnd(), rnd()]);
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const dx = height[y * N + ((x + 1) % N)] - height[y * N + ((x + N - 1) % N)];
      const dy = height[((y + 1) % N) * N + x] - height[((y + N - 1) % N) * N + x];
      // Foam lace = the borders between cells, warped so they look organic
      const px = (x / N) * G + (soft[i] - 0.5) * 2.2;
      const py = (y / N) * G + (height[i] - 0.5) * 1.6;
      let d1 = 9;
      let d2 = 9;
      for (let cy = -1; cy <= 1; cy++) {
        for (let cx = -1; cx <= 1; cx++) {
          const gx = Math.floor(px) + cx;
          const gy = Math.floor(py) + cy;
          const cell = cells[(((gy % G) + G) % G) * G + (((gx % G) + G) % G)];
          const d = Math.hypot(gx + cell[0] - px, gy + cell[1] - py);
          if (d < d1) [d1, d2] = [d, d1];
          else if (d < d2) d2 = d;
        }
      }
      data[i * 4] = THREE.MathUtils.clamp(128 + dx * 900, 0, 255);
      data[i * 4 + 1] = THREE.MathUtils.clamp(128 + dy * 900, 0, 255);
      data[i * 4 + 2] = 255 * Math.pow(Math.max(0, 1 - (d2 - d1) * 2.6), 1.6);
      data[i * 4 + 3] = 255 * soft[i];
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/** R: cloud cover, G: how brightly it is lit. u goes round the horizon, v from horizon to zenith. */
function bakeClouds(): THREE.Texture {
  const W = 1024;
  const H = 256;
  const cover = (x: number, y: number) => {
    const v = y / H;
    const n = fbm((x / W) * 40, v * 8 + 3, 5, 40);
    const big = fbm((x / W) * 9 + 20, v * 2.2, 2, 9);
    const band = THREE.MathUtils.smoothstep(v, 0.02, 0.14) * (1 - THREE.MathUtils.smoothstep(v, 0.55, 0.95));
    return THREE.MathUtils.smoothstep(n * 0.62 + big * 0.5, 0.6, 0.74) * band;
  };
  const data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const c = cover(x, y);
      data[i] = c * 255;
      data[i + 1] = c > 0 ? THREE.MathUtils.clamp(0.72 + (c - cover(x, y + 7)) * 0.7, 0, 1) * 255 : 200;
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function drawPlaster(): THREE.Texture {
  const [c, ctx] = makeCanvas(256, 256);
  const img = ctx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const v = 226 + fbm(x / 32, y / 32, 5, 8) * 40;
      const i = (y * 256 + x) * 4;
      img.data[i] = v;
      img.data[i + 1] = v - 2;
      img.data[i + 2] = v - 5;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvasTexture(c);
}

function drawTiles(): THREE.Texture {
  const [c, ctx] = makeCanvas(512, 512);
  const rnd = seeded(9);
  for (let y = 0; y < 2; y++) {
    for (let x = 0; x < 2; x++) {
      const v = 224 + rnd() * 14;
      ctx.fillStyle = `rgb(${v}, ${v - 5}, ${v - 14})`;
      ctx.fillRect(x * 256, y * 256, 256, 256);
    }
  }
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = `rgba(150, 134, 112, ${rnd() * 0.09})`;
    ctx.fillRect(rnd() * 512, rnd() * 512, 10 + rnd() * 60, 1 + rnd() * 2);
  }
  ctx.strokeStyle = 'rgba(140, 128, 110, 0.55)';
  ctx.lineWidth = 2;
  for (const p of [0, 256]) ctx.strokeRect(p, p, 256, 256);
  ctx.strokeRect(0, 256, 256, 256);
  ctx.strokeRect(256, 0, 256, 256);
  return canvasTexture(c);
}

function drawWeave(): THREE.Texture {
  const [c, ctx] = makeCanvas(256, 128);
  for (let y = 3; y < 128; y += 11) {
    ctx.fillStyle = y % 2 ? '#e2bd88' : '#d1a970';
    ctx.fillRect(0, y, 256, 5);
  }
  for (let x = 2; x < 256; x += 16) {
    ctx.fillStyle = '#edcd9d';
    ctx.fillRect(x, 0, 4.5, 128);
  }
  return cutoutTexture(c, [214, 176, 120]);
}

/** Coarse weave: tan for jute, near white for cloth that takes its colour from the material */
function drawJute(base = [214, 188, 144], rough = 0.24): THREE.Texture {
  const [c, ctx] = makeCanvas(128, 128);
  const rnd = seeded(31);
  ctx.fillStyle = `rgb(${base.map((c) => c * 0.94).join(',')})`;
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 4) {
    for (let x = 0; x < 128; x += 8) {
      const v = 1 - rough / 2 + (rnd() - 0.5) * rough;
      ctx.fillStyle = `rgb(${base.map((c) => c * v).join(',')})`;
      ctx.fillRect(x + ((y / 4) % 2) * 4, y + 0.6, 7, 3);
    }
  }
  return canvasTexture(c);
}

export async function loadResortTextures(): Promise<ResortTextures> {
  const loader = new THREE.TextureLoader();
  const load = async (file: string, color = true) => {
    const tex = await loader.loadAsync(`${import.meta.env.BASE_URL}tex/${file}.jpg`);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    if (color) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
  const [deck, stone, oak, hinoki, roof, sand, cliff, grass, reed, bark, deckN, stoneN, roofN, sandN, cliffN] =
    await Promise.all([
      ...['deck', 'stone', 'oak', 'hinoki', 'roof', 'sand', 'cliff', 'grass', 'reed', 'bark'].map((f) => load(f)),
      ...['deck_n', 'stone_n', 'roof_n', 'sand_n', 'cliff_n'].map((f) => load(f, false)),
    ]);
  const water = bakeWater();
  return {
    deck, deckN, stone, stoneN, oak, hinoki, roof, roofN, sand, sandN, cliff, cliffN, grass, reed, bark,
    plaster: drawPlaster(),
    tiles: drawTiles(),
    poolWater: drawPoolWater(water),
    weave: drawWeave(),
    jute: drawJute(),
    cloth: drawJute([238, 233, 226], 0.09),
    paintings: drawPaintings(),
    palmFrond: drawFrond(),
    leaves: drawLeaves(false),
    blossom: drawLeaves(true),
    duneGrass: drawDuneGrass(),
    water,
    clouds: bakeClouds(),
  };
}

function drawPoolWater(water: THREE.Texture): THREE.Texture {
  const src