import * as THREE from 'three';

/** The waterline, shared by sea and sand so foam and wet sand always meet */
export const SWASH_GLSL = /* glsl */ `
  float shoreZ(float x) { return -6.0 + 0.0048 * x * x; }
  float waterline(float x, float t) {
    return -1.5 + sin(x * 0.13 + 1.0) * 0.75 + sin(x * 0.41) * 0.32 + sin(x * 1.07 + 2.0) * 0.12
      - sin(t * 0.55 + x * 0.045) * 1.25;
  }
`;

export interface WaterUniforms {
  uTime: { value: number };
  uSunDir: { value: THREE.Vector3 };
  uSunColor: { value: THREE.Color };
  uSkyTop: { value: THREE.Color };
  uSkyHorizon: { value: THREE.Color };
  uNight: { value: number };
  uWater: { value: THREE.Texture };
}

/** Colours in this shader are screen colours, not linear light: it writes straight to the canvas. */
export function createOceanMaterial(water: THREE.Texture): { material: THREE.ShaderMaterial; uniforms: WaterUniforms } {
  const uniforms: WaterUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.35, 0.85).normalize() },
    uSunColor: { value: new THREE.Color(1, 1, 1) },
    uSkyTop: { value: new THREE.Color() },
    uSkyHorizon: { value: new THREE.Color() },
    uNight: { value: 0 },
    uWater: { value: water },
  };

  const material = new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorld;
      ${SWASH_GLSL}
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        float d = w.z - shoreZ(w.x);
        float open = smoothstep(4.0, 26.0, d);
        w.y += (sin(w.z * 0.21 + uTime * 0.9 + w.x * 0.04) * 0.14 + cos(w.x * 0.15 - uTime * 0.7 + w.z * 0.1) * 0.07) * open;
        // The thin sheet of water climbs the sand
        w.y = max(w.y, -d * 0.072 + 0.05);
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyTop;
      uniform vec3 uSkyHorizon;
      uniform float uNight;
      uniform sampler2D uWater;
      varying vec3 vWorld;
      ${SWASH_GLSL}

      void main() {
        float shore = vWorld.z - shoreZ(vWorld.x);
        float d = shore - waterline(vWorld.x, uTime);
        if (d < 0.0) discard;

        vec2 p = vWorld.xz;
        float dist = length(cameraPosition - vWorld);
        vec4 n1 = texture2D(uWater, p * vec2(0.045, 0.06) + vec2(0.006, -0.018) * uTime);
        vec4 n2 = texture2D(uWater, p * vec2(0.13, 0.17) + vec2(-0.016, -0.022) * uTime);
        vec4 n3 = texture2D(uWater, p * 0.013 + vec2(0.002, -0.003) * uTime);
        vec2 slope = (n1.rg - 0.5) * 0.6 + (n2.rg - 0.5) * 0.55 + (n3.rg - 0.5) * 0.5;
        slope *= mix(0.25, 1.0, smoothstep(0.0, 12.0, d)) / (1.0 + dist * 0.004);
        vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
        vec3 V = normalize(cameraPosition - vWorld);

        // Depth colour: sand shows through, then turquoise, then deep teal
        float depth = smoothstep(0.0, 1.0, d / 75.0 + (n3.a - 0.5) * 0.22);
        vec3 shallow = mix(vec3(0.42, 0.74, 0.73), vec3(0.13, 0.27, 0.33), uNight);
        vec3 mid = mix(vec3(0.17, 0.57, 0.62), vec3(0.06, 0.21, 0.29), uNight);
        vec3 deep = mix(vec3(0.07, 0.38, 0.47), vec3(0.03, 0.13, 0.20), uNight);
        vec3 col = mix(shallow, mid, smoothstep(0.0, 0.2, depth));
        col = mix(col, deep, smoothstep(0.25, 1.0, depth));
        col *= 0.9 + (n1.a - 0.5) * 0.35 + (n2.r - 0.5) * 0.3;

        // Sky on the surface
        vec3 R = reflect(-V, N);
        vec3 sky = mix(uSkyHorizon, uSkyTop, pow(clamp(R.y, 0.0, 1.0), 0.6));
        float fresnel = 0.03 + 0.75 * pow(1.0 - max(dot(V, N), 0.0), 4.5);
        col = mix(col, sky, fresnel);

        // Path of light under the sun or the moon
        float spec = max(dot(N, normalize(uSunDir + V)), 0.0);
        col += uSunColor * (pow(spec, 420.0) * 1.5 + pow(spec, 60.0) * 0.16);

        // Foam: bright rim, lace behind it, and breaking crests further out
        float lace = texture2D(uWater, p * 0.17 + slope * 0.12 + vec2(0.0, -0.012) * uTime).b;
        float lace2 = texture2D(uWater, p * 0.31 + vec2(0.01, 0.0) * uTime).b;
        float cover = smoothstep(0.35, 0.8, n3.a + n1.a * 0.45);
        float rim = smoothstep(0.55, 0.0, d) * (0.55 + 0.6 * n2.a);
        float web = max(lace, lace2 * 0.75) * smoothstep(15.0, 1.0, d) * (0.45 + 0.75 * cover);
        float phase = fract(uTime * 0.045 + sin(vWorld.x * 0.03) * 0.12);
        float crest = 20.0 * (1.0 - phase) + 1.0 + sin(vWorld.x * 0.09) * 1.4;
        float behind = shore - crest;
        float strength = smoothstep(0.0, 0.25, phase) * smoothstep(1.0, 0.7, phase) * smoothstep(0.3, 0.62, n3.a + 0.18 * sin(vWorld.x * 0.05 + uTime * 0.1));
        float breaker = strength * (smoothstep(-0.3, 0.1, behind) * smoothstep(3.6, 0.2, behind)) * (0.12 + lace * 0.8 + n2.a * 0.5);
        float foam = clamp(rim + web + breaker, 0.0, 1.0);
        vec3 foamCol = mix(vec3(0.97, 0.98, 0.97), vec3(0.42, 0.55, 0.64), uNight);
        col = mix(col, foamCol, foam);

        float alpha = mix(0.14, 0.97, smoothstep(0.0, 9.0, d));
        alpha = max(alpha, max(foam * 0.95, fresnel));

        col = mix(col, uSkyHorizon, smoothstep(90.0, 420.0, dist) * 0.85);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  return { material, uniforms };
}
