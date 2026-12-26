import * as THREE from 'three';
import { BEACH_SPOTS, VILLAS } from '../data/resortData';
import { ResortState, VillaId } from '../types';
import { BayEnvironmentHandles, createBayEnvironment, ShadowFocus } from './BayEnvironment';
import { createCoastalEnvMap, loadResortTextures } from './Textures';
import { createVillaInstance, createVillaLamps, roomView, VillaInstance } from './VillaBuilder';

export interface ProjectedLabel {
  id: string;
  x: number;
  y: number;
  visible: boolean;
}

export interface EngineCallbacks {
  onHoverVilla: (id: VillaId | null) => void;
  onSelectVilla: (id: VillaId) => void;
  onSelectRoom: (roomId: string) => void;
  onCameraUpdate: (yaw: number, mapConeAngle: number, cameraX: number) => void;
  onLabelsUpdate: (villaLabels: ProjectedLabel[], roomLabels: ProjectedLabel[]) => void;
  onReady: () => void;
}

export class MiravaneEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private bay: BayEnvironmentHandles | null = null;
  private sceneChanged = true;
  private lamps = createVillaLamps();
  private villas: Map<VillaId, VillaInstance> = new Map();
  private callbacks: EngineCallbacks;

  private state: ResortState;
  private animFrameId = 0;
  private clock = new THREE.Clock();

  // Smooth camera state
  private currentPos = new THREE.Vector3(-72, 22, 26);
  private currentLook = new THREE.Vector3(6, 4, -8);
  private targetPos = new THREE.Vector3(-72, 22, 26);
  private targetLook = new THREE.Vector3(6, 4, -8);

  // Interactive orbit / look-around offsets (oblique coastal framing matching 01-hero.jpg)
  private bayAzimuth = -1.17;
  private bayElevation = 0.135;
  private bayDistance = 96;
  private bayCenter = new THREE.Vector3(-4, 9.5, -13);

  private villaOrbitYaw = 0.42;
  private lookYaw = 0;
  private lookPitch = -0.04;

  private smoothTime: number;
  private lastLabelKey = '';
  private lastCameraKey = '';
  private pixelRatio = Math.min(window.devicePixelRatio, 2);
  private slowTime = 0;
  private disposed = false;

  // Pointer & pinch state
  private pointers = new Map<number, { x: number; y: number }>();
  private downPointer = { x: 0, y: 0 };
  private dragMoved = false;
  private lastPointer = { x: 0, y: 0 };
  private pinchDist = 0;
  private raycaster = new THREE.Raycaster();
  private pointerNDC = new THREE.Vector2();

  constructor(container: HTMLElement, initialState: ResortState, callbacks: EngineCallbacks) {
    this.container = container;
    this.state = { ...initialState };
    this.smoothTime = initialState.timeOfDay;
    this.callbacks = callbacks;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.environment = createCoastalEnvMap(this.renderer);
    this.camera = new THREE.PerspectiveCamera(
      38,
      container.clientWidth / container.clientHeight,
      0.15,
      1100
    );

    this.computeCameraTargets(true);
    void this.load();
  }

  private async load() {
    const textures = await loadResortTextures();
    if (this.disposed) return;
    this.bay = createBayEnvironment(textures);
    this.scene.add(this.bay.group);
    this.scene.fog = new THREE.FogExp2(0xffffff, 0.003);

    VILLAS.forEach((v) => {
      const inst = createVillaInstance(v, textures);
      this.scene.add(inst.root);
      this.villas.set(v.id, inst);
    });

    this.computeCameraTargets(true);
    this.bindEvents();
    this.animate();

    // Ready once the first full frame has been drawn
    requestAnimationFrame(() => {
      if (!this.disposed) this.callbacks.onReady();
    });
  }

  public setState(next: ResortState) {
    const modeChanged = next.mode !== this.state.mode;
    const villaChanged = next.selectedVillaId !== this.state.selectedVillaId;
    const roomChanged = next.selectedRoomId !== this.state.selectedRoomId;
    const beachChanged = next.beachSpotId !== this.state.beachSpotId;

    const floorChanged = next.floor !== this.state.floor;

    this.state = { ...next };

    if (modeChanged || villaChanged || roomChanged || beachChanged || floorChanged) {
      if (next.mode === 'room') {
        const villa = this.villas.get(next.selectedVillaId);
        const room = villa?.data.rooms.find((r) => r.id === next.selectedRoomId);
        this.lookYaw = (villa?.data.rotationY ?? 0) + (villa && room ? roomView(villa.data, room).yaw : 0);
        this.lookPitch = -0.09;
      } else if (next.mode === 'beach') {
        const spot = BEACH_SPOTS.find((b) => b.id === next.beachSpotId);
        if (spot) {
          const dx = spot.lookAt[0] - spot.position[0];
          const dz = spot.lookAt[2] - spot.position[2];
          this.lookYaw = Math.atan2(dx, dz);
          this.lookPitch = 0.02;
        }
      } else if (next.mode === 'villa' && (modeChanged || villaChanged)) {
        this.villaOrbitYaw = 0.42;
      }
      this.computeCameraTargets(false);
    }
  }

  private computeCameraTargets(immediate: boolean) {
    if (this.state.mode === 'bay') {
      const cosEl = Math.cos(this.bayElevation);
      this.targetPos.set(
        this.bayCenter.x + Math.sin(this.bayAzimuth) * cosEl * this.bayDistance,
        this.bayCenter.y + Math.sin(this.bayElevation) * this.bayDistance,
        this.bayCenter.z + Math.cos(this.bayAzimuth) * cosEl * this.bayDistance
      );
      this.targetLook.copy(this.bayCenter);
    } else if (this.state.mode === 'villa') {
      const villa = this.villas.get(this.state.selectedVillaId);
      if (villa) {
        const portrait = this.camera.aspect < 1;
        const [vx, vy, vz] = villa.data.position;
        const rot = villa.data.rotationY + this.villaOrbitYaw;
        const zoom = portrait ? 1.75 : 1;
        const dist = (villa.data.isLarge ? 26 : 20) * zoom;
        const height = (this.state.floor === 'upstairs' ? 19 : 16.5) * zoom;
        this.targetPos.set(vx + Math.sin(rot) * dist, vy + height, vz + Math.cos(rot) * dist);
        this.targetLook.set(vx, vy + (this.state.floor === 'upstairs' ? 3.5 : 1.2), vz + 1.0);
        // Keep the house clear of the text: beside it on wide screens, above it on phones
        if (portrait) {
          this.targetLook.x += Math.sin(rot) * 9;
          this.targetLook.z += Math.cos(rot) * 9;
        } else {
          this.targetLook.x -= Math.cos(rot) * 4;
          this.targetLook.z += Math.sin(rot) * 4;
        }
      }
    } else if (this.state.mode === 'room') {
      const villa = this.villas.get(this.state.selectedVillaId);
      const room = villa?.data.rooms.find((r) => r.id === this.state.selectedRoomId);
      if (villa && room) {
        const local = roomView(villa.data, room).position;
        local.applyAxisAngle(new THREE.Vector3(0, 1, 0), villa.data.rotationY);
        local.add(new THREE.Vector3(...villa.data.position));
        this.targetPos.copy(local);
        const dir = new THREE.Vector3(
          Math.sin(this.lookYaw) * Math.cos(this.lookPitch),
          Math.sin(this.lookPitch),
          Math.cos(this.lookYaw) * Math.cos(this.lookPitch)
        );
        this.targetLook.copy(local).add(dir.multiplyScalar(10));
      }
    } else if (this.state.mode === 'beach') {
      const spot = BEACH_SPOTS.find((b) => b.id === this.state.beachSpotId);
      if (spot) {
        this.targetPos.set(...spot.position);
        const dir = new THREE.Vector3(
          Math.sin(this.lookYaw) * Math.cos(this.lookPitch),
          Math.sin(this.lookPitch),
          Math.cos(this.lookYaw) * Math.cos(this.lookPitch)
        );
        this.targetLook.copy(this.targetPos).add(dir.multiplyScalar(12));
      }
    }

    if (immediate) {
      this.currentPos.copy(this.targetPos);
      this.currentLook.copy(this.targetLook);
    }
  }

  private bindEvents() {
    const dom = this.renderer.domElement;

    const updateNDC = (e: PointerEvent) => {
      const rect = dom.getBoundingClientRect();
      this.pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const pickVilla = (): VillaId | null => {
      this.raycaster.setFromCamera(this.pointerNDC, this.camera);
      const hitboxes = Array.from(this.villas.values()).map((v) => v.hitbox);
      const hits = this.raycaster.intersectObjects(hitboxes, false);
      return hits.length > 0 ? (hits[0].object.userData.villaId as VillaId) : null;
    };

    const pinchDistance = () => {
      const [a, b] = Array.from(this.pointers.values());
      return Math.hypot(a.x - b.x, a.y - b.y);
    };

    const zoomBay = (delta: number) => {
      this.bayDistance = THREE.MathUtils.clamp(this.bayDistance + delta, 42, 125);
      this.computeCameraTargets(false);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const point = { x: e.clientX, y: e.clientY };
      this.pointers.set(e.pointerId, point);
      if (this.pointers.size === 1) {
        this.dragMoved = false;
        this.downPointer = point;
        this.lastPointer = point;
      } else {
        this.dragMoved = true; // a second finger is never a tap
        this.pinchDist = pinchDistance();
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (this.pointers.has(e.pointerId)) {
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (this.pointers.size > 1) {
          const dist = pinchDistance();
          if (this.state.mode === 'bay') zoomBay((this.pinchDist - dist) * 0.18);
          this.pinchDist = dist;
          return;
        }

        // Measured from where the press began, so a slow drag is not read as a click
        if (Math.hypot(e.clientX - this.downPointer.x, e.clientY - this.downPointer.y) > 5) {
          this.dragMoved = true;
        }
        const dx = e.clientX - this.lastPointer.x;
        const dy = e.clientY - this.lastPointer.y;
        this.lastPointer = { x: e.clientX, y: e.clientY };

        if (this.state.mode === 'bay') {
          this.bayAzimuth = THREE.MathUtils.clamp(this.bayAzimuth - dx * 0.0045, -1.32, 0.95);
          this.bayElevation = THREE.MathUtils.clamp(this.bayElevation + dy * 0.0035, 0.1, 0.65);
        } else if (this.state.mode === 'villa') {
          this.villaOrbitYaw = THREE.MathUtils.clamp(this.villaOrbitYaw - dx * 0.005, -0.8, 1.2);
        } else {
          this.lookYaw += dx * 0.0055;
          this.lookPitch = THREE.MathUtils.clamp(this.lookPitch + dy * 0.004, -0.75, 0.65);
        }
        this.computeCameraTargets(false);
        return;
      }

      // Hover only over the scene itself: labels and the map report their own hover
      if (e.target !== dom || e.pointerType === 'touch') return;
      if (this.state.mode === 'bay') {
        updateNDC(e);
        const hovered = pickVilla();
        if (hovered !== this.state.hoveredVillaId) this.callbacks.onHoverVilla(hovered);
        dom.style.cursor = hovered ? 'pointer' : 'grab';
      } else {
        dom.style.cursor = 'grab';
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!this.pointers.delete(e.pointerId)) return;
      if (this.pointers.size > 0) {
        // Carry on with the remaining finger without a jump
        this.lastPointer = { ...Array.from(this.pointers.values())[0] };
        return;
      }
      if (e.type === 'pointerup' && !this.dragMoved && this.state.mode === 'bay') {
        updateNDC(e);
        const picked = pickVilla();
        if (picked) this.callbacks.onSelectVilla(picked);
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (this.state.mode !== 'bay') return;
      e.preventDefault();
      zoomBay(e.deltaY * 0.045);
    };

    const onResize = () => {
      const w = this.container.clientWidth;
      const h = this.container.clientHeight;
      if (!w || !h) return;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.computeCameraTargets(false);
    };

    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    dom.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('resize', onResize);

    this.cleanupEvents = () => {
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      dom.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', onResize);
    };
  }

  private cleanupEvents = () => {};

  private projectToScreen(worldPos: THREE.Vector3): { x: number; y: number; visible: boolean } {
    const v = worldPos.clone().project(this.camera);
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    return {
      x: (v.x * 0.5 + 0.5) * w,
      y: (-v.y * 0.5 + 0.5) * h,
      visible: v.z < 1 && v.x >= -1.15 && v.x <= 1.15 && v.y >= -1.15 && v.y <= 1.15,
    };
  }

  private animate = () => {
    if (!this.bay) return;
    this.animFrameId = requestAnimationFrame(this.animate);
    const dt = Math.min(this.clock.getDelta(), 0.1);
    this.adaptResolution(dt);
    const elapsed = this.clock.elapsedTime;

    // Smooth camera interpolation
    const lerpSpeed = this.state.mode === 'room' || this.state.mode === 'beach' ? 8.5 : 4.2;
    const alpha = 1 - Math.exp(-lerpSpeed * dt);
    this.currentPos.lerp(this.targetPos, alpha);
    this.currentLook.lerp(this.targetLook, alpha);

    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);

    // Rooms and beach views need a wider lens than the view over the bay
    const eyeLevel = this.state.mode === 'room' || this.state.mode === 'beach';
    const targetFov = this.state.mode === 'room' ? 56 : eyeLevel ? 54 : 38;
    if (Math.abs(this.camera.fov - targetFov) > 0.01) {
      this.camera.fov += (targetFov - this.camera.fov) * alpha;
      this.camera.updateProjectionMatrix();
    }
    this.camera.updateMatrixWorld();

    // Glide to the chosen hour
    this.smoothTime += (this.state.timeOfDay - this.smoothTime) * (1 - Math.exp(-5 * dt));
    this.scene.environmentIntensity = THREE.MathUtils.lerp(
      0.55,
      0.13,
      THREE.MathUtils.clamp((this.smoothTime - 0.2) / 0.7, 0, 1)
    );

    // The lamps belong to the open villa, or else to the one nearest the camera
    let lit = this.state.selectedVillaId;
    if (this.state.mode === 'bay' || this.state.mode === 'beach') {
      let best = Infinity;
      VILLAS.forEach((v) => {
        const away = Math.hypot(v.position[0] - this.camera.position.x, v.position[2] - this.camera.position.z);
        if (away < best) {
          best = away;
          lit = v.id;
        }
      });
    }

    // Update all 5 villas
    this.villas.forEach((inst, id) => {
      const isOpen = (this.state.mode === 'villa' || this.state.mode === 'room') && id === this.state.selectedVillaId;
      const moving = inst.update(
        dt,
        elapsed,
        this.smoothTime,
        isOpen,
        this.state.mode === 'room',
        this.state.floor,
        this.state.selectedRoomId,
        inst.data.id === lit ? this.lamps : null
      );
      if (moving) this.sceneChanged = true;
    });

    // Sky, sea, lights. Shadows are redrawn only when something that casts them has moved
    this.bay.update(elapsed, this.smoothTime, this.shadowFocus(), this.sceneChanged);
    this.sceneChanged = false;
    (this.scene.fog as THREE.FogExp2).color.copy(this.bay.fogColor);

    // Project 3D labels
    const villaLabels: ProjectedLabel[] = [];
    if (this.state.mode === 'bay') {
      VILLAS.forEach((v) => {
        const pt = new THREE.Vector3(v.position[0], v.position[1] + 10, v.position[2]);
        const p = this.projectToScreen(pt);
        villaLabels.push({ id: v.id, ...p });
      });
    }

    const roomLabels: ProjectedLabel[] = [];
    if (this.state.mode === 'villa') {
      const activeVilla = this.villas.get(this.state.selectedVillaId);
      if (activeVilla) {
        activeVilla.data.rooms
          .filter((r) => r.floor === this.state.floor)
          .forEach((r) => {
            const pt = new THREE.Vector3(r.localPos[0], r.localPos[1] + 0.6, r.localPos[2]);
            pt.applyAxisAngle(new THREE.Vector3(0, 1, 0), activeVilla.data.rotationY);
            pt.add(new THREE.Vector3(...activeVilla.data.position));
            const p = this.projectToScreen(pt);
            roomLabels.push({ id: r.id, ...p });
          });
      }
    }

    // Only wake React when something on screen really moved
    const labelKey = [...villaLabels, ...roomLabels]
      .map((l) => (l.visible ? `${l.id}:${l.x.toFixed(1)},${l.y.toFixed(1)}` : `${l.id}:-`))
      .join('|');
    if (labelKey !== this.lastLabelKey) {
      this.lastLabelKey = labelKey;
      this.callbacks.onLabelsUpdate(villaLabels, roomLabels);
    }

    // Emit camera yaw for map & floorplan light cones
    const camDir = new THREE.Vector3().subVectors(this.currentLook, this.currentPos);
    const mapConeAngle = Math.atan2(-camDir.x, camDir.z); // map is drawn from the hills: sea up, +X to the left
    const activeVillaRot = this.villas.get(this.state.selectedVillaId)?.data.rotationY ?? 0;
    const yaw = this.lookYaw - activeVillaRot;
    const cameraKey = `${yaw.toFixed(3)}|${mapConeAngle.toFixed(3)}|${this.currentPos.x.toFixed(1)}`;
    if (cameraKey !== this.lastCameraKey) {
      this.lastCameraKey = cameraKey;
      this.callbacks.onCameraUpdate(yaw, mapConeAngle, this.currentPos.x);
    }

    this.renderer.render(this.scene, this.camera);
  };

  private shadowFocus(): ShadowFocus {
    const { mode, selectedVillaId } = this.state;
    if (mode === 'villa' || mode === 'room') {
      const v = this.villas.get(selectedVillaId);
      if (v) return { x: v.data.position[0], y: v.data.position[1], z: v.data.position[2], radius: 21 };
    }
    if (mode === 'beach') {
      const spot = BEACH_SPOTS.find((b) => b.id === this.state.beachSpotId);
      if (spot && spot.id !== 'jetty') return { x: spot.position[0] + 14, y: 1, z: spot.position[2] - 4, radius: 44 };
    }
    return { x: 0, y: 2, z: -12, radius: 100 };
  }

  /** Lower the render resolution step by step on devices that cannot keep up */
  private adaptResolution(dt: number) {
    this.slowTime = dt > 1 / 28 ? this.slowTime + dt : Math.max(0, this.slowTime - dt * 2);
    if (this.slowTime > 1.5 && this.pixelRatio > 0.7) {
      this.slowTime = 0;
      this.pixelRatio = Math.max(0.7, this.pixelRatio * 0.8);
      this.renderer.setPixelRatio(this.pixelRatio);
    }
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.animFrameId);
    this.cleanupEvents();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
