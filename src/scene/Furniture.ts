import * as THREE from 'three';
import { RoomData } from '../types';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Batch } from './Build';
import { seeded } from './Noise';
import { paintingGeometry } from './Paintings';
import { roomLit, RoomShape } from './RoomLight';
import { ResortTextures } from './Textures';

export type FurnitureMaterials = ReturnType<typeof createFurnitureMaterials>;

/** The small houses are blond oak and linen; the large one is walnut, clay and deep green */
export function createFurnitureMaterials(t: ResortTextures, shape: RoomShape, dark: boolean) {
  const std = (p: THREE.MeshStandardMaterialParameters, metres = 1) => {
    const m = roomLit(new THREE.MeshStandardMaterial({ roughness: 0.85, ...p }), shape);
    m.userData.metres = metres;
    return m;
  };
  const rgb = (r: number, g: number, b: number) => new THREE.Color().setRGB(r, g, b);
  const painting = std({ map: t.paintings });
  painting.userData.keepUV = true;
  const plain = <T extends THREE.Material>(m: T): T => {
    Object.assign(m.userData, { keepUV: true, noShadow: true, noReceive: true });
    return m;
  };
  const card = (fragment: string, blending: THREE.Blending) =>
    plain(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending,
        side: THREE.DoubleSide,
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec2 vUv; void main() { ${fragment} }`,
      })
    );
  return {
    oak: std({ map: t.oak, color: dark ? rgb(0.95, 0.86, 0.78) : rgb(1.08, 1.05, 1.14), roughness: 0.6 }),
    walnut: std({ map: t.oak, color: dark ? rgb(0.3, 0.2, 0.14) : rgb(1.08, 1.03, 1.08), roughness: 0.55 }),
    cane: std({ map: t.jute, color: dark ? rgb(0.86, 0.72, 0.52) : rgb(1.05, 0.95, 0.82) }, 0.22),
    linen: std({ map: t.plaster, color: '#f3ebdd', roughness: 1 }, 0.9),
    throw: std({ map: t.cloth, color: dark ? '#b4673f' : '#9aa38a', roughness: 1 }, 0.35),
    accent: std({ map: t.cloth, color: dark ? '#46604c' : '#9dab8b', roughness: 1 }, 0.3),
    green: std({ map: t.cloth, color: dark ? '#4d6751' : '#efe4d2', roughness: 1 }, 0.35),
    curtain: std({ map: t.cloth, color: '#e6d6bb', roughness: 1, side: THREE.DoubleSide }, 0.4),
    rug: std({ map: t.cloth, color: '#f8ead4', roughness: 1 }, 0.5),
    rugLine: std({ map: t.cloth, color: dark ? '#b9775a' : '#b3bca4', roughness: 1 }, 0.5),
    jute: std({ map: t.jute, roughness: 1 }, 0.5),
    stone: std({ map: t.plaster, color: dark ? '#d8c2a2' : '#efe5d6', roughness: 0.45 }, 1.6),
    clay: std({ map: t.plaster, color: '#dccab0', roughness: 0.95 }, 0.5),
    terracotta: std({ map: t.plaster, color: dark ? '#c27b55' : '#dccaae', roughness: 0.95 }, 0.5),
    glaze: std({ color: dark ? '#38503f' : '#90a088', roughness: 0.4 }),
    copper: std({ color: '#8a5236', roughness: 0.4, metalness: 0.4, side: THREE.DoubleSide }),
    black: std({ color: '#211d1a', roughness: 0.5 }),
    trunk: std({ color: '#75604a' }),
    mirror: new THREE.MeshStandardMaterial({ color: '#dfe8ea', roughness: 0.05, metalness: 0.9 }),
    water: std({ color: '#a7d3d4', roughness: 0.08 }),
    blade: std({ color: '#456b3a', roughness: 0.5, side: THREE.DoubleSide }),
    rattan: std({ map: t.oak, color: rgb(1.06, 0.96, 0.88), roughness: 0.7, emissive: '#ffb060', emissiveIntensity: 0.1 }),
    shade: std({ color: '#fbeed6', roughness: 1, side: THREE.DoubleSide, emissive: '#ffcf92', emissiveIntensity: 0.55 }),
    fire: plain(new THREE.MeshBasicMaterial({ color: '#ffa23c' })),
    bulb: plain(new THREE.MeshBasicMaterial({ color: '#fff2d8' })),
    leaf: std({ color: dark ? '#64774c' : '#7c8c60', roughness: 0.7, side: THREE.DoubleSide }),
    leafDark: std({ color: dark ? '#4b603b' : '#5f734a', roughness: 0.7, side: THREE.DoubleSide }),
    painting,
    /** Soft dark patch where furniture meets the floor */
    contact: card(
      'vec2 e = smoothstep(0.0, 0.3, vUv) * smoothstep(1.0, 0.7, vUv); gl_FragColor = vec4(0.10, 0.06, 0.03, 0.5 * e.x * e.y);',
      THREE.NormalBlending
    ),
    /** Lamp light on a wall */
    glow: card(
      'float d = min(1.0, length(vUv - 0.5) * 2.0); gl_FragColor = vec4(vec3(1.0, 0.78, 0.48) * pow(1.0 - d, 2.0) * 0.42, 1.0);',
      THREE.AdditiveBlending
    ),
    /** Hidden light strip washing down a wall */
    wash: card('gl_FragColor = vec4(vec3(1.0, 0.86, 0.64) * pow(vUv.y, 2.6) * 0.34, 1.0);', THREE.AdditiveBlending),
  };
}

const cache = new Map<string, THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = cache.get(key);
  if (!g) cache.set(key, (g = make()));
  return g;
}

/** Stuffed cushion: full in the middle, pinched at the corners. Stands in the XY plane */
const pillowGeo = () =>
  cached('pillow', () => {
    const g = new THREE.SphereGeometry(1, 28, 18);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getY(i), p.getX(i));
      const r = Math.min(1, Math.hypot(p.getX(i), p.getY(i)));
      const c = Math.cos(a);
      const s = Math.sin(a);
      const edge = 1 / Math.pow(Math.pow(Math.abs(c), 7) + Math.pow(Math.abs(s), 7), 1 / 7);
      const pinch = 1 - 0.07 * (1 - Math.pow(Math.sin(2 * a), 2));
      const full = Math.pow(1 - Math.pow(r, 3.2), 0.6);
      p.setXYZ(i, (c * r * edge * pinch) / 2, (s * r * edge * pinch) / 2, (Math.sign(p.getZ(i)) * full) / 2);
    }
    g.computeVertexNormals();
    return g;
  });

/** Cloth over a block w wide and d long, hanging down on both sides and at the foot (+Z) */
function clothGeo(w: number, d: number, drop: number, seed: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w + drop * 2, d + drop, 44, 30);
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0, drop / 2);
  const p = g.attributes.position;
  const bend = (over: number) => (over > 0 ? over : 0);
  for (let i = 0; i < p.count; i++) {
    const a = p.getX(i);
    const b = p.getZ(i);
    const ox = bend(Math.abs(a) - w / 2);
    const oz = bend(b - d / 2);
    const down = Math.max(ox, oz);
    const fold = (down / drop) * 0.035 * (Math.sin((ox > oz ? b : a) * 13 + seed) + 0.6 * Math.sin((ox > oz ? b : a) * 29 + seed));
    const x = Math.sign(a) * (Math.min(Math.abs(a), w / 2) + (ox > 0 ? 0.02 + fold : 0));
    const z = Math.min(b, d / 2) + (oz > 0 ? 0.02 + fold : 0);
    const soft = 0.012 * Math.sin(a * 5.1 + seed) * Math.sin(b * 4.3 + seed);
    p.setXYZ(i, x, soft - down, z);
  }
  g.computeVertexNormals();
  return g;
}

interface Greenery {
  wood: THREE.BufferGeometry;
  light: THREE.BufferGeometry;
  shade: THREE.BufferGeometry;
}

/** One pointed leaf, folded along its rib, growing from `at` towards `dir` */
function leafTriangles(out: number[], at: THREE.Vector3, dir: THREE.Vector3, len: number, wide: number, roll: number) {
  const side = new THREE.Vector3(0, 1, 0).cross(dir);
  if (side.lengthSq() < 0.001) side.set(1, 0, 0);
  side.normalize().applyAxisAngle(dir, roll);
  const up = dir.clone().cross(side).normalize();
  const mid = at.clone().addScaledVector(dir, len * 0.42).addScaledVector(up, -wide * 0.22);
  const tip = at.clone().addScaledVector(dir, len).addScaledVector(up, -len * 0.1);
  const l = mid.clone().addScaledVector(side, wide / 2).addScaledVector(up, wide * 0.3);
  const r = mid.clone().addScaledVector(side, -wide / 2).addScaledVector(up, wide * 0.3);
  for (const p of [at, l, mid, mid, l, tip, at, mid, r, mid, tip, r]) out.push(p.x, p.y, p.z);
}

/** Twigs with separate leaves, starting at the origin */
function twigs(paths: THREE.Vector3[][], leaves: number, len: number, wide: number, thick: number, from: number, seed: number): Greenery {
  const rnd = seeded(seed);
  const light: number[] = [];
  const shade: number[] = [];
  const wood: THREE.BufferGeometry[] = [];
  paths.forEach((pts) => {
    const curve = new THREE.CatmullRomCurve3(pts);
    wood.push(new THREE.TubeGeometry(curve, 7, thick, 4));
    for (let i = 0; i < leaves; i++) {
      const t = from + ((1 - from) * (i + 0.6)) / leaves;
      const dir = curve.getTangent(Math.min(1, t));
      const out = new THREE.Vector3(Math.cos(i * 2.6), 0.25, Math.sin(i * 2.6)).addScaledVector(dir, i === leaves - 1 ? 4 : 0.75).normalize();
      leafTriangles(rnd() < 0.45 ? shade : light, curve.getPoint(Math.min(1, t)), out, len * (0.7 + rnd() * 0.5), wide * (0.8 + rnd() * 0.4), (rnd() - 0.5) * 1.2);
    }
  });
  const leafGeo = (values: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(values, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((values.length / 3) * 2), 2));
    g.computeVertexNormals();
    return g;
  };
  return { wood: mergeGeometries(wood), light: leafGeo(light), shade: leafGeo(shade) };
}

const greens = new Map<string, Greenery>();
/** Cut branches for a vase, h high */
function bouquet(h: number): Greenery {
  const key = `bouquet${h}`;
  if (!greens.has(key)) {
    const rnd = seeded(Math.round(h * 1000));
    const paths = Array.from({ length: h > 0.4 ? 9 : 6 }, (_, i) => {
      const a = i * 2.39996;
      const lean = 0.16 + rnd() * 0.5;
      const tall = h * (0.72 + rnd() * 0.5);
      const p = (t: number, bow: number) =>
        new THREE.Vector3(Math.cos(a + bow * 0.4) * lean * tall * Math.pow(t, 1.25), tall * t, Math.sin(a + bow * 0.4) * lean * tall * Math.pow(t, 1.25));
      return [p(0, 0), p(0.35, rnd()), p(0.7, rnd()), p(1, rnd())];
    });
    greens.set(key, twigs(paths, h > 0.4 ? 13 : 8, 0.045 + h * 0.055, 0.022 + h * 0.028, 0.0028, 0.3, 9));
  }
  return greens.get(key)!;
}
/** Airy crown of a small olive tree, centred on the origin */
function oliveCrown(): Greenery {
  if (!greens.has('olive')) {
    const rnd = seeded(63);
    const paths = Array.from({ length: 44 }, (_, i) => {
      const y = 1 - (1.62 * (i + 0.5)) / 44;
      const a = i * 2.39996;
      const ring = Math.sqrt(1 - y * y);
      const reach = 0.3 + rnd() * 0.15;
      const end = new THREE.Vector3(Math.cos(a) * ring * reach, y * reach * 1.05, Math.sin(a) * ring * reach);
      return [new THREE.Vector3(0, -0.24, 0), end.clone().multiplyScalar(0.45).add(new THREE.Vector3(0, -0.06, 0)), end];
    });
    greens.set('olive', twigs(paths, 13, 0.075, 0.019, 0.003, 0.35, 14));
  }
  return greens.get('olive')!;
}

export function curtainGeo(w: number, h: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h, 60, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    p.setZ(i, 0.055 * Math.sin(x * 34) + 0.02 * Math.sin(x * 13));
  }
  g.computeVertexNormals();
  return g;
}

function lathe(points: Array<[number, number]>, seg = 28): THREE.BufferGeometry {
  const curve = new THREE.SplineCurve(points.map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.LatheGeometry(curve.getPoints(22).map((v) => new THREE.Vector2(Math.max(0.001, v.x), v.y)), seg);
}

const VASES: Record<string, Array<[number, number]>> = {
  round: [[0.5, 0], [0.86, 0.2], [1, 0.46], [0.78, 0.75], [0.4, 0.9], [0.44, 1], [0.36, 0.97]],
  tall: [[0.55, 0], [0.86, 0.35], [1, 0.62], [0.72, 0.86], [0.46, 0.93], [0.52, 1], [0.42, 0.97]],
  pot: [[0.7, 0], [0.86, 0.3], [0.97, 0.75], [1, 1], [0.92, 1], [0.88, 0.9]],
};

export interface Space {
  side: number;
  hw: number;
  hd: number;
  /** z of the inner wall face */
  back: number;
}

export function createDecorator(b: Batch, m: FurnitureMaterials, y: number, ceiling: number, roomId = '') {
  const contact = (x: number, z: number, w: number, d: number, ry = 0) =>
    b.at(x, y + 0.034, z, ry, () => b.add(m.contact, new THREE.PlaneGeometry(w + 0.42, d + 0.42), 0, 0, 0, -Math.PI / 2));

  const green = (g: Greenery, x: number, gy: number, z: number, turn = x * 3 + z) => {
    b.add(m.trunk, g.wood, x, gy, z, 0, turn);
    b.add(m.leaf, g.light, x, gy, z, 0, turn);
    b.add(m.leafDark, g.shade, x, gy, z, 0, turn);
  };
  const branches = (x: number, by: number, z: number, h: number) => green(bouquet(h), x, by, z);
  const vase = (x: number, vy: number, z: number, r: number, h: number, mat: THREE.Material = m.clay, stems = 0, kind = 'round') => {
    b.add(mat, lathe(VASES[kind].map(([px, py]) => [px * r, py * h])), x, vy, z);
    if (stems) branches(x, vy + h * 0.8, z, stems * 1.12);
  };
  const tree = (x: number, z: number, h = 1.7) => {
    contact(x, z, 0.4, 0.4);
    b.add(m.linen, lathe(VASES.pot.map(([px, py]) => [px * 0.21, py * 0.42])), x, y, z);
    // Slim, slightly crooked trunk under a loose crown
    const top = h - 0.42;
    const stem = [[0, 0.36, 0], [0.025, 0.36 + (top - 0.36) * 0.35, 0.01], [-0.02, 0.36 + (top - 0.36) * 0.7, -0.015], [0, top, 0]];
    b.add(m.trunk, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(stem.map(([px, py, pz]) => new THREE.Vector3(px, py, pz))), 14, 0.013, 6), x, y, z);
    green(oliveCrown(), x, y + top + 0.2, z);
  };
  /** Broad curved leaves */
  const banana = (x: number, z: number, h = 1.9) => {
    contact(x, z, 0.5, 0.5);
    b.add(m.glaze, lathe(VASES.pot.map(([px, py]) => [px * 0.25, py * 0.46])), x, y, z);
    for (let i = 0; i < 11; i++) {
      const len = 0.46 + (i % 4) * 0.09;
      const inner = i < 5;
      const stemH = (h - 0.46) * (inner ? 0.62 + (i % 3) * 0.1 : 0.32 + (i % 3) * 0.12);
      const lean = inner ? 0.12 : 0.3;
      const g = new THREE.PlaneGeometry(1, 1, 8, 12);
      const p = g.attributes.position;
      const bend = inner ? 0.75 : 1.5;
      for (let j = 0; j < p.count; j++) {
        const v = p.getY(j) + 0.5;
        const u = p.getX(j) * 2;
        const wide = len * 0.27 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.05 + v * 0.95)), 0.62);
        const a = 1.32 - bend * v;
        const along = v * len;
        const px = u * wide;
        // Two halves folded up from the rib, with a gently waved edge
        const lift = Math.abs(u) * wide * 0.42 + Math.sin(v * 17 + i) * 0.012 * Math.abs(u);
        p.setXYZ(j, px, along * Math.sin(a + bend * v * 0.45) + lift * 0.6, along * Math.cos(a + bend * v * 0.45) + lift * 0.35);
      }
      g.computeVertexNormals();
      b.at(x, y, z, i * 2.39996 + 0.5, () => {
        const reach = lean * stemH;
        const stem = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.38, 0.02), new THREE.Vector3(0, 0.38 + stemH * 0.55, reach * 0.35), new THREE.Vector3(0, 0.4 + stemH, reach)]);
        b.add(m.leafDark, new THREE.TubeGeometry(stem, 8, 0.0095, 5), 0, 0, 0);
        b.add(m.blade, g, 0, 0.4 + stemH, reach);
      });
    }
  };

  /** Woven lamp made of real rings, so light and shadow pass through */
  const pendant = (x: number, z: number, drop: number, r: number, shape: 'disc' | 'dome' = 'disc') => {
    const h = shape === 'disc' ? r * 0.82 : r * 0.95;
    const top = y + ceiling - drop;
    b.rod(m.black, 0.005, drop, x, y + ceiling - drop / 2, z, 0, 0, 0.005, 5);
    b.rod(m.black, 0.045, 0.05, x, y + ceiling - 0.02, z, 0, 0, 0.045, 12);
    b.rod(m.black, 0.028, 0.07, x, top, z, 0, 0, 0.028, 10);
    const n = Math.round(9 + r * 16);
    const radius = (t: number) =>
      shape === 'disc' ? r * Math.pow(Math.sin(Math.PI * (0.09 + t * 0.78)), 0.72) : r * Math.pow(Math.sin(Math.PI * 0.5 * (0.1 + t * 0.9)), 0.8);
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      b.add(m.rattan, new THREE.TorusGeometry(radius(t), 0.0065, 4, 40), x, top - t * h, z, Math.PI / 2);
    }
    const ribs = 18;
    for (let k = 0; k < ribs; k++) {
      const pts = Array.from({ length: 8 }, (_, i) => new THREE.Vector3(radius(i / 7), -(i / 7) * h, 0));
      b.add(m.rattan, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.004, 4), x, top, z, 0, (k / ribs) * Math.PI * 2);
    }
    b.add(m.bulb, new THREE.SphereGeometry(Math.min(0.09, r * 0.24), 14, 10), x, top - h * 0.5, z);
  };
  const tableLamp = (x: number, ly: number, z: number, size = 1) => {
    b.add(m.glaze, lathe(VASES.round.map(([px, py]) => [px * 0.1 * size, py * 0.2 * size])), x, ly, z);
    b.add(m.shade, new THREE.CylinderGeometry(0.1 * size, 0.15 * size, 0.19 * size, 24, 1, true), x, ly + 0.31 * size, z);
  };
  const tripod = (x: number, z: number) => {
    for (let i = 0; i < 3; i++) {
      const a = i * 2.094 + 0.4;
      b.rod(m.oak, 0.013, 1.22, x + Math.cos(a) * 0.15, y + 0.6, z + Math.sin(a) * 0.15, -Math.sin(a) * 0.2, Math.cos(a) * 0.2);
      contact(x + Math.cos(a) * 0.27, z + Math.sin(a) * 0.27, 0.02, 0.02);
    }
    b.add(m.shade, new THREE.CylinderGeometry(0.2, 0.25, 0.36, 28, 1, true), x, y + 1.36, z);
  };
  /** Small light on a wall. Faces +Z before turning */
  const sconce = (x: number, sy: number, z: number, ry: number) =>
    b.at(x, sy, z, ry, () => {
      b.soft(m.shade, 0.13, 0.2, 0.08, 0, 0, 0.05, 0.02);
      b.add(m.glow, new THREE.PlaneGeometry(0.9, 1.5), 0, 0, 0.012);
    });
  /** Slim black spot on a cord */
  const spot = (x: number, z: number, drop: number) => {
    b.rod(m.black, 0.004, drop, x, y + ceiling - drop / 2, z, 0, 0, 0.004, 4);
    b.rod(m.black, 0.034, 0.15, x, y + ceiling - drop, z, 0, 0, 0.034, 12);
    b.rod(m.bulb, 0.026, 0.01, x, y + ceiling - drop - 0.08, z, 0, 0, 0.026, 12);
  };

  const rug = (x: number, z: number, w: number, d: number, ry = 0) =>
    b.at(x, y, z, ry, () => {
      b.box(m.rug, w, 0.018, d, 0, 0.01, 0);
      for (const e of [-1, 1]) {
        b.box(m.rugLine, w - 0.3, 0.004, 0.035, 0, 0.021, e * (d / 2 - 0.17));
        b.box(m.rugLine, 0.035, 0.004, d - 0.3, e * (w / 2 - 0.17), 0.021, 0);
      }
    });
  const juteRug = (x: number, z: number, w: number, d: number) => b.box(m.jute, w, 0.02, d, x, y + 0.012, z);
  const pillow = (mat: THREE.Material, x: number, py: number, z: number, w: number, h: number, lean = -0.4, ry = 0, rz = 0, thick = 0.2) => {
    const g = pillowGeo().clone();
    g.scale(w, h, thick);
    b.at(x, py, z, ry, () => b.add(mat, g, 0, 0, 0, lean, 0, rz));
  };
  const pouf = (mat: THREE.Material, x: number, z: number, r: number, h: number) => {
    contact(x, z, r * 1.7, r * 1.7);
    const g = new THREE.SphereGeometry(1, 28, 18);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const v = p.getY(i);
      const k = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(v), 3.4)), 0.42) / Math.max(0.001, Math.sqrt(1 - Math.min(0.9999, v * v)));
      p.setXYZ(i, p.getX(i) * k * r, (v * h) / 2, p.getZ(i) * k * r);
    }
    g.computeVertexNormals();
    b.add(mat, g, x, y + h / 2, z);
  };

  // Facing +Z before turning
  const armchair = (x: number, z: number, ry: number) => {
    contact(x, z, 0.75, 0.75, ry);
    b.at(x, y, z, ry, () => {
      const wood = m.walnut;
      for (const lx of [-0.34, 0.34]) {
        b.rod(wood, 0.021, 0.62, lx, 0.31, 0.34, -0.05, 0, 0.017);
        b.rod(wood, 0.021, 0.92, lx, 0.44, -0.4, -0.24, 0, 0.017);
        b.soft(wood, 0.06, 0.03, 0.82, lx, 0.62, -0.04, 0.014, 0.05);
        b.rod(wood, 0.014, 0.74, lx, 0.3, 0, Math.PI / 2 - 0.05);
      }
      for (const [ly, lz] of [[0.27, 0.33], [0.24, -0.32], [0.86, -0.5]]) b.rod(wood, 0.016, 0.68, 0, ly, lz, 0, Math.PI / 2);
      b.soft(m.green, 0.62, 0.13, 0.68, 0, 0.37, 0.03, 0.05, -0.08);
      b.soft(m.green, 0.62, 0.66, 0.12, 0, 0.7, -0.36, 0.05, -0.24);
    });
  };
  const diningChair = (x: number, z: number, ry: number, seat = 0.45) => {
    contact(x, z, 0.36, 0.36, ry);
    b.at(x, y, z, ry, () => {
      const top = seat + (seat > 0.55 ? 0.24 : 0.29);
      for (const lx of [-0.2, 0.2]) {
        b.rod(m.walnut, 0.018, seat, lx * 1.08, seat / 2, 0.19, -0.05, lx * 0.3, 0.013);
        b.rod(m.walnut, 0.018, top, lx * 1.12, top / 2, -0.17, 0.05, lx * 0.18, 0.013);
      }
      if (seat > 0.55) for (const lz of [-0.18, 0.2]) b.rod(m.walnut, 0.011, 0.42, 0, 0.22, lz, 0, Math.PI / 2);
      b.soft(m.walnut, 0.47, 0.035, 0.43, 0, seat, 0, 0.016);
      b.soft(m.cane, 0.4, 0.03, 0.36, 0, seat + 0.012, 0.005, 0.014);
      // Bent back rail that turns into short arms
      const pts = [[-0.27, 0.12], [-0.27, -0.06], [-0.17, -0.22], [0, -0.265], [0.17, -0.22], [0.27, -0.06], [0.27, 0.12]];
      const rail = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([px, pz]) => new THREE.Vector3(px, 0, pz))), 24, 0.021, 7);
      rail.scale(1, 1.9, 1);
      b.add(m.walnut, rail, 0, top + 0.01, 0);
    });
  };
  const cabinet = (x: number, z: number, ry: number, len: number, h = 0.62) => {
    contact(x, z, ry ? 0.42 : len, ry ? len : 0.42);
    b.at(x, y, z, ry, () => {
      const body = h - 0.17;
      const cy = 0.17 + body / 2;
      b.soft(m.walnut, len, body, 0.42, 0, cy, 0, 0.012);
      const n = Math.max(2, Math.round(len / 0.55));
      const w = (len - 0.06) / n;
      for (let i = 0; i < n; i++) {
        const px = -len / 2 + 0.03 + w * (i + 0.5);
        b.box(m.walnut, w - 0.012, body - 0.06, 0.02, px, cy, 0.213);
        b.box(m.cane, w - 0.1, body - 0.15, 0.012, px, cy, 0.221);
        b.rod(m.black, 0.009, 0.05, px + (i % 2 ? -1 : 1) * (w / 2 - 0.035), cy, 0.232);
      }
      for (const lx of [-len / 2 + 0.1, len / 2 - 0.1]) for (const lz of [-0.15, 0.15]) b.rod(m.walnut, 0.018, 0.18, lx, 0.09, lz, 0, 0, 0.012);
    });
  };
  const art = (x: number, py: number, z: number, ry: number, w: number, ratio = 0.62) =>
    b.at(x, py, z, ry, () => {
      const h = w * ratio;
      const f = 0.045;
      for (const e of [-1, 1]) {
        b.box(m.walnut, w + f * 2, f, 0.045, 0, (e * (h + f)) / 2, 0.024);
        b.box(m.walnut, f, h, 0.045, (e * (w + f)) / 2, 0, 0.024);
      }
      b.add(m.painting, paintingGeometry(roomId, w, h), 0, 0, 0.018);
    });
  /** Set in the wall, seen from both sides */
  const door = (x: number, z: number) =>
    b.at(x, y, z, 0, () => {
      b.box(m.oak, 0.92, 2.14, 0.17, 0, 1.07, 0);
      for (const e of [-1, 1]) b.box(m.oak, 0.075, 2.21, 0.21, e * 0.5, 1.105, 0);
      b.box(m.oak, 1.07, 0.075, 0.21, 0, 2.17, 0);
      for (const e of [-1, 1]) {
        b.box(m.black, 0.012, 2.12, 0.176, e * 0.456, 1.06, 0);
        b.rod(m.black, 0.01, 0.13, 0.33, 1.02, e * 0.13, 0, Math.PI / 2);
      }
    });
  const curtain = (x: number, z: number, ry: number, w: number, h = ceiling - 0.05) =>
    b.at(x, y, z, ry, () => b.add(m.curtain, curtainGeo(w, h), 0, h / 2 + 0.02, 0));

  // Head at -Z, z is the wall it stands against
  const bed = (x: number, z: number, ry: number, w: number, opts: { poster?: boolean; tables?: boolean; single?: boolean } = {}) => {
    b.at(x, y, z, ry, () => {
      b.at(0, 0.034, 1.12, 0, () => b.add(m.contact, new THREE.PlaneGeometry(w + 0.8, 2.75), 0, 0, 0, -Math.PI / 2));
      b.soft(m.walnut, w - 0.03, 0.16, 2.0, 0, 0.23, 1.1, 0.02);
      for (const lx of [-w / 2 + 0.06, w / 2 - 0.06]) for (const lz of [0.2, 2.06]) b.rod(m.walnut, 0.028, 0.2, lx, 0.1, lz);
      b.soft(m.linen, w, 0.26, 2.02, 0, 0.42, 1.1, 0.09);
      b.add(m.linen, clothGeo(w + 0.07, 1.46, 0.33, 1.3), 0, 0.575, 1.41);
      const fold = clothGeo(w + 0.09, 0.3, 0.2, 2.2);
      b.add(m.linen, fold, 0, 0.59, 0.86);
      b.add(m.throw, clothGeo(w + 0.17, 0.62, 0.36, 1.3), 0, 0.6, opts.single ? 1.62 : 1.5);
      // Headboard: frame with cane panels
      const hh = opts.single ? 0.86 : 1.06;
      for (const lx of [-w / 2 - 0.05, w / 2 + 0.05]) b.soft(m.walnut, 0.06, hh, 0.06, lx, hh / 2, 0.05, 0.02);
      for (const ly of [0.42, hh - 0.03]) b.soft(m.walnut, w + 0.16, 0.06, 0.05, 0, ly, 0.05, 0.02);
      b.box(m.cane, w + 0.04, hh - 0.46, 0.016, 0, (hh + 0.4) / 2, 0.045);
      if (!opts.single) b.box(m.walnut, 0.05, hh - 0.44, 0.04, 0, (hh + 0.4) / 2, 0.05);
      const sides = opts.single ? [0] : [-w / 4, w / 4];
      for (const px of sides) {
        pillow(m.linen, px, 0.84, 0.23, 0.68, 0.52, -0.32, 0, 0.02);
        pillow(m.linen, px * 0.96, 0.79, 0.42, 0.58, 0.44, -0.5, 0, -0.03);
      }
      pillow(m.accent, opts.single ? 0.05 : -0.05, 0.74, 0.6, 0.48, 0.3, -0.62, 0.08, 0.04, 0.15);
      if (opts.tables) {
        for (const e of [-1, 1]) {
          const nx = e * (w / 2 + 0.42);
          b.at(nx, 0.034, 0.3, 0, () => b.add(m.contact, new THREE.PlaneGeometry(0.85, 0.8), 0, 0, 0, -Math.PI / 2));
          b.soft(m.walnut, 0.5, 0.42, 0.42, nx, 0.29, 0.27, 0.014);
          b.box(m.black, 0.46, 0.006, 0.43, nx, 0.32, 0.272);
          for (const lx of [-0.19, 0.19]) for (const lz of [0.12, 0.42]) b.rod(m.walnut, 0.014, 0.09, nx + lx, 0.045, lz);
          b.add(m.glow, new THREE.PlaneGeometry(1.5, 1.6), nx, 0.98, 0.016);
        }
      }
      if (opts.poster) {
        const px = w / 2 + 0.09;
        const t = 0.042;
        for (const cz of [0.06, 2.2]) {
          for (const cx of [-px, px]) b.box(m.black, t, 2.12, t, cx, 1.06, cz);
          b.box(m.black, px * 2 + t, t, t, 0, 2.12, cz);
        }
        for (const cx of [-px, px]) {
          b.box(m.black, t, t, 2.14, cx, 2.12, 1.13);
          b.at(cx * 0.97, 0, 0.3, Math.PI / 2, () => b.add(m.curtain, curtainGeo(0.42, 2.02), 0, 1.05, 0));
        }
      }
    });
    if (opts.tables) for (const e of [-1, 1]) b.at(x, y, z, ry, () => tableLampAt(e * (w / 2 + 0.42), 0.5, 0.27));
  };
  // Lamp in already-moved coordinates, where the floor is 0
  const tableLampAt = (x: number, ly: number, z: number) => {
    b.add(m.terracotta, lathe(VASES.round.map(([px, py]) => [px * 0.12, py * 0.21])), x, ly, z);
    b.add(m.shade, new THREE.CylinderGeometry(0.12, 0.17, 0.21, 24, 1, true), x, ly + 0.33, z);
  };
  const books = (x: number, by: number, z: number, ry = 0.2) => {
    b.at(x, by, z, ry, () => {
      b.box(m.terracotta, 0.3, 0.028, 0.21, 0, 0.014, 0);
      b.box(m.linen, 0.26, 0.026, 0.19, 0.01, 0.041, 0, 0, 0.15);
    });
  };
  const candle = (x: number, cy: number, z: number, h = 0.09) => {
    b.rod(m.linen, 0.03, h, x, cy + h / 2, z, 0, 0, 0.03, 14);
    b.add(m.fire, new THREE.ConeGeometry(0.007, 0.03, 6), x, cy + h + 0.02, z);
  };
  const bowl = (mat: THREE.Material, x: number, by: number, z: number, r: number) =>
    b.add(mat, lathe([[0.3 * r, 0], [0.75 * r, 0.16 * r], [r, 0.52 * r], [0.93 * r, 0.52 * r], [0.6 * r, 0.16 * r], [0.01, 0.1 * r]]), x, by, z);

  return {
    contact, branches, vase, tree, banana, pendant, tableLamp, tripod, sconce, spot, rug, juteRug, pillow, pouf,
    armchair, diningChair, cabinet, art, door, curtain, bed, books, candle, bowl,
  };
}

function bathTub(b: Batch, m: FurnitureMaterials, x: number, y: number, z: number, lx: number, lz: number) {
  const tub = lathe([[0.62, 0], [0.8, 0.14], [0.94, 0.42], [1, 0.58], [0.95, 0.6], [0.88, 0.5], [0.72, 0.16], [0.01, 0.12]], 40);
  tub.scale(lx, 1, lz);
  tub.computeVertexNormals();
  b.add(m.stone, tub, x, y, z);
  const water = new THREE.CylinderGeometry(0.86, 0.86, 0.01, 36);
  water.scale(lx, 1, lz);
  b.add(m.water, water, x, y + 0.44, z);
}

/** Tall black tap standing on the floor; the spout points along -side */
function floorTap(b: Batch, m: FurnitureMaterials, x: number, y: number, z: number, ry: number) {
  b.at(x, y, z, ry, () => {
    b.rod(m.black, 0.016, 1.0, 0, 0.5, 0);
    b.rod(m.black, 0.013, 0.26, 0.12, 0.99, 0, 0, Math.PI / 2);
    b.rod(m.black, 0.013, 0.08, 0.24, 0.96, 0);
    b.rod(m.black, 0.012, 0.16, 0, 0.8, 0.06, Math.PI / 2);
  });
}

export function furnishRoom(b: Batch, m: FurnitureMaterials, room: RoomData, y: number, ceiling: number, sp: Space) {
  const { side: s, hw, hd, back } = sp;
  const k = createDecorator(b, m, y, ceiling, room.id);
  const outer = hw - 0.3; // inside face of the side wall
  const wallTurn = -s * (Math.PI / 2); // things on the side wall face the room
  const midZ = (back + hd) / 2;

  switch (room.feature) {
    case 'daybed': {
      // Chaise beside the glass, tripod lamp, linen chairs
      const cx = s * 2.35;
      const cz = hd - 1.75;
      k.rug(s * 3.5, midZ + 0.2, 3.4, 2.7);
      k.contact(cx, cz, 0.95, 2.1, s * 0.72);
      b.at(cx, y, cz, s * 0.72, () => {
        b.soft(m.oak, 0.88, 0.07, 2.02, 0, 0.24, 0, 0.02);
        for (const lx of [-0.38, 0.38]) for (const lz of [-0.93, 0.93]) b.rod(m.oak, 0.028, 0.5, lx, 0.25, lz, 0, 0, 0.022);
        b.soft(m.linen, 0.84, 0.2, 1.92, 0, 0.37, 0.02, 0.08);
        b.soft(m.linen, 0.84, 0.2, 0.62, 0, 0.55, -0.72, 0.08, 0.62);
        const roll = new THREE.CapsuleGeometry(0.1, 0.66, 6, 16);
        b.add(m.linen, roll, 0, 0.8, -0.9, 0, 0, Math.PI / 2);
        k.pillow(m.accent, 0.12, 0.8 - 0, -0.62, 0.42, 0.42, -0.7, 0.2, 0, 0.16);
        const thr = clothGeo(0.9, 0.42, 0.3, 3);
        b.add(m.throw, thr, 0, 0.485, 0.35);
      });
      k.tripod(s * 1.1, hd - 2.5);
      k.contact(s * 3.7, hd - 2.0, 0.42, 0.42);
      b.soft(m.linen, 0.44, 0.36, 0.44, s * 3.7, y + 0.18, hd - 2.0, 0.06);
      k.books(s * 3.7, y + 0.37, hd - 2.0);
      k.armchair(s * (outer - 1.35), midZ + 0.75, -s * 0.9);
      k.armchair(s * (outer - 1.5), midZ - 0.65, -s * 1.2);
      k.cabinet(s * (outer - 1.9), back + 0.24, 0, 2.3);
      k.vase(s * (outer - 1.2), y + 0.62, back + 0.24, 0.17, 0.3, m.clay, 0.55);
      k.books(s * (outer - 2.3), y + 0.62, back + 0.24, 0);
      k.art(s * (outer - 1.9), y + 1.62, back + 0.01, 0, 1.5);
      k.tree(s * (outer - 0.45), hd - 0.75, 1.85);
      k.door(s * 1.0, back - 0.07);
      k.sconce(s * 2.0, y + 1.75, back, 0);
      break;
    }
    case 'fireplace': {
      const fx = s * (outer - 1.0);
      const fz = hd - 1.2;
      k.contact(fx, fz, 1.5, 1.5);
      b.add(m.stone, lathe([[0.6, 0], [0.7, 0.05], [0.72, 0.2], [0.68, 0.3], [0.52, 0.31], [0.46, 0.22], [0.01, 0.2]], 40), fx, y, fz);
      b.add(m.copper, lathe([[0.52, 0], [0.5, 0.05], [0.36, 0.2], [0.2, 0.42], [0.125, 0.7], [0.11, 1.0], [0.11, ceiling - 1.0]], 36), fx, y + 1.02, fz);
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4;
        const r = 0.05 + (i % 3) * 0.075;
        b.add(m.fire, new THREE.ConeGeometry(0.035, 0.16 + (i % 4) * 0.05, 7), fx + Math.sin(a) * r, y + 0.36, fz + Math.cos(a) * r);
        if (i < 5) b.rod(m.black, 0.035, 0.5, fx, y + 0.27, fz, Math.PI / 2, a);
      }
      k.contact(fx, fz - 1.15, 0.4, 0.4);
      b.add(m.terracotta, lathe(VASES.pot.map(([px, py]) => [px * 0.2, py * 0.3])), fx + s * 0.35, y, fz - 1.15);
      const tx = s * (outer - 2.6);
      const tz = midZ - 0.35;
      k.rug(s * (outer - 3.3), midZ + 0.1, 4.6, 3.7);
      // Oval stone table on a thick foot
      k.contact(tx, tz, 1.3, 0.7);
      const top = new THREE.CylinderGeometry(1, 0.96, 0.075, 48);
      top.scale(1.0, 1, 0.56);
      b.add(m.stone, top, tx, y + 0.4, tz);
      const foot = new THREE.CylinderGeometry(0.5, 0.56, 0.36, 36);
      foot.scale(1.05, 1, 0.62);
      b.add(m.stone, foot, tx, y + 0.18, tz);
      k.vase(tx - s * 0.42, y + 0.44, tz + 0.08, 0.13, 0.22, m.terracotta, 0.26);
      k.books(tx + s * 0.1, y + 0.44, tz - 0.2);
      b.soft(m.walnut, 0.52, 0.03, 0.34, tx + s * 0.18, y + 0.455, tz + 0.16, 0.01, 0, 0.2);
      k.candle(tx + s * 0.08, y + 0.47, tz + 0.18);
      k.candle(tx + s * 0.28, y + 0.47, tz + 0.12, 0.06);
      k.bowl(m.clay, tx + s * 0.55, y + 0.44, tz - 0.05, 0.16);
      k.armchair(s * 2.95, midZ + 0.7, s * 0.22);
      k.armchair(s * 3.05, midZ - 1.05, s * 0.42);
      k.contact(s * 1.85, midZ + 1.0, 0.3, 0.3);
      b.rod(m.walnut, 0.24, 0.028, s * 1.85, y + 0.53, midZ + 1.0, 0, 0, 0.24, 28);
      b.rod(m.black, 0.014, 0.52, s * 1.85, y + 0.26, midZ + 1.0);
      b.rod(m.black, 0.15, 0.015, s * 1.85, y + 0.012, midZ + 1.0, 0, 0, 0.15, 24);
      k.vase(s * 1.85, y + 0.545, midZ + 1.0, 0.045, 0.09, m.glaze);
      k.pendant(tx, tz + 0.2, 0.32, 0.5);
      k.pendant(tx - s * 0.85, tz + 0.75, 0.62, 0.42);
      k.cabinet(s * (hw * 0.55), back + 0.24, 0, 2.8);
      k.art(s * (hw * 0.55), y + 1.65, back + 0.01, 0, 1.8);
      k.vase(s * (hw * 0.55 + 1), y + 0.62, back + 0.24, 0.2, 0.36, m.terracotta, 0.6);
      k.door(s * 1.2, back - 0.07);
      k.tree(s * 0.6, hd - 0.75, 1.8);
      break;
    }
    case 'kitchen':
    case 'dining': {
      const tx = s * (room.feature === 'dining' ? 3.1 : 2.45);
      const tz = hd - 1.75;
      const len = room.feature === 'dining' ? 3.4 : 2.8;
      k.juteRug(tx, tz, len + 0.7, 2.3);
      k.contact(tx, tz, len * 0.8, 0.7);
      b.soft(m.oak, len, 0.05, 0.95, tx, y + 0.74, tz, 0.02);
      b.box(m.oak, len - 0.5, 0.08, 0.08, tx, y + 0.68, tz);
      for (const e of [-1, 1]) for (const f of [-1, 1]) b.rod(m.oak, 0.036, 0.72, tx + e * (len / 2 - 0.28), y + 0.36, tz + f * 0.32, f * 0.1, -e * 0.08, 0.028);
      const seats = room.feature === 'dining' ? 4 : 3;
      for (let i = 0; i < seats; i++) {
        const px = tx + (i - (seats - 1) / 2) * ((len - 0.5) / seats + 0.1);
        k.diningChair(px, tz - 0.72, 0);
        k.diningChair(px, tz + 0.72, Math.PI);
      }
      k.vase(tx + s * 0.55, y + 0.765, tz, 0.12, 0.24, m.clay, 0.3);
      k.bowl(m.oak, tx + s * 0.1, y + 0.765, tz + 0.05, 0.13);
      k.candle(tx - s * 0.3, y + 0.765, tz - 0.04, 0.08);
      k.candle(tx - s * 0.4, y + 0.765, tz + 0.06, 0.11);
      for (const e of [-1, 0, 1]) k.pendant(tx + (e * len) / 3.2, tz, 0.86, 0.29);

      // Run of cupboards under the side window
      const cz = midZ - 0.35;
      const run = hd - back - 1.7;
      const ox = s * (outer - 0.32);
      k.contact(ox, cz, 0.7, run);
      b.box(m.black, 0.52, 0.09, run - 0.02, ox + s * 0.03, y + 0.045, cz);
      b.box(m.oak, 0.62, 0.77, run, ox, y + 0.475, cz);
      const doors = Math.round(run / 0.62);
      for (let i = 1; i < doors; i++) b.box(m.black, 0.006, 0.75, 0.006, ox - s * 0.311, y + 0.47, cz - run / 2 + (i * run) / doors);
      b.box(m.black, 0.006, 0.012, run, ox - s * 0.311, y + 0.845, cz);
      b.box(m.stone, 0.68, 0.04, run + 0.04, ox - s * 0.01, y + 0.88, cz);
      b.box(m.stone, 0.02, 0.12, run, ox + s * 0.31, y + 0.96, cz);
      b.rod(m.black, 0.012, 0.28, ox + s * 0.16, y + 1.04, cz + 0.2);
      b.rod(m.black, 0.01, 0.2, ox + s * 0.07, y + 1.18, cz + 0.2, 0, Math.PI / 2);
      b.soft(m.oak, 0.03, 0.34, 0.24, ox + s * 0.22, y + 1.06, cz + run / 2 - 0.5, 0.01, 0, 0, s * 0.12);
      k.bowl(m.clay, ox, y + 0.9, cz + 0.85, 0.12);
      k.books(ox, y + 0.9, cz - 0.6, 0.1);

      // Stone island with stools on the room side
      const il = Math.min(2.7, run - 0.7);
      const ix = s * (outer - 1.85);
      const iz = cz - 0.45;
      k.contact(ix, iz, 0.95, il);
      b.soft(m.stone, 1.05, 0.06, il + 0.06, ix, y + 0.9, iz, 0.01);
      for (const e of [-1, 1]) b.box(m.stone, 1.0, 0.87, 0.06, ix, y + 0.435, iz + e * (il / 2 - 0.02));
      b.box(m.oak, 0.6, 0.85, il - 0.1, ix + s * 0.19, y + 0.435, iz);
      for (const e of [-0.32, 0, 0.32]) k.diningChair(ix - s * 0.55, iz + e * il, s > 0 ? Math.PI / 2 : -Math.PI / 2, 0.66);
      k.vase(ix + s * 0.05, y + 0.93, iz - il * 0.32, 0.18, 0.28, m.clay, 0.42);
      k.bowl(m.glaze, ix + s * 0.1, y + 0.93, iz + il * 0.18, 0.15);
      for (let i = 0; i < 5; i++) b.add(i % 2 ? m.terracotta : m.cane, new THREE.SphereGeometry(0.042, 12, 8), ix + s * 0.1 + Math.cos(i * 1.3) * 0.06, y + 1.0, iz + il * 0.18 + Math.sin(i * 1.3) * 0.06);
      b.soft(m.walnut, 0.26, 0.02, 0.46, ix - s * 0.1, y + 0.94, iz - 0.08, 0.008, 0, 0.25);
      for (const e of [-0.27, 0.27]) k.pendant(ix, iz + e * il, 0.8, 0.29);
      k.tree(s * (outer - 0.4), hd - 0.6, 1.75);
      k.cabinet(s * 2.6, back + 0.24, 0, 2.2);
      k.art(s * 2.6, y + 1.62, back + 0.01, 0, 1.4);
      k.door(s * (outer - 1.0), back - 0.07);
      break;
    }
    case 'main-bed': {
      const bx = s * 3.05;
      k.rug(bx, back + 1.75, 3.3, 2.2);
      k.bed(bx, back + 0.02, 0, 1.75, { tables: true });
      k.art(bx, y + 1.85, back + 0.01, 0, 1.5, 0.6);
      k.door(s * 0.95, back - 0.07);
      k.door(s * 5.1, back - 0.07);
      k.sconce(s * 5.85, y + 1.75, back, 0);
      k.cabinet(s * (outer - 0.24), back + 1.5, wallTurn, 2.1);
      k.vase(s * (outer - 0.24), y + 0.62, back + 2.15, 0.15, 0.26, m.clay, 0.55);
      k.bowl(m.walnut, s * (outer - 0.24), y + 0.62, back + 1.2, 0.12);
      k.books(s * (outer - 0.24), y + 0.62, back + 0.85, 1.4);
      k.armchair(s * (outer - 1.15), hd - 1.35, -s * 2.4);
      k.pouf(m.linen, s * (outer - 2.1), hd - 1.7, 0.32, 0.38);
      k.tree(s * 0.6, hd - 0.8, 1.75);
      k.spot(bx + s * 1.35, back + 0.5, 1.9);
      k.spot(bx + s * 1.9, back + 1.6, 0.75);
      k.curtain(s * (outer - 0.12), hd - 0.62, Math.PI / 2, 0.55, 2.7);
      break;
    }
    case 'four-poster': {
      const bx = s * 4.7;
      k.rug(bx, back + 2.1, 4.2, 2.7);
      k.bed(bx, back + 0.02, 0, 1.95, { tables: true, poster: true });
      // Tall cabinet, painting and clay vase to the left of the bed
      k.cabinet(s * 1.75, back + 0.24, 0, 1.5, 0.86);
      k.vase(s * 2.05, y + 0.86, back + 0.26, 0.19, 0.34, m.terracotta, 0.6);
      k.art(s * 1.55, y + 1.85, back + 0.01, 0, 1.25, 0.8);
      k.sconce(s * 2.85, y + 1.8, back, 0);
      k.door(s * 6.9, back - 0.07);
      k.sconce(s * 6.15, y + 1.75, back, 0);
      k.cabinet(s * (outer - 0.24), back + 1.9, wallTurn, 2.6, 0.72);
      k.vase(s * (outer - 0.24), y + 0.72, back + 2.7, 0.18, 0.3, m.glaze, 0.5);
      k.bowl(m.walnut, s * (outer - 0.24), y + 0.72, back + 1.4, 0.13);
      k.curtain(s * (outer - 0.1), back + 3.75, Math.PI / 2, 0.6, 2.7);
      // Bench at the foot of the bed
      k.contact(bx, back + 2.75, 1.5, 0.45);
      b.soft(m.accent, 1.5, 0.12, 0.46, bx, y + 0.42, back + 2.75, 0.05);
      b.soft(m.throw, 0.5, 0.05, 0.4, bx + 0.3, y + 0.5, back + 2.75, 0.02);
      for (const e of [-0.65, 0.65]) for (const f of [-0.17, 0.17]) b.rod(m.walnut, 0.02, 0.37, bx + e, y + 0.185, back + 2.75 + f);
      k.armchair(s * (outer - 1.4), hd - 1.5, -s * 0.5);
      k.pouf(m.linen, s * (outer - 2.5), hd - 1.3, 0.34, 0.38);
      k.banana(s * 0.7, hd - 0.8, 1.9);
      k.spot(bx + s * 1.2, back + 1.5, 2.1);
      k.spot(bx + s * 2.2, back + 0.9, 1.5);
      break;
    }
    case 'hanging-chair': {
      k.rug(s * 3.6, midZ + 0.1, 3.0, 2.9);
      // Two single beds with their heads to the side wall
      k.bed(s * (outer - 0.02), hd - 1.35, wallTurn, 1.0, { single: true });
      k.bed(s * (outer - 0.02), back + 0.75, wallTurn, 1.0, { single: true });
      k.art(s * (outer - 0.01), y + 1.62, hd - 1.35, wallTurn, 0.7, 0.72);
      const cz = midZ - 0.35;
      k.cabinet(s * (outer - 0.24), cz, wallTurn, 1.7, 0.6);
      k.tableLamp(s * (outer - 0.24), y + 0.6, cz + 0.66, 1.05);
      k.tableLamp(s * (outer - 0.24), y + 0.6, cz - 0.66, 1.05);
      k.bowl(m.clay, s * (outer - 0.24), y + 0.6, cz + 0.1, 0.11);
      k.pouf(m.linen, s * 3.5, midZ + 0.35, 0.36, 0.42);
      k.pouf(m.linen, s * 3.15, midZ - 0.45, 0.46, 0.38);

      // Egg-shaped cane chair on a rope, opening towards the room
      const cx = s * 1.55;
      const chairZ = hd - 1.35;
      k.contact(cx, chairZ, 0.6, 0.6);
      const facing = s > 0 ? 0.45 : -0.45;
      b.at(cx, y + 1.1, chairZ, Math.PI + facing + (s > 0 ? 0 : 0), () => {
        const R = (t: number) => 0.56 * Math.pow(Math.sin(Math.PI * t), 0.62);
        const H = 1.38;
        const gap = 0.95; // half opening at the front (+Z)
        for (let i = 1; i < 17; i++) {
          const t = i / 17;
          const low = t < 0.34;
          const g = new THREE.TorusGeometry(R(t), 0.0085, 5, 40, low ? Math.PI * 2 : Math.PI * 2 - gap * 2);
          // Arc starts at +X and runs in the ground plane; turn the gap to +Z
          g.rotateX(Math.PI / 2);
          g.rotateY(-(Math.PI / 2 + (low ? 0 : gap)));
          b.add(m.rattan, g, 0, (t - 0.5) * H, 0);
        }
        for (let j = 0; j <= 18; j++) {
          const a = gap + (j / 18) * (Math.PI * 2 - gap * 2);
          const thick = j === 0 || j === 18 ? 0.024 : 0.0075;
          const pts = Array.from({ length: 15 }, (_, i) => {
            const t = i / 14;
            return new THREE.Vector3(Math.sin(a) * R(t), (t - 0.5) * H, Math.cos(a) * R(t));
          });
          b.add(m.rattan, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 30, thick, 6));
        }
        const seat = new THREE.SphereGeometry(0.5, 24, 12);
        seat.scale(1, 0.22, 0.95);
        b.add(m.linen, seat, 0, -0.33, 0.02);
        k.pillow(m.linen, 0, -0.02, -0.26, 0.62, 0.56, -0.24, 0, 0, 0.2);
        k.pillow(m.accent, 0.1, -0.08, -0.08, 0.42, 0.4, -0.38, 0.1, 0.12, 0.15);
      });
      b.rod(m.clay, 0.011, ceiling - 1.78, cx, y + 1.78 + (ceiling - 1.78) / 2, chairZ);
      k.pendant(s * 3.5, midZ + 0.1, 0.5, 0.5, 'dome');
      k.spot(s * 2.6, midZ + 0.9, 0.95);
      k.spot(s * 4.6, midZ + 0.6, 0.6);
      k.curtain(s * (outer - 0.35), hd - 0.42, 0, 0.55, 2.7);
      k.banana(s * 0.42, hd - 0.6, 1.7);
      k.door(s * 1.0, back - 0.07);
      break;
    }
    case 'sea-bath': {
      // Low stone step along the glass with the tub on it
      const px = s * 4.1;
      const pz = hd - 1.45;
      k.contact(px, pz, 4.5, 1.9);
      b.box(m.stone, 4.6, 0.11, 1.95, px, y + 0.055, pz);
      bathTub(b, m, px + s * 0.3, y + 0.11, pz, 0.98, 0.52);
      floorTap(b, m, px + s * 0.75, y + 0.11, pz - 0.72, -Math.PI / 2 + 0.2);
      b.at(px - s * 1.35, y + 0.11, pz - 0.25, 0.1, () => {
        b.soft(m.walnut, 0.52, 0.045, 0.34, 0, 0.45, 0, 0.012);
        for (const e of [-0.22, 0.22]) for (const f of [-0.13, 0.13]) b.rod(m.walnut, 0.018, 0.45, e, 0.225, f);
        for (let i = 0; i < 3; i++) b.soft(m.linen, 0.36, 0.05, 0.25, 0, 0.5 + i * 0.05, 0, 0.022);
      });
      k.candle(px - s * 1.95, y + 0.11, pz - 0.35, 0.14);
      k.candle(px - s * 1.85, y + 0.11, pz - 0.5, 0.08);
      k.candle(px + s * 1.95, y + 0.11, pz - 0.6, 0.12);
      k.banana(s * (outer - 0.6), hd - 0.65, 2.1);
      k.contact(s * (outer - 0.4), hd - 2.6, 0.42, 0.42);
      k.vase(s * (outer - 0.4), y, hd - 2.6, 0.23, 0.52, m.terracotta, 0.62,