import * as THREE from 'three';
import { FloorKey, RoomData, VillaData } from '../types';
import { addLounger, Batch, createOutdoorMaterials, OutdoorMaterials } from './Build';
import { createFurnitureMaterials, curtainGeo, furnishBack, furnishRoom } from './Furniture';
import { roomLit, RoomShape } from './RoomLight';
import { ResortTextures } from './Textures';

export const FLOOR_H = 3.05;
const DECK_D = 7.2;
const WALL = 0.28;
const FLOOR_TOP = 0.15;

/** Sea rooms in front, service rooms behind this wall */
const partitionZ = (depth: number) => -depth / 2 + depth * 0.36;

export interface VillaInstance {
  data: VillaData;
  root: THREE.Group;
  hitbox: THREE.Mesh;
  /** Returns true while the roof or the upper floor is moving. Only the villa nearest the visitor gets the lamps. */
  update: (
    dt: number,
    time: number,
    timeOfDay: number,
    isOpen: boolean,
    isRoomView: boolean,
    activeFloor: FloorKey,
    activeRoomId: string,
    lamps: VillaLamps | null
  ) => boolean;
}

/** One pair of real lights is shared by all villas: every extra light slows down every pixel */
export interface VillaLamps {
  interior: THREE.PointLight;
  pool: THREE.PointLight;
}

export function createVillaLamps(): VillaLamps {
  return {
    interior: new THREE.PointLight('#ffc27a', 0, 20, 1.4),
    pool: new THREE.PointLight('#48d6e8', 0, 15, 1.5),
  };
}

/** Where the visitor stands in a room, and which way they look first (villa coordinates) */
export function roomView(villa: VillaData, room: RoomData): { position: THREE.Vector3; yaw: number } {
  const [w, d] = villa.footprint;
  const hw = w / 2;
  const hd = d / 2;
  const pz = partitionZ(d);
  const s = room.localPos[0] < 0 ? -1 : 1;
  const y = (room.floor === 'upstairs' ? FLOOR_H + 0.16 : FLOOR_TOP) + 1.5;
  const at = (x: number, z: number, yaw: number) => ({ position: new THREE.Vector3(x, y, z), yaw });
  // yaw 0 looks at the sea, s * angle turns towards the side wall
  switch (room.feature) {
    case 'daybed':
      return at(s * (hw - 2.2), pz + 1.25, -s * 0.66);
    case 'fireplace':
      return at(s * 1.5, pz + 1.0, s * 0.5);
    case 'kitchen':
      return at(s * 0.15, pz + 1.5, s * 0.92);
    case 'dining':
      return at(s * 0.9, pz + 1.5, s * 0.88);
    case 'main-bed':
      return at(s * 2.2, pz + 4.0, Math.PI - s * 0.4);
    case 'four-poster':
      return at(s * 1.5, pz + 3.7, Math.PI - s * 0.68);
    case 'hanging-chair':
      return at(s * 0.75, pz + 1.0, s * 0.62);
    case 'sea-bath':
      return at(s * 0.9, pz + 1.15, s * 0.72);
    case 'bath':
      return at(s * 0.8, pz - 0.55, s * 1.95);
  }
}

interface SharedMaterials {
  outdoor: OutdoorMaterials;
  stone: THREE.MeshStandardMaterial;
  deck: THREE.MeshStandardMaterial;
  tiles: THREE.MeshStandardMaterial;
  frame: THREE.MeshStandardMaterial;
  timber: THREE.MeshStandardMaterial;
  poolTile: THREE.MeshStandardMaterial;
  canvas: THREE.MeshStandardMaterial;
}

let shared: { textures: ResortTextures; materials: SharedMaterials } | null = null;

function sharedMaterials(t: ResortTextures): SharedMaterials {
  if (shared?.textures === t) return shared.materials;
  const metres = <T extends THREE.Material>(m: T, size: number, turn = false): T => {
    m.userData.metres = size;
    m.userData.turn = turn;
    return m;
  };
  const materials: SharedMaterials = {
    outdoor: createOutdoorMaterials(t),
    stone: metres(new THREE.MeshStandardMaterial({ map: t.stone, normalMap: t.stoneN, roughness: 0.9 }), 2.4),
    deck: metres(new THREE.MeshStandardMaterial({ map: t.deck, normalMap: t.deckN, roughness: 0.82 }), 2.4, true),
    tiles: metres(new THREE.MeshStandardMaterial({ map: t.tiles, color: '#f6e8d3', roughness: 0.42 }), 2.4),
    frame: new THREE.MeshStandardMaterial({ color: '#26211d', roughness: 0.5 }),
    timber: metres(new THREE.MeshStandardMaterial({ map: t.oak, color: '#8d7f70', roughness: 0.85 }), 1.4),
    poolTile: new THREE.MeshStandardMaterial({ color: '#2b5560', roughness: 0.35 }),
    canvas: new THREE.MeshStandardMaterial({ color: '#f3f0e9', roughness: 0.95, side: THREE.DoubleSide }),
  };
  shared = { textures: t, materials };
  return materials;
}

interface Opening {
  at: number;
  w: number;
  y: number;
  h: number;
}

function wallShape(len: number, h: number, openings: Opening[]): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-len / 2, 0);
  shape.lineTo(len / 2, 0);
  shape.lineTo(len / 2, h);
  shape.lineTo(-len / 2, h);
  openings.forEach((o) => {
    const hole = new THREE.Path();
    hole.moveTo(o.at - o.w / 2, o.y);
    hole.lineTo(o.at - o.w / 2, o.y + o.h);
    hole.lineTo(o.at + o.w / 2, o.y + o.h);
    hole.lineTo(o.at + o.w / 2, o.y);
    shape.holes.push(hole);
  });
  const geo = new THREE.ExtrudeGeometry(shape, { depth: WALL, bevelEnabled: false });
  geo.translate(0, 0, -WALL / 2);
  return geo;
}

export function createVillaInstance(data: VillaData, textures: ResortTextures): VillaInstance {
  const m = sharedMaterials(textures);
  const [w, d] = data.footprint;
  const hw = w / 2;
  const hd = d / 2;
  const upY = FLOOR_H;
  const roofY = FLOOR_H * 2;

  const root = new THREE.Group();
  root.position.set(...data.position);
  root.rotation.y = data.rotationY;
  const group = () => {
    const g = new THREE.Group();
    root.add(g);
    return g;
  };
  const outside = group();
  const downstairs = group();
  const upstairs = group();
  const roof = group();

  const wall = new THREE.MeshStandardMaterial({ map: textures.plaster, color: data.wallColor, roughness: 0.95 });
  wall.userData.metres = 3.2;
  // Indoor surfaces: each villa has its own, because the light depends on the room sizes
  const pz = partitionZ(d);
  const shape: RoomShape = { hw, hd, partition: pz, open: !data.isLarge };
  const indoor = (p: THREE.MeshStandardMaterialParameters, size: number, turn = false) => {
    const mat = roomLit(new THREE.MeshStandardMaterial({ roughness: 0.95, ...p }), shape);
    mat.userData.metres = size;
    mat.userData.turn = turn;
    return mat;
  };
  const furniture = createFurnitureMaterials(textures, shape, !!data.isLarge);
  const inner = indoor({ map: textures.plaster, color: '#f7e9da' }, 3.2);
  const tiles = indoor({ map: textures.tiles, color: '#faead6', roughness: 0.38 }, 2.4);
  const oakFloor = indoor({ map: textures.oak, color: new THREE.Color().setRGB(1.0, 0.98, 1.0), roughness: 0.5 }, 1.8);
  const ceiling = indoor({ map: textures.plaster, color: '#fbf0e0' }, 3);
  // Whitewashed ceilings in the small villas; Miravane keeps its warm timber
  if (!data.isLarge) ceiling.userData.whitewash = 0.8;
  const beam = indoor({ map: textures.oak, color: data.isLarge ? new THREE.Color().setRGB(0.86, 0.66, 0.48) : '#ffffff', roughness: 0.7 }, 1.4);
  if (!data.isLarge) beam.userData.whitewash = 0.72;
  const glass = new THREE.MeshStandardMaterial({
    color: '#bcd3d8', transparent: true, opacity: 0.16, roughness: 0.04, metalness: 0.25, depthWrite: false,
    emissive: '#ff7a1e', emissiveIntensity: 0,
  });
  glass.userData.noShadow = true;
  glass.userData.noReceive = true;

  const hitbox = new THREE.Mesh(new THREE.BoxGeometry(w + 2, 9, d + 7), new THREE.MeshBasicMaterial({ visible: false }));
  hitbox.position.set(0, 4, 2);
  hitbox.userData = { villaId: data.id };
  root.add(hitbox);

  // --- Deck, pool, steps ---------------------------------------------------
  const b = new Batch();
  const deckW = w + 3.4;
  const [poolL, poolW] = data.poolSize;
  const front = hd + DECK_D - 0.5;
  const rim = 0.34;
  const poolZ = front - rim - poolW / 2;
  const poolX = deckW / 2 - rim - poolL / 2 - 0.2;
  const houseDeckD = poolZ - poolW / 2 - rim - (hd - 0.3);
  b.box(m.deck, deckW, 0.14, houseDeckD, 0, -0.04, hd - 0.3 + houseDeckD / 2);
  const left = poolX - poolL / 2 - rim;
  const sideW = left + deckW / 2;
  b.box(m.deck, sideW, 0.14, front - (hd - 0.3 + houseDeckD), -deckW / 2 + sideW / 2, -0.04, (front + hd - 0.3 + houseDeckD) / 2);
  b.box(m.stone, deckW - 0.1, 1.5, front - hd + 0.2 - poolW - rim * 2, 0, -0.86, hd - 0.2 + (front - hd + 0.2 - poolW - rim * 2) / 2);
  b.box(m.stone, sideW - 0.05, 1.5, poolW + rim * 2, -deckW / 2 + sideW / 2, -0.86, poolZ);
  // Pool shell with a stone edge all round
  b.box(m.poolTile, poolL + rim * 2, 1.5, poolW + rim * 2, poolX, -0.88, poolZ);
  b.box(m.tiles, poolL + rim * 2, 0.2, rim, poolX, -0.01, poolZ - poolW / 2 - rim / 2);
  b.box(m.tiles, poolL + rim * 2, 0.2, 0.16, poolX, -0.05, poolZ + poolW / 2 + rim - 0.08);
  for (const e of [-1, 1]) b.box(m.tiles, rim, 0.2, poolW + rim, poolX + e * (poolL / 2 + rim / 2), -0.01, poolZ);
  const poolMap = textures.poolWater.clone();
  const poolMat = new THREE.MeshStandardMaterial({
    map: poolMap, emissive: '#ffffff', emissiveMap: poolMap, emissiveIntensity: 0.12, roughness: 0.3,
  });
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(poolL, poolW + rim - 0.16), poolMat);
  poolMap.repeat.set(poolL / 4, poolW / 4);
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(poolX, 0.01, poolZ + (rim - 0.16) / 2);
  pool.receiveShadow = true;
  root.add(pool);

  const stairX = -deckW / 2 + sideW / 2;
  const stairW = Math.max(1.3, Math.min(2.2, sideW - 0.3));
  for (let s = 0; s < 4; s++) {
    b.box(m.deck, stairW, 0.08, 0.4, stairX, -0.16 - s * 0.17, front + 0.18 + s * 0.34);
    b.box(m.outdoor.timber, stairW, 0.15, 0.03, stairX, -0.28 - s * 0.17, front + 0.02 + s * 0.34);
  }
  // Glass rails along the sides of the deck
  const rail = (x: number, z0: number, z1: number) => {
    const n = Math.max(1, Math.round((z1 - z0) / 1.8));
    for (let i = 0; i <= n; i++) b.box(m.frame, 0.045, 1, 0.045, x, 0.5, z0 + ((z1 - z0) * i) / n);
    b.box(m.frame, 0.05, 0.04, z1 - z0, x, 1, (z0 + z1) / 2);
    b.box(glass, 0.015, 0.84, z1 - z0, x, 0.5, (z0 + z1) / 2);
  };
  rail(-deckW / 2 + 0.05, hd + 0.4, front - 0.1);
  rail(deckW / 2 - 0.05, hd + 0.4, poolZ - poolW / 2 - rim);

  // Umbrella and loungers
  const ux = hw * 0.72;
  const uz = hd + houseDeckD * 0.62;
  b.rod(m.frame, 0.03, 2.5, ux, 1.25, uz);
  b.rod(m.canvas, 0.3, 0.08, ux, 0.07, uz, 0, 0, 0.3, 20);
  b.add(m.canvas, new THREE.ConeGeometry(1.9, 0.62, 4, 1, true), ux, 2.52, uz, 0, Math.PI / 4);
  addLounger(b, m.outdoor, ux - 1.1, 0.03, uz + 0.1, 0.08);
  addLounger(b, m.outdoor, ux + 0.9, 0.03, uz + 0.1, -0.08);
  // Foundation, so no gap shows where the ground falls away
  b.box(m.stone, w + 0.1, 1.4, d + 0.1, 0, -0.72, 0);
  b.build(outside);

  // --- Windows and glass fronts --------------------------------------------
  const windowAt = (o: Opening, y0: number, place: (fn: () => void) => void) =>
    place(() => {
      const cy = y0 + o.y + o.h / 2;
      const f = 0.07;
      b.box(m.frame, o.w, f, 0.1, o.at, cy - o.h / 2 + f / 2, 0);
      b.box(m.frame, o.w, f, 0.1, o.at, cy + o.h / 2 - f / 2, 0);
      const n = Math.max(1, Math.round(o.w / 1.2));
      for (let i = 0; i <= n; i++) b.box(m.frame, f, o.h, i % n ? 0.09 : 0.1, o.at - o.w / 2 + f / 2 + ((o.w - f) * i) / n, cy, 0);
      b.box(glass, o.w - f, o.h - f, 0.015, o.at, cy, 0);
    });
  const glassFront = (y0: number, x0: number, x1: number, z: number, h: number) => {
    const n = Math.max(2, Math.round((x1 - x0) / 2.3));
    for (let i = 0; i <= n; i++) b.box(m.frame, 0.07, h, 0.1, x0 + ((x1 - x0) * i) / n, y0 + h / 2, z);
    b.box(m.frame, x1 - x0, 0.07, 0.12, (x0 + x1) / 2, y0 + 0.035, z);
    b.box(m.frame, x1 - x0, 0.09, 0.12, (x0 + x1) / 2, y0 + h - 0.045, z);
    b.box(glass, x1 - x0, h, 0.015, (x0 + x1) / 2, y0 + h / 2, z);
  };
  const storey = (y0: number, mat: THREE.Material, sideWindows: Record<-1 | 1, Opening[]>, backWin: Opening[]) => {
    for (const s of [-1, 1] as const) {
      const sideWin = sideWindows[s];
      const x = s * (hw - WALL / 2);
      b.add(mat, wallShape(d, FLOOR_H, sideWin.map((o) => ({ ...o, at: -o.at }))), x, y0, 0, 0, Math.PI / 2);
      // Smooth plaster on the inside
      b.add(inner, wallShape(d - WALL, FLOOR_H - 0.02, sideWin.map((o) => ({ ...o, at: -o.at }))).scale(1, 1, 0.1), x - s * 0.14, y0 + 0.01, 0, 0, Math.PI / 2);
      sideWin.forEach((o) => windowAt({ ...o, at: -o.at }, y0, (fn) => b.at(x, 0, 0, Math.PI / 2, fn)));
      b.box(mat, 0.42, FLOOR_H, 0.42, s * (hw - 0.21), y0 + FLOOR_H / 2, hd - 0.21);
    }
    b.add(mat, wallShape(w - WALL, FLOOR_H, backWin), 0, y0, -hd + WALL / 2);
    b.add(inner, wallShape(w - WALL, FLOOR_H - 0.02, backWin).scale(1, 1, 0.1), 0, y0 + 0.01, -hd + WALL);
    backWin.forEach((o) => windowAt(o, y0, (fn) => b.at(0, 0, -hd + WALL / 2, 0, fn)));
    // Inner walls: between the two sea rooms, and in front of the service rooms
    const joined = shape.open && y0 === 0;
    const wallTo = joined ? pz : hd - 0.25;
    b.box(inner, 0.2, FLOOR_H - 0.04, wallTo + hd - 0.2, 0, y0 + FLOOR_H / 2, (wallTo - hd + 0.2) / 2);
    b.box(inner, w - WALL * 2, FLOOR_H - 0.04, 0.14, 0, y0 + FLOOR_H / 2, pz);
    glassFront(y0 + 0.15, -hw + 0.42, -0.15, hd - 0.16, FLOOR_H - 0.33);
    glassFront(y0 + 0.15, 0.15, hw - 0.42, hd - 0.16, FLOOR_H - 0.33);
    b.box(m.frame, w - 0.8, 0.2, 0.26, 0, y0 + FLOOR_H - 0.1, hd - 0.16);
    // Plaster on the inside of the stone corners
    for (const s of [-1, 1]) b.box(inner, 0.3, FLOOR_H - 0.3, 0.05, s * (hw - 0.42), y0 + FLOOR_H / 2, hd - 0.43);
    b.box(inner, 0.36, FLOOR_H - 0.3, 0.05, 0, y0 + FLOOR_H / 2, hd - 0.35);
    b.box(mat, 0.34, FLOOR_H, 0.34, 0, y0 + FLOOR_H / 2, hd - 0.17);
  };
  const space = (room: RoomData) => ({ side: room.localPos[0] < 0 ? -1 : 1, hw, hd: hd - 0.2, back: pz + (room.feature === 'bath' ? -0.07 : 0.07) });

  // --- Downstairs ----------------------------------------------------------
  b.box(tiles, w - 0.1, 0.2, d - 0.1, 0, FLOOR_TOP - 0.1, 0);
  const midZ = (pz + hd) / 2;
  storey(0, m.stone, data.isLarge
    ? { [-1]: [{ at: midZ - 0.3, w: 4.4, y: 1.15, h: 1.05 }], 1: [{ at: midZ - 0.1, w: 5.4, y: 0.17, h: 2.45 }] }
    : { [-1]: [{ at: midZ - 0.3, w: 3.9, y: 1.15, h: 1.05 }], 1: [{ at: midZ - 0.2, w: 2.6, y: 0.9, h: 1.55 }] }, [
    { at: -hw + 1.3, w: 1.3, y: 1.2, h: 1 }, { at: hw - 1.3, w: 1.3, y: 1.2, h: 1 },
  ]);
  // Furniture is drawn only in the villa nearest the visitor; from further off it cannot be seen
  const furnitureDown = new THREE.Group();
  const furnitureUp = new THREE.Group();
  downstairs.add(furnitureDown);
  upstairs.add(furnitureUp);
  const f = new Batch();
  data.rooms.filter((r) => r.floor === 'downstairs')
    .forEach((r) => furnishRoom(f, furniture, r, FLOOR_TOP, FLOOR_H - 0.28, space(r)));
  for (const s of [-1, 1]) furnishBack(f, furniture, FLOOR_TOP, false, hw, hd, pz, s);
  // Curtains gathered at the middle post
  for (const s of [-1, 1]) f.at(s * 0.42, FLOOR_TOP, hd - 0.42, 0, () => f.add(furniture.curtain, curtainGeo(0.5, 2.6), 0, 1.32, 0));
  f.build(furnitureDown);
  b.build(downstairs);

  // --- Upstairs --------------------------------------------------------------
  b.box(oakFloor, w - 0.06, 0.12, d - 0.06, 0, upY + 0.1, 0);
  b.box(wall, w + 0.04, 0.16, d + 0.04, 0, upY - 0.02, 0);
  b.box(ceiling, w - 0.6, 0.02, d - 0.6, 0, upY - 0.11, 0);
  // Beams run towards the sea
  const beams = Math.round(w / 1.45);
  for (let i = 0; i < beams; i++) b.box(beam, 0.13, 0.17, d - 0.65, -hw + (w * (i + 0.5)) / beams, upY - 0.19, -0.05);
  // Hidden light along the inner wall
  b.box(furniture.bulb, w - 0.8, 0.018, 0.03, 0, upY - 0.16, pz + 0.1);
  b.add(furniture.wash, new THREE.PlaneGeometry(w - 0.8, 1.1), 0, upY - 0.7, pz + 0.082);
  const upFloor = upY + 0.16;
  const upWin = { at: midZ - 0.35, w: 2.6, y: 1, h: 1.35 };
  const rearWin = { at: (pz - hd) / 2 - 0.05, w: 1.6, y: 1, h: 1.35 };
  storey(upY, wall, data.isLarge
    ? { [-1]: [{ ...upWin, w: 3.6, at: midZ - 0.75 }], 1: [{ ...upWin, at: hd - 1.75, w: 1.7 }, rearWin] }
    : { [-1]: [upWin, rearWin], 1: [{ ...upWin, at: hd - 1.6, w: 1.7 }, rearWin] }, [
    { at: -hw + 1.6, w: 1.4, y: 1.1, h: 1.2 }, { at: hw - 1.3, w: 1.3, y: 1.1, h: 1.2 },
  ]);
  data.rooms.filter((r) => r.floor === 'upstairs').forEach((r) =>
    furnishRoom(f, furniture, r, upFloor, FLOOR_H + 0.75, space(r)));
  furnishBack(f, furniture, upFloor, true, hw, hd, pz, 1);
  if (data.isLarge) furnishBack(f, furniture, upFloor, true, hw, hd, pz, -1);
  // Hidden light under the eaves
  for (const s of [-1, 1]) {
    const ex = s * (hw - WALL - 0.03);
    b.box(furniture.bulb, 0.03, 0.02, d - 1.2, ex, roofY - 0.04, 0);
    b.add(furniture.wash, new THREE.PlaneGeometry(d - 1.2, 0.9), ex + s * 0.005, roofY - 0.5, 0, 0, -s * (Math.PI / 2));
  }
  // Balcony
  b.box(m.deck, w, 0.12, 1.7, 0, upY + 0.02, hd + 0.8);
  b.box(m.timber, w + 0.1, 0.2, 0.1, 0, upY - 0.03, hd + 1.65);
  const posts = Math.round(w / 1.7);
  for (let i = 0; i <= posts; i++) b.box(m.frame, 0.045, 1, 0.045, -hw + 0.05 + ((w - 0.1) * i) / posts, upY + 0.58, hd + 1.6);
  b.box(m.frame, w, 0.04, 0.05, 0, upY + 1.08, hd + 1.6);
  b.box(glass, w, 0.86, 0.015, 0, upY + 0.58, hd + 1.6);
  f.build(furnitureUp);
  b.build(upstairs);

  // --- Roof: gables look at the sea -------------------------------------------
  // Own copies, because the roof fades out while it lifts
  const fading = new Map<THREE.Material, THREE.Material>();
  const fade = <T extends THREE.Material>(src: T): T => {
    if (!fading.has(src)) {
      const c = src.clone();
      c.userData = { ...src.userData };
      if (src.userData.room) roomLit(c, shape);
      fading.set(src, c);
    }
    return fading.get(src) as T;
  };
  const blue = data.roofStyle === 'blue-tile';
  const roofTile = new THREE.MeshStandardMaterial({
    map: textures.roof, normalMap: textures.roofN, color: blue ? '#7d9cc9' : data.roofStyle === 'hip-thatch' ? '#b3a290' : '#a39689', roughness: 0.78,
  });
  roofTile.userData = { metres: 3.4, turn: true };
  fading.set(roofTile, roofTile);
  const lining = indoor({ map: textures.hinoki, color: data.isLarge ? new THREE.Color().setRGB(0.92, 0.72, 0.52) : '#ffffff', roughness: 0.8 }, 2.6);
  if (!data.isLarge) lining.userData.whitewash = 0.9;
  fading.set(lining, lining);
  const rTimber = fade(m.timber);
  const rLight = fade(beam);
  const rWall = fade(wall);
  const rInner = fade(inner);
  const rGlass = fade(glass) as THREE.MeshStandardMaterial;
  const rFrame = fade(m.frame);

  const rGlow = fade(furniture.bulb);
  const rWash = furniture.wash;
  const gables = data.isLarge ? [{ cx: 0, half: hw, out: 0 }] : [{ cx: -hw / 2, half: hw / 2, out: 0 }, { cx: hw / 2, half: hw / 2, out: 0.7 }];
  gables.forEach(({ cx, half, out }) => {
    const rise = half * (data.isLarge ? 0.42 : 0.58);
    const slope = rise / half;
    const z0 = -hd - 0.8;
    const z1 = hd + 2.35 + out;
    const len = z1 - z0;
    const mz = (z0 + z1) / 2;
    const angle = Math.atan(slope);
    for (const s of [-1, 1]) {
      // Neighbouring gables meet in a valley, outer sides get an overhang
      const over = Math.abs(cx + s * half) > hw - 0.1 ? 0.85 : 0;
      const run = half + over;
      const sl = run / Math.cos(angle);
      const mx = cx + (s * run) / 2;
      const my = roofY + rise - (run / 2) * slope;
      b.box(roofTile, sl + 0.08, 0.1, len, mx, my + 0.24, mz, 0, 0, -s * angle);
      b.box(lining, sl, 0.04, len - 0.12, mx, my + 0.15, mz, 0, 0, -s * angle);
      for (let z = z0 + 0.12; z <= z1; z += 1.05) {
        const inside = z > -hd && z < hd - 0.3;
        b.box(inside ? rLight : rTimber, sl + 0.12, 0.17, 0.09, mx, my + 0.05, Math.min(z, z1 - 0.06), 0, 0, -s * angle);
      }
      b.box(rTimber, sl + 0.1, 0.26, 0.06, mx, my + 0.16, z1, 0, 0, -s * angle);
    }
    b.box(roofTile, 0.34, 0.07, len, cx, roofY + rise + 0.29, mz);
    b.box(rLight, 0.12, 0.24, len - 0.2, cx, roofY + rise - 0.06, mz);

    const tri = new THREE.Shape();
    tri.moveTo(-half + 0.05, 0);
    tri.lineTo(half - 0.05, 0);
    tri.lineTo(0, rise);
    const solid = new THREE.ExtrudeGeometry(tri, { depth: 0.2, bevelEnabled: false });
    b.add(rWall, solid, cx, roofY, -hd);
    b.add(rInner, new THREE.ShapeGeometry(tri), cx, roofY, -hd + 0.21);
    b.add(rGlass, new THREE.ShapeGeometry(tri), cx, roofY, hd - 0.16);
    // The inner walls reach up to the roof
    b.add(rInner, new THREE.ExtrudeGeometry(tri, { depth: 0.14, bevelEnabled: false }), cx, roofY - 0.02, pz - 0.07);
    if (data.isLarge) b.box(rInner, 0.2, rise, d - 0.45, 0, roofY + rise / 2 - 0.02, -0.05);
    if (data.isLarge) {
      for (const s of [-1, 1]) {
        const sl = half / Math.cos(angle) - 0.4;
        const sx = s * (half / 2 + 0.05);
        const sy = roofY + rise / 2;
        b.box(rGlow, sl, 0.02, 0.03, sx, sy - 0.03, pz + 0.1, 0, 0, -s * angle);
        b.add(rWash, new THREE.PlaneGeometry(sl, 1.0), sx - s * Math.sin(angle) * 0.5, sy - 0.5, pz + 0.085, 0, 0, -s * angle);
      }
    }
    // Timber screen in the front gable, glazing bars behind it
    const bars = Math.round((half * 2) / 0.8);
    for (let i = 1; i < bars; i++) {
      const x = -half + (half * 2 * i) / bars;
      const h = rise - Math.abs(x) * slope;
      if (h < 0.15) continue;
      b.box(rTimber, 0.075, h, 0.1, cx + x, roofY + h / 2, z1 - 0.25);
      if (i % 2 === 0) b.box(rFrame, 0.05, h, 0.07, cx + x, roofY + h / 2, hd - 0.16);
    }
    b.box(rTimber, half * 2, 0.2, 0.14, cx, roofY - 0.02, z1 - 0.25);
    b.box(rFrame, half * 2 - 0.4, 0.08, 0.12, cx, roofY + 0.02, hd - 0.16);
    // Tie beams across the open ceiling
    for (const z of [-hd * 0.45, hd * 0.35]) b.box(rLight, half * 2 - 0.3, 0.16, 0.12, cx, roofY + 0.06, z);
  });
  b.build(roof);

  // Tall posts carry the roof over the balcony, down to the deck
  const postXs = data.isLarge ? [-hw + 0.2, -hw / 3, hw / 3, hw - 0.2] : [-hw + 0.2, 0, hw - 0.2];
  const tallPosts = group();
  postXs.forEach((x) => {
    b.box(m.timber, 0.17, roofY, 0.17, x - 0.13, roofY / 2, hd + 2.05);
    b.box(m.timber, 0.17, roofY, 0.17, x + 0.13, roofY / 2, hd + 2.05);
  });
  // Slatted timber screen on the garden end of both side walls
  for (const s of [-1, 1]) {
    for (let i = 0; i < 9; i++) b.box(m.timber, 0.07, roofY - 0.1, 0.07, s * (hw + 0.06), roofY / 2, -hd + 0.15 + i * 0.13);
  }
  b.build(tallPosts);

  // --- Light -----------------------------------------------------------------
  let roofLift = 0;
  let upLift = 0;
  const roofMaterials = new Set<THREE.Material>();
  roof.children.forEach((c) => roofMaterials.add((c as THREE.Mesh).material as THREE.Material));

  const update: VillaInstance['update'] = (dt, time, timeOfDay, isOpen, isRoomView, activeFloor, activeRoomId, lamps) => {
    const step = (value: number, target: number) => {
      const next = value + (target - value) * (1 - Math.exp(-4.5 * dt));
      return Math.abs(next - target) < 0.002 ? target : next;
    };
    const dollhouse = isOpen && !isRoomView;
    const wasRoof = roofLift;
    const wasUp = upLift;
    roofLift = step(roofLift, dollhouse ? 1 : 0);
    upLift = step(upLift, dollhouse && activeFloor === 'downstairs' ? 1 : 0);

    roof.position.y = roofLift * 8;
    roof.visible = roofLift < 0.7;
    if (wasRoof !== roofLift) {
      const opacity = Math.max(0, 1 - roofLift * 1.45);
      roofMaterials.forEach((mat) => {
        if (mat === rGlass) return;
        mat.transparent = roofLift > 0;
        mat.opacity = opacity;
        mat.needsUpdate = (wasRoof === 0) !== (roofLift === 0);
      });
    }
    upstairs.position.y = upLift * 7;
    upstairs.visible = upLift < 0.55;
    tallPosts.visible = roofLift < 0.3;

    const night = THREE.MathUtils.clamp((timeOfDay - 0.28) / 0.45, 0, 1);
    const room = isOpen && isRoomView ? data.rooms.find((r) => r.id === activeRoomId) : undefined;
    const lightY = isOpen && activeFloor === 'upstairs' ? upY + 2.7 : 2.4;
    const flicker = room?.feature === 'fireplace' ? 1 + Math.sin(time * 7.3) * 0.05 : 1;
    const furnished = lamps !== null;
    const refit = furnitureUp.visible !== furnished;
    furnitureUp.visible = furnitureDown.visible = furnished;
    if (lamps) {
      if (lamps.interior.parent !== root) root.add(lamps.interior, lamps.pool);
      lamps.interior.position.set(room ? room.localPos[0] : 0, lightY, room ? room.localPos[2] : hd * 0.35);
      lamps.interior.intensity = (isOpen ? 2 + night * 17 : night * 15) * flicker;
      lamps.pool.position.set(poolX, 1.1, poolZ);
      lamps.pool.intensity = night * 14;
    }
    // Lit windows from outside; from inside the glass stays clear
    glass.emissiveIntensity = rGlass.emissiveIntensity = isOpen ? 0 : night * 1.15;
    glass.opacity = rGlass.opacity = isOpen ? 0.1 : 0.2 + night * 0.38;

    poolMat.emissiveIntensity = 0.12 + night * 0.75;
    poolMap.offset.set(Math.sin(time * 0.13) * 0.12, time * 0.012);
    return wasRoof !== roofLift || wasUp !== upLift || refit;
  };

  return { data, root, hitbox, update };
}
