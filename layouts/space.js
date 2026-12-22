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

// shooting stars: every few seconds one streaks across, a bright head trailing a blue-violet tail, then burns out
export function meteors(el) {
  if (reduced || !el) return () => {};
  let timer = 0, live = true;
  const shoot = () => {
    if (!live) return;
    timer = setTimeout(shoot, 3500 + Math.random() * 7000);
    if (document.hidden || getComputedStyle(el).display === "none") return;
    const w = innerWidth, h = innerHeight, left = Math.random() < 0.7;   // most fall right to left, like the reference
    const a0 = left ? 180 - 14 - Math.random() * 22 : 14 + Math.random() * 22, r = Math.random();
    const n = r < 0.5 ? 1 : r < 0.8 ? 2 : 3;          // usually one, sometimes a small shower of two or three
    const x0 = left ? w * (0.35 + Math.random() * 0.65) : w * Math.random() * 0.65, y0 = h * Math.random() * 0.4;
    for (let i = 0; i < n; i++) {
      // a shower runs near-parallel, spread across its path and a beat apart
      const a = a0 + (Math.random() - 0.5) * 6, side = (i ? (Math.random() < 0.5 ? -1 : 1) : 0) * (50 + Math.random() * 90);
      const rad = (a0 + 90) * Math.PI / 180, x = x0 + Math.cos(rad) * side + (Math.random() - 0.5) * 80, y = y0 + Math.sin(rad) * side;
      const len = (220 + Math.random() * 220) * (i ? 0.7 : 1), dist = 380 + Math.random() * 420;
      const m = document.createElement("i"); m.className = "meteor"; m.style.width = len + "px";
      el.append(m);
      const at = (d, k) => `translate(${x}px, ${y}px) rotate(${a}deg) translateX(${d}px) scaleX(${k})`;
      m.animate([{ transform: at(0, 0.15), opacity: 0 }, { transform: at(dist * 0.25, 1), opacity: 1, offset: 0.25 }, { transform: at(dist, 0.6), opacity: 0 }],
        { duration: 1100 + Math.random() * 700, delay: i * (120 + Math.random() * 380), easing: "cubic-bezier(.3,.1,.6,1)", fill: "backwards" }).onfinish = () => m.remove();
    }
  };
  timer = setTimeout(shoot, 1500 + Math.random() * 2500);
  return () => { live = false; clearTimeout(timer); el.querySelectorAll(".meteor").forEach(m => m.remove()); };
}

export function mountSpace() {
  if (document.querySelector(".space")) return;
  const el = document.createElement("div");
  el.className = "space"; el.setAttribute("aria-hidden", "true");
  el.innerHTML = skyMarkup();
  document.body.prepend(el);
  meteors(el);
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
