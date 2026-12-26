import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { seeded } from './Noise';
import { ResortTextures } from './Textures';

/** Lay textures out in metres, by the direction each face looks */
function worldUV(geo: THREE.BufferGeometry, metres: number, turn: boolean) {
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i));
    const ny = Math.abs(nor.getY(i));
    const nz = Math.abs(nor.getZ(i));
    let u = pos.getX(i);
    let v = pos.getY(i);
    if (ny >= nx && ny >= nz) v = pos.getZ(i);
    else if (nx >= nz) u = pos.getZ(i);
    if (turn) [u, v] = [v, u];
    uv[i * 2] = u / metres;
    uv[i * 2 + 1] = v / metres;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/**
 * Collects many small parts and merges them into one mesh per material.
 * A furnished villa has hundreds of parts but only a handful of draw calls.
 */
export class Batch {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private base = new THREE.Matrix4();

  /** Place everything added inside fn relative to this position and turn */
  at(x: number, y: number, z: number, ry: number, fn: () => void) {
    const saved = this.base.clone();
    this.base.multiply(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z));
    fn();
    this.base.copy(saved);
  }

  add(mat: THREE.Material, geo: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
    g.applyMatrix4(m.premultiply(this.base));
    for (const name of Object.keys(g.attributes)) {
      const keep = name === 'color' ? mat.vertexColors : ['position', 'normal', 'uv'].includes(name);
      if (!keep) g.deleteAttribute(name);
    }
    if (!mat.userData.keepUV) worldUV(g, mat.userData.metres ?? 1, !!mat.userData.turn);
    const list = this.parts.get(mat);
    if (list) list.push(g);
    else this.parts.set(mat, [g]);
  }

  box(mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) {
    this.add(mat, new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz);
  }

  /** Soft-edged box for furniture and cushions */
  soft(mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, r = 0.04, rx = 0, ry = 0, rz = 0) {
    this.add(mat, new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), x, y, z, rx, ry, rz);
  }

  rod(mat: THREE.Material, r: number, h: number, x: number, y: number, z: number, rx = 0, rz = 0, r2 = r, seg = 8) {
    this.add(mat, new THREE.CylinderGeometry(r2, r, h, seg), x, y, z, rx, 0, rz);
  }

  build(group: THREE.Group) {
    this.parts.forEach((list, mat) => {
      const mesh = new THREE.Mesh(mergeGeometries(list), mat);
      mesh.castShadow = !mat.userData.noShadow;
      mesh.receiveShadow = !mat.userData.noReceive;
      group.add(mesh);
      list.forEach((g) => g.dispose());
    });
    this.parts.clear();
  }
}

export const windTime = { value: 0 };

/** Leaves are flat cards lit as if they were round volumes, and they move in the wind */
export function foliageMaterial(map: THREE.Texture, sway: number, alphaTest = 0.4): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({
    map,
    alphaTest,
    side: THREE.DoubleSide,
    vertexColors: true,
  });
  mat.userData.keepUV = true;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = windTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWind;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float windPhase = instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.17;
        #else
          float windPhase = position.x * 0.3;
        #endif
        float windBend = ${sway.toFixed(4)} * max(position.y, 0.0);
        transformed.x += sin(uWind * 1.1 + windPhase + position.y * 0.4) * windBend;
        transformed.z += cos(uWind * 0.9 + windPhase * 1.4 + position.x * 0.5) * windBend * 0.7;`
      );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;'
    );
  };
  mat.customProgramCacheKey = () => `foliage-${sway}`;
  return mat;
}

/** A ball of leaf cards. Darker towards the bottom and the inside, like real crowns. */
export function leafClump(cards: number, rx: number, ry: number, size: number, seed: number, lift = 0): THREE.BufferGeometry {
  const rnd = seeded(seed);
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < cards; i++) {
    const g = new THREE.PlaneGeometry(size, size);
    const y = -0.55 + (1.5 * (i + 0.5)) / cards;
    const ring = Math.sqrt(Math.max(0, 1 - y * y));
    const a = i * 2.39996 + rnd() * 0.5;
    const r = 0.62 + rnd() * 0.3;
    const c = new THREE.Vector3(Math.cos(a) * ring * rx * r, y * ry * r + lift, Math.sin(a) * ring * rx * r);
    g.applyMatrix4(
      new THREE.Matrix4()
        .makeRotationFromEuler(new THREE.Euler((rnd() - 0.5) * 1.5, a + rnd() * 1.2, rnd() * Math.PI * 2))
        .setPosition(c)
    );
    const pos = g.attributes.position;
    const nor = g.attributes.normal;
    const col = new Float32Array(pos.count * 3);
    const n = new THREE.Vector3();
    for (let k = 0; k < pos.count; k++) {
      n.set(pos.getX(k) / rx, (pos.getY(k) - lift) / ry + 0.35, pos.getZ(k) / rx).normalize();
      nor.setXYZ(k, n.x, n.y, n.z);
      const shade = THREE.MathUtils.clamp(0.72 + n.y * 0.38, 0.35, 1.1);
      col.fill(shade, k * 3, k * 3 + 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(g.toNonIndexed());
  }
  return mergeGeometries(parts);
}

export interface OutdoorMaterials {
  timber: THREE.MeshStandardMaterial;
  cushion: THREE.MeshStandardMaterial;
  accent: THREE.MeshStandardMaterial;
  reed: THREE.MeshStandardMaterial;
}

export function createOutdoorMaterials(t: ResortTextures): OutdoorMaterials {
  const timber = new THREE.MeshStandardMaterial({ map: t.oak, color: '#8c8072', roughness: 0.85 });
  const reed = new THREE.MeshStandardMaterial({ map: t.reed, color: '#c9ab80', roughness: 1, side: THREE.DoubleSide });
  reed.userData.metres = 1.6;
  return {
    timber,
    cushion: new THREE.MeshStandardMaterial({ color: '#efeae0', roughness: 0.95 }),
    accent: new THREE.MeshStandardMaterial({ color: '#a8452f', roughness: 0.95 }),
    reed,
  };
}

/** Sun lounger, head end at -Z, feet towards the sea */
export function addLounger(b: Batch, m: OutdoorMaterials, x: number, y: number, z: number, ry: number) {
  b.at(x, y, z, ry, () => {
    b.box(m.timber, 0.07, 0.07, 1.95, -0.33, 0.27, 0);
    b.box(m.timber, 0.07, 0.07, 1.95, 0.33, 0.27, 0);
    for (const lz of [-0.8, 0.8]) for (const lx of [-0.33, 0.33]) b.box(m.timber, 0.07, 0.26, 0.07, lx, 0.13, lz);
    b.soft(m.cushion, 0.66, 0.1, 1.3, 0, 0.35, 0.32, 0.045);
    b.soft(m.cushion, 0.66, 0.1, 0.78, 0, 0.55, -0.62, 0.045, 0.62);
    b.soft(m.accent, 0.48, 0.1, 0.22, 0, 0.77, -0.83, 0.05, 0.62);
  });
}

/** Reed sunshade with a ragged edge */
export function addReedShade(b: Batch, m: OutdoorMaterials, x: number, y: number, z: number) {
  b.rod(m.timber, 0.07, 2.6, x, y + 1.3, z);
  b.add(m.reed, new THREE.ConeGeometry(1.75, 0.95, 18, 1, true), x, y + 2.5, z);
  b.add(m.reed, new THREE.ConeGeometry(1.1, 0.7, 14, 1, true), x, y + 2.78, z);
  for (let i = 0; i < 62; i++) {
    const a = (i / 62) * Math.PI * 2;
    const l = 0.34 + (((i * 7) % 5) / 5) * 0.22;
    b.at(x, y, z, a, () => b.box(m.reed, 0.13, 0.02, l, 0, 2.0, 1.72 + l * 0.3, 0.62));
  }
}
