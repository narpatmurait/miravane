import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { shorelineZ, VILLAS } from '../data/resortData';
import {
  addLounger,
  addReedShade,
  Batch,
  createOutdoorMaterials,
  foliageMaterial,
  leafClump,
  windTime,
} from './Build';
import { fbm, seeded } from './Noise';
import { VillaData } from '../types';
import { ResortTextures } from './Textures';
import { createOceanMaterial, SWASH_GLSL } from './WaterShader';

/** Where shadows need to be sharp: the whole bay, or one villa */
export interface ShadowFocus {
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface BayEnvironmentHandles {
  group: THREE.Group;
  /** Colour for scene.fog, kept in step with the horizon */
  fogColor: THREE.Color;
  update: (time: number, timeOfDay: number, focus: ShadowFocus, sceneChanged: boolean) => void;
}

/** Hills begin this far behind the shoreline, clear of every villa's back wall */
const HILL_START = 31;
const WALK_OFFSET = 8.6;
const WALK_FROM = -100;
const WALK_TO = 70;
const { smoothstep, lerp, clamp } = THREE.MathUtils;

/** 0 at the foot of the rocky headland, 1 on its plateau */
function headland(x: number, z: number): number {
  const face = x - 84 - (fbm(z * 0.045 + 7, 2, 3) - 0.5) * 26 - (fbm(z * 0.17, x * 0.05, 3) - 0.5) * 8;
  const seaEnd = 82 + (fbm(x * 0.05, 9, 2) - 0.5) * 18 - z;
  return clamp(Math.min(face / 26, seaEnd / 17), 0, 1);
}

export function terrainHeight(x: number, z: number): number {
  const dist = z - shorelineZ(x);
  let h = dist > 2 ? Math.max(-5, -dist * 0.13 + 0.116) : Math.min(-dist * 0.072, 1.45);
  if (dist < -5 && dist > -30) h += (fbm(x * 0.22, z * 0.22, 3) - 0.5) * 0.22 * smoothstep(-dist, 5, 9);

  if (dist < -HILL_START) {
    const back = -(dist + HILL_START);
    h += smoothstep(back, 0, 62) * 27 + fbm(x * 0.035, z * 0.035, 4) * 13 * smoothstep(back, 4, 45);
  }
  // Level ground under each villa, so the hill never comes up through a floor
  for (const v of VILLAS) {
    if (h > v.position[1] - 0.7 && onVilla(x, z, 2.2, v)) h = v.position[1] - 0.7;
  }
  const m = headland(x, z);
  if (m > 0) {
    const top = 33 - Math.max(0, z + 10) * 0.2 + (fbm(x * 0.028, z * 0.028, 4) - 0.5) * 30;
    const ledges = (fbm(x * 0.13, z * 0.13, 4) - 0.5) * 19 * Math.sin(m * Math.PI);
    h = Math.max(h, lerp(-2, top, Math.pow(m, 0.72)) + ledges);
  }
  return h;
}

function onVilla(x: number, z: number, margin: number, only?: VillaData): boolean {
  return (only ? [only] : VILLAS).some((v) => {
    const dx = x - v.position[0];
    const dz = z - v.position[2];
    const c = Math.cos(v.rotationY);
    const s = Math.sin(v.rotationY);
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    return (
      Math.abs(lx) < v.footprint[0] / 2 + 1.7 + margin &&
      lz > -v.footprint[1] / 2 - margin &&
      lz < v.footprint[1] / 2 + 7.2 + margin
    );
  });
}

function onWalk(x: number, z: number, margin: number): boolean {
  return Math.abs(z - shorelineZ(x) + WALK_OFFSET) < (1.15 + margin) * Math.hypot(1, 0.0096 * x);
}

function createPalmCrown(): THREE.BufferGeometry {
  const rnd = seeded(41);
  const parts: THREE.BufferGeometry[] = [];
  const frond = (yaw: number, startUp: number, bend: number, length: number, tint: [number, number, number]) => {
    const g = new THREE.PlaneGeometry(1, 1, 9, 2);
    const pos = g.attributes.position;
    const uv = g.attributes.uv;
    const nor = g.attributes.normal;
    const col = new Float32Array(pos.count * 3);
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    for (let i = 0; i < pos.count; i++) {
      const t = uv.getX(i);
      const side = (uv.getY(i) - 0.5) * 2;
      let r = 0;
      let y = 0;
      const steps = 12;
      for (let k = 0; k < steps; k++) {
        const a = startUp - bend * Math.pow(((k + 0.5) / steps) * t, 1.25);
        r += (Math.cos(a) * length * t) / steps;
        y += (Math.sin(a) * length * t) / steps;
      }
      const half = 0.68 * side * (1 - t * 0.2);
      // Leaflets hang from the stem
      y -= Math.abs(side) * (0.3 + t * 0.16);
      pos.setXYZ(i, r * cy - half * sy, y, r * sy + half * cy);
      const n = new THREE.Vector3(cy * 0.45 * r - side * sy * 0.35, 1.3, sy * 0.45 * r + side * cy * 0.35).normalize();
      nor.setXYZ(i, n.x, n.y, n.z);
      const v = 0.62 + t * 0.42;
      col.set([tint[0] * v, tint[1] * v, tint[2] * v], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(g.toNonIndexed());
  };
  for (let i = 0; i < 27; i++) {
    const ring = i % 3;
    const s = 0.86 + rnd() * 0.28;
    frond(i * 2.39996 + rnd() * 0.3, [1.15, 0.72, 0.22][ring] + rnd() * 0.15, [1.75, 1.75, 1.55][ring], 3.5 * s, [s, s, s]);
  }
  // Dry fronds hanging against the trunk
  for (let i = 0; i < 10; i++) frond(i * 2.39996 + 0.4, -0.55 - (i % 3) * 0.22, 0.85, 1.7 + (i % 4) * 0.28, i % 3 ? [1.75, 1.02, 1.2] : [1.35, 1.0, 0.95]);
  return mergeGeometries(parts);
}

/** Trunk with a gentle curve that ends exactly under the crown at (1.1, 7, 0) */
function createPalmTrunk(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.13, 0.24, 7.2, 8, 7);
  g.translate(0, 3.5, 0);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, pos.getY(i) / 7);
    pos.setX(i, pos.getX(i) + 1.1 * t * t);
  }
  g.computeVertexNormals();
  return g;
}

export function createBayEnvironment(textures: ResortTextures): BayEnvironmentHandles {
  const group = new THREE.Group();
  const rnd = seeded(2026);
  const dummy = new THREE.Object3D();

  // --- Sky ---------------------------------------------------------------
  const { material: oceanMat, uniforms: ocean } = createOceanMaterial(textures.water);
  const skyUniforms = {
    uSkyTop: ocean.uSkyTop,
    uSkyHorizon: ocean.uSkyHorizon,
    uSunDir: ocean.uSunDir,
    uSunColor: ocean.uSunColor,
    uNight: ocean.uNight,
    uTime: ocean.uTime,
    uClouds: { value: textures.clouds },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(520, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: skyUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uSkyTop;
        uniform vec3 uSkyHorizon;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uNight;
        uniform float uTime;
        uniform sampler2D uClouds;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y, 0.0, 1.0);
          vec3 col = mix(uSkyHorizon, uSkyTop, pow(smoothstep(0.0, 0.62, h), 0.62));
          float sun = max(dot(d, uSunDir), 0.0);
          // textureLod: the seam behind the camera would otherwise pick a tiny mip level
          vec4 cloud = textureLod(uClouds, vec2(atan(d.z, d.x) / 6.28318 + uTime * 0.00025, h * 1.25), 0.0);
          vec3 lit = mix(uSkyHorizon * 0.86, vec3(1.0, 0.985, 0.96), cloud.g);
          lit = mix(lit, uSkyHorizon * (0.6 + cloud.g * 0.35), uNight);
          col = mix(col, lit, cloud.r * mix(0.9, 0.25, uNight) * (1.0 - pow(sun, 6.0) * 0.6));
          col += uSunColor * (pow(sun, 10.0) * mix(0.32, 0.06, uNight) + pow(sun, 90.0) * mix(0.5, 0.25, uNight));
          col += uSunColor * smoothstep(0.9991, 0.9996, sun) * 1.2;
          gl_FragColor = vec4(col, 1.0);
        }`,
    })
  );
  // Last of the solid things, so only sky that can be seen is drawn
  sky.renderOrder = 10;
  sky.frustumCulled = false;
  group.add(sky);

  const starPos = new Float32Array(420 * 3);
  for (let i = 0; i < 420; i++) {
    const a = rnd() * Math.PI * 2;
    const up = 0.12 + rnd() * 0.88;
    const flat = Math.sqrt(1 - up * up);
    starPos.set([Math.cos(a) * flat * 480, up * 480, Math.sin(a) * flat * 480], i * 3);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    color: '#ffffff', size: 1.5, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false,
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.renderOrder = -9;
  group.add(stars);

  // --- Light -------------------------------------------------------------
  const hemi = new THREE.HemisphereLight('#cfe3f5', '#a39679', 1);
  const sunLight = new THREE.DirectionalLight('#fff1d4', 3);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.autoUpdate = false;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.04;
  group.add(hemi, sunLight, sunLight.target);

  // --- Ground ------------------------------------------------------------
  const ground = new THREE.PlaneGeometry(330, 270, 236, 193);
  ground.rotateX(-Math.PI / 2);
  ground.translate(28, 0, -20);
  const pos = ground.attributes.position;
  const kind = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, terrainHeight(x, z));
    const dist = z - shorelineZ(x);
    const m = headland(x, z);
    kind[i * 2] = m > 0 ? 1 : 0;
    kind[i * 2 + 1] = smoothstep(-dist + (fbm(x * 0.12, z * 0.12, 3) - 0.5) * 9, 12.5, 16.5);
  }
  ground.setAttribute('kind', new THREE.BufferAttribute(kind, 2));
  ground.computeVertexNormals();

  const groundMat = new THREE.MeshStandardMaterial({ roughness: 0.95, map: textures.sand });
  groundMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = ocean.uTime;
    shader.uniforms.tSand = { value: textures.sand };
    shader.uniforms.tSandN = { value: textures.sandN };
    shader.uniforms.tGrass = { value: textures.grass };
    shader.uniforms.tCliff = { value: textures.cliff };
    shader.uniforms.tNoise = { value: textures.water };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 kind;\nvarying vec2 vKind;\nvarying vec3 vGround;\nvarying vec3 vGroundN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvKind = kind;\nvGround = position;\nvGroundN = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform sampler2D tSand, tSandN, tGrass, tCliff, tNoise;
        varying vec2 vKind;
        varying vec3 vGround;
        varying vec3 vGroundN;
        float gWet;
        ${SWASH_GLSL}`
      )
      .replace(
        '#include <map_fragment>',
        `vec3 gp = vGround;
        vec3 gn = normalize(vGroundN);
        float blotch = texture2D(tNoise, gp.xz * 0.018).a;
        vec3 sandC = texture2D(tSand, gp.xz * 0.21).rgb * (0.93 + blotch * 0.16);
        vec3 grassC = texture2D(tGrass, gp.xz * 0.28).rgb * vec3(0.62, 0.68, 0.62) * mix(0.55, 1.1, texture2D(tNoise, gp.xz * 0.05).a);
        vec3 w = pow(abs(gn), vec3(3.0));
        w /= w.x + w.y + w.z;
        vec3 rockC = vec3(0.4);
        vec3 px = dFdx(gp) * 0.065;
        vec3 py = dFdy(gp) * 0.065;
        if (vKind.x > 0.01) {
          rockC = textureGrad(tCliff, gp.zy * vec2(0.055, 0.075), px.zy, py.zy).rgb * w.x
            + textureGrad(tCliff, gp.xz * 0.055, px.xz, py.xz).rgb * w.y
            + textureGrad(tCliff, gp.xy * vec2(0.055, 0.075), px.xy, py.xy).rgb * w.z;
        }
        rockC *= vec3(0.74, 0.70, 0.68) * mix(0.5, 1.3, texture2D(tNoise, gp.zy * vec2(0.03, 0.012) + gp.x * 0.01).a);
        float grassy = smoothstep(0.3, 0.7, vKind.y + (blotch - 0.5) * 0.7);
        vec3 land = mix(sandC, grassC, grassy);
        float rocky = smoothstep(0.02, 0.4, vKind.x) * (1.0 - smoothstep(0.80, 0.93, gn.y + (blotch - 0.5) * 0.16) * step(6.0, gp.y));
        land = mix(land, mix(grassC, rockC, rocky), smoothstep(0.02, 0.4, vKind.x));
        float shoreD = gp.z - shoreZ(gp.x);
        // Damp sand stays dark up to where the last wave reached
        float reach = waterline(gp.x, 0.0) - 1.9 + sin(gp.x * 0.7) * 0.25 + (blotch - 0.5) * 1.6;
        gWet = smoothstep(reach - 0.12, reach + 0.12, shoreD) * (1.0 - smoothstep(0.02, 0.3, vKind.x));
        land = mix(land, land * vec3(0.63, 0.59, 0.56), gWet);
        diffuseColor.rgb *= land;`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `float roughnessFactor = mix(0.95, 0.32, gWet);`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `vec3 bump = texture2D(tSandN, vGround.xz * 0.21).xyz * 2.0 - 1.0;
        vec2 ripple = texture2D(tNoise, vGround.xz * vec2(0.07, 0.16)).rg - 0.5;
        float soft = (1.0 - gWet) * (1.0 - vKind.y) * 0.9;
        normal = normalize(normal + (viewMatrix * vec4(bump.x * 0.35 * soft + ripple.x * soft, 0.0, bump.y * 0.35 * soft + ripple.y * soft, 0.0)).xyz);`
      );
  };
  const groundMesh = new THREE.Mesh(ground, groundMat);
  // After villas and trees: most of the hill is hidden behind them
  groundMesh.renderOrder = 5;
  groundMesh.receiveShadow = true;
  groundMesh.castShadow = true;
  group.add(groundMesh);

  // --- Sea ---------------------------------------------------------------
  const near = new THREE.PlaneGeometry(330, 150, 220, 100);
  near.rotateX(-Math.PI / 2);
  near.translate(28, 0, 62);
  const far = new THREE.PlaneGeometry(1000, 400, 8, 8);
  far.rotateX(-Math.PI / 2);
  far.translate(0, 0, 337);
  const seaNear = new THREE.Mesh(near, oceanMat);
  const seaFar = new THREE.Mesh(far, oceanMat);
  group.add(seaFar, seaNear);

  // --- Walk, jetty, beach furniture --------------------------------------
  const outdoor = createOutdoorMaterials(textures);
  const props = new Batch();

  const walkMat = new THREE.MeshStandardMaterial({
    map: textures.deck, normalMap: textures.deckN, color: '#e6d9c8', roughness: 0.9,
  });
  walkMat.userData.metres = 2.4;
  const walkPos: number[] = [];
  const walkUv: number[] = [];
  let along = 0;
  let last: number[] | null = null;
  for (let x = WALK_FROM; x <= WALK_TO; x += 1) {
    const slope = 0.0096 * x;
    const len = Math.hypot(1, slope);
    const nx = -slope / len;
    const nz = 1 / len;
    const z = shorelineZ(x) - WALK_OFFSET;
    const y = terrainHeight(x, z) + 0.17;
    along += len / 2.4;
    const row = [x - nx * 1.15, y, z - nz * 1.15, x + nx * 1.15, y, z + nz * 1.15, along];
    if (last) {
      const [ax, ay, az, bx, by, bz, au] = last;
      const [cx, cy, cz, dx, dy, dz, cu] = row;
      walkPos.push(ax, ay, az, bx, by, bz, cx, cy, cz, cx, cy, cz, bx, by, bz, dx, dy, dz);
      walkUv.push(au, 0, au, 0.96, cu, 0, cu, 0, au, 0.96, cu, 0.96);
      // Front edge
      walkPos.push(bx, by, bz, bx, by - 0.4, bz, dx, dy, dz, dx, dy, dz, bx, by - 0.4, bz, dx, dy - 0.4, dz);
      walkUv.push(au, 0, au, 0.1, cu, 0, cu, 0, au, 0.1, cu, 0.1);
    }
    last = row;
  }
  const walk = new THREE.BufferGeometry();
  walk.setAttribute('position', new THREE.Float32BufferAttribute(walkPos, 3));
  walk.setAttribute('uv', new THREE.Float32BufferAttribute(walkUv, 2));
  walk.computeVertexNormals();
  const walkMesh = new THREE.Mesh(walk, walkMat);
  walkMesh.receiveShadow = true;
  group.add(walkMesh);

  const jettyX = -84;
  const jettyZ = shorelineZ(jettyX);
  props.box(walkMat, 2.4, 0.16, 30, jettyX, 1, jettyZ + 10);
  for (let p = 0; p < 9; p++) {
    for (const ox of [-1.1, 1.1]) props.rod(outdoor.timber, 0.11, 6, jettyX + ox, -1.1, jettyZ - 3 + p * 3.4);
  }

  // Pools of light on the ground under each lamp: glowing discs, far cheaper than real lights
  const glowMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uPower: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float uPower; varying vec2 vUv; void main() { float d = min(1.0, length(vUv - 0.5) * 2.0); gl_FragColor = vec4(vec3(1.0, 0.6, 0.26) * pow(1.0 - d, 2.2) * uPower, 1.0); }',
  });
  glowMat.userData = { keepUV: true, noShadow: true, noReceive: true };
  const bulbMat = new THREE.MeshBasicMaterial({ color: '#ffd699' });
  bulbMat.userData.noShadow = true;
  for (let x = -96; x <= 68; x += 8) {
    const z = shorelineZ(x) - WALK_OFFSET + 1.5 * Math.hypot(1, 0.0096 * x);
    const y = terrainHeight(x, z);
    props.box(outdoor.timber, 0.13, 0.62, 0.13, x, y + 0.31, z);
    props.box(bulbMat, 0.1, 0.09, 0.1, x, y + 0.66, z);
    props.box(outdoor.timber, 0.19, 0.03, 0.19, x, y + 0.72, z);
    props.add(glowMat, new THREE.PlaneGeometry(6.4, 6.4), x, y + 0.24, z - 0.5, -Math.PI / 2 + 0.05);
  }

  [-72, -52, -36, -14, 11, 30, 47, 62].forEach((x, i) => {
    const z = shorelineZ(x) - 5.1;
    const y = terrainHeight(x, z);
    const turn = -Math.atan(0.0096 * x);
    addReedShade(props, outdoor, x, y, z);
    addLounger(props, outdoor, x - 0.75, y, z + 0.9, turn + 0.05 * (i % 3));
    addLounger(props, outdoor, x + 0.75, y, z + 0.9, turn - 0.04 * (i % 2));
  });

  // Two rowing boats pulled up on the sand
  const hullMat = new THREE.MeshStandardMaterial({ color: '#5b4030', roughness: 0.7, side: THREE.DoubleSide });
  const rowing = () => {
    const g = new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    g.scale(0.72, 0.62, 2.1);
    return g;
  };
  [[-66, 4.4, 0.9], [-62.5, 3.7, 1.15]].forEach(([x, back, ry]) => {
    const z = shorelineZ(x) - back;
    const y = terrainHeight(x, z) + 0.45;
    props.add(hullMat, rowing(), x, y, z, 0, ry, 0.12);
    props.at(x, y, z, ry, () => {
      for (const bz of [-0.8, 0, 0.8]) props.box(outdoor.timber, 1.2, 0.05, 0.24, 0, -0.12, bz);
    });
  });
  props.build(group);

  // Yachts at anchor
  const yachts: THREE.Group[] = [];
  const white = new THREE.MeshStandardMaterial({ color: '#f1efe9', roughness: 0.4 });
  const mastMat = new THREE.MeshStandardMaterial({ color: '#8b7d70', roughness: 0.6 });
  [[36, 118, 1.25, 0.4], [6, 140, 1, -0.3], [-44, 150, 1.1, 1.2]].forEach(([x, z, s, ry]) => {
    const b = new Batch();
    const hull = new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    hull.scale(5, 1.3, 1.35);
    b.add(white, hull, 0, 0.9, 0);
    b.box(white, 9.2, 0.08, 1.9, 0, 0.9, 0);
    b.soft(white, 3.4, 0.6, 1.3, 0.2, 1.2, 0, 0.15);
    b.rod(mastMat, 0.09, 12, 0.6, 7, 0);
    b.rod(mastMat, 0.1, 4.2, -1.5, 2.3, 0, 0, Math.PI / 2);
    b.rod(white, 0.2, 3.9, -1.5, 2.5, 0, 0, Math.PI / 2);
    for (const [ex, len, lean] of [[4.8, 12.6, 0.36], [-4.6, 12.9, -0.41]]) {
      b.rod(mastMat, 0.02, len, (0.6 + ex) / 2, 6.9, 0, 0, lean, 0.02, 4);
    }
    const boat = new THREE.Group();
    b.build(boat);
    boat.position.set(x, 0, z);
    boat.rotation.y = ry;
    boat.scale.setScalar(s);
    group.add(boat);
    yachts.push(boat);
  });

  // --- Planting ----------------------------------------------------------
  interface Plant { x: number; z: number; s: number; turn: number; tint: THREE.Color; y?: number; lean?: number }
  const plant = (geo: THREE.BufferGeometry, mat: THREE.Material, list: Plant[], shadow: boolean) => {
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((p, i) => {
      dummy.position.set(p.x, p.y ?? terrainHeight(p.x, p.z), p.z);
      dummy.rotation.set(p.lean ?? 0, p.turn, 0);
      dummy.scale.setScalar(p.s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, p.tint);
    });
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  };
  const tint = (dark: number, light: number, warm = 0) => {
    const v = lerp(dark, light, rnd());
    return new THREE.Color(v * (1.0 + warm * rnd()), v * 0.88, v * (0.82 + rnd() * 0.18));
  };

  // Palms along the villas, on both sides of the walk, and a few up the hill
  const palms: Plant[] = [];
  for (let i = 0; i < 420 && palms.length < 128; i++) {
    const x = -84 + rnd() * 160;
    const hill = i > 300;
    const z = shorelineZ(x) - (hill ? 38 + rnd() * 40 : 11.5 + rnd() * 24);
    if (onVilla(x, z, 2.3) || onWalk(x, z, 0.5) || headland(x, z) > 0) continue;
    if (palms.some((p) => Math.hypot(p.x - x, p.z - z) < 3.4)) continue;
    // Keep the view from the pools to the sea open
    if (!hill && z - shorelineZ(x) > -16 && rnd() < 0.55) continue;
    palms.push({ x, z, s: 0.82 + rnd() * 0.42, turn: rnd() * 6.28, lean: (rnd() - 0.5) * 0.12, tint: tint(0.8, 1.08) });
  }
  const barkMat = new THREE.MeshStandardMaterial({ map: textures.bark, roughness: 0.95 });
  const trunk = createPalmTrunk();
  const trunkUv = trunk.attributes.uv;
  for (let i = 0; i < trunkUv.count; i++) trunkUv.setY(i, trunkUv.getY(i) * 5);
  plant(trunk, barkMat, palms.map((p) => ({ ...p, tint: new THREE.Color(1, 1, 1) })), true);
  const crown = createPalmCrown();
  crown.translate(1.1, 7, 0);
  plant(crown, foliageMaterial(textures.palmFrond, 0.011), palms, true);

  // Forest: broad crowns packed closely, so the hill reads as one canopy
  const leafMat = foliageMaterial(textures.leaves, 0.012);
  const trees: Plant[] = [];
  const mesaTrees: Plant[] = [];
  for (let i = 0; i < 2600; i++) {
    const x = -135 + rnd() * 320;
    const back = 27 + Math.pow(rnd(), 1.15) * 88;
    const z = shorelineZ(x) - back;
    if (z < -150 || x > 182) continue;
    const m = headland(x, z);
    if (m > 0) continue;
    if (onVilla(x, z, 3.2)) continue;
    const s = 0.85 + rnd() * 0.85;
    if (back < 36 && rnd() < 0.55) continue;
    trees.push({ x, z, y: terrainHeight(x, z) - 0.6, s, turn: rnd() * 6.28, tint: tint(0.55, 0.98, 0.12) });
    if (trees.length >= 980) break;
  }
  for (let i = 0; i < 2200 && mesaTrees.length < 420; i++) {
    const x = 80 + rnd() * 100;
    const z = -130 + rnd() * 212;
    const m = headland(x, z);
    if (m < 0.2 || (m < 0.86 && rnd() < 0.5)) continue;
    mesaTrees.push({ x, z, y: terrainHeight(x, z) - 0.3, s: 0.6 + rnd() * 0.55, turn: rnd() * 6.28, tint: tint(0.62, 1.02, 0.18) });
  }
  plant(leafClump(20, 2.6, 2.0, 2.9, 8, 1.9), leafMat, trees, true);
  plant(leafClump(12, 3.2, 1, 2.6, 15, 3.1), leafMat, mesaTrees, false);

  // Bushes round the houses, low scrub on the dune
  const bushes: Plant[] = [];
  for (let i = 0; i < 1700 && bushes.length < 430; i++) {
    const x = -96 + rnd() * 168;
    const back = 10.4 + rnd() * 24;
    const z = shorelineZ(x) - back;
    if (onVilla(x, z, 0.5) || onWalk(x, z, 0.75) || headland(x, z) > 0) continue;
    if (back > 17 && !onVilla(x, z, 3.2) && rnd() < 0.72) continue;
    bushes.push({ x, z, s: 0.55 + rnd() * 0.75, turn: rnd() * 6.28, tint: tint(0.66, 1.05, 0.12) });
  }
  plant(leafClump(13, 0.95, 0.72, 1.4, 4, 0.55), leafMat, bushes, true);

  // Bougainvillea beside the villas
  const flowers: Plant[] = [];
  VILLAS.forEach((v) => {
    const [w, d] = v.footprint;
    const spots = [
      [-w / 2 - 2.3, d / 2 + 1], [-w / 2 - 3.2, d / 2 - 0.4], [w / 2 + 2.4, d / 2 + 0.4], [w / 2 + 3.4, 1.4],
      [-w / 2 - 2.5, -d / 2 - 1.6], [w / 2 + 2.2, -d / 2 - 1.8], [1.5, -d / 2 - 2.6], [2.9, -d / 2 - 3.2],
    ];
    spots.forEach(([lx, lz], i) => {
      const c = Math.cos(v.rotationY);
      const s = Math.sin(v.rotationY);
      const pink = 0.86 + rnd() * 0.24;
      flowers.push({
        x: v.position[0] + lx * c + lz * s,
        z: v.position[2] - lx * s + lz * c,
        s: (i < 4 ? 0.95 : 1.35) + rnd() * 0.4,
        turn: rnd() * 6.28,
        tint: new THREE.Color(pink, pink, pink),
      });
    });
  });
  plant(leafClump(22, 1.25, 1.0, 1.55, 6, 1.0), foliageMaterial(textures.blossom, 0.012), flowers, true);

  // Dune grass on both sides of the walk
  const blades: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const g = new THREE.PlaneGeometry(1.25, 1.25, 1, 2);
    g.translate(0, 0.6, 0);
    g.rotateY((i * Math.PI) / 3);
    const n = g.attributes.normal;
    const col = new Float32Array(n.count * 3);
    for (let k = 0; k < n.count; k++) {
      n.setXYZ(k, 0, 1, 0.25);
      col.fill(0.6 + g.attributes.position.getY(k) * 0.5, k * 3, k * 3 + 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    blades.push(g.toNonIndexed());
  }
  const tufts: Plant[] = [];
  for (let i = 0; i < 4200 && tufts.length < 1150; i++) {
    const x = -100 + rnd() * 172;
    const back = 5.7 + rnd() * 9;
    const z = shorelineZ(x) - back;
    // Grows in drifts, not evenly
    if (fbm(x * 0.16, back * 0.3, 2) < 0.5 - (back > 8.6 ? 0.12 : 0)) continue;
    if (onVilla(x, z, 0.15) || onWalk(x, z, 0.35) || headland(x, z) > 0) continue;
    tufts.push({ x, z, s: 0.6 + rnd() * 0.65, turn: rnd() * 6.28, tint: tint(0.78, 1.1, 0.12) });
  }
  plant(mergeGeometries(blades), foliageMaterial(textures.duneGrass, 0.05), tufts, false);

  // Boulders at the foot of the headland
  const rockGeo = new THREE.IcosahedronGeometry(1, 2);
  const rp = rockGeo.attributes.position;
  for (let i = 0; i < rp.count; i++) {
    const k = 0.72 + fbm(rp.getX(i) * 1.4 + 9, rp.getY(i) * 1.4 + rp.getZ(i) * 1.1 + 5, 3) * 0.55;
    rp.setXYZ(i, rp.getX(i) * k * 1.2, rp.getY(i) * k * 0.72, rp.getZ(i) * k);
  }
  rockGeo.computeVertexNormals();
  const rocks: Plant[] = [];
  for (let i = 0; i < 900 && rocks.length < 84; i++) {
    const x = 72 + rnd() * 24;
    const z = shorelineZ(x) - 7 + rnd() * 20;
    const m = headland(x, z);
    if (m > 0.12 || headland(x + 7, z) <= 0.02) continue;
    const s = 0.4 + Math.pow(rnd(), 2) * 1.7;
    rocks.push({ x, z, y: terrainHeight(x, z) + s * 0.12, s, turn: rnd() * 6.28, tint: tint(0.8, 1.1) });
  }
  plant(rockGeo, new THREE.MeshStandardMaterial({ map: textures.cliff, roughness: 0.9 }), rocks, true);

  // --- Hours of the day: 4:30 PM, dusk, night -----------------------------
  // Sky and sea colours are screen colours; lights are normal colours.
  const screen = (hex: number) => new THREE.Color().setHex(hex, THREE.LinearSRGBColorSpace);
  const hours = {
    top: [screen(0x3f7fb8), screen(0x3d5c86), screen(0x163a56)],
    horizon: [screen(0xcfdfe6), screen(0xe9b596), screen(0x5f8290)],
    glow: [screen(0xfff0d2), screen(0xffa868), screen(0xc4d6e6)],
    sun: ['#fff0d6', '#ffa064', '#9dbbdc'].map((c) => new THREE.Color(c)),
    hemiSky: ['#cfe3f5', '#c9b3b4', '#4f7aa0'].map((c) => new THREE.Color(c)),
    hemiGround: ['#b3a78c', '#8a705c', '#24303a'].map((c) => new THREE.Color(c)),
  };
  const mix3 = (out: THREE.Color, set: THREE.Color[], t: number) =>
    t < 0.5 ? out.lerpColors(set[0], set[1], t * 2) : out.lerpColors(set[1], set[2], t * 2 - 1);

  const fogColor = new THREE.Color();
  const shadowDir = new THREE.Vector3();
  const shadowFocus = { x: 0, y: 0, z: 0, radius: 0 };

  const update = (time: number, t: number, focus: ShadowFocus, sceneChanged: boolean) => {
    windTime.value = time;
    ocean.uTime.value = time;
    const night = clamp((t - 0.35) / 0.65, 0, 1);
    ocean.uNight.value = night;
    mix3(ocean.uSkyTop.value, hours.top, t);
    mix3(ocean.uSkyHorizon.value, hours.horizon, t);
    mix3(ocean.uSunColor.value, hours.glow, t);
    fogColor.copy(ocean.uSkyHorizon.value).convertSRGBToLinear();

    // The sun sinks to the horizon, then the moon rises from the same spot
    const elevation = t < 0.6 ? lerp(0.44, 0.03, t / 0.6) : lerp(0.03, 0.4, (t - 0.6) / 0.4);
    const dir = ocean.uSunDir.value.set(lerp(0.62, 0.34, t), elevation, 0.8).normalize();
    // Close to the horizon shadows would stretch without end
    sunLight.color.copy(mix3(new THREE.Color(), hours.sun, t));
    sunLight.intensity = t < 0.6 ? lerp(3.5, 0.5, t / 0.6) : lerp(0.5, 0.62, (t - 0.6) / 0.4);
    mix3(hemi.color, hours.hemiSky, t);
    mix3(hemi.groundColor, hours.hemiGround, t);
    hemi.intensity = lerp(1.25, 0.62, night);

    const moved =
      shadowDir.distanceToSquared(dir) > 0.00002 ||
      focus.x !== shadowFocus.x || focus.y !== shadowFocus.y || focus.z !== shadowFocus.z || focus.radius !== shadowFocus.radius;
    if (moved || sceneChanged) {
      shadowDir.copy(dir);
      Object.assign(shadowFocus, focus);
      const cam = sunLight.shadow.camera;
      cam.left = -focus.radius;
      cam.right = focus.radius;
      cam.top = Math.min(focus.radius, 62);
      cam.bottom = -Math.min(focus.radius, 62);
      cam.near = 1;
      cam.far = 330;
      cam.updateProjectionMatrix();
      sunLight.target.position.set(focus.x, focus.y, focus.z);
      const cast = dir.clone();
      cast.y = Math.max(cast.y, 0.12);
      sunLight.position.set(focus.x, focus.y, focus.z).addScaledVector(cast.normalize(), 160);
      sunLight.target.updateMatrixWorld();
      sunLight.shadow.needsUpdate = true;
    }

    const lamps = clamp((t - 0.3) / 0.4, 0, 1);
    glowMat.uniforms.uPower.value = lamps * 1.3;
    bulbMat.color.set('#ffd699').multiplyScalar(0.6 + lamps * 0.9);
    starMat.opacity = clamp((t - 0.62) / 0.38, 0, 1) * 0.8;

    yachts.forEach((boat, i) => {
      boat.position.