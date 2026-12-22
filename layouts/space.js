/* Night-sky backdrop for Home and About in dark mode, after the Kirkwood Sorter poster: star dots, four-point
 * sparkles, thin orbit arcs with dial ticks and a ringed-planet glyph over violet nebula glows (the glows are CSS). */

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const W = 1600, H = 1300;                        // taller than the screen so the layers have room to drift

// seeded, so the sky is the same on every visit
const rng = (seed => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; })(20271);
const f = n => n.toFixed(1);
const SPARK = "M0-1C.1-.14.14-.1 1 0C.14.1.1.14 0 1C-.1.14-.14.1-1 0C-.14-.1-.1-.14 0-1Z";

function dots(n, rMin, rMax, oMin, oMax) {
  let s = "";
  for (let i = 0; i < n; i++) s += `<circle cx="${f(rng() * W)}" cy="${f(rng() * H)}" r="${f(rMin + rng() * (rMax - rMin))}" opacity="${(oMin + rng() * (oMax - oMin)).toFixed(2)}"/>`;
  return s;
}

function sparkles(n) {
  let s = "";
  for (let i = 0; i < n; i++) {
    const k = 4 + rng() * 7, d = (rng() * 6).toFixed(1);
    s += `<path class="tw" style="animation-delay:-${d}s" d="${SPARK}" transform="translate(${f(rng() * W)} ${f(rng() * H)}) scale(${f(k)})"/>`;
  }
  return s;
}

// an orbit: a thin circle, a stretch of dial ticks (a long one every fifth) and a marker dot riding it
function arc(cx, cy, r, a0, a1, marker) {
  let s = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none"/>`, k = 0;
  for (let a = a0; a <= a1; a += 1.6, k++) {
    const t = a * Math.PI / 180, l = k % 5 ? 9 : 18, c = Math.cos(t), si = Math.sin(t);
    s += `<line x1="${f(cx + c * r)}" y1="${f(cy + si * r)}" x2="${f(cx + c * (r - l))}" y2="${f(cy + si * (r - l))}"/>`;
  }
  const t = marker * Math.PI / 180;
  return s + `<circle class="mk" cx="${f(cx + Math.cos(t) * r)}" cy="${f(cy + Math.sin(t) * r)}" r="4"/>`;
}

let markup = "";
// the sky as markup, built once (the inspector reuses it as its backdrop)
export function skyMarkup() {
  const svg = (cls, body) => `<svg class="${cls}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMin slice">${body}</svg>`;
  return markup ||= svg("sp-far", `<g fill="#cdd3f5">${dots(170, 0.5, 1.2, 0.2, 0.6)}</g>`) +
    svg("sp-arcs", `<g stroke="#c9cfe8" stroke-width="1.1" opacity=".22">${arc(1720, 1040, 1020, 196, 262, 232)}${arc(-260, 1500, 760, 286, 318, 300)}</g>
      <g fill="none" stroke="#c9cfe8" stroke-width="1.2" opacity=".35" transform="translate(800 1180)"><ellipse rx="34" ry="9"/><circle r="12"/></g>`) +
    svg("sp-near", `<g fill="#fff">${dots(45, 1, 1.9, 0.35, 0.85)}${sparkles(11)}</g>`);
}

export function mountSpace() {
  if (document.querySelector(".space")) return;
  const el = document.createElement("div");
  el.className = "space"; el.setAttribute("aria-hidden", "true");
  el.innerHTML = skyMarkup();
  document.body.prepend(el);
  if (reduced) return;
  const layers = [[el.querySelector(".sp-far"), 6], [el.querySelector(".sp-arcs"), 12], [el.querySelector(".sp-near"), 22]];
  let queued = false;
  const move = () => {
    queued = false;
    const p = Math.min(1, scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight));
    for (const [l, k] of layers) l.style.transform = `translate3d(0, ${(-p * k).toFixed(2)}vh, 0)`;
  };
  addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(move); } }, { passive: true });
  move();
}
