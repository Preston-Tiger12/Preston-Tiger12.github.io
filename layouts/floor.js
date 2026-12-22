/* Glossy floor shared by the Home scene and the inspector: a three.js Reflector whose shader mixes the mirrored
 * view with reflected stars, a violet glow and a soft rim. On weak GPUs it keeps the look but skips the mirror. */
import * as THREE from "three";
import { Reflector } from "three/addons/objects/Reflector.js";

export function makeFloor({ radius = 3.2, reflect = true } = {}) {
  const FLOOR_R = radius;
  const floorShader = {
    name: "GlossFloor",
    uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: new THREE.Matrix4() }, uA: { value: 0 }, uT: { value: 0 }, uDark: { value: 1 }, uRefl: { value: reflect ? 1 : 0 } },
    vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec2 vP;
      void main(){ vUv = textureMatrix * vec4(position, 1.0); vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uA, uT, uDark, uRefl; varying vec4 vUv; varying vec2 vP;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){
        float r = length(vP) / ${FLOOR_R.toFixed(2)}, edge = 1.0 - smoothstep(0.3, 1.0, r);
        vec4 refl = uRefl > 0.5 ? texture2DProj(tDiffuse, vUv) : vec4(0.0);
        // reflected stars: one jittered point in some cells of a grid, twinkling slowly
        vec2 g = vP * 7.0, id = floor(g), f = fract(g) - 0.5 - (vec2(h(id + 1.7), h(id + 4.3)) - 0.5) * 0.7;
        float star = step(0.9, h(id)) * smoothstep(0.07, 0.0, length(f)) * (0.55 + 0.45 * sin(uT * 1.7 + h(id) * 40.0));
        vec3 base = vec3(0.93, 0.93, 0.91) * (1.0 - uDark);   // dark mode adds light only (see blending below)
        vec3 glow = vec3(0.32, 0.16, 0.58) * (1.0 - smoothstep(0.0, 0.7, r)) * 0.45 * uDark;
        float k = refl.a * (1.0 - 0.6 * r);
        // light: the reflection replaces some of the pale floor, so dark parts show dark; dark: it adds light
        vec3 col = mix(mix(base, refl.rgb, 0.4 * k), base + refl.rgb * 0.6 * k, uDark) + glow + vec3(0.85, 0.88, 1.0) * star * uDark;
        gl_FragColor = vec4(col, uA * edge * mix(0.55, 1.0, uDark));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  };
  const floorGeo = new THREE.CircleGeometry(FLOOR_R, 72);
  const floor = reflect ? new Reflector(floorGeo, { shader: floorShader, textureWidth: 512, textureHeight: 512, multisample: 2 })
    : new THREE.Mesh(floorGeo, new THREE.ShaderMaterial({ ...floorShader, uniforms: THREE.UniformsUtils.clone(floorShader.uniforms) }));
  Object.assign(floor.material, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  floor.rotation.x = -Math.PI / 2; floor.visible = false;
  // alpha 0..1, dark theme flag, time in seconds
  floor.userData.set = (alpha, dark, t) => {
    const u = floor.material.uniforms;
    floor.visible = alpha > 0.004; u.uA.value = alpha; u.uT.value = t; u.uDark.value = dark ? 1 : 0;
    // dark: the floor only adds light (reflection, glow, stars), so it never dims the page text under the canvas
    const fb = dark ? THREE.AdditiveBlending : THREE.NormalBlending;
    if (floor.material.blending !== fb) { floor.material.blending = fb; floor.material.needsUpdate = true; }
  };
  // the mirror renders the scene into a texture, which needs its own shader variants: compile them ahead of time
  floor.userData.precompile = (renderer, obj, camera, scene) => {
    if (!floor.getRenderTarget) return Promise.resolve();
    renderer.setRenderTarget(floor.getRenderTarget()); const p = renderer.compileAsync(obj, camera, scene); renderer.setRenderTarget(null); return p;
  };
  return floor;
}
