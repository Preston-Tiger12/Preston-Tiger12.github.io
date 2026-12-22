/* Full-screen viewer for the F1 car, opened from the anatomy section on Home. */

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { buildF1 } from "./vehicles.js";
import { FACTS } from "./mcl38.js";
import { makeFloor } from "./floor.js";
import { skyMarkup, meteors } from "./space.js";

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const isDark = () => (document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark";

// label id -> the model's part groups it covers, plus a few extra parts you can only pick here
const GROUPS = {
  frontWing: ["frontWing"], nose: ["nose"], halo: ["halo"], sidepods: ["sidepodL", "sidepodR"], tyres: ["wheelFL", "wheelFR", "wheelRL", "wheelRR"],
  rearWing: ["rearWing"], powerUnit: ["powerUnit"], floor: ["floor"], engineCover: ["engineCover"], chassis: ["chassis"], suspension: ["suspension"],
};
// airflow for the assembled car: every face of the car is sampled into a top-height map (per x and z) and a
// half-width profile (per x); each streamline rides that envelope, rising ahead of an obstacle and settling
// slowly behind it, and the envelope is only ever smoothed upwards, so no line can cut into the body
function buildFlow(car, dark) {
  const X0 = -2.7, X1 = 2.7, NX = 108, dx = (X1 - X0) / NX, NZ = 36, ZM = 0.9, CELL = 0.02;
  const H = Array.from({ length: NZ + 1 }, () => new Float32Array(NX + 1)), W = new Float32Array(NX + 1);
  // the rear wing is thin plates with air above, between and below them, so it goes into a fine occupancy grid
  // instead of the solid height map
  const NY = 70, DY = 0.02, wing = Array.from({ length: NZ + 1 }, () => Array.from({ length: NX + 1 }, () => new Uint8Array(NY)));
  let inWing = false;
  const shown = o => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; };
  const spellOf = o => { for (let q = o; q; q = q.parent) if (q === car.magic) return true; return false; };   // the magic circle isn't bodywork
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], p = new THREE.Vector3();
  const m = new THREE.Matrix4(), inv = car.group.matrixWorld.clone().invert();
  const mark = ({ x, y, z }) => {
    const ix = Math.round((x - X0) / dx), iz = Math.round((z + ZM) / (2 * ZM) * NZ);
    if (ix < 0 || ix > NX) return;
    if (iz >= 0 && iz <= NZ) { if (!inWing) { if (y > H[iz][ix]) H[iz][ix] = y; } else { const iy = Math.floor(y / DY); if (iy >= 0 && iy < NY) wing[iz][ix][iy] = 1; } }
    if (y < 0.75 && Math.abs(z) > W[ix]) W[ix] = Math.abs(z);
  };
  car.group.traverse(o => {
    if (!o.isMesh || o.userData.decal || !shown(o) || spellOf(o)) return;
    inWing = false; for (let q = o; q; q = q.parent) if (q.name === "rearWing") inWing = true;
    const pos = o.geometry.attributes.position, idx = o.geometry.index, n = idx ? idx.count : pos.count;
    m.multiplyMatrices(inv, o.matrixWorld);
    for (let t = 0; t + 2 < n; t += 3) {
      for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(pos, idx ? idx.getX(t + k) : t + k).applyMatrix4(m);
      const s = Math.min(150, Math.ceil(Math.max(v[0].distanceTo(v[1]), v[1].distanceTo(v[2]), v[2].distanceTo(v[0])) / CELL));
      for (let i = 0; i <= s; i++) for (let j = 0; j <= s - i; j++)
        mark(p.copy(v[0]).multiplyScalar(1 - (i + j) / s).addScaledVector(v[1], i / s).addScaledVector(v[2], j / s));
    }
  });
  const envelope = (a, up = 0.6, down = 0.3) => {
    for (let i = 1; i <= NX; i++) a[i] = Math.max(a[i], a[i - 1] - up * dx);       // flow travels towards -x: rise ahead
    for (let i = NX - 1; i >= 0; i--) a[i] = Math.max(a[i], a[i + 1] - down * dx);  // and settle slowly in the wake
    for (let pass = 0; pass < 3; pass++) {                                            // smooth, but never below the surface
      const c = a.slice();
      for (let i = 0; i <= NX; i++) { let sum = 0, k = 0; for (let j = Math.max(0, i - 4); j <= Math.min(NX, i + 4); j++) { sum += c[j]; k++; } a[i] = Math.max(c[i], sum / k); }
    }
    return a;
  };
  const tops = new Map(), column = z => {
    const c = Math.round((z + ZM) / (2 * ZM) * NZ);
    if (!tops.has(c)) { const a = new Float32Array(NX + 1);
      for (let k = Math.max(0, c - 1); k <= Math.min(NZ, c + 1); k++) for (let i = 0; i <= NX; i++) a[i] = Math.max(a[i], H[k][i]);
      tops.set(c, envelope(a)); }
    return tops.get(c);
  };
  const side = envelope(W.slice(), 0.5, 0.25);
  // each line has its own free-stream height (or width) and only bends where the car is in its way: soft(d) is a
  // smooth max(0, d), so a line well clear of the body stays straight, one just clear lifts a little, and one in
  // the body's path is pushed out by at least the clearance, never through it
  const soft = d => 0.08 * Math.log1p(Math.exp(d / 0.08));
  const CLEAR = 0.05;
  // a line meeting the wing keeps the height of the nearest gap that stays clear along the whole wing (over the
  // flap, through the slot, or under the main plane), easing in ahead and back out behind
  const threadWing = (z, path, top) => {
    const c = Math.round((z + ZM) / (2 * ZM) * NZ), cols = [c - 1, c, c + 1].filter(k => k >= 0 && k <= NZ);
    const blocked = (i, y) => { for (let iy = Math.max(0, Math.floor((y - CLEAR) / DY)); iy <= Math.min(NY - 1, Math.floor((y + CLEAR) / DY)); iy++) for (const k of cols) if (wing[k][i][iy]) return true; return false; };
    const run = []; for (let i = 0; i <= NX; i++) if (cols.some(k => wing[k][i].some(Boolean))) run.push(i);
    if (!run.length) return path;
    const free = y => run.every(i => !blocked(i, y) && y >= top[i] + CLEAR);
    let best = null;
    for (let d = 0; d < 1.2 && best === null; d += DY / 2) for (const y of [path[run[0]] - d, path[run[0]] + d]) if (best === null && y > 0 && free(y)) best = y;
    if (best === null) return path;
    const off = new Float32Array(NX + 1); for (const i of run) off[i] = best - path[i];
    const up = off.some(o => o > 0), ease = 0.25 * dx;                           // spread the offset out as ramps
    for (let pass = 0; pass < 2; pass++) for (let i = pass ? NX - 1 : 1; pass ? i >= 0 : i <= NX; i += pass ? -1 : 1) {
      const n = off[pass ? i + 1 : i - 1];
      off[i] = up ? Math.max(off[i], n - ease) : Math.min(off[i], n + ease);
    }
    return path.map((y, i) => y + off[i]);
  };
  const plan = n => {
    const lines = [], nTop = Math.max(2, Math.round(n * 0.5)), nSide = Math.max(1, Math.round(n * 0.2)), nFree = Math.max(0, n - nTop - 2 * nSide);
    const levels = [0.34, 0.62, 0.9, 0.48, 0.76, 0.55];
    for (let k = 0; k < nTop; k++) {             // over the body, kept between the wheels (inner faces at |z| 0.49)
      const z = nTop === 1 ? 0 : -0.32 + 0.64 * k / (nTop - 1), y0 = levels[k % levels.length], top = column(z);
      const path = threadWing(z, Float32Array.from({ length: NX + 1 }, (_, i) => y0 + soft(top[i] + CLEAR - y0)), top);
      lines.push(i => [X0 + i * dx, path[i], z]);
    }
    for (const s of [1, -1]) for (let k = 0; k < nSide; k++) {   // down the sides, bowing out round wheels and sidepods
      const y = 0.08 + 0.4 * (k + 0.5) / nSide, z0 = 0.62 + 0.22 * (k % 3);
      lines.push(i => [X0 + i * dx, y, s * (z0 + soft(side[i] + CLEAR - z0))]);
    }
    for (let k = 0; k < nFree; k++) { const [y, z] = k % 2 ? [0.5, (k % 4 === 1 ? 1 : -1) * 1.25] : [1.15, (k % 4 === 0 ? 1 : -1) * 0.3];
      lines.push(i => [X0 + i * dx, y, z]); }
    return lines;
  };
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: dark ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { uT: { value: 0 }, uA: { value: 1 }, uColor: { value: new THREE.Color(dark ? 0x9fd4ff : 0x1a3fd6) } },
    vertexShader: `varying float vU; void main(){ vU = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uT, uA; uniform vec3 uColor; varying float vU;
      void main(){ float u = vU;   // 0 at the nose end, 1 downstream: dashes and fades travel with the air
        float dash = 0.25 + 0.75 * smoothstep(0.2, 0.5, fract(vU * 14.0 - uT * 1.1));   // vU runs nose to tail, so dashes travel backwards
        float a = dash * smoothstep(0.0, 0.08, u) * smoothstep(1.0, 0.85, u) * uA * 0.55; if (a < 0.004) discard;
        gl_FragColor = vec4(uColor, a); }`,
  });
  const group = new THREE.Group();
  const setCount = n => {
    group.children.forEach(c => c.geometry.dispose()); group.clear();
    for (const f of plan(n)) {
      const pts = []; for (let i = NX; i >= 0; i -= 2) pts.push(new THREE.Vector3(...f(i)));
      group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 160, 0.0035, 5), mat));
    }
  };
  return { group, mat, setCount };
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
    ${isDark() ? `<div class="space" aria-hidden="true">${skyMarkup()}</div>` : ""}
    <div class="insp-stage"></div>
    <aside class="insp-panel glass">
      <p class="hx-label">Inspect · F1 car</p>
      <h2>Take it apart</h2>
      <div class="insp-list">${list.map(([id, name], i) => `<button type="button" data-id="${esc(id)}" data-cursor="Focus"><b>${String(i + 1).padStart(2, "0")}</b>${esc(name)}</button>`).join("")}</div>
      <div class="insp-card" aria-live="polite"></div>
      <p class="insp-hint">Scroll or pinch to zoom · drag to orbit · right-drag to pan</p>
    </aside>
    <button type="button" class="insp-close glass" aria-label="Close" data-cursor="Close">×</button>
    <div class="insp-actions"><div class="insp-flow glass"><button type="button" class="insp-flow-btn" aria-pressed="true" data-cursor="Airflow">Airflow on</button><label>Lines <input type="range" min="4" max="40" step="2" value="12" aria-label="Number of airflow lines"></label></div><button type="button" class="insp-explode glass" aria-pressed="false" data-cursor="Explode">Explode view</button><button type="button" class="insp-reset glass" data-cursor="Reset">Whole car</button></div>`;
  document.body.appendChild(el);
  document.documentElement.classList.add("insp-open");
  hooks.onOpen?.();

  const stage = el.querySelector(".insp-stage");
  const stopMeteors = meteors(el.querySelector(".space"));
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NeutralToneMapping;
  stage.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const ground = getComputedStyle(document.documentElement).getPropertyValue("--ground").trim() || "#070B19";
  const dark = isDark();
  if (!dark) scene.background = new THREE.Color(ground);   // dark: transparent, over the night sky

  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.SphereGeometry(40, 32, 16), new THREE.MeshBasicMaterial({ color: dark ? 0x2a3350 : 0xa9acb3, side: THREE.BackSide })));
  const box = (w, h, p, c, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(...p); m.lookAt(0, 0, 0); env.add(m); };
  box(18, 8, [8, 14, 10], 0xffffff, 3.4); box(6, 16, [-16, 2, 4], dark ? 0x7d95ff : 0xdfe6ff, 2); box(8, 5, [12, -3, -10], 0xffe7a8, 2.2); box(40, 14, [0, -14, 0], dark ? 0x05070d : 0x26282e, 1);
  const pmrem = new THREE.PMREMGenerator(renderer); const envRT = pmrem.fromScene(env, 0.04); scene.environment = envRT.texture;
  const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(4, 6, 8); scene.add(key);

  // the car has its own materials so parts can fade independently
  const car = buildF1();
  car.fx?.forEach(o => { if (o !== car.magic) o.visible = false; });   // the magic circle stays: it casts itself under the car, and goes when it's exploded
  const spell = new Set(); car.magic?.traverse(o => spell.add(o));
  car.group.position.y = -0.4; car.group.updateMatrixWorld(true);
  const flow = buildFlow(car, dark); scene.add(flow.group);
  let flowOn = true;
  const lines = el.querySelector(".insp-flow input"), flowBtn = el.querySelector(".insp-flow-btn");
  flow.setCount(+lines.value);
  lines.oninput = () => flow.setCount(+lines.value);
  flowBtn.onclick = () => { flowOn = !flowOn; flowBtn.setAttribute("aria-pressed", flowOn); flowBtn.textContent = flowOn ? "Airflow on" : "Airflow off"; lines.disabled = !flowOn; };
  const home = {}; for (const k in car.apart) home[k] = car.parts[k].position.clone();
  let ex = 0, exTarget = 0;
  const explodeBtn = el.querySelector(".insp-explode");
  explodeBtn.onclick = () => { exTarget = exTarget ? 0 : 1; explodeBtn.setAttribute("aria-pressed", exTarget === 1); explodeBtn.textContent = exTarget ? "Assemble" : "Explode view"; };
  car.group.traverse(o => { if ((o.isMesh || o.isLineSegments) && !spell.has(o)) o.material = Array.isArray(o.material) ? o.material.map(m => m.clone()) : o.material.clone(); });
  scene.add(car.group);
  // blueprint grid on the floor: fine lines every 0.25, heavier every 1, fading out towards the edge
  const gridPts = [], gridK = [];
  for (let i = -24; i <= 24; i++) { const v = i * 0.25, k = i % 4 ? 0.45 : 1; gridPts.push(v, 0, -6, v, 0, 6, -6, 0, v, 6, 0, v); gridK.push(k, k, k, k); }
  const gridGeo = new THREE.BufferGeometry(); gridGeo.setAttribute("position", new THREE.Float32BufferAttribute(gridPts, 3)); gridGeo.setAttribute("aK", new THREE.Float32BufferAttribute(gridK, 1));
  const grid = new THREE.LineSegments(gridGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    ...(dark ? { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } : {}),
    uniforms: { uColor: { value: new THREE.Color(dark ? 0x4f74ff : 0x1a3fd6) }, uA: { value: dark ? 0.32 : 0.22 } },
    vertexShader: "attribute float aK; varying float vK; varying vec2 vP; void main(){ vK = aK; vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform vec3 uColor; uniform float uA; varying float vK; varying vec2 vP; void main(){ float f = 1.0 - smoothstep(1.6, 5.2, length(vP)); gl_FragColor = vec4(uColor, uA * vK * f * f); }",
  }));
  grid.position.y = -0.4; grid.renderOrder = 1; scene.add(grid);
  const floor = makeFloor({ radius: 3.6, reflect: innerWidth >= 760 });
  floor.position.y = -0.403; scene.add(floor);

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
    if (g === car.magic) return;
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
    if (selected) GROUPS[selected].forEach(n => b.expandByObject(car.parts[n])); else Object.values(car.parts).forEach(p => b.expandByObject(p));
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
    const hit = ray.intersectObjects(car.group.children.filter(g => g !== car.magic), true).find(h => h.object.material?.opacity !== 0.12);
    const id = hit && idOfGroup(groupOf(hit.object));
    select(id && id !== selected ? id : null);
  });

  let raf = 0, last = performance.now(), compiled = false;
  Promise.all([renderer.compileAsync(scene, camera), floor.userData.precompile(renderer, car.group, camera, scene)]).catch(() => {}).then(() => { compiled = true; });
  const ease = t => 1 - Math.pow(1 - t, 3);
  const loop = now => {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    ex += (exTarget - ex) * (1 - Math.pow(0.004, dt));
    const e = ex * ex * (3 - 2 * ex);
    for (const k in car.apart) { const a = car.apart[k], h = home[k]; car.parts[k].position.set(h.x + a[0] * e, h.y + a[1] * e, h.z + a[2] * e); }
    flow.group.visible = flowOn && ex < 0.98;
    flow.mat.uniforms.uA.value = (1 - e) * (1 - e) * (selected ? 0.35 : 1);
    flow.mat.uniforms.uT.value = now / 1000;
    floor.userData.set(1 - 0.75 * e, dark, now / 1000);
    if (fly) { const k = Math.min(1, (now - fly.t0) / 900), e = ease(k);
      controls.target.lerpVectors(fly.fromT, fly.toT, e); camera.position.lerpVectors(fly.fromP, fly.toP, e); if (k >= 1) fly = null; }
    controls.update();
    // idle vibration: the car sits on its stand with the engine running
    const t = now / 1000;
    const shake = reduced ? 0 : 1;
    car.group.position.set(shake * 0.0025 * Math.sin(t * 61), -0.4 + shake * 0.003 * Math.sin(t * 47 + 1.3), shake * 0.002 * Math.sin(t * 53 + 0.7));
    car.group.rotation.x = shake * 0.0015 * Math.sin(t * 39);
    flow.group.position.copy(car.group.position);
    car.tick?.(dt, 0, now, dark, 1 - e);   // the circle follows the assembly: gone when exploded, recast when put back
    if (compiled) renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(loop);
  requestAnimationFrame(() => el.classList.add("on"));
  if (focusId) setTimeout(() => select(focusId), 350);

  let closing = false;
  const close = () => {
    if (closing) return; closing = true; stopMeteors();
    cancelAnimationFrame(raf); removeEventListener("resize", resize); removeEventListener("keydown", onKey);
    el.classList.remove("on"); el.classList.add("closing"); document.documentElement.classList.remove("insp-open");
    hooks.onClose?.();
    // free the GPU only once the overlay has faded: a canvas whose context is dropped paints white
    setTimeout(() => {
      controls.dispose(); envRT.dispose(); pmrem.dispose();
      flow.group.children.forEach(m => m.geometry.dispose()); gridGeo.dispose(); grid.material.dispose(); flow.mat.dispose(); floor.geometry.dispose(); floor.dispose?.();
      car.group.traverse(o => { if (o.isMesh) { o.geometry.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose()); } });
      el.remove(); renderer.dispose(); renderer.forceContextLoss?.();
    }, 380);
  };
  const onKey = e => { if (e.key === "Escape") close(); };
  addEventListener("keydown", onKey);
  el.querySelector(".insp-close").onclick = close;
  el.querySelector(".insp-close").focus();
  return close;
}
