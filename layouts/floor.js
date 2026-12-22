/* Glass floor shared by the Home scene and the inspector: a rounded square pane (three.js Reflector) whose shader
 * mixes the mirrored view with reflected stars, a violet glow, a bright rim and a soft sheen. On weak GPUs it keeps the look but skips the mirror. */
import * as THREE from "three";
import { Reflector } from "three/addons/objects/Reflector.js";

export function makeFloor({ radius = 2.9, reflect = true } = {}) {
  const FLOOR_R = radius;
  const floorShader = {
    name: "GlossFloor",
    uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: new THREE.Matrix4() }, uA: { value: 0 }, uT: { value: 0 }, uDark: { value: 1 }, uRefl: { value: reflect ? 1 : 0 } },
    vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec2 vP;
      void main(){ vUv = textureMatrix * vec4(position, 1.0); vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uA, uT, uDark, uRefl; varying vec4 vUv; varying vec2 vP;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){
        // a rounded square pane of glass: signed distance to its edge (negative inside), in floor units
        float R = ${FLOOR_R.toFixed(2)}, corner = R * 0.22;
        vec2 q = abs(vP) - vec2(R - corner);
        float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - corner;
        float inside = 1.0 - smoothstep(-0.012, 0.004, d);
        float rim = smoothstep(0.035, 0.0, abs(d + 0.02)) * inside;              // the bright edge of the glass
        float depth = clamp(-d / (R * 0.6), 0.0, 1.0);                           // 0 at the edge, 1 towards the middle
        vec4 refl = uRefl > 0.5 ? texture2DProj(tDiffuse, vUv) : vec4(0.0);
        // reflected stars: one jittered point in some cells of a grid, twinkling slowly
        vec2 g = vP * 7.0, id = floor(g), f = fract(g) - 0.5 - (vec2(h(id + 1.7), h(id + 4.3)) - 0.5) * 0.7;
        float star = step(0.9, h(id)) * smoothstep(0.07, 0.0, length(f)) * (0.55 + 0.45 * sin(uT * 1.7 + h(id) * 40.0));
        float sheen = smoothstep(0.35, 0.0, abs((vP.x + vP.y) / R - 0.55)) * 0.5;   // a soft diagonal highlight across the pane
        float k = refl.a * (0.45 + 0.55 * depth);
        vec3 tint = mix(vec3(0.95, 0.96, 0.98), vec3(0.05, 0.07, 0.16), uDark);
        vec3 glow = vec3(0.32, 0.16, 0.58) * depth * 0.4 * uDark;
        vec3 edge = mix(vec3(0.55, 0.62, 0.85), vec3(0.65, 0.75, 1.0), uDark);
        vec3 col = mix(mix(tint, refl.rgb, 0.4 * k), tint + refl.rgb * 0.6 * k, uDark) + glow
          + vec3(0.85, 0.88, 1.0) * star * uDark * 0.8 + edge * (rim * 0.9 + sheen * 0.12);
        float a = inside * mix(0.55, 1.0, uDark) * (0.55 + 0.45 * depth) + rim * 0.5;
        gl_FragColor = vec4(col, uA * min(a, 1.0));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  };
  const floorGeo = new THREE.PlaneGeometry(FLOOR_R * 2, FLOOR_R * 2);
  const floor = reflect ? new Reflector(floorGeo, { shader: floorShader, textureWidth: 512, textureHeight: 512, multisample: 2 })
    : new THREE.Mesh(floorGeo, new THREE.ShaderMaterial({ ...floorShader, uniforms: THREE.UniformsUtils.clone(floorShader.uniforms) }));
  Object.assign(floor.material, { transparent: true, depthWrite: false, blending: THREE.CustomBlending,
    blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  floor.rotation.x = -Math.PI / 2; floor.visible = false;
  // alpha 0..1, dark theme flag, time in seconds
  floor.userData.set = (alpha, dark, t) => {
    const u = floor.material.uniforms;
    floor.visible = alpha > 0.004; u.uA.value = alpha; u.uT.value = t; u.uDark.value = dark ? 1 : 0;
    // dark: the floor only adds light and leaves the canvas alpha alone, so the page under the canvas is never dimmed
    const fb = dark ? THREE.CustomBlending : THREE.NormalBlending;
    if (floor.material.blending !== fb) { floor.material.blending = fb; floor.material.needsUpdate = true; }
  };
  // the mirror renders the scene into a texture, which needs its own shader variants: compile them ahead of time
  floor.userData.precompile = (renderer, obj, camera, scene) => {
    if (!floor.getRenderTarget) return Promise.resolve();
    renderer.setRenderTarget(floor.getRenderTarget()); const p = renderer.compileAsync(obj, camera, scene); renderer.setRenderTarget(null); return p;
  };
  return floor;
}
