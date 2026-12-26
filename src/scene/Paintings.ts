import * as THREE from 'three';
import { seeded } from './Noise';

/** Every room has its own picture. All are drawn into one texture, so they cost one material. */
const W = 384;
const H = 256;
const COLS = 6;
const TAU = Math.PI * 2;

const C = {
  paper: '#ece1cd', sand: '#d9b47c', ochre: '#cf9a4e', clay: '#c07a52', rust: '#a9573a', blush: '#e3bfa2',
  sage: '#9aa987', green: '#6d9378', deep: '#3f5d4a', teal: '#7fa9a6', sea: '#4f8488', ink: '#3b3a36', white: '#f7f1e4',
};

type Ctx = CanvasRenderingContext2D;
type Point = [number, number];

const fill = (g: Ctx, color: string) => {
  g.fillStyle = color;
  g.fillRect(0, 0, W, H);
};
const disc = (g: Ctx, x: number, y: number, r: number, color: string, ry = r, turn = 0) => {
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(x, y, r, ry, turn, 0, TAU);
  g.fill();
};
const shape = (g: Ctx, color: string, points: Point[]) => {
  g.fillStyle = color;
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.fill();
};
/** Land or water: everything below a soft curve */
const band = (g: Ctx, y: number, amp: number, phase: number, color: string, freq = 0.0147) => {
  const pts: Point[] = [[0, H]];
  for (let x = 0; x <= W; x += 6) pts.push([x, y + Math.sin(x * freq + phase) * amp]);
  pts.push([W, H]);
  shape(g, color, pts);
};
const line = (g: Ctx, color: string, width: number, x0: number, y0: number, cx: number, cy: number, x1: number, y1: number) => {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x0, y0);
  g.quadraticCurveTo(cx, cy, x1, y1);
  g.stroke();
};
/** Pointed leaf from its stalk outwards */
const leaf = (g: Ctx, x: number, y: number, angle: number, len: number, wide: number, color: string) => {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(len * 0.45, -wide, len, 0);
  g.quadraticCurveTo(len * 0.45, wide, 0, 0);
  g.fill();
  g.restore();
};

const PICTURES: Record<string, (g: Ctx) => void> = {
  // Saltgrass: the dunes and the headland
  'sg-living': (g) => {
    fill(g, C.paper);
    disc(g, 285, 88, 34, C.blush);
    band(g, 178, 14, 0.5, C.sand);
    band(g, 214, 10, 2.4, C.ochre);
    for (let i = 0; i < 26; i++) {
      const x = 40 + i * 6;
      line(g, i % 3 ? C.sage : C.deep, 2.4, x, 226, x + (i - 10) * 0.6, 150, x + (i - 9) * 3.4, 78 + ((i * 37) % 48));
    }
  },
  'sg-kitchen': (g) => {
    fill(g, C.white);
    ([[196, 66, C.teal, 1], [170, 130, C.clay, -1], [208, 194, C.sage, 1]] as Array<[number, number, string, number]>).forEach(([x, y, color, dir]) => {
      disc(g, x, y, 78, color, 23);
      shape(g, color, [[x - dir * 66, y], [x - dir * 112, y - 26], [x - dir * 98, y], [x - dir * 112, y + 26]]);
      disc(g, x + dir * 54, y - 5, 4, C.white);
      for (let i = 0; i < 4; i++) line(g, C.white, 1.8, x + dir * (24 - i * 20), y - 13, x + dir * (14 - i * 20), y, x + dir * (24 - i * 20), y + 13);
    });
  },
  'sg-main': (g) => {
    fill(g, C.blush);
    disc(g, 92, 96, 24, C.white);
    shape(g, C.clay, [[384, 40], [300, 52], [262, 76], [240, 118], [214, 150], [206, 178], [384, 178]]);
    shape(g, C.rust, [[384, 76], [326, 92], [296, 128], [272, 178], [384, 178]]);
    band(g, 174, 3, 0, C.teal);
    band(g, 212, 7, 1, C.paper);
  },
  'sg-bath': (g) => {
    fill(g, C.paper);
    for (let i = 0; i < 9; i++) leaf(g, 192, 206, -Math.PI / 2 + (i - 4) * 0.27, 158 - Math.abs(i - 4) * 10, 17, i % 2 ? C.blush : C.clay);
    disc(g, 192, 208, 22, C.clay, 12);
  },
  'sg-second': (g) => {
    fill(g, C.paper);
    disc(g, 98, 78, 22, C.ochre);
    band(g, 172, 5, 0.3, C.teal);
    band(g, 204, 7, 1.7, C.sea);
    shape(g, C.white, [[214, 42], [214, 154], [290, 154]]);
    shape(g, C.sand, [[206, 62], [206, 154], [158, 154]]);
    shape(g, C.rust, [[150, 162], [296, 162], [270, 184], [176, 184]]);
  },

  // Driftwood: dusk, clay and stones
  'dw-living': (g) => {
    fill(g, '#e8cdb0');
    disc(g, 248, 104, 30, C.white);
    band(g, 120, 22, 2.2, C.blush);
    band(g, 150, 18, 0.4, C.clay);
    band(g, 184, 14, 3.3, C.rust);
    band(g, 220, 9, 1.2, '#6b4535');
  },
  'dw-kitchen': (g) => {
    fill(g, C.paper);
    g.fillStyle = C.sand;
    g.fillRect(0, 196, W, 60);
    disc(g, 118, 160, 42, C.clay, 44);
    g.fillStyle = C.clay;
    g.fillRect(106, 88, 24, 40);
    disc(g, 210, 176, 30, C.sage, 28);
    g.fillStyle = C.sage;
    g.fillRect(202, 138, 16, 22);
    g.fillStyle = C.ink;
    g.beginPath();
    g.arc(296, 160, 46, 0, Math.PI);
    g.fill();
  },
  'dw-main': (g) => {
    fill(g, '#5b7f86');
    disc(g, 204, 82, 38, C.paper);
    band(g, 156, 3, 0, '#3f646c');
    for (let i = 0; i < 9; i++) {
      const half = 14 + ((i * 23) % 34);
      line(g, C.paper, 3.4, 204 - half, 168 + i * 9, 204, 166 + i * 9, 204 + half, 168 + i * 9);
    }
  },
  'dw-bath': (g) => {
    fill(g, C.white);
    disc(g, 192, 208, 82, C.sage, 24);
    disc(g, 198, 166, 62, C.sand, 21);
    disc(g, 186, 129, 45, C.teal, 18);
    disc(g, 195, 98, 30, C.blush, 14);
    disc(g, 190, 75, 17, C.clay, 10);
  },
  'dw-second': (g) => {
    fill(g, C.paper);
    ([[78, C.blush], [128, C.sand], [172, C.teal], [216, C.sea]] as Array<[number, string]>).forEach(([y, color]) => band(g, y, 3, y, color));
    for (const [x, y, s] of [[120, 54, 26], [196, 84, 34], [282, 46, 22], [306, 104, 18]]) {
      line(g, C.ink, 4, x - s, y - s * 0.3, x - s * 0.4, y - s * 0.7, x, y);
      line(g, C.ink, 4, x, y, x + s * 0.4, y - s * 0.7, x + s, y - s * 0.3);
    }
  },

  // Miravane: strong shapes in terracotta and green
  'mv-great-room': (g) => {
    fill(g, C.paper);
    [C.rust, C.clay, C.ochre, C.blush, C.paper].forEach((color, i) => disc(g, 192, 214, 176 - i * 34, color));
    g.fillStyle = C.deep;
    g.fillRect(0, 214, W, 42);
  },
  'mv-dining': (g) => {
    fill(g, C.paper);
    line(g, C.ink, 4, 46, 60, 170, 40, 336, 112);
    for (let i = 0; i < 9; i++) leaf(g, 72 + i * 30, 58 + i * 5 - (i < 4 ? 6 : 0), (i % 2 ? -0.7 : 0.75) + 0.1 * i, 62, 13, i % 3 ? C.deep : C.green);
    disc(g, 134, 146, 38, C.clay);
    disc(g, 214, 172, 42, C.ochre);
    disc(g, 292, 180, 34, C.rust);
  },
  'mv-ocean-suite': (g) => {
    fill(g, C.sand);
    disc(g, 268, 74, 30, C.rust);
    band(g, 124, 20, 0.6, C.clay);
    band(g, 158, 15, 1.3, C.white);
    band(g, 186, 14, 1.7, C.deep);
    band(g, 224, 9, 2.6, C.ochre);
  },
  'mv-sea-bath': (g) => {
    fill(g, C.paper);
    for (let row = 0; row < 7; row++) {
      for (let i = -1; i < 7; i++) {
        const x = i * 68 + (row % 2) * 34;
        const y = 66 + row * 34;
        [C.sea, C.paper, C.teal, C.paper].forEach((color, k) => disc(g, x, y, 34 - k * 8, color));
      }
    }
  },

  // Coralstone: the reef and the garden
  'cs-living': (g) => {
    fill(g, C.paper);
    const grow = (x: number, y: number, a: number, len: number, w: number) => {
      const nx = x + Math.cos(a) * len;
      const ny = y + Math.sin(a) * len;
      line(g, C.clay, w, x, y, (x + nx) / 2 + 3, (y + ny) / 2, nx, ny);
      if (w > 3) for (const turn of [-0.52, 0.1, 0.56]) grow(nx, ny, a + turn, len * 0.72, w * 0.68);
    };
    for (const turn of [-0.75, -0.1, 0.55]) grow(192, 236, -Math.PI / 2 + turn, 66, 13);
  },
  'cs-kitchen': (g) => {
    fill(g, C.white);
    line(g, C.ink, 3.4, 60, 214, 170, 150, 322, 40);
    for (let i = 0; i < 12; i++) {
      const t = i / 12;
      leaf(g, 72 + t * 244, 206 - t * 160, -0.62 + (i % 2 ? -0.95 : 0.85), 60, 10, i % 3 ? C.sage : C.green);
    }
    for (const [x, y] of [[150, 176], [222, 134], [272, 104]]) disc(g, x, y, 12, C.deep, 16, 0.4);
  },
  'cs-main': (g) => {
    fill(g, C.paper);
    disc(g, 280, 92, 23, C.sand);
    band(g, 108, 16, 0.6, C.sand);
    band(g, 142, 14, 1.1, C.green);
    band(g, 167, 13, 1.4, C.paper);
    band(g, 219, 7, 2.2, C.sand);
  },
  'cs-bath': (g) => {
    fill(g, C.blush);
    line(g, C.deep, 4, 192, 240, 184, 130, 206, 24);
    for (let i = 0; i < 11; i++) {
      const y = 214 - i * 17;
      const len = 92 - i * 6.4;
      leaf(g, 190 + i * 0.8, y, -0.42, len, 8, C.deep);
      leaf(g, 190 + i * 0.8, y, Math.PI + 0.42, len, 8, C.green);
    }
  },
  'cs-second': (g) => {
    fill(g, C.white);
    band(g, 78, 14, 2.6, C.blush);
    band(g, 112, 18, 0.2, C.sage);
    band(g, 148, 16, 1.1, C.teal);
    band(g, 184, 13, 2.1, C.sea);
    band(g, 220, 9, 3.4, C.paper);
  },

  // Seagrape: palms, fruit and shade
  'sr-living': (g) => {
    fill(g, C.paper);
    disc(g, 262, 92, 38, C.ochre);
    band(g, 218, 6, 0.4, C.sand);
    line(g, '#7a5a42', 9, 142, 228, 146, 150, 186, 86);
    for (let i = 0; i < 9; i++) leaf(g, 186, 86, -2.9 + i * 0.36 + (i > 4 ? 0.35 : -0.35), 92 - (i % 3) * 10, 12, i % 2 ? C.deep : C.green);
  },
  'sr-kitchen': (g) => {
    fill(g, C.paper);
    line(g, C.ink, 4, 196, 20, 190, 40, 192, 70);
    leaf(g, 192, 44, 0.25, 96, 34, C.sage);
    for (let row = 0; row < 6; row++) {
      for (let i = 0; i < 6 - row; i++) disc(g, 192 + (i - (5 - row) / 2) * 31, 88 + row * 27, 16, (row + i) % 3 ? '#7d5563' : '#a06f78');
    }
  },
  'sr-main': (g) => {
    fill(g, '#dfe0cb');
    line(g, C.rust, 4, 30, 232, 190, 170, 350, 40);
    ([[88, 168, 44, C.green], [150, 206, 38, C.sage], [176, 112, 48, C.deep], [246, 160, 42, C.green], [282, 66, 44, C.sage], [334, 116, 34, C.clay]] as Array<[number, number, number, string]>).forEach(([x, y, r, color]) => {
      disc(g, x, y, r, color, r * 0.9, 0.3);
      line(g, C.paper, 2, x - r * 0.75, y + r * 0.45, x, y, x + r * 0.72, y - r * 0.42);
    });
  },
  'sr-bath': (g) => {
    fill(g, C.teal);
    for (let i = 7; i > 0; i--) disc(g, 168, 138, i * 27, i % 2 ? C.paper : C.teal, i * 17);
    disc(g, 168, 138, 13, C.rust, 9);
    disc(g, 322, 216, 26, C.sand, 16);
    disc(g, 290, 232, 16, C.clay, 10);
  },
  'sr-second': (g) => {
    fill(g, C.blush);
    band(g, 128, 3, 0.4, C.sea);
    band(g, 176, 9, 1.4, C.paper);
    g.fillStyle = '#7a5a42';
    g.fillRect(188, 78, 7, 134);
    shape(g, C.ochre, [[191, 48], [292, 112], [90, 112]]);
    shape(g, C.sand, [[191, 48], [232, 112], [150, 112]]);
    disc(g, 226, 214, 44, C.sand, 6);
  },
};

const ORDER = Object.keys(PICTURES);
const ROWS = Math.ceil(ORDER.length / COLS);

export function drawPaintings(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = W * COLS;
  canvas.height = H * ROWS;
  const g = canvas.getContext('2d')!;
  const rnd = seeded(77);
  ORDER.forEach((id, i) => {
    g.save();
    g.translate((i % COLS) * W, Math.floor(i / COLS) * H);
    g.beginPath();
    g.rect(0, 0, W, H);
    g.clip();
    PICTURES[id](g);
    // Canvas grain
    for (let k = 0; k < 900; k++) {
      g.fillStyle = k % 2 ? 'rgba(255,250,235,0.07)' : 'rgba(60,40,25,0.05)';
      g.fillRect(rnd() * W, rnd() * H, 6 + rnd() * 26, 1.2);
    }
    g.restore();
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** Flat picture of the given size, showing this room's painting trimmed to fit the frame */
export function paintingGeometry(roomId: string, w: number, h: number): THREE.PlaneGeometry {
  const index = ORDER.indexOf(roomId);
  if (index < 0) throw new Error(`No painting for room ${roomId}`);
  const geo = new THREE.PlaneGeometry(w, h);
  const wanted = w / h;
  const su = Math.min(1, wanted / (W / H)) * 0.98;
  const sv = Math.min(1, W / H / wanted) * 0.98;
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const u = 0.5 + (uv.getX(i) - 0.5) * su;
    const v = 0.5 + (uv.getY(i) - 0.5) * sv;
    uv.setXY(i, ((index % COLS) + u) / COLS, 1 - (Math.floor(index / COLS) + 1 - v) / ROWS);
  }
  return geo;
}
