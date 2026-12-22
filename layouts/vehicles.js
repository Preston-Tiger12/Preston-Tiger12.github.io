/* The vehicles, modelled in code. Home goes ground, air, orbit: 0 F1 car, 1 jet and two fighters in formation,
 * 2 rocket. About 3.9 units nose to tail along x (nose at +x), up is +y, width along z.
 * Each model returns { group, parts, apart, labels }. */

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { MCL38, meshParts } from "./mcl38.js";
import { DecalGeometry } from "three/addons/geometries/DecalGeometry.js";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";

const BLUE = 0x1a3fd6, GOLD = 0xe5be01;
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;   // then the circle is simply there, and nothing rolls or sparks on its own
const cBlue = new THREE.Color(0x2350f0), cDark = new THREE.Color(0x17181d), cGold = new THREE.Color(GOLD);

function canvasTex(w, h, draw, flip = true) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.flipY = flip; return t;
}
function slab(points, t, bevel = 0.004) {
  const s = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, z)));
  const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 });
  g.rotateX(Math.PI / 2); g.translate(0, t / 2, 0);
  return g;
}
function fin(points, t, bevel = 0.004) {
  const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 });
  g.translate(0, 0, -t / 2); return g;
}
const rod = (a, b, r, mat) => {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 8), mat);
  m.position.copy(A).add(B).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); return m;
};
const put = (m, x, y, z) => { m.position.set(x, y, z); return m; };
const addm = (parent, m) => { parent.add(m); return m; };
const grp = (name, parent) => { const g = new THREE.Group(); g.name = name; parent.add(g); return g; };

// loft: a smooth body through cross-sections along x.
// Section {x, y, z, w, h, p, b}: centre (y, z), half width w, half height h, superellipse power p
// (2 round, <2 diamond-ish chines, >2 boxy), b scales the lower half (flat bottoms).
// color(x, up) gives a vertex colour, up = -1 (bottom) .. 1 (top), for two-tone liveries.
const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
function loft(secs, { n = 36, steps = 6, color } = {}) {
  const S = secs.map(s => ({ z: 0, p: 2.5, b: 1, ...s })), K = ["x", "y", "z", "w", "h", "p", "b"], rows = [];
  for (let i = 0; i < S.length - 1; i++) for (let k = 0; k < steps; k++) {
    const t = k / steps, o = {};
    for (const key of K) o[key] = cr(S[Math.max(0, i - 1)][key], S[i][key], S[i + 1][key], S[Math.min(S.length - 1, i + 2)][key], t);
    rows.push(o);
  }
  rows.push(S[S.length - 1]);
  const pos = [], col = [], uv = [], idx = [], c = new THREE.Color();
  rows.forEach((r, j) => {
    const w = Math.max(r.w, 0.001), h = Math.max(r.h, 0.001), e = 2 / Math.max(r.p, 0.6);
    for (let i = 0; i <= n; i++) {
      const a = i / n * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      const z = r.z + w * Math.sign(ca) * Math.pow(Math.abs(ca), e), y = r.y + h * Math.sign(sa) * Math.pow(Math.abs(sa), e) * (sa < 0 ? r.b : 1);
      pos.push(r.x, y, z); uv.push(j / (rows.length - 1), i / n);
      if (color) { c.copy(color(r.x, sa, ca)); col.push(c.r, c.g, c.b); }
    }
  });
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n; i++) {
    const a = j * (n + 1) + i, b = a + n + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  for (const [j, flip] of [[0, true], [rows.length - 1, false]]) {
    const r = rows[j], ci = pos.length / 3;
    pos.push(r.x, r.y, r.z); uv.push(j ? 1 : 0, 0.5);
    if (color) { c.copy(color(r.x, 0, 1)); col.push(c.r, c.g, c.b); }
    for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; flip ? idx.push(ci, a + 1, a) : idx.push(ci, a, a + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  if (color) g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function tyreGeo(R, w) {
  const pts = [], r0 = R - 0.08, k = 0.035;
  pts.push(new THREE.Vector2(r0, -w / 2));
  for (let i = 0; i <= 6; i++) { const a = -Math.PI / 2 + (i / 6) * Math.PI / 2; pts.push(new THREE.Vector2(R - k + Math.cos(a) * k, -w / 2 + k + Math.sin(a) * k)); }
  for (let i = 0; i <= 6; i++) { const a = (i / 6) * Math.PI / 2; pts.push(new THREE.Vector2(R - k + Math.cos(a) * k, w / 2 - k + Math.sin(a) * k)); }
  pts.push(new THREE.Vector2(r0, w / 2));
  const g = new THREE.LatheGeometry(pts, 48); g.rotateX(Math.PI / 2); return g;
}

// Static meshes that sit side by side in the same part with the same material are baked into one mesh: same triangles,
// far fewer draw calls (every one of them is paid twice, once more for the floor reflection). Parts still move as units.
function mergeSiblings(root, skip) {
  const fx = new Set(); skip.forEach(o => o.traverse(q => fx.add(q)));
  const v = new THREE.Vector3(), nm = new THREE.Matrix3(), buckets = new Map();
  root.traverse(o => {
    const g = o.geometry;
    if (!o.isMesh || o.isInstancedMesh || fx.has(o) || o.userData.decal || o.children.length || !o.visible || Array.isArray(o.material)
      || g.morphAttributes.position || g.attributes.tangent) return;   // material groups don't matter: each of these has one material
    const key = [o.parent.uuid, o.material.uuid, o.renderOrder, Object.keys(g.attributes).sort().map(k => k + g.attributes[k].itemSize).join()].join("|");
    (buckets.get(key) || buckets.set(key, []).get(key)).push(o);
  });
  for (const list of buckets.values()) {
    if (list.length < 2) continue;
    const names = Object.keys(list[0].geometry.attributes), size = k => list[0].geometry.attributes[k].itemSize;
    const nV = list.reduce((s, m) => s + m.geometry.attributes.position.count, 0);
    const nI = list.reduce((s, m) => s + (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count), 0);
    const out = Object.fromEntries(names.map(k => [k, new Float32Array(nV * size(k))])), idx = nV > 65535 ? new Uint32Array(nI) : new Uint16Array(nI);
    let base = 0, at = 0;
    for (const m of list) {
      const g = m.geometry, n = g.attributes.position.count; m.updateMatrix(); nm.getNormalMatrix(m.matrix);
      const flip = m.matrix.determinant() < 0;          // a mirrored part: baking the mirror in reverses its winding, so undo that
      for (const k of names) { const a = g.attributes[k], o = out[k], w = a.itemSize;
        for (let i = 0; i < n; i++) {
          if (k === "position") v.fromBufferAttribute(a, i).applyMatrix4(m.matrix).toArray(o, (base + i) * 3);
          else if (k === "normal") v.fromBufferAttribute(a, i).applyMatrix3(nm).normalize().toArray(o, (base + i) * 3);
          else for (let c = 0; c < w; c++) o[(base + i) * w + c] = a.getComponent(i, c);
        } }
      const src = g.index ? g.index.array : null, len = src ? src.length : n;
      for (let i = 0; i < len; i += 3) { const p = src ? src[i] : i, q = src ? src[i + 1] : i + 1, r = src ? src[i + 2] : i + 2;
        idx[at++] = base + p; idx[at++] = base + (flip ? r : q); idx[at++] = base + (flip ? q : r); }
      base += n;
    }
    const geo = new THREE.BufferGeometry();
    names.forEach(k => geo.setAttribute(k, new THREE.BufferAttribute(out[k], size(k))));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    const first = list[0], merged = new THREE.Mesh(geo, first.material);
    merged.renderOrder = first.renderOrder; merged.castShadow = first.castShadow; merged.receiveShadow = first.receiveShadow;
    first.parent.add(merged); list.forEach(m => m.removeFromParent());
  }
}

export function buildVehicles(onlyF1 = false) {
  const livery = new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0.35, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05, side: THREE.DoubleSide });   // the lofts are wound inside out
  const paint = new THREE.MeshPhysicalMaterial({ color: 0x2350f0, metalness: 0.35, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05 });
  const goldPaint = new THREE.MeshPhysicalMaterial({ color: GOLD, metalness: 0.5, roughness: 0.3, clearcoat: 1 });
  const carbonTex = canvasTex(128, 128, (g, W, H) => { g.fillStyle = "#16171b"; g.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += 8) for (let x = 0; x < W; x += 8) { g.fillStyle = (x + y) % 16 ? "#202128" : "#121317"; g.fillRect(x, y, 8, 8); } });
  carbonTex.wrapS = carbonTex.wrapT = THREE.RepeatWrapping; carbonTex.repeat.set(10, 10);
  const carbon = new THREE.MeshPhysicalMaterial({ map: carbonTex, roughness: 0.32, clearcoat: 0.9 });
  const anthracite = new THREE.MeshPhysicalMaterial({ color: 0x1b1c21, metalness: 0.4, roughness: 0.35, clearcoat: 1 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x111113, roughness: 0.82 });
  const rim = new THREE.MeshPhysicalMaterial({ color: GOLD, metalness: 1, roughness: 0.3 });
  const chrome = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 1, roughness: 0.08 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0c1022, metalness: 0.3, roughness: 0.05, clearcoat: 1 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b1c20, metalness: 0.4, roughness: 0.5 });

  const f1Colour = (x, up) => (Math.abs(up + 0.12) < 0.045 ? cGold : up > -0.12 ? cBlue : cDark);

  const f1 = new THREE.Group(); f1.name = "f1";
  const C = {};
  const S = 0.0065;
  const line = (color, opacity) => new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
  const EDGE = { livery: line(0x01040f, 1), paint: line(0x01040f, 1), gold: line(0x2e2100, 1), carbon: line(0x0e121b, 1) };
  const STRIPE = [37, 39];
  const ds = m => { const c = m.clone(); c.side = THREE.DoubleSide; return c; };   // the figure's shells are open in places
  const metal = (color, roughness) => new THREE.MeshPhysicalMaterial({ color, metalness: 0.95, roughness, clearcoat: 0.4, envMapIntensity: 1.4, side: THREE.DoubleSide });
  // livery: blue above, anthracite below, a gold pinstripe between, worked out per pixel from height so the line
  // stays crisp on big flat faces (vertex colours would smear it across the triangles)
  // shading pass shared by the painted and carbon parts: faces seen edge-on fall off towards black and faces
  // pointing at the camera keep their colour, so flat panels shade like curved ones as the car turns
  const GRAZE = "\n float facing = abs(dot(normalize(normal), normalize(vViewPosition)));\n outgoingLight *= mix(0.1, 1.0, pow(facing, 1.15));\n#include <opaque_fragment>";
  const addGraze = sh => { sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>", GRAZE); };
  class Shaded extends THREE.MeshPhysicalMaterial {
    constructor(p) { super(p); this.onBeforeCompile = addGraze; }
  }
  const shaded = base => { const m = new Shaded(); m.copy(base); m.onBeforeCompile = addGraze; m.side = THREE.DoubleSide; return m; };
  // a subclass so the stripe survives material.clone() (the 3D inspector clones every material)
  class LiveryMaterial extends THREE.MeshPhysicalMaterial {
    constructor(p) {
      super({ color: 0xffffff, metalness: 0.35, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05, side: THREE.DoubleSide, ...p });
      this.stripe = [STRIPE[0] * S, STRIPE[1] * S];
      this.onBeforeCompile = sh => {
    sh.uniforms.uLo = { value: this.stripe[0] }; sh.uniforms.uHi = { value: this.stripe[1] };
    sh.uniforms.uBlue = { value: cBlue }; sh.uniforms.uGold = { value: cGold }; sh.uniforms.uDark = { value: cDark };
    sh.vertexShader = "varying float vH; varying vec3 vN0;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vH = position.y; vN0 = normal;");
    sh.fragmentShader = "uniform float uLo, uHi; uniform vec3 uBlue, uGold, uDark; varying float vH; varying vec3 vN0;\n" + sh.fragmentShader.replace("#include <color_fragment>",
      "#include <color_fragment>\n float aa = fwidth(vH);\n vec3 lv = mix(uDark, uGold, smoothstep(uLo - aa, uLo + aa, vH));\n lv = mix(lv, uBlue, smoothstep(uHi - aa, uHi + aa, vH));\n float up = normalize(vN0).y;\n lv *= mix(0.36, 1.05, smoothstep(-0.2, 0.85, up));\n diffuseColor.rgb *= lv * mix(0.85, 1.12, smoothstep(uHi, uHi + 0.45, vH)) * mix(0.5, 1.0, smoothstep(0.02, 0.32, vH));");
        addGraze(sh);
  };
    }
    copy(src) { super.copy(src); this.stripe = src.stripe; return this; }
  }
  const liveryMat = new LiveryMaterial();
  const M = { livery: liveryMat, paint: shaded(paint), carbon: shaded(carbon), dark: shaded(anthracite), rubber: ds(rubber), rim: metal(GOLD, 0.28), gold: shaded(goldPaint),
    titanium: metal(0xb9bcc4, 0.3), steel: metal(0xd6d9de, 0.24), chrome: metal(0xffffff, 0.08),
    light: new THREE.MeshStandardMaterial({ color: 0xff2a2a, emissive: 0xff1a1a, emissiveIntensity: 1.6, side: THREE.DoubleSide }) };
  const BEVEL = 0.6;
  const prismGeo = m => {
    const [o, A, U, V] = m.F, [s0, s1] = m.s, depth = s1 - s0, poly = m.p;
    let minEdge = 1e9; for (let i = 0; i < poly.length; i++) { const q = poly[(i + 1) % poly.length]; minEdge = Math.min(minEdge, Math.hypot(q[0] - poly[i][0], q[1] - poly[i][1])); }
    const bevel = Math.min(BEVEL, depth * 0.25, minEdge * 0.2);
    const sh = new THREE.Shape(), fillet = minEdge > 12 ? Math.min(4, minEdge * 0.25) : 0;
    poly.forEach((p, i) => {
      if (!fillet) { i ? sh.lineTo(p[0], p[1]) : sh.moveTo(p[0], p[1]); return; }
      const pr = poly[(i + poly.length - 1) % poly.length], nx = poly[(i + 1) % poly.length];
      const toward = (q, d) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [p[0] + (q[0] - p[0]) * d / l, p[1] + (q[1] - p[1]) * d / l]; };
      const a1 = toward(pr, fillet), a2 = toward(nx, fillet);
      i ? sh.lineTo(...a1) : sh.moveTo(...a1); sh.quadraticCurveTo(p[0], p[1], ...a2);
    });
    const g = new THREE.ExtrudeGeometry(sh, { depth: Math.max(depth - 2 * bevel, 0.01), bevelEnabled: bevel > 0.05, bevelThickness: bevel, bevelSize: bevel * 0.6, bevelSegments: 2, curveSegments: 6 });
    if (g.index) g.copy(g.toNonIndexed());
    g.translate(0, 0, bevel);
    const mtx = new THREE.Matrix4().makeBasis(new THREE.Vector3(...U), new THREE.Vector3(...V), new THREE.Vector3(...A)).setPosition(new THREE.Vector3(...o).addScaledVector(new THREE.Vector3(...A), s0));
    g.applyMatrix4(mtx);
    const pos = g.attributes.position.array, nor = g.attributes.normal.array;
    if (mtx.determinant() < 0) for (let i = 0; i < pos.length; i += 9) for (const arr of [pos, nor]) for (let k = 0; k < 3; k++) { const t = arr[i + 3 + k]; arr[i + 3 + k] = arr[i + 6 + k]; arr[i + 6 + k] = t; }
    return { pos, nor };
  };
  // polys (sidepods, nose, engine cover) keep their exact shape; their normals are smoothed across shallow
  // folds (under 35 degrees) the way the old car's lofts were, while real creases stay sharp
  const creased = (pos, nor, deg = 35) => {
    const cos = Math.cos(deg * Math.PI / 180), key = i => `${Math.round(pos[i] * 10)},${Math.round(pos[i + 1] * 10)},${Math.round(pos[i + 2] * 10)}`;
    const fn = [], at = new Map();
    for (let i = 0; i < pos.length; i += 9) {
      const e1 = [pos[i + 3] - pos[i], pos[i + 4] - pos[i + 1], pos[i + 5] - pos[i + 2]], e2 = [pos[i + 6] - pos[i], pos[i + 7] - pos[i + 1], pos[i + 8] - pos[i + 2]];
      const c = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], l = Math.hypot(...c) || 1;
      fn.push(c.map(v => v / l));
      for (let v = 0; v < 3; v++) { const k = key(i + v * 3); (at.get(k) || at.set(k, []).get(k)).push(i / 9); }
    }
    const out = new Float32Array(nor.length);
    for (let i = 0; i < pos.length; i += 3) {
      const f = fn[Math.floor(i / 9)], s = [0, 0, 0];
      for (const j of at.get(key(i))) { const g = fn[j]; if (g[0] * f[0] + g[1] * f[1] + g[2] * f[2] >= cos) { s[0] += g[0]; s[1] += g[1]; s[2] += g[2]; } }
      const l = Math.hypot(...s) || 1; out[i] = s[0] / l; out[i + 1] = s[1] / l; out[i + 2] = s[2] / l;
    }
    return out;
  };
  C.floor = grp("floor", f1);
  // narrow between the front wheels, full width under the sidepods, cut in ahead of the rear tyres
  const half = [[0.95, 0.15], [0.8, 0.19], [0.7, 0.3], [0.6, 0.46], [0.5, 0.53], [0.4, 0.56], [-0.68, 0.56], [-0.74, 0.54], [-0.8, 0.47], [-0.86, 0.43], [-1.42, 0.43], [-1.52, 0.41], [-1.6, 0.36]];
  C.floor.add(put(new THREE.Mesh(slab([...half, ...half.slice().reverse().map(([x, z]) => [x, -z])], 0.02), carbon), 0, 0.05, 0));
  for (const s of [1, -1]) {
    C.floor.add(put(new THREE.Mesh(fin([[0.42, 0.05], [-0.68, 0.05], [-0.68, 0.09], [0.36, 0.075]], 0.01), carbon), 0, 0, s * 0.555));
    C.floor.add(rod([-0.7, 0.07, s * 0.545], [-0.84, 0.07, s * 0.425], 0.006, carbon));
  }
  C.nose = grp("nose", f1);
  C.nose.add(new THREE.Mesh(loft([
    { x: 1.74, y: 0.15, w: 0.045, h: 0.035 }, { x: 1.45, y: 0.18, w: 0.08, h: 0.07 }, { x: 1.1, y: 0.22, w: 0.12, h: 0.12 },
    { x: 0.75, y: 0.245, w: 0.16, h: 0.16, p: 2.8 }, { x: 0.5, y: 0.26, w: 0.19, h: 0.18, p: 3 },
  ], { color: f1Colour, n: 120 }), livery));
  C.chassis = grp("chassis", f1);
  C.chassis.add(new THREE.Mesh(loft([
    { x: 0.5, y: 0.26, w: 0.19, h: 0.18, p: 3 }, { x: 0.3, y: 0.28, w: 0.23, h: 0.19, p: 3.2 }, { x: 0.05, y: 0.3, w: 0.26, h: 0.19, p: 3.5 },
    { x: -0.3, y: 0.31, w: 0.25, h: 0.17, p: 3.5 }, { x: -0.75, y: 0.29, w: 0.2, h: 0.15, p: 3 }, { x: -1.15, y: 0.27, w: 0.13, h: 0.11 },
    { x: -1.45, y: 0.25, w: 0.07, h: 0.07 }, { x: -1.62, y: 0.24, w: 0.03, h: 0.035 },
  ], { color: f1Colour, n: 120 }), livery));
  const tub = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), anthracite); tub.scale.set(0.24, 0.05, 0.13); tub.position.set(0.22, 0.465, 0); C.chassis.add(tub);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.075, 24, 16), goldPaint); helmet.position.set(0.14, 0.52, 0); C.chassis.add(helmet);
  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.077, 24, 16, -0.7, 1.4, 1.25, 0.45), glass); visor.position.copy(helmet.position); visor.rotation.y = Math.PI / 2; C.chassis.add(visor);
  for (const s of [1, -1]) { C.chassis.add(rod([0.42, 0.42, s * 0.2], [0.45, 0.45, s * 0.33], 0.008, goldPaint)); C.chassis.add(put(new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.04, 0.1, 2, 0.01), goldPaint), 0.45, 0.46, s * 0.36)); }
  C.engineCover = grp("engineCover", f1);
  C.engineCover.add(new THREE.Mesh(loft([
    { x: -0.2, y: 0.5, w: 0.06, h: 0.06, p: 3 }, { x: -0.45, y: 0.46, w: 0.08, h: 0.08 },
    { x: -0.9, y: 0.4, w: 0.05, h: 0.05 }, { x: -1.35, y: 0.33, w: 0.02, h: 0.03 },
  ], { color: f1Colour, n: 120 }), livery));
  C.engineCover.add(new THREE.Mesh(fin([[-0.3, 0.58], [-1.4, 0.36], [-1.4, 0.52], [-0.38, 0.64]], 0.01), paint));
  C.engineCover.add(new THREE.Mesh(fin([[-0.38, 0.64], [-1.4, 0.52], [-1.4, 0.535], [-0.38, 0.655]], 0.012), goldPaint));
  C.engineCover.add(put(new THREE.Mesh(new RoundedBoxGeometry(0.08, 0.03, 0.05, 2, 0.01), anthracite), -0.02, 0.6, 0));
  for (const s of [1, -1]) {
    const k = s > 0 ? "sidepodL" : "sidepodR"; C[k] = grp(k, f1);
    C[k].add(new THREE.Mesh(loft([
      { x: 0.44, y: 0.27, z: s * 0.3, w: 0.07, h: 0.075, p: 4 }, { x: 0.3, y: 0.26, z: s * 0.36, w: 0.11, h: 0.105, p: 3.5 },
      { x: 0.0, y: 0.25, z: s * 0.38, w: 0.12, h: 0.12, p: 3, b: 0.7 }, { x: -0.4, y: 0.22, z: s * 0.33, w: 0.1, h: 0.1, b: 0.55 },
      { x: -0.8, y: 0.18, z: s * 0.24, w: 0.07, h: 0.07, b: 0.6 }, { x: -1.1, y: 0.15, z: s * 0.16, w: 0.03, h: 0.04 },
    ], { color: f1Colour, n: 120 }), livery));
    addm(C[k], put(new THREE.Mesh(new THREE.CircleGeometry(1, 24), dark), 0.442, 0.27, s * 0.3)).rotation.y = Math.PI / 2;
    C[k].children[1].scale.set(0.068, 0.07, 1);
  }
  C.frontWing = grp("frontWing", f1);
  C.frontWing.add(put(new THREE.Mesh(slab([[1.97, -0.7], [1.97, 0.7], [1.83, 0.7], [1.88, 0.1], [1.88, -0.1], [1.83, -0.7]], 0.014), carbon), 0, 0.06, 0));
  for (const s of [1, -1]) {
    for (let k = 0; k < 3; k++) {
      const x0 = 1.84 - k * 0.055;
      C.frontWing.add(put(new THREE.Mesh(slab([[x0, s * 0.16], [x0, s * 0.69], [x0 - 0.07, s * 0.69], [x0 - 0.06, s * 0.16]], 0.01), k === 2 ? goldPaint : paint), 0, 0.085 + k * 0.03, 0));
    }
    C.frontWing.add(put(new THREE.Mesh(fin([[1.98, 0.04], [1.62, 0.04], [1.66, 0.22], [1.92, 0.18]], 0.012), anthracite), 0, 0, s * 0.705));
    C.frontWing.add(rod([1.82, 0.08, s * 0.07], [1.62, 0.17, s * 0.04], 0.011, carbon));
  }
  C.rearWing = grp("rearWing", f1);
  const tilt = (g, cx, a) => g.translate(-cx, 0, 0).rotateZ(a).translate(cx, 0, 0);   // pitch a wing element about its own chord centre
  C.rearWing.add(put(new THREE.Mesh(tilt(slab([[-1.5, -0.45], [-1.5, 0.45], [-1.74, 0.45], [-1.71, 0], [-1.74, -0.45]], 0.02), -1.62, -0.12), anthracite), 0, 0.67, 0));
  C.rearWing.add(put(new THREE.Mesh(tilt(slab([[-1.6, -0.45], [-1.6, 0.45], [-1.78, 0.45], [-1.78, -0.45]], 0.014), -1.69, -0.4), paint), 0, 0.77, 0));
  C.rearWing.add(put(new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.012, 0.9), goldPaint), -1.79, 0.82, 0));
  for (const s of [1, -1]) C.rearWing.add(put(new THREE.Mesh(fin([[-1.92, 0.36], [-1.48, 0.42], [-1.5, 0.84], [-1.9, 0.86]], 0.012), anthracite), 0, 0, s * 0.46));
  C.rearWing.add(put(new THREE.Mesh(slab([[-1.62, -0.3], [-1.62, 0.3], [-1.78, 0.3], [-1.78, -0.3]], 0.012), carbon), 0, 0.36, 0));
  C.rearWing.add(rod([-1.68, 0.3, 0], [-1.66, 0.67, 0], 0.018, carbon));
  C.rearWing.add(put(new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.05, 0.08), new THREE.MeshBasicMaterial({ color: 0xff3b2f })), -1.83, 0.28, 0));
  const wheel = (x, z, w) => {
    const g = new THREE.Group(); g.position.set(x, 0.25, z);
    g.add(new THREE.Mesh(tyreGeo(0.25, w), rubber));
    const cover = new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.168, w - 0.01, 32), anthracite); cover.rotation.x = Math.PI / 2; g.add(cover);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.007, 6, 48), goldPaint); band.position.z = Math.sign(z) * (w / 2 - 0.002); g.add(band);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.168, 0.008, 6, 48), rim); lip.position.z = Math.sign(z) * (w / 2 - 0.004); g.add(lip);
    const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, w + 0.02, 12), rim); nut.rotation.x = Math.PI / 2; g.add(nut);
    const spokeGeo = new THREE.BoxGeometry(0.13, 0.016, 0.006);   // five gold spokes on the outer face, so a turning wheel reads as turning
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2, sp = new THREE.Mesh(spokeGeo, rim);
      sp.position.set(Math.cos(a) * 0.098, Math.sin(a) * 0.098, Math.sign(z) * (w / 2 - 0.001)); sp.rotation.z = a; g.add(sp); }
    return g;
  };
  C.wheelFL = grp("wheelFL", f1); C.wheelFL.add(wheel(1.05, 0.6, 0.22));
  C.wheelFR = grp("wheelFR", f1); C.wheelFR.add(wheel(1.05, -0.6, 0.22));
  C.wheelRL = grp("wheelRL", f1); C.wheelRL.add(wheel(-1.18, 0.6, 0.28));
  C.wheelRR = grp("wheelRR", f1); C.wheelRR.add(wheel(-1.18, -0.6, 0.28));

  // mesh a set of Anatomy parts (cm), place them with `map` and add them to a group
  const nameOf = p => p.name.split(".").slice(1).join(".");
  const pick = re => MCL38.filter(p => re.test(p.piece + "." + nameOf(p)));
  const graft = (parent, parts, map, recolour, detail = { around: 32, tyreAround: 56, BR: 10, BC: 18 }) => {
    const byMat = {};
    for (const part of parts) for (const m of part.meshes) {
      let pos, nor, hard;
      if (m.k === "prism") { ({ pos, nor } = prismGeo(m)); hard = true; }
      else {
        const [r] = meshParts([{ ...part, meshes: [m] }], detail);
        pos = r.pos; hard = m.k === "poly"; nor = hard ? creased(r.pos, r.nor) : r.nor;
      }
      const mat = (recolour && recolour[part.mat]) || part.mat;
      const k = byMat[mat + (hard ? "" : "|smooth")] ||= { pos: [], nor: [] };
      for (let j = 0; j < pos.length; j += 3) { k.pos.push(...map(pos[j], pos[j + 1], pos[j + 2])); k.nor.push(nor[j], nor[j + 2], -nor[j + 1]); }
    }
    for (const [mk, k] of Object.entries(byMat)) {
      const geo = new THREE.BufferGeometry(), base = mk.split("|")[0];
      geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(k.pos), 3));
      geo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(k.nor), 3));
      geo.normalizeNormals();
      if (base === "carbon") {                          // box-projected UVs so the weave tiles across every face
        const uv = new Float32Array(k.pos.length / 3 * 2), nr = k.nor;
        for (let v = 0, i = 0; i < k.pos.length; i += 3, v += 2) {
          const ax = Math.abs(nr[i]), ay = Math.abs(nr[i + 1]), az = Math.abs(nr[i + 2]);
          const [u, w] = ax > ay && ax > az ? [k.pos[i + 2], k.pos[i + 1]] : ay > az ? [k.pos[i], k.pos[i + 2]] : [k.pos[i], k.pos[i + 1]];
          uv[v] = u * 0.9; uv[v + 1] = w * 0.9;
        }
        geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      }
      const mesh = new THREE.Mesh(geo, M[base]); parent.add(mesh);
      if (!mk.includes("|") && EDGE[base]) mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 15), EDGE[base]));
    }
  };
  // the figure's 360 cm wheelbase onto this car's 2.23 units
  const G = 0.0062, GX = -0.065, GY = 0.042;
  const body = (x, y, z) => [x * G + GX, z * G + GY, -y * G];

  C.halo = grp("halo", f1);
  graft(C.halo, pick(/^halo\.|^chassis\.halo-mount/), body);
  C.powerUnit = grp("powerUnit", f1);
  graft(C.powerUnit, pick(/^pu\.(?!intake)/), body, { steel: "titanium" });   // the intake is left out: the old cover has its own airbox
  const CH = 1.15, cz = z => GY + 30 * G + (z - 30) * G * CH;   // raised 15% above the wall foot (30 cm), which stays put
  M.coverLivery = new LiveryMaterial(); M.coverLivery.stripe = [cz(37), cz(39)]; EDGE.coverLivery = EDGE.livery;
  // stretched lengthways so it starts right behind the cockpit and runs back to the rear suspension
  const CX = 0.97 / 113;
  graft(C.engineCover, pick(/^sidepods\.cover/), (x, y, z) => [x * CX + 0.1846, cz(z), -y * G], { livery: "coverLivery" });
  // the figure's cover is open at both ends (on the MCL38 it butts against the roll hoop), so close it with
  // bulkheads cut to its own cross-section, or the engine shows through behind the cockpit
  const bulkhead = (xcm, prof) => {
    const sh = new THREE.Shape(prof.map(([y, z]) => new THREE.Vector2(-y * G, cz(z))));
    const geo = new THREE.ShapeGeometry(sh); geo.rotateY(Math.PI / 2); geo.translate(xcm * CX + 0.1846, 0, 0);
    const m = new THREE.Mesh(geo, M.coverLivery); C.engineCover.add(m);
    m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 15), EDGE.livery));
  };
  bulkhead(-25.5, [[0, 103], [-8, 101], [-35, 55], [-35, 30], [35, 30], [35, 55], [8, 101]]);
  bulkhead(-137.5, [[0, 76], [-8, 74], [-35, 58], [-35, 30], [35, 30], [35, 58], [8, 74]]);
  C.rearWing.remove(C.rearWing.children.find(o => o.material?.isMeshBasicMaterial));   // the old floating rain light
  graft(C.chassis, pick(/^chassis\.(gearbox|crash|rain-light)$/), body);
  C.floor.traverse(o => { if (!o.isMesh) return; o.material = M.paint; o.add(new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 15), EDGE.paint)); });
  graft(C.floor, pick(/^floor\.(fence|edge-wing)/), body, { carbon: "paint" });
  graft(C.floor, pick(/^floor\.diffuser/), (x, y, z) => [x * G - 0.267, z * G + 0.03, -y * G], { carbon: "paint" });
  // suspension: each corner (upright, hub, brake disc, caliper, wishbones, push/pull-rods) is centred on the
  // original wheel; the original body is narrower, so the arms are stretched inboard until they reach it
  C.suspension = grp("suspension", f1);
  for (const [tag, cx, cy, X, Z, reach] of [["FL", 180, -85, 1.05, 0.6, 0.12], ["FR", 180, 85, 1.05, -0.6, 0.12], ["RL", -180, -80, -1.18, 0.6, 0.1], ["RR", -180, 80, -1.18, -0.6, 0.1]]) {
    const parts = MCL38.filter(p => p.piece === "chassis" && new RegExp(`-${tag}(#|$)`).test(nameOf(p)));
    let inner = 0; for (const p of parts) for (const r of meshParts([p], { around: 8 })) for (let j = 1; j < r.pos.length; j += 3) inner = Math.max(inner, Math.sign(cy) * (cy - r.pos[j]));
    const knee = 33, k = (Math.abs(Z) - reach - knee * G) / (inner - knee), out = Math.sign(Z);
    graft(C.suspension, parts, (x, y, z) => {
      const d = Math.sign(cy) * (cy - y);               // cm inboard of the wheel centre
      const lat = d <= knee ? d * G : knee * G + (d - knee) * k;
      return [X + (x - cx) * G, 0.25 + (z - 36) * G, out * (Math.abs(Z) - lat)];
    }, null, { around: 12, BR: 6, BC: 10 });   // joints and links are a few pixels across: coarser meshing looks the same
  }
  const polished = new Shaded({ vertexColors: true, metalness: 0.6, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.7, side: THREE.DoubleSide });
  f1.traverse(o => { if (o.isMesh && o.material === livery) o.material = polished; });
  Object.assign(M.coverLivery, { metalness: 0.6, roughness: 0.1, clearcoatRoughness: 0.02, envMapIntensity: 1.7 });

  f1.updateMatrixWorld(true);
  const tex = name => { const t = new THREE.TextureLoader().load(`assets/livery/${name}.webp`); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const decalMat = map => new THREE.MeshPhysicalMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, metalness: 0.45, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.03, side: THREE.DoubleSide });   // both sides: the old lofts are wound inside out
  const LOGO = decalMat(tex("tiger-orbit")), BRAVE = decalMat(tex("be-brave")), STAR = decalMat(tex("star"));
  const decal = (group, target, mat, pos, rot, size) => {
    if (!target) return;
    const m = new THREE.Mesh(new DecalGeometry(target, new THREE.Vector3(...pos), new THREE.Euler(...rot), new THREE.Vector3(...size)), mat);
    m.userData.decal = true; m.renderOrder = 2; group.add(m);
  };
  const meshOf = (g, test) => g.children.find(o => o.isMesh && test(o));
  // thin plates (endplates): project onto the outer face only, or the mark prints mirrored on the inner face too
  const outerZ = (m, s) => { m.geometry.computeBoundingBox(); return m.position.z + (s > 0 ? m.geometry.boundingBox.max.z : m.geometry.boundingBox.min.z); };
  for (const s of [1, -1]) {
    const face = s > 0 ? 0 : Math.PI;                  // project from outside, so the mark reads the right way on both sides
    const pod = C[s > 0 ? "sidepodL" : "sidepodR"];
    decal(pod, meshOf(pod, o => o.material === polished), LOGO, [-0.2, 0.25, s * 0.49], [0, face, 0], [0.46, 0.23, 0.24]);
    decal(C.engineCover, meshOf(C.engineCover, o => o.material === M.coverLivery), BRAVE, [-0.56, 0.56, s * 0.135], [-0.54 * s, face, 0], [0.4, 0.065, 0.2]);
    const rwEnd = meshOf(C.rearWing, o => Math.abs(o.position.z - s * 0.46) < 1e-3), fwEnd = meshOf(C.frontWing, o => Math.abs(o.position.z - s * 0.705) < 1e-3);
    decal(C.rearWing, rwEnd, LOGO, [-1.7, 0.6, outerZ(rwEnd, s)], [0, face, 0], [0.38, 0.19, 0.008]);
    decal(C.frontWing, fwEnd, STAR, [1.79, 0.14, outerZ(fwEnd, s)], [0, face, 0], [0.15, 0.15, 0.008]);
  }
  decal(C.nose, meshOf(C.nose, o => o.material === polished), STAR, [1.12, 0.33, 0], [-Math.PI / 2, 0, 0], [0.16, 0.16, 0.3]);
  const REAR_X = -1.18, TRACK = 0.6;
  f1.position.y = -0.4;
  // Effects scale with on-screen motion (0 at rest, up to ~4 while scrolling): a faint wisp of smoke at rest,
  // denser and longer while moving, with trail lines off the wing tips; the magic circle stays, dimming a little.
  const FX = [];                                         // hidden by the inspector, which shows the car standing still

  // trail lines off the wing tips: crossed ribbons (one flat, one upright) so they read from any angle
  const trailMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uT: { value: 0 }, uColor: { value: new THREE.Color(1, 1, 1) }, uA: { value: 0.75 }, uK: { value: 0.3 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uT, uA, uK; uniform vec3 uColor; varying vec2 vUv;
      void main(){ float u = vUv.x, edge = 1.0 - abs(vUv.y - 0.5) * 2.0;
        float dash = 0.55 + 0.45 * smoothstep(0.3, 0.5, fract(u * 4.0 + uT * 3.0));   // u is 1 at the wing tip: dashes run back
        float a = pow(u, 1.6) * dash * edge * edge * uA * uK; if (a < 0.003) discard;
        gl_FragColor = vec4(uColor, a); }`,
  });
  const trails = [];
  for (const [x, y, z] of [[-1.9, 0.86, 0.47], [-1.9, 0.86, -0.47], [1.62, 0.2, 0.73], [1.62, 0.2, -0.73]]) {
    const t = new THREE.Group(); t.position.set(x, y, z); t.userData.k = trails.length; f1.add(t); trails.push(t); FX.push(t);
    for (const upright of [false, true]) {
      const g = new THREE.PlaneGeometry(1, 0.018); g.translate(-0.5, 0, 0);
      if (!upright) g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, trailMat); m.renderOrder = 4; t.add(m);
    }
  }
  // speed streaks on the ground, three per tyre, running back from each contact patch
  for (const x of [1.05, -1.18]) for (const s of [1, -1]) for (const dz of [-0.07, 0, 0.07]) {
    const t = new THREE.Group(); t.position.set(x - 0.02, 0.004, s * 0.6 + dz); t.userData.k = trails.length; t.userData.ground = true;
    const g = new THREE.PlaneGeometry(1, 0.01); g.translate(-0.5, 0, 0); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, trailMat); m.renderOrder = 4; t.add(m); f1.add(t); trails.push(t); FX.push(t);
  }

  const puffTex = canvasTex(128, 128, (g, W) => {
    g.clearRect(0, 0, W, W);
    for (let i = 0; i < 26; i++) {                       // overlapping soft blobs make an uneven, cloudy disc
      const a = Math.random() * Math.PI * 2, d = Math.random() * W * 0.16, r = W * (0.16 + Math.random() * 0.18);
      const x = W / 2 + Math.cos(a) * d, y = W / 2 + Math.sin(a) * d, gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, "rgba(255,255,255,0.22)"); gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr; g.fillRect(0, 0, W, W);
    }
  });
  const SMOKE = 220, smPos = new Float32Array(SMOKE * 3), smVel = new Float32Array(SMOKE * 3);
  const smLife = new Float32Array(SMOKE), smSeed = new Float32Array(SMOKE), smStr = new Float32Array(SMOKE), smRate = new Float32Array(SMOKE);
  for (let i = 0; i < SMOKE; i++) smSeed[i] = Math.random();
  const smGeo = new THREE.BufferGeometry();
  smGeo.setAttribute("position", new THREE.BufferAttribute(smPos, 3)); smGeo.setAttribute("aLife", new THREE.BufferAttribute(smLife, 1));
  smGeo.setAttribute("aSeed", new THREE.BufferAttribute(smSeed, 1)); smGeo.setAttribute("aStr", new THREE.BufferAttribute(smStr, 1));
  const smMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uMap: { value: puffTex }, uColor: { value: new THREE.Color(0xd9dce3) }, uScale: { value: 300 } },
    vertexShader: `attribute float aLife; attribute float aSeed; attribute float aStr; uniform float uScale; varying float vA; varying float vRot;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
        float age = 1.0 - aLife;
        vA = smoothstep(0.0, 0.15, age) * aLife * aLife * aStr;
        vRot = aSeed * 6.283 + age * (aSeed - 0.5) * 3.0;
        gl_PointSize = uScale * (0.2 + 1.1 * age) * (0.6 + 0.5 * aStr) * (0.8 + 0.4 * aSeed) / -mv.z; }`,
    fragmentShader: `uniform sampler2D uMap; uniform vec3 uColor; varying float vA; varying float vRot;
      void main(){ vec2 c = gl_PointCoord - 0.5; float s = sin(vRot), k = cos(vRot);
        float a = texture2D(uMap, vec2(k * c.x - s * c.y, s * c.x + k * c.y) + 0.5).a * vA;
        if (a < 0.004) discard; gl_FragColor = vec4(uColor, a); }`,
  });
  const smoke = new THREE.Points(smGeo, smMat); smoke.frustumCulled = false; f1.add(smoke); FX.push(smoke);
  // magic circle on the ground round the car: two fine rings with a band of rune-like ticks, a chain of stars
  // between them, and an inner six-pointed star on its own ring, the layers turning slowly in opposite directions
  const keepAlpha = { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
  const starMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, ...keepAlpha,
    uniforms: { uA: { value: 0 }, uT: { value: 0 }, uColor: { value: new THREE.Color(0xffe9b0) }, uScale: { value: 300 } },
    vertexShader: `attribute float aSeed; uniform float uScale, uT; varying float vTw;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
        vTw = 0.6 + 0.4 * sin(uT * (1.2 + aSeed) + aSeed * 40.0);
        gl_PointSize = uScale * (0.16 + 0.1 * aSeed) / -mv.z; }`,
    fragmentShader: `uniform float uA; uniform vec3 uColor; varying float vTw;
      void main(){ vec2 c = (gl_PointCoord - 0.5) * 2.0;
        float cross = max(exp(-abs(c.x) * 14.0) * exp(-abs(c.y) * 2.6), exp(-abs(c.y) * 14.0) * exp(-abs(c.x) * 2.6));
        float a = (cross + exp(-dot(c, c) * 18.0)) * vTw * uA; if (a < 0.01) discard; gl_FragColor = vec4(uColor, a); }`,
  });
  // fat lines (plain WebGL lines are always 1px), so the circle can flare up thick and bright while it is being cast
  const DPR = Math.min(devicePixelRatio || 1, 2);
  const chainMat = new LineMaterial({ color: 0xffe9b0, linewidth: 1.1 * DPR, transparent: true, opacity: 0, depthWrite: false, ...keepAlpha });
  const fat = seg => { const g = new LineSegmentsGeometry(); g.setPositions(seg); const l = new LineSegments2(g, chainMat); l.frustumCulled = false; return l; };
  const magic = new THREE.Group(); magic.position.set(0.05, 0.006, 0); f1.add(magic); FX.push(magic);
  const starLine = chainMat.clone();                    // the six-pointed star has its own line so it can burn cyan as it is drawn
  const ring = (n, r, linkAll) => {
    const g = new THREE.Group(), pos = [], seed = [], seg = [];
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; pos.push(Math.cos(a) * r, 0, Math.sin(a) * r); seed.push(Math.random()); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("aSeed", new THREE.Float32BufferAttribute(seed, 1));
    g.add(new THREE.Points(geo, starMat));
    const link = (i, j) => seg.push(pos[i * 3], 0, pos[i * 3 + 2], pos[j * 3], 0, pos[j * 3 + 2]);
    if (linkAll) for (let i = 0; i < n; i++) link(i, (i + 1) % n);
    else [0, 2, 4, 0].forEach((v, i, a) => i && link(a[i - 1], v)), [1, 3, 5, 1].forEach((v, i, a) => i && link(a[i - 1], v));   // two triangles, a six-pointed star
    const l = fat(seg); g.add(l); magic.add(g);
    if (!linkAll) { l.userData.strokes = [[0, 1, 2], [3, 4, 5]]; l.userData.seg = Float32Array.from(seg); l.material = starLine; }   // traced as two pens, one per triangle
    return g;
  };
  const outerRing = ring(30, 2.25, true), innerRing = ring(6, 1.7, false);
  const circle = (r, n = 160) => { const p = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2;
    p.push(Math.cos(a) * r, 0, Math.sin(a) * r, Math.cos(b) * r, 0, Math.sin(b) * r); } const l = fat(p); l.userData.r = r; return l; };
  const band = new THREE.Group(); magic.add(band);
  band.add(circle(2.42), circle(2.08), circle(1.7, 96));
  const ticks = [];                                     // rune band: ticks of three lengths in an irregular, repeating rhythm
  for (let i = 0; i < 120; i++) { const a = i / 120 * Math.PI * 2, l = [0.05, 0.1, 0.16][(i * 7 + (i >> 2)) % 3], c = Math.cos(a), sn = Math.sin(a);
    ticks.push(c * 2.42, 0, sn * 2.42, c * (2.42 - l), 0, sn * (2.42 - l)); }
  band.add(fat(ticks));
  // casting: once the page has loaded, each line traces itself and the stars appear in turn, outside in
  const castPlan = [[band.children[0], 0, 1.1], [band.children[1], 0.15, 1.25], [band.children[3], 0.5, 1.7], [outerRing.children[0], 0.9, 2.1],
    [outerRing.children[1], 0.9, 2.1], [band.children[2], 1.4, 2.3], [innerRing.children[0], 1.7, 3.4], [innerRing.children[1], 1.7, 3.4]]
    .map(([o, a, b]) => ({ o, a, b, fat: o.isLineSegments2, n: o.isLineSegments2 ? o.geometry.attributes.instanceStart.count : o.geometry.attributes.position.count }));
  // the tip of each ring is a fizzing white-hot spark, trailed by a short thick glowing tail that cools a moment after it passes
  outerRing.children[1].userData.r = 2.25;
  // every pen has a path: a point along it for 0..1 of its progress, in its own ring's frame
  const heads = [];
  castPlan.forEach(c => { const u = c.o.userData;
    if (u.r) heads.push({ c, star: false, at: e => [Math.cos(e * Math.PI * 2) * u.r, Math.sin(e * Math.PI * 2) * u.r] });
    else if (u.strokes) u.strokes.forEach(st => heads.push({ c, star: true, at: e => { const f = Math.min(e, 1) * st.length, k = Math.min(st.length - 1, Math.floor(f)), w = f - k, o = st[k] * 6, S = u.seg;
      return [S[o] + (S[o + 3] - S[o]) * w, S[o + 2] + (S[o + 5] - S[o + 2]) * w]; } })); });
  const tips = [];                                     // the tip sprites, hidden whenever no pen is drawing
  const hPos = new Float32Array(heads.length * 3), hLife = new Float32Array(heads.length);
  const hGeo = new THREE.BufferGeometry(); hGeo.setAttribute("position", new THREE.BufferAttribute(hPos, 3));
  hGeo.setAttribute("aLife", new THREE.BufferAttribute(hLife, 1)); hGeo.setAttribute("aSeed", new THREE.BufferAttribute(new Float32Array(heads.length).fill(1), 1));
  const TK = 28, LAG = 0.28;                            // segments per tail, and how many seconds behind its tip a tail has cooled
  const hotMat = new LineMaterial({ vertexColors: true, linewidth: 3.6 * DPR, transparent: true, depthWrite: false, ...keepAlpha });
  const tails = heads.map(() => { const g = new LineSegmentsGeometry(); g.setPositions(new Float32Array(TK * 6)); g.setColors(new Float32Array(TK * 6));
    const l = new LineSegments2(g, hotMat); l.frustumCulled = false; l.visible = false; magic.add(l); return l; });
  const tailTint = dark => { const c = new THREE.Color(), w = new THREE.Color(0xffffff);
    tails.forEach((l, i) => { const hot = heads[i].star ? (dark ? cyan : cyanL) : (dark ? hotD : hotL); const col = l.geometry.attributes.instanceColorStart.data; for (let j = 0; j < TK; j++) for (let h = 0; h < 2; h++) {
      const k = ((j + h) / TK) ** 1.6; dark ? c.copy(hot).multiplyScalar(k) : c.copy(w).lerp(hot, k); c.toArray(col.array, j * 6 + h * 3); }
      col.needsUpdate = true; }); };
  // rings sweep in and slow as they close; the star's straight strokes are drawn at an even, deliberate pace
  const ease = (p, c) => { const k = Math.min(1, Math.max(0, (p - c.a) / (c.b - c.a))); return c.o.userData.strokes ? k * k * (3 - 2 * k) : 1 - (1 - k) ** 3; };
  const castTo = p => { castPlan.forEach(c => { const e = ease(p, c), u = c.o.userData; c.e = e;
    if (u.strokes) {                                    // grow each stroke's current line from corner to corner, collapsing the ones not reached yet
      const d = c.o.geometry.attributes.instanceStart.data;
      u.strokes.forEach(st => { const f = e * st.length; st.forEach((sg, k) => { const o = sg * 6, w = Math.min(1, Math.max(0, f - k));
        for (let q = 0; q < 3; q++) { d.array[o + q] = u.seg[o + q]; d.array[o + 3 + q] = u.seg[o + q] + (u.seg[o + 3 + q] - u.seg[o + q]) * w; } }); });
      d.needsUpdate = true; c.o.visible = e > 0;
    } else if (c.fat) c.o.geometry.instanceCount = Math.floor(c.n * e); else c.o.geometry.setDrawRange(0, Math.floor(c.n * e)); });
    heads.forEach(({ c, at }, i) => { const th = c.o.parent.rotation.y, cs = Math.cos(th), sn = Math.sin(th);   // from the ring's turning frame into the circle's
      const put = (e, arr, o) => { const [x, z] = at(e); arr[o] = x * cs + z * sn; arr[o + 2] = -x * sn + z * cs; };
      hPos[i * 3 + 1] = 0.004; put(c.e, hPos, i * 3); hLife[i] = c.e > 0 && c.e < 0.995 ? 0.5 : 0;
      const e0 = ease(p - LAG, c), tl = tails[i], pos = tl.geometry.attributes.instanceStart.data; tl.visible = c.e - e0 > 0.002;
      if (tl.visible) { const A = pos.array; for (let j = 0; j <= TK; j++) { const e = e0 + (c.e - e0) * j / TK;
        if (j < TK) { put(e, A, j * 6); A[j * 6 + 1] = 0.003; } if (j > 0) { put(e, A, j * 6 - 3); A[j * 6 - 2] = 0.003; } } pos.needsUpdate = true; } });
    hGeo.attributes.position.needsUpdate = hGeo.attributes.aLife.needsUpdate = true; tips.forEach(sp => { sp.visible = hLife.some(Boolean); }); };
  castTo(0);
  let fxReady = true;                                   // false while the page holds the circle back until its shaders are compiled
  let castT = -1, castAt = 0;                           // cast clock (0.6 x real seconds), -1 until the page has loaded and the car is on its floor
  // motes: small white stars that float up off the circle, drift outwards, twinkle and fade
  const MOTES = 180, mPos = new Float32Array(MOTES * 3), mVel = new Float32Array(MOTES * 3), mLife = new Float32Array(MOTES), mSeed = new Float32Array(MOTES), mRate = new Float32Array(MOTES);
  for (let i = 0; i < MOTES; i++) mSeed[i] = Math.random();
  const mGeo = new THREE.BufferGeometry();
  mGeo.setAttribute("position", new THREE.BufferAttribute(mPos, 3)); mGeo.setAttribute("aLife", new THREE.BufferAttribute(mLife, 1)); mGeo.setAttribute("aSeed", new THREE.BufferAttribute(mSeed, 1));
  const moteMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, ...keepAlpha,
    uniforms: { uColor: { value: new THREE.Color(0xffffff) }, uScale: { value: 300 }, uT: { value: 0 }, uA: { value: 1 } },
    vertexShader: `attribute float aLife; attribute float aSeed; uniform float uScale, uT, uA; varying float vA;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
        vA = uA * aLife * (1.0 - aLife) * 4.0 * (0.6 + 0.4 * sin(uT * 3.0 + aSeed * 30.0));
        gl_PointSize = uScale * (0.14 + 0.12 * aSeed) * (0.7 + 0.5 * (1.0 - aLife)) / -mv.z; }`,
    fragmentShader: `uniform vec3 uColor; varying float vA;
      void main(){ vec2 c = (gl_PointCoord - 0.5) * 2.0;
        float cross = max(exp(-abs(c.x) * 12.0) * exp(-abs(c.y) * 2.4), exp(-abs(c.y) * 12.0) * exp(-abs(c.x) * 2.4));
        float a = min(1.0, (cross * 1.3 + exp(-dot(c, c) * 10.0)) * vA); if (a < 0.01) discard; gl_FragColor = vec4(uColor, a); }`,
  });
  const motes = new THREE.Points(mGeo, moteMat); motes.frustumCulled = false; magic.add(motes);
  const headMat = moteMat.clone(); headMat.uniforms.uScale.value = 900;
  // tips drawn twice (twice as bright): white for the rings, cyan for the star's two pens, sharing one set of positions
  const nRing = heads.filter(h => !h.star).length, cyanHead = headMat.clone();
  for (const [m, from, to] of [[headMat, 0, nRing], [cyanHead, nRing, heads.length]]) {
    const g = new THREE.BufferGeometry(); for (const k in hGeo.attributes) g.setAttribute(k, hGeo.attributes[k]); g.setDrawRange(from, to - from);
    for (let k = 0; k < 2; k++) { const sp = new THREE.Points(g, m); sp.frustumCulled = false; magic.add(sp); tips.push(sp); } }
  let mNext = 0, mAcc = 0;
  let spell = 1, tinted = null;
  const hotD = new THREE.Color(0xf2eeff), hotL = new THREE.Color(0x6a5cff), cyan = new THREE.Color(0x5ff4ff), cyanL = new THREE.Color(0x00a6d6);
  let smNext = 0, smAcc = 0, trailLen = 0, glow = 0;
  const wheelSpinners = [C.wheelFL, C.wheelFR, C.wheelRL, C.wheelRR].map(g => g.children[0]);
  const f1Tick = (dt, motion, now, dark, ground = 1) => {   // ground: 1 when the car sits upright on the floor, 0 once it's taken apart or tipped
    const go = Math.min(1, motion / 1.5), t = now / 1000;
    wheelSpinners.forEach(w => { w.rotation.z -= ((reduced ? 0 : 2.2) + motion * 26) * dt; });   // a steady roll at rest, faster with scroll speed

    // cast once the loading screen has gone and the floor is showing; undo it when the car is taken apart, so it recasts on the way back
    if (castT < 0 && fxReady && ground > 0.3 && !document.querySelector(".loader")) { castT = 0; castAt = reduced ? t - 4.2 / 0.6 : t; }
    else if (castT >= 0 && ground < 0.12) { castT = -1; castTo(0); }
    // timed by the real clock, not the frame step, so slow frames while the page warms up can't drag it out
    // (7 s from the first ring to the star settled in gold)
    if (castT >= 0 && castT < 4.2) { castT = Math.min(4.2, (t - castAt) * 0.6); castTo(castT); }
    // the rip: the whole circle runs a little hot while it is cast, then cools to a fine line
    const rip = castT < 0 ? 0 : castT < 3.4 ? 1 : Math.max(0, 1 - (castT - 3.4) / 0.8), flick = 0.8 + 0.2 * Math.sin(t * 41) * Math.sin(t * 17);
    // motes: a burst while the circle is cast, then a gentle, steady drift
    if (castT >= 0 && !reduced) mAcc += (castT < 3.4 ? 16 : 5) * dt;
    if (tinted !== dark) { tinted = dark; tailTint(dark); }
    // fizz: each live tip spits short-lived sparks in all directions
    heads.forEach((c, h) => { if (!hLife[h]) return; c.fz = (c.fz || 0) + 55 * dt;
      while (c.fz > 1) { c.fz -= 1; const i = mNext, r = Math.random, a = r() * Math.PI * 2, sp = 0.35 + 0.9 * r(); mNext = (mNext + 1) % MOTES;
        mPos.set(hPos.subarray(h * 3, h * 3 + 3), i * 3); mVel[i * 3] = Math.cos(a) * sp; mVel[i * 3 + 1] = 0.15 + 0.5 * r(); mVel[i * 3 + 2] = Math.sin(a) * sp;
        mLife[i] = 1; mRate[i] = 1 / (0.22 + 0.3 * r()); } });
    while (mAcc > 1) { mAcc -= 1;
      const i = mNext, r = Math.random, a = r() * Math.PI * 2, rad = 2.08 + 0.34 * r(); mNext = (mNext + 1) % MOTES;
      mPos[i * 3] = Math.cos(a) * rad; mPos[i * 3 + 1] = 0.02; mPos[i * 3 + 2] = Math.sin(a) * rad;
      const up = 0.14 + 0.2 * r(), out = 0.02 + 0.06 * r();
      mVel[i * 3] = Math.cos(a) * out; mVel[i * 3 + 1] = up; mVel[i * 3 + 2] = Math.sin(a) * out;
      mLife[i] = 1; mRate[i] = 1 / (2.4 + 1.6 * r());
    }
    for (let i = 0; i < MOTES; i++) if (mLife[i] > 0) {
      mLife[i] = Math.max(0, mLife[i] - dt * mRate[i]);
      for (let k = 0; k < 3; k++) mPos[i * 3 + k] += mVel[i * 3 + k] * dt;
      mPos[i * 3] += 0.02 * Math.sin(t * 1.3 + mSeed[i] * 20) * dt;
    }
    mGeo.attributes.position.needsUpdate = true; mGeo.attributes.aLife.needsUpdate = true;
    moteMat.uniforms.uT.value = t; moteMat.uniforms.uA.value = ground; moteMat.uniforms.uColor.value.set(dark ? 0xffffff : 0x1a3fd6);
    const crackle = 700 + 500 * Math.random();          // tips flicker in size every frame
    for (const [m, c] of [[headMat, dark ? 0xffffff : 0x6a5cff], [cyanHead, dark ? 0x7ff8ff : 0x00a6d6]]) {
      m.uniforms.uT.value = t; m.uniforms.uA.value = ground; m.uniforms.uScale.value = crackle; m.uniforms.uColor.value.set(c); }
    if (moteMat.blending !== (dark ? THREE.CustomBlending : THREE.NormalBlending)) { moteMat.blending = headMat.blending = cyanHead.blending = hotMat.blending = dark ? THREE.CustomBlending : THREE.NormalBlending;
      moteMat.needsUpdate = headMat.needsUpdate = cyanHead.needsUpdate = hotMat.needsUpdate = true; }
    // the circle dims a little while the page scrolls
    spell += (1 - 0.4 * go - spell) * (1 - Math.pow(0.03, dt));
    outerRing.rotation.y = t * 0.05; innerRing.rotation.y = -t * 0.09; band.rotation.y = -t * 0.02;
    // trails only while scrolling: they grow quickly when it starts and shrink back to nothing when it stops
    const target = 2.8 * go;
    trailLen += (target - trailLen) * (target > trailLen ? 1 - Math.pow(0.02, dt) : 1 - Math.pow(0.4, dt));
    glow += (go - glow) * (1 - Math.pow(0.05, dt));
    trailMat.uniforms.uK.value = glow;
    const w = 0.6 + 0.9 * go;
    trails.forEach(tr => { const k = tr.userData.k; const g = tr.userData.ground ? ground : 1; tr.visible = trailLen > 0.03 && g > 0.05; tr.scale.set(Math.max(trailLen, 0.001) * (tr.userData.ground ? 0.55 * g : 1) * (1 + 0.08 * Math.sin(t * 2.1 + k * 1.9)), w, w); });
    magic.visible = ground > 0.01 && fxReady;
    starMat.uniforms.uA.value = spell * ground * (dark ? 1 : 0.9); starMat.uniforms.uT.value = t; chainMat.opacity = Math.min(1, spell * ground * ((dark ? 0.35 : 0.45) + 0.2 * rip)); chainMat.linewidth = (1.1 + 0.6 * rip) * DPR;
    // the star burns cyan from its first stroke, then cools to gold with the rest
    const burn = castT < 1.7 ? 0 : castT < 3.4 ? 1 : Math.max(0, 1 - (castT - 3.4) / 0.8);
    starLine.opacity = Math.min(1, spell * ground * ((dark ? 0.35 : 0.45) + 0.65 * burn)); starLine.linewidth = (1.1 + 2.2 * burn) * DPR;
    hotMat.opacity = ground * flick;
    const mb = dark ? THREE.CustomBlending : THREE.NormalBlending;
    if (starMat.blending !== mb) { starMat.blending = chainMat.blending = starLine.blending = mb; starMat.needsUpdate = chainMat.needsUpdate = starLine.needsUpdate = true; }
    starMat.uniforms.uColor.value.set(dark ? 0xffe9b0 : 0x1a3fd6); chainMat.color.set(dark ? 0xffe9b0 : 0x1a3fd6).lerp(dark ? hotD : hotL, rip * 0.35);
    starLine.color.set(dark ? 0xffe9b0 : 0x1a3fd6).lerp(dark ? cyan : cyanL, burn);

    smMat.uniforms.uColor.value.set(dark ? 0xd9dce3 : 0x8a8f99);
    smAcc += (6 + 70 * go) * dt;
    while (smAcc > 1) { smAcc -= 1;
      const i = smNext, side = i % 2 ? 1 : -1, r = Math.random; smNext = (smNext + 1) % SMOKE;
      smPos[i * 3] = REAR_X - 0.16 - 0.06 * r(); smPos[i * 3 + 1] = 0.03 + 0.03 * r(); smPos[i * 3 + 2] = side * (TRACK + 0.1 * (r() - 0.5));
      smVel[i * 3] = -(0.25 + 2.4 * go) * (0.7 + 0.6 * r()); smVel[i * 3 + 1] = 0.12 + 0.25 * r(); smVel[i * 3 + 2] = side * (0.05 + 0.2 * r());
      smLife[i] = 1; smStr[i] = 0.35 + 0.55 * go; smRate[i] = 1 / (1.6 + 1.6 * go);
    }
    const drag = Math.pow(0.35 + 0.25 * go, dt);
    for (let i = 0; i < SMOKE; i++) if (smLife[i] > 0) {
      smLife[i] = Math.max(0, smLife[i] - dt * smRate[i]);
      const j = i * 3, q = smSeed[i] * 20;
      smVel[j] *= drag; smVel[j + 2] *= drag; smVel[j + 1] = smVel[j + 1] * drag + 0.12 * dt;
      smPos[j] += smVel[j] * dt; smPos[j + 1] += smVel[j + 1] * dt + 0.02 * Math.sin(t * 3 + q) * dt;
      smPos[j + 2] += smVel[j + 2] * dt + 0.03 * Math.sin(t * 2.3 + q) * dt;
    }
    for (const a of ["position", "aLife", "aStr"]) smGeo.attributes[a].needsUpdate = true;
  };
  const f1Apart = {
    frontWing: [0.75, 0.05, 0], nose: [0.45, 0.2, 0], halo: [0, 0.6, 0], engineCover: [-0.1, 0.75, 0], powerUnit: [0, 0.35, 0],
    sidepodL: [0, 0.05, 0.55], sidepodR: [0, 0.05, -0.55], floor: [0, -0.55, 0], rearWing: [-0.6, 0.45, 0],
    wheelFL: [0.1, 0, 0.7], wheelFR: [0.1, 0, -0.7], wheelRL: [-0.1, 0, 0.7], wheelRR: [-0.1, 0, -0.7], suspension: [0, -0.15, 0],
  };
  const f1Labels = {
    frontWing: ["frontWing", [1.85, 0.1, 0.5]], halo: ["halo", [0.1, 0.6, 0.2]], sidepods: ["sidepodL", [-0.1, 0.36, 0.4]],
    powerUnit: ["powerUnit", [-0.72, 0.42, 0.1]], floor: ["floor", [-0.3, 0.06, 0.56]], rearWing: ["rearWing", [-1.68, 0.8, 0.3]], tyres: ["wheelRL", [-1.18, 0.42, 0.74]],
  };

  mergeSiblings(f1, FX);
  const f1Model = { group: f1, parts: C, apart: f1Apart, labels: f1Labels, streaks: trailMat, fx: FX, magic, tick: f1Tick, holdFx: on => { fxReady = !on; } };
  if (onlyF1) return { models: [f1Model] };

  const jet = new THREE.Group(); jet.name = "jet";
  const J = {};
  const jetPaint = new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.04 });
  const jetBlack = new THREE.Color(0x0d0e12);
  const jetColour = (x, up) => (x > -1.25 && x < 1.55 && Math.abs(up + 0.22) < 0.035 ? cGold : jetBlack);
  const fuseSecs = [
    { x: 1.96, y: -0.01, w: 0.01, h: 0.01 }, { x: 1.86, y: -0.01, w: 0.08, h: 0.07 }, { x: 1.62, y: 0.02, w: 0.16, h: 0.15 },
    { x: 1.25, y: 0.05, w: 0.21, h: 0.21 }, { x: 0.8, y: 0.05, w: 0.23, h: 0.24, p: 2.2 }, { x: -0.4, y: 0.06, w: 0.23, h: 0.24, p: 2.2 },
    { x: -0.95, y: 0.1, w: 0.19, h: 0.2 }, { x: -1.45, y: 0.16, w: 0.12, h: 0.13 }, { x: -1.85, y: 0.22, w: 0.05, h: 0.06 }, { x: -1.95, y: 0.24, w: 0.01, h: 0.01 },
  ];
  J.fuselage = grp("fuselage", jet);
  J.fuselage.add(new THREE.Mesh(loft(fuseSecs, { n: 40, color: jetColour }), jetPaint));
  const ws = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12, -0.9, 1.8, 0.55, 0.5), glass); ws.scale.set(0.2, 0.2, 0.2); ws.position.set(1.42, 0.07, 0); ws.rotation.z = -0.35; J.fuselage.add(ws);
  const winGeo = new THREE.CircleGeometry(0.038, 20), rimGeo = new THREE.TorusGeometry(0.04, 0.007, 6, 24);
  for (const s of [1, -1]) for (let k = 0; k < 6; k++) {
    const x = 0.95 - k * 0.2, w = 0.232;
    const win = new THREE.Mesh(winGeo, glass); win.position.set(x, 0.11, s * w); win.rotation.y = s > 0 ? 0 : Math.PI; win.scale.y = 1.15; J.fuselage.add(win);
    const r = new THREE.Mesh(rimGeo, chrome); r.position.set(x, 0.11, s * (w + 0.001)); r.scale.y = 1.15; J.fuselage.add(r);
  }
  const door = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.008, 6, 28), chrome); door.scale.set(0.75, 1.4, 1); door.position.set(1.12, 0.08, 0.233); J.fuselage.add(door);
  const wingGrey = new THREE.MeshPhysicalMaterial({ color: 0x5d6168, metalness: 0.7, roughness: 0.3, clearcoat: 0.6 });
  J.wings = grp("wings", jet);
  for (const s of [1, -1]) {
    J.wings.add(put(new THREE.Mesh(slab([[0.5, 0.15], [-0.25, 0.15], [-0.6, 1.35], [-0.38, 1.35]].map(([x, z]) => [x, z * s]), 0.035), wingGrey), 0, -0.13, 0));
    J.wings.add(put(new THREE.Mesh(fin([[-0.38, 0], [-0.6, 0], [-0.68, 0.24], [-0.56, 0.24]], 0.012), jetPaint.clone()), 0, -0.12, s * 1.36));
    J.wings.children[J.wings.children.length - 1].material = goldPaint;
  }
  J.engines = grp("engines", jet);
  const nacMat = new THREE.MeshPhysicalMaterial({ color: 0x0d0e12, metalness: 0.55, roughness: 0.2, clearcoat: 1 });
  for (const s of [1, -1]) {
    J.engines.add(new THREE.Mesh(loft([
      { x: -0.72, y: 0.2, z: s * 0.38, w: 0.1, h: 0.1, p: 2 }, { x: -0.85, y: 0.2, z: s * 0.38, w: 0.115, h: 0.115, p: 2 },
      { x: -1.15, y: 0.2, z: s * 0.38, w: 0.1, h: 0.1, p: 2 }, { x: -1.32, y: 0.2, z: s * 0.38, w: 0.07, h: 0.07, p: 2 },
    ], { n: 28 }), nacMat));
    addm(J.engines, put(new THREE.Mesh(new THREE.TorusGeometry(0.098, 0.016, 10, 32), chrome), -0.72, 0.2, s * 0.38)).rotation.y = Math.PI / 2;
    addm(J.engines, put(new THREE.Mesh(new THREE.CircleGeometry(0.09, 24), dark), -0.74, 0.2, s * 0.38)).rotation.y = Math.PI / 2;
    J.engines.add(put(new THREE.Mesh(slab([[-0.85, 0.16], [-1.15, 0.16], [-1.15, 0.3], [-0.9, 0.3]].map(([x, z]) => [x, z * s]), 0.02), nacMat), 0, 0.2, 0));
  }
  J.tail = grp("tail", jet);
  J.tail.add(new THREE.Mesh(fin([[-1.4, 0.2], [-1.95, 0.22], [-2.08, 0.86], [-1.88, 0.86]], 0.03), nacMat));
  J.tail.add(put(new THREE.Mesh(slab([[-1.86, 0], [-2.0, 0.55], [-2.1, 0.55], [-2.08, 0], [-2.1, -0.55], [-2.0, -0.55]], 0.025), nacMat), 0, 0.86, 0));
  J.tail.add(new THREE.Mesh(fin([[-1.88, 0.86], [-2.08, 0.86], [-2.08, 0.89], [-1.88, 0.89]], 0.032), goldPaint));

  const camo = new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0.35, roughness: 0.55 });
  const camoA = new THREE.Color(0xa6abb1), camoB = new THREE.Color(0x8c9198);
  const camoColour = (x, up, side) => (Math.sin(x * 3.2 + side * 2.2 + up) > 0.55 ? camoB : camoA);
  const wingMat = new THREE.MeshPhysicalMaterial({ color: 0x9ba0a6, metalness: 0.35, roughness: 0.55 });
  const canopy = new THREE.MeshPhysicalMaterial({ color: 0xc9a227, metalness: 0.95, roughness: 0.08, clearcoat: 1 });
  const nozzle = new THREE.MeshStandardMaterial({ color: 0x2a2c31, metalness: 0.7, roughness: 0.45 });
  const fighter = () => {
    const f = new THREE.Group();
    f.add(new THREE.Mesh(loft([
      { x: 1.3, y: 0, w: 0.008, h: 0.008, p: 1.5 }, { x: 1.12, y: 0, w: 0.05, h: 0.04, p: 1.4 }, { x: 0.8, y: 0.02, w: 0.12, h: 0.075, p: 1.4 },
      { x: 0.45, y: 0.03, w: 0.21, h: 0.095, p: 1.7 }, { x: 0.0, y: 0.02, w: 0.34, h: 0.1, p: 2.8 }, { x: -0.5, y: 0.0, w: 0.33, h: 0.09, p: 3.2 },
      { x: -0.95, y: 0.0, w: 0.25, h: 0.075, p: 3.5 }, { x: -1.2, y: 0.0, w: 0.2, h: 0.06, p: 4 },
    ], { n: 32, color: camoColour }), camo));
    const cp = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), canopy); cp.scale.set(0.3, 0.085, 0.075); cp.position.set(0.6, 0.085, 0); f.add(cp);
    for (const s of [1, -1]) {
      f.add(new THREE.Mesh(slab([[0.25, 0.3], [-0.72, 1.02], [-0.95, 1.02], [-0.9, 0.3]].map(([x, z]) => [x, z * s]), 0.022), wingMat));
      f.add(new THREE.Mesh(slab([[-0.86, 0.26], [-1.22, 0.6], [-1.36, 0.6], [-1.3, 0.26]].map(([x, z]) => [x, z * s]), 0.016), wingMat));
      const vt = new THREE.Mesh(fin([[-0.58, 0.0], [-1.0, 0.52], [-1.16, 0.52], [-1.12, 0.0]], 0.014), wingMat); vt.position.set(0, 0.04, s * 0.2); vt.rotation.x = -s * 0.45; f.add(vt);
      const intake = new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.12, 0.1, 2, 0.02), wingMat); intake.position.set(0.12, -0.01, s * 0.27); f.add(intake);
      addm(f, put(new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.1), nozzle), 0.291, -0.01, s * 0.27)).rotation.y = Math.PI / 2;
      f.add(put(new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.08, 0.12, 2, 0.015), nozzle), -1.26, 0.0, s * 0.1));
      addm(f, put(new THREE.Mesh(new THREE.CircleGeometry(0.07, 24), new THREE.MeshBasicMaterial({ color: BLUE })), -0.55, 0.013, s * 0.72)).rotation.x = -Math.PI / 2;
      addm(f, put(new THREE.Mesh(new THREE.RingGeometry(0.07, 0.085, 24), new THREE.MeshBasicMaterial({ color: GOLD })), -0.55, 0.013, s * 0.72)).rotation.x = -Math.PI / 2;
    }
    return f;
  };
  const flight = new THREE.Group(); flight.name = "formation";
  const streakMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uT: { value: 0 }, uColor: { value: new THREE.Color(1, 1, 1) }, uA: { value: 0.75 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uT, uA; uniform vec3 uColor; varying vec2 vUv;
      void main(){ float u = vUv.x; float edge = 1.0 - abs(vUv.y - 0.5) * 2.0;
        float dash = 0.35 + 0.65 * smoothstep(0.35, 0.5, fract(u * 5.0 + uT * 2.2));   // u is 1 at the wingtip: dashes run back
        float a = pow(u, 1.7) * dash * edge * uA; if (a < 0.004) discard;
        gl_FragColor = vec4(uColor, a); }`,
  });
  const streakMeshes = [];
  const streak = (parent, [x, y, z], len, w) => {
    for (const vertical of [false, true]) {
      const g = new THREE.PlaneGeometry(len, w); g.translate(-len / 2, 0, 0);
      if (!vertical) g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, streakMat); m.position.set(x, y, z); m.renderOrder = 4; m.userData.base = [x, y, z]; m.userData.k = streakMeshes.length; parent.add(m); streakMeshes.push(m);
    }
  };
  for (const s of [1, -1]) { streak(jet, [-0.62, -0.12, s * 1.37], 3.2, 0.02); streak(jet, [-1.36, 0.2, s * 0.38], 3.6, 0.035); }
  jet.scale.setScalar(0.72); jet.position.set(0.75, 0.05, 0); flight.add(jet);
  const escortL = fighter(), escortR = fighter();
  for (const [f, s] of [[escortL, 1], [escortR, -1]]) {
    for (const t of [1, -1]) { streak(f, [-0.96, 0.0, t * 1.03], 3.0, 0.025); streak(f, [-1.36, 0.0, t * 0.1], 3.4, 0.04); }
    f.scale.setScalar(0.62); f.position.set(-1.5, -0.08, s * 1.08);
  }
  // streaks stretch with speed on screen and ease back to their resting length; each one drifts a little
  let stretch = 1;
  const flightTick = (dt, motion, now) => {
    const target = 1 + Math.min(2.6, motion * 3.2);
    stretch += (target - stretch) * (target > stretch ? 1 - Math.pow(0.02, dt) : 1 - Math.pow(0.45, dt));
    const t = now / 1000;
    streakMeshes.forEach(m => { const k = m.userData.k, b = m.userData.base;
      m.scale.x = stretch * (1 + 0.1 * Math.sin(t * 2.3 + k * 1.7));
      m.position.set(b[0], b[1] + 0.012 * Math.sin(t * 3.1 + k), b[2] + 0.018 * Math.sin(t * 1.9 + k * 2.1));
      m.rotation.y = 0.025 * Math.sin(t * 1.3 + k); });
  };
  const FL = { jet: grp("jetGroup", flight), escortL: grp("escortL", flight), escortR: grp("escortR", flight) };
  FL.jet.add(jet); FL.escortL.add(escortL); FL.escortR.add(escortR);
  const flightApart = { jet: [0.3, 0, 0], escortL: [-0.3, 0, 0.45], escortR: [-0.3, 0, -0.45] };

  const rocket = new THREE.Group(); rocket.name = "rocket";
  const R = {};
  const rp = [];
  for (let i = 0; i <= 64; i++) {
    const t = i / 64, y = -1.95 + 3.9 * t;
    let r = 0.27;
    if (t > 0.8) { const k = (t - 0.8) / 0.2; r = 0.27 * Math.sqrt(Math.max(0, 1 - k * k * 0.98)) * (1 - 0.15 * k); }
    if (t < 0.015) r = 0.27 * (0.85 + 10 * t);
    rp.push(new THREE.Vector2(Math.max(r, 0.002), y));
  }
  const tiles = canvasTex(1024, 1024, (g, W, H) => {
    g.fillStyle = "#cfd2d7"; g.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += 64) { g.fillStyle = "rgba(0,0,0,.06)"; g.fillRect(0, y, W, 2); }
    g.fillStyle = "#15161a"; g.fillRect(W * 0.12, 0, W * 0.26, H);
    g.fillStyle = "#1A3FD6"; g.fillRect(W * 0.55, H * 0.12, W * 0.3, H * 0.03); g.fillStyle = "#E5BE01"; g.fillRect(W * 0.55, H * 0.16, W * 0.3, H * 0.008);
    g.save(); g.translate(W * 0.7, H * 0.5); g.rotate(Math.PI / 2); g.fillStyle = "#15161a"; g.font = `900 ${H * 0.07}px Archivo, Arial Black, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("TIGER", 0, 0); g.restore();
  });
  const rg = new THREE.LatheGeometry(rp, 48); rg.rotateZ(-Math.PI / 2);
  R.body = grp("body", rocket);
  R.body.add(new THREE.Mesh(rg, new THREE.MeshPhysicalMaterial({ map: tiles, metalness: 0.9, roughness: 0.3 })));
  R.flaps = grp("flaps", rocket);
  for (const s of [1, -1]) {
    R.flaps.add((new THREE.Mesh(slab([[1.45, 0.2], [1.05, 0.2], [1.1, 0.44], [1.38, 0.4]].map(([x, z]) => [x, z * s]), 0.02), dark)));
    R.flaps.add((new THREE.Mesh(slab([[-1.2, 0.22], [-1.9, 0.22], [-1.85, 0.6], [-1.35, 0.55]].map(([x, z]) => [x, z * s]), 0.025), dark)));
  }
  R.engines = grp("engines", rocket);
  const bellG = new THREE.CylinderGeometry(0.035, 0.075, 0.16, 20, 1, true); bellG.rotateZ(Math.PI / 2);
  const bellMat = new THREE.MeshPhysicalMaterial({ color: 0x8a6a3a, metalness: 1, roughness: 0.35, side: THREE.DoubleSide });
  for (const [y, z] of [[0, 0], [0.13, 0], [-0.065, 0.11], [-0.065, -0.11], [0.065, 0.11], [0.065, -0.11], [-0.13, 0]]) {
    const b = new THREE.Mesh(bellG, bellMat); b.position.set(-2.02, y, z); R.engines.add(b);
  }
  // exhaust plume. Dark mode: orange fire, additive. Light mode (uMode 1): a Bunsen burner flame,
  // a pale violet-blue outer cone with a short, sharp, bright cyan inner cone at the nozzle, gently flickering.
  const flameFrag = `uniform float uT, uA, uMode, uInner; uniform vec3 uHot, uCore; varying vec2 vUv;
    void main(){
      float y = vUv.y;                                       // 1 at the nozzle, 0 at the tip
      if (uMode < 0.5) {
        float a = pow(y, 1.6) * (0.75 + 0.25 * sin(y * 40.0 - uT * 30.0));
        vec3 c = mix(uHot, uCore, pow(y, 3.0));
        gl_FragColor = vec4(c * a * uA * 1.8, min(1.0, a * uA * 1.4));
      } else {
        float flick = 0.9 + 0.1 * sin(uT * 23.0 + y * 9.0) * sin(uT * 7.0);
        float a = uInner > 0.5 ? smoothstep(0.0, 0.35, y) * 0.95 : pow(y, 0.7) * 0.42;
        vec3 c = mix(uHot, uCore, uInner > 0.5 ? pow(y, 1.5) : y * 0.6);
        gl_FragColor = vec4(c, clamp(a * uA * flick, 0.0, 1.0));
      }
    }`;
  const flameVert = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  const flameU = inner => ({ uT: { value: 0 }, uA: { value: 0 }, uMode: { value: 0 }, uInner: { value: inner },
    uHot: { value: new THREE.Color(1.0, 0.45, 0.1) }, uCore: { value: new THREE.Color(1.0, 0.92, 0.65) } });
  const plumeMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: flameU(0), vertexShader: flameVert, fragmentShader: flameFrag });
  const innerMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: flameU(1), vertexShader: flameVert, fragmentShader: flameFrag });
  const plumeG = new THREE.ConeGeometry(0.24, 2.2, 28, 1, true); plumeG.rotateZ(Math.PI / 2); plumeG.translate(-3.05, 0, 0);
  const plume = new THREE.Mesh(plumeG, plumeMat); plume.renderOrder = 5; R.engines.add(plume);
  const innerG = new THREE.ConeGeometry(0.13, 0.75, 28, 1, true); innerG.rotateZ(Math.PI / 2); innerG.translate(-0.375, 0, 0);   // nozzle at the mesh origin, so the flicker scales from there
  const inner = new THREE.Mesh(innerG, innerMat); inner.position.x = -1.96; inner.renderOrder = 6; inner.visible = false; R.engines.add(inner);
  plumeMat.userData.inner = inner;
  const rocketApart = { body: [0, 0, 0], flaps: [0, 0.45, 0], engines: [-0.5, 0, 0] };

  return {
    models: [
      f1Model,
      { group: flight, parts: FL, apart: flightApart, labels: {}, streaks: streakMat, tick: flightTick },
      { group: rocket, parts: R, apart: rocketApart, labels: {}, plume: plumeMat },
    ],
  };
}

export function buildF1() { return buildVehicles(true).models[0]; }
