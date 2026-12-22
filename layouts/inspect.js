/* Full-screen viewer for the F1 car, opened from the anatomy section on Home. */

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { buildF1 } from "./vehicles.js";
import { FACTS } from "./mcl38.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const isDark = () => (document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark";

// label id -> the model's part groups it covers, plus a few extra parts you can only pick here
const GROUPS = {
  frontWing: ["frontWing"], nose: ["nose"], halo: ["halo"], sidepods: ["sidepodL", "sidepodR"], tyres: ["wheelFL", "wheelFR", "wheelRL", "wheelRR"],
  rearWing: ["rearWing"], powerUnit: ["powerUnit"], floor: ["floor"], engineCover: ["engineCover"], chassis: ["chassis"], suspension: ["suspension"],
};
// airflow for the assembled car: the car's top height (per x and z) and half-width (per x) are binned from its
// own vertices; each streamline follows that envelope, rising ahead of an obstacle and settling slowly behind it
function buildFlow(car, dark) {
  const X0 = -2.7, X1 = 2.7, NX = 108, dx = (X1 - X0) / NX, NZ = 36, ZM = 0.9;
  const H = Array.from({ length: NZ + 1 }, () => new Float32Array(NX + 1)), W = new Float32Array(NX + 1);
  const shown = o => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; };
  const v = new THREE.Vector3(), m = new THREE.Matrix4(), inv = car.group.matrixWorld.clone().invert();
  car.group.traverse(o => {
    if (!o.isMesh || o.userData.decal || !shown(o)) return;
    const p = o.geometry.attributes.position; m.multiplyMatrices(inv, o.matrixWorld);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      const ix = Math.round((v.x - X0) / dx), iz = Math.round((v.z + ZM) / (2 * ZM) * NZ);
      if (ix < 0 || ix > NX) continue;
      if (iz >= 0 && iz <= NZ && v.y > H[iz][ix]) H[iz][ix] = v.y;
      if (v.y < 0.75 && Math.abs(v.z) > W[ix]) W[ix] = Math.abs(v.z);
    }
  });
  const envelope = (a, up = 0.9, down = 0.3) => {
    for (let i = 1; i <= NX; i++) a[i] = Math.max(a[i], a[i - 1] - up * dx);       // flow travels towards -x: rise ahead
    for (let i = NX - 1; i >= 0; i--) a[i] = Math.max(a[i], a[i + 1] - down * dx);  // and settle slowly in the wake
    for (let pass = 0; pass < 3; pass++) {                                            // box blur: smooth, not bumpy
      const c = a.slice(); for (let i = 0; i <= NX; i++) { let sum = 0, n = 0; for (let j = Math.max(0, i - 4); j <= Math.min(NX, i + 4); j++) { sum += c[j]; n++; } a[i] = Math.max(a[i] * 0.6, sum / n); }
    }
    return a;
  };
  const column = z => { const c = Math.round((z + ZM) / (2 * ZM) * NZ), a = new Float32Array(NX + 1);
    for (let k = Math.max(0, c - 1); k <= Math.min(NZ, c + 1); k++) for (let i = 0; i <= NX; i++) a[i] = Math.max(a[i], H[k][i]);
    return envelope(a); };
  const side = envelope(W.slice(), 0.7, 0.25);
  const lines = [];
  for (const z of [-0.4, -0.2, 0, 0.2, 0.4]) { const top = column(z);
    for (const lift of [0.05, 0.15]) lines.push(i => [X0 + i * dx, Math.max(0.2, top[i] + lift), z]); }
  for (const s of [1, -1]) for (const y of [0.08, 0.24, 0.4]) for (const out of [0.06, 0.18])
    lines.push(i => [X0 + i * dx, y, s * Math.max(0.74, side[i] + out)]);
  for (const [y, z] of [[1.15, 0.3], [1.15, -0.3], [0.5, 1.25], [0.5, -1.25]]) lines.push(i => [X0 + i * dx, y, z]);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: dark ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { uT: { value: 0 }, uA: { value: 1 }, uColor: { value: new THREE.Color(dark ? 0x9fd4ff : 0x1a3fd6) } },
    vertexShader: `varying float vU; void main(){ vU = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uT, uA; uniform vec3 uColor; varying float vU;
      void main(){ float u = 1.0 - vU;
        float dash = 0.25 + 0.75 * smoothstep(0.2, 0.5, fract(u * 14.0 - uT * 1.1));
        float a = dash * smoothstep(0.0, 0.08, u) * smoothstep(1.0, 0.85, u) * uA * 0.55; if (a < 0.004) discard;
        gl_FragColor = vec4(uColor, a); }`,
  });
  const group = new THREE.Group();
  for (const f of lines) {
    const pts = []; for (let i = NX; i >= 0; i -= 2) pts.push(new THREE.Vector3(...f(i)));
    group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 160, 0.0035, 5), mat));
  }
  return { group, mat };
}

const EXTRA = [
  ["nose", "Nose", "Crash structure, tested by the FIA before it may race"],
  ["chassis", "Monocoque", "Carbon-fibre survival cell around the driver"],
  ["engineCover", "Engine cover", "Airbox on top feeds the engine"],
  ["suspension", "Suspension", "Pull-rods at the front, push-rods at the rear"],
];

export function openInspector(parts, focusId, hooks = {}) {
  const list = [...parts, ...EXTRA];
  const el = document.createElement("div");
  el.className = "insp"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "Inspect the car in 3D"); el.dataset.lenisPrevent = "";
  el.innerHTML = `
    <div class="insp-stage"></div>
    <aside class="insp-panel glass">
      <p class="hx-label">Inspect · F1 car</p>
      <h2>Take it apart</h2>
      <div class="insp-list">${list.map(([id, name], i) => `<button type="button" data-id="${esc(id)}" data-cursor="Focus"><b>${String(i + 1).padStart(2, "0")}</b>${esc(name)}</button>`).join("")}</div>
      <div class="insp-card" aria-live="polite"></div>
      <p class="insp-hint">Scroll or pinch to zoom · drag to orbit · right-drag to pan</p>
    </aside>
    <button type="button" class="insp-close glass" aria-label="Close" data-cursor="Close">×</button>
    <div class="insp-actions"><button type="button" class="insp-explode glass" aria-pressed="false" data-cursor="Explode">Explode view</button><button type="button" class="insp-reset glass" data-cursor="Reset">Whole car</button></div>`;
  document.body.appendChild(el);
  document.documentElement.classList.add("insp-open");
  hooks.onOpen?.();

  const stage = el.querySelector(".insp-stage");
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NeutralToneMapping;
  stage.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const ground = getComputedStyle(document.documentElement).getPropertyValue("--ground").trim() || "#070B19";
  scene.background = new THREE.Color(ground);
  const dark = isDark();

  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.SphereGeometry(40, 32, 16), new THREE.MeshBasicMaterial({ color: dark ? 0x2a3350 : 0xa9acb3, side: THREE.BackSide })));
  const box = (w, h, p, c, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(...p); m.lookAt(0, 0, 0); env.add(m); };
  box(18, 8, [8, 14, 10], 0xffffff, 3.4); box(6, 16, [-16, 2, 4], dark ? 0x7d95ff : 0xdfe6ff, 2); box(8, 5, [12, -3, -10], 0xffe7a8, 2.2); box(40, 14, [0, -14, 0], dark ? 0x05070d : 0x26282e, 1);
  const pmrem = new THREE.PMREMGenerator(renderer); const envRT = pmrem.fromScene(env, 0.04); scene.environment = envRT.texture;
  const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(4, 6, 8); scene.add(key);

  // the car has its own materials so parts can fade independently
  const car = buildF1();
  car.fx?.forEach(o => { o.visible = false; });
  car.group.position.y = -0.4; car.group.updateMatrixWorld(true);
  const flow = buildFlow(car, dark); scene.add(flow.group);
  const home = {}; for (const k in car.apart) home[k] = car.parts[k].position.clone();
  let ex = 0, exTarget = 0;
  const explodeBtn = el.querySelector(".insp-explode");
  explodeBtn.onclick = () => { exTarget = exTarget ? 0 : 1; explodeBtn.setAttribute("aria-pressed", exTarget === 1); explodeBtn.textContent = exTarget ? "Assemble" : "Explode view"; };
  car.group.traverse(o => { if (o.isMesh || o.isLineSegments) o.material = Array.isArray(o.material) ? o.material.map(m => m.clone()) : o.material.clone(); });
  scene.add(car.group);
  const grid = new THREE.GridHelper(8, 32, dark ? 0x3a4060 : 0xb8bbc2, dark ? 0x1a1e2e : 0xd8dade); grid.position.y = -1.05; scene.add(grid);

  const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 100);
  camera.position.set(4.6, 2.6, 5.2);
  const controls = new OrbitControls(camera, renderer.domElement);
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.08, minDistance: 0.6, maxDistance: 12, zoomSpeed: 0.9, screenSpacePanning: true });
  controls.target.set(0, -0.1, 0);

  const resize = () => { const w = stage.clientWidth, h = stage.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  resize(); addEventListener("resize", resize);

  const groupOf = obj => { for (let o = obj; o; o = o.parent) if (o.parent === car.group) return o.name; return null; };
  const idOfGroup = name => Object.keys(GROUPS).find(id => GROUPS[id].includes(name));
  const card = el.querySelector(".insp-card");
  let selected = null, fly = null;
  const setFade = id => car.group.children.forEach(g => {
    const on = !id || GROUPS[id]?.includes(g.name);
    g.traverse(o => { if (o.isLineSegments) { o.material.transparent = true; o.material.opacity = on ? (o.userData.op ??= o.material.opacity) : 0.04; return; } if (!o.isMesh) return; if (o.userData.decal) { o.material.opacity = on ? 1 : 0.12; return; } (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m.transparent !== !on) m.needsUpdate = true; m.transparent = !on; m.opacity = on ? 1 : 0.12; m.depthWrite = on; }); });
  });
  const select = id => {
    selected = id || null;
    el.querySelectorAll(".insp-list button").forEach(b => b.setAttribute("aria-pressed", b.dataset.id === selected));
    setFade(selected);
    const info = list.find(p => p[0] === selected);
    card.innerHTML = info ? `<h3>${esc(info[1])}</h3><p>${esc(info[2])}</p>${(FACTS[selected] || []).slice(0, 3).map(f => `<p class="insp-fact">${esc(f)}</p>`).join("")}` : "";
    const b = new THREE.Box3();
    if (selected) GROUPS[selected].forEach(n => b.expandByObject(car.parts[n])); else b.setFromObject(car.group);
    const c = b.getCenter(new THREE.Vector3()), r = b.getSize(new THREE.Vector3()).length() * 0.5;
    const dir = camera.position.clone().sub(controls.target).normalize();
    fly = { t0: performance.now(), fromT: controls.target.clone(), toT: c, fromP: camera.position.clone(), toP: c.clone().add(dir.multiplyScalar(Math.max(1.5, r * 2.8) * (camera.aspect < 1 ? 1.9 : 1))) };
  };
  el.querySelectorAll(".insp-list button").forEach(b => b.onclick = () => select(b.dataset.id === selected ? null : b.dataset.id));
  el.querySelector(".insp-reset").onclick = () => select(null);
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let down = null;
  renderer.domElement.addEventListener("pointerdown", e => { down = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener("pointerup", e => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObject(car.group, true).find(h => h.object.material?.opacity !== 0.12);
    const id = hit && idOfGroup(groupOf(hit.object));
    select(id && id !== selected ? id : null);
  });

  let raf = 0, last = performance.now(), compiled = false;
  renderer.compileAsync(scene, camera).catch(() => {}).then(() => { compiled = true; });
  const ease = t => 1 - Math.pow(1 - t, 3);
  const loop = now => {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    ex += (exTarget - ex) * (1 - Math.pow(0.004, dt));
    const e = ex * ex * (3 - 2 * ex);
    for (const k in car.apart) { const a = car.apart[k], h = home[k]; car.parts[k].position.set(h.x + a[0] * e, h.y + a[1] * e, h.z + a[2] * e); }
    flow.group.visible = ex < 0.98;
    flow.mat.uniforms.uA.value = (1 - e) * (1 - e) * (selected ? 0.35 : 1);
    flow.mat.uniforms.uT.value = now / 1000;
    if (fly) { const k = Math.min(1, (now - fly.t0) / 900), e = ease(k);
      controls.target.lerpVectors(fly.fromT, fly.toT, e); camera.position.lerpVectors(fly.fromP, fly.toP, e); if (k >= 1) fly = null; }
    controls.update();
    // idle vibration: the car sits on its stand with the engine running
    const t = now / 1000;
    car.group.position.set(0.0025 * Math.sin(t * 61), -0.4 + 0.003 * Math.sin(t * 47 + 1.3), 0.002 * Math.sin(t * 53 + 0.7));
    car.group.rotation.x = 0.0015 * Math.sin(t * 39);
    flow.group.position.copy(car.group.position);
    car.tick?.(1 / 60, 0, now, dark);
    if (compiled) renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(loop);
  requestAnimationFrame(() => el.classList.add("on"));
  if (focusId) setTimeout(() => select(focusId), 350);

  const close = () => {
    cancelAnimationFrame(raf); removeEventListener("resize", resize); removeEventListener("keydown", onKey);
    controls.dispose(); envRT.dispose(); pmrem.dispose();
    flow.group.children.forEach(m => m.geometry.dispose()); flow.mat.dispose();
    car.group.traverse(o => { if (o.isMesh) { o.geometry.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose()); } });
    renderer.dispose(); renderer.forceContextLoss?.();
    el.classList.remove("on"); document.documentElement.classList.remove("insp-open");
    setTimeout(() => el.remove(), 350);
    hooks.onClose?.();
  };
  const onKey = e => { if (e.key === "Escape") close(); };
  addEventListener("keydown", onKey);
  el.querySelector(".insp-close").onclick = close;
  el.querySelector(".insp-close").focus();
  return close;
}
