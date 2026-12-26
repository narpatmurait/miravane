import * as THREE from 'three';

/** Measures of one villa that its indoor light depends on */
export interface RoomShape {
  hw: number;
  hd: number;
  /** z of the wall between the sea rooms and the service rooms behind them */
  partition: number;
  /** Living and dining share one space downstairs */
  open: boolean;
}

/**
 * Indoor daylight without the cost of tracing it: surfaces get brighter towards
 * the sea glass, and darker where walls, floor and ceiling meet.
 */
export function roomLit<T extends THREE.Material>(mat: T, shape: RoomShape): T {
  mat.userData.room = shape;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRoom = { value: new THREE.Vector4(shape.hw - 0.3, shape.hd - 0.2, shape.partition, shape.open ? 1 : 0) };
    // White stain over timber, 0..1: hides the yellow of the wood but keeps its grain
    shader.uniforms.uWhitewash = { value: mat.userData.whitewash ?? 0 };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRoomP;\nvarying vec3 vRoomN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoomP = position;\nvRoomN = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec4 uRoom;
        uniform float uWhitewash;
        varying vec3 vRoomP;
        varying vec3 vRoomN;
        float corner(float d, float facing) { return 1.0 - 0.5 * exp(-max(d, 0.0) / 0.42) * (1.0 - abs(facing)); }`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float grain = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.94, 0.88) * (0.62 + 0.62 * grain), uWhitewash);`
      )
      .replace(
        '#include <aomap_fragment>',
        `{
          vec3 n = normalize(vRoomN) * (gl_FrontFacing ? 1.0 : -1.0);
          float up = step(3.12, vRoomP.y);
          float back = step(vRoomP.z, uRoom.z);
          float low = mix(0.15, 3.21, up);
          float shade = corner(uRoom.x - abs(vRoomP.x), n.x);
          shade *= mix(corner(abs(vRoomP.x) - 0.1, n.x), 1.0, uRoom.w * (1.0 - up) * (1.0 - back));
          shade *= corner(abs(vRoomP.z - uRoom.z) - 0.07, n.z);
          shade *= mix(1.0, corner(vRoomP.z + uRoom.y, n.z), back);
          shade *= corner(vRoomP.y - low, n.y);
          shade *= mix(corner(2.8 - vRoomP.y, n.y), 1.0, up);
          float away = (uRoom.y - vRoomP.z) / 4.2;
          float glass = (0.62 + 0.38 * n.z + 0.12 * n.y) / (1.0 + away * away);
          float day = mix(0.40 + 1.0 * glass, 0.62 + 0.18 * n.y, back) + up * 0.06;
          float ceil = smoothstep(-0.4, -0.8, n.y);
          day *= 1.0 + (0.5 + 0.75 * uWhitewash) * ceil;
          vec3 tone = mix(vec3(1.24, 1.05, 0.90), vec3(1.14, 1.08, 1.0), clamp(glass, 0.0, 1.0));
          // Boards and plaster above pick up light from the pale floor, not from the garden
          tone = mix(tone, mix(vec3(1.18, 1.04, 0.98), vec3(1.12, 1.05, 1.06), uWhitewash), ceil);
          reflectedLight.indirectDiffuse *= shade * day * tone;
          reflectedLight.indirectSpecular *= shade * day;
          reflectedLight.directDiffuse *= mix(1.0, shade, 0.35);
        }`
      );
  };
  return mat;
}
