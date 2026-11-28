// Cantilever dynamometer (dinamometro a mensola) with a magnified strain gauge.
// node anatomy/cantilever/build.mjs [--light] [--out path.html]
import { writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as k from "../kit/iso-kit.mjs";
import { cameraOf, iso, pathOf } from "../kit/iso-kit.mjs";
import * as G from "../kit/lathe.mjs";
import { kitScript } from "../scripts/inline-kit.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const theme = process.argv.includes("--light") ? "light" : "dark";
const outArg = process.argv.indexOf("--out");
const OUT = outArg > 0 ? resolve(process.argv[outArg + 1]) : join(HERE, theme === "light" ? "cantilever-light.html" : "cantilever.html");

// --- Model (mm, N, MPa) -------------------------------------------------------
// Aluminium beam B×H, gauge at GX, load at GX + l. Strain on the top face under the
// gauge: eps = 6 F l / (E B H²). Quarter bridge + amplifier: V = Vi/4·G·GF·eps + V0,
// i.e. V = 3/2·G·Vi·l·GF/(E·B·H²)·F + V0 (slide formula).
const MODEL = { E: 70000, B: 20, H: 2, l: 150, GX: 12, GF: 2.1, R: 120, Vi: 5, G: 100, V0: 0.05, nu: 0.3, g: 9.81, m: 0.1, nmax: 10, X: 150 };
const LX = MODEL.GX + MODEL.l; // load point from the clamp edge
const EI = (MODEL.E * MODEL.B * MODEL.H ** 3) / 12;
// deflection at x (clamp at 0, load F at LX)
const defl = (F, x, EIv, L) => (x <= 0 ? 0 : x <= L ? (F * x * x * (3 * L - x)) / (6 * EIv) : (F * L * L * L) / (3 * EIv) + ((F * L * L) / (2 * EIv)) * (x - L));
const strainOf = (F, M) => (6 * F * M.l) / (M.E * M.B * M.H * M.H);

const WIDTH = 1000;
const HEIGHT = 440;
const ISO_W = 600;

const BASE = { x: -72, y: -78, w: 290, d: 126, r: 8 };
const BASE_H = 12;
const FOOT_H = 5;
const COL = { x: -42, y: -16, w: 42, d: 32, r: 1.5 };
const BZ = 100; // beam underside at the clamp
const BEAM = { x0: -36, x1: LX + 10, y0: -MODEL.B / 2, y1: MODEL.B / 2 };
const JAW = { x: -36, y: -14, w: 35, d: 28, r: 1.2 };
const BOX = { x: 18, y: -70, w: 96, d: 32, r: 2 };
const BOX_H = 46;
const PLATE_Z = 40;
const WEIGHT = { r: 15, h: 4.2 };
const RULER = { x0: LX + 14, x1: LX + 30, y: -20, z0: 30, z1: 118 };

const P = k.fitProjection(
  [...k.boxCorners(BASE, -BASE_H - FOOT_H, 0), [JAW.x, JAW.y, BZ + 22], [RULER.x1, RULER.y, RULER.z1 + 4], [BEAM.x1, 0, BZ + 8]],
  ISO_W,
  HEIGHT,
  { pad: 24, azimuth: 52, elevation: 26 },
);

const at = (point) => iso(point, P);
const S = (paths, style) => k.solidSvg(paths, style);
const L = (d, style) => k.lineSvg(d, style);
const D = (points, style) => k.dotsSvg(points, style);
const along = (o, a) => G.frameAlong(o, a);
const planeY = (y) => k.sideMatrix([0, y], 0, P, "left");
const box = (x0, x1, y0, y1, z0, z1, r = 0.8, bevel = 0.3) => k.slabOf({ x: x0, y: y0, w: x1 - x0, d: y1 - y0, r }, z0, z1 - z0, P, 3, bevel);
const byDepth = (points) => [...points].sort((a, b) => k.depthOf([a[0], a[1], 0], P) - k.depthOf([b[0], b[1], 0], P));

// x-z polygon extruded along y (y1 is the face toward the viewer); used for the bent beam
function plateSvg(poly, y0, y1, P, opts) {
  const tone = (opts && opts.tone) || "hi";
  const lit = opts && opts.lit;
  const { sinA, cosA, sinE, cosE } = cameraOf(P);
  const V = [cosA * cosE, sinA * cosE, sinE];
  const ln = Math.hypot(sinA, cosA, 1.2);
  const Lt = [-sinA / ln, cosA / ln, 1.2 / ln];
  const band = (s) => Math.min(3, [0, 0.2, 0.42, 0.62].filter((b) => s >= b).length);
  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  const pts = area < 0 ? poly.slice().reverse() : poly;
  const n = pts.length;
  const fr = pts.map(([x, z]) => iso([x, y1, z], P));
  const bk = pts.map(([x, z]) => iso([x, y0, z], P));
  const vis = [];
  const shades = ["", "", "", ""];
  let fill = pathOf(fr, true);
  let edges = pathOf(fr, true);
  let tops = "";
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const dx = pts[j][0] - pts[i][0], dz = pts[j][1] - pts[i][1];
    const len = Math.hypot(dx, dz) || 1;
    const nx = dz / len, nz = -dx / len;
    vis[i] = nx * V[0] + nz * V[2] > 1e-6;
    if (!vis[i]) continue;
    const quad = pathOf([bk[i], bk[j], fr[j], fr[i]], true);
    fill += quad;
    if (nz > 0.7) tops += quad;
    else shades[band(nx * Lt[0] + nz * Lt[2])] += quad;
  }
  for (let i = 0; i < n; i++) if (vis[(i + n - 1) % n] !== vis[i]) edges += pathOf([bk[i], fr[i]]);
  // back silhouette: the far edge of visible faces
  let back = [];
  for (let i = 0; i < n; i++) if (vis[i]) back.push(pathOf([bk[i], bk[(i + 1) % n]]));
  edges += back.join("");
  const front = band(Lt[1]);
  return (
    `<g class="iso-solid"${lit ? " data-lit" : ""}><path class="iso-fill" d="${fill}"/>` +
    (tops ? `<path class="iso-top" d="${tops}"/>` : "") +
    shades.map((d, s) => (d ? `<path class="iso-shade" data-shade="${s}" d="${d}"/>` : "")).join("") +
    `<path class="iso-shade" data-shade="${front}" d="${pathOf(fr, true)}"/>` +
    `<path class="iso-line iso-edge" data-tone="${tone}" d="${edges}"/></g>`
  );
}
function beamPoly(F, M, BZv, x0, x1, L, EIv) {
  const xs = [x0, -6, -3, 0];
  for (let i = 1; i <= 26; i++) xs.push((L * i) / 26);
  xs.push(x1);
  const bot = xs.map((x) => [x, BZv - defl(F, x, EIv, L)]);
  const top = xs.map((x) => [x, BZv + M.H - defl(F, x, EIv, L)]).reverse();
  return bot.concat(top);
}

// --- Static parts --------------------------------------------------------------
function base() {
  const out = [`<path class="iso-halo" d="${k.haloOf(BASE, -BASE_H - FOOT_H, BASE_H, P)}"/>`];
  for (const [x, y] of byDepth(k.corners(BASE, 14))) {
    out.push(S(k.cylinder(x, y, 7, -BASE_H - FOOT_H, 2, P, 28), { tone: "lo" }));
    out.push(S(k.cylinder(x, y, 5, -BASE_H - FOOT_H + 2, FOOT_H - 2, P, 24), { tone: "mid" }));
    out.push(L(k.knurl(x, y, 5, -BASE_H - FOOT_H + 2, -BASE_H, 24, P), { tone: "lo" }));
  }
  out.push(S(k.slabOf(BASE, -BASE_H, BASE_H, P, 8, 1.4), { tone: "mid", inner: L(k.sideSeam(BASE, -BASE_H + 4, P, 8), { tone: "faint" }) }));
  out.push(L(k.planOutline(k.insetPlan(BASE, 5), 0, P), { tone: "lo" }));
  const screws = k.corners(BASE, 9);
  out.push(L(screws.map(([x, y]) => k.ring(x, y, 2, 0, P, 16)).join(""), { tone: "lo" }));
  out.push(D(screws.map(([x, y]) => at([x, y, 0])), { size: 0.5 }));
  // ruler strip on the base front: mm ticks under the beam span
  const strip = { x: 0, y: 34, w: LX + 4, d: 7, r: 1 };
  out.push(S(k.slabOf(strip, 0, 0.8, P, 3), { tone: "lo", crease: "none" }));
  let minor = "", major = "";
  for (let x = 0; x <= LX; x += 4) {
    const big = x % 20 === 0;
    const d = k.lineOnTop([x + 2, strip.y + strip.d], [x + 2, strip.y + strip.d - (big ? 4 : 2.2)], 0.8, P);
    big ? (major += d) : (minor += d);
  }
  out.push(L(minor, { tone: "lo" }), L(major, { tone: "mid" }));
  // name plate
  const label = { x: -64, y: 30, w: 52, d: 12, r: 1.2 };
  out.push(S(k.slabOf(label, 0, 0.8, P, 3), { tone: "lo", crease: "none" }));
  out.push(L(k.planOutline(k.insetPlan(label, 1.4), 0.8, P, 3), { tone: "faint" }));
  out.push(k.faceTextSvg(k.topMatrix([label.x + 4, label.y + 7.6], 0.8, P, "x"), "F max 10 N · Al 20×2", { size: 3, tone: "mid" }));
  return out.join("");
}

function amplifier() {
  const out = [];
  const { x, y, w, d } = BOX;
  const yf = y + d;
  out.push(`<path class="iso-halo" d="${k.haloOf(BOX, 0, 1, P)}" style="opacity:.4"/>`);
  out.push(S(k.slabOf(BOX, 0, BOX_H, P, 4, 1), { tone: "mid", inner: L(k.sideSeam(BOX, BOX_H - 8, P, 4), { tone: "faint" }) }));
  // vent slots on top
  out.push(L(Array.from({ length: 9 }, (_, i) => k.lineOnTop([x + 50 + i * 4.5, y + 7], [x + 50 + i * 4.5, y + 20], BOX_H, P)).join(""), { tone: "lo" }));
  // display window on the front face
  const win = { x0: x + 8, x1: x + 56, z0: 18, z1: 36 };
  const pane = pathOf([[win.x0, win.z0], [win.x1, win.z0], [win.x1, win.z1], [win.x0, win.z1]].map(([px, pz]) => at([px, yf + 0.1, pz])), true);
  out.push(`<path class="cb-lcd" d="${pane}"/>`);
  out.push(
    `<g transform="${planeY(yf + 0.1)}">` +
      `<text class="cb-seg" data-part="volts" x="${win.x1 - 8}" y="${-(win.z0 + 4.2)}" font-size="10.5" text-anchor="end">0.050</text>` +
      `<text class="cb-seg-unit" x="${win.x1 - 2}" y="${-(win.z0 + 4.2)}" font-size="5" text-anchor="end">V</text>` +
      `<text class="iso-face-text" data-tone="mid" x="${x + 8}" y="${-9}" font-size="3.6">AMPL. G = 100 · Vi = 5 V</text>` +
      `<text class="iso-face-text" data-tone="lo" x="${x + 66}" y="${-38.5}" font-size="3">GAIN</text>` +
      `<text class="iso-face-text" data-tone="lo" x="${x + 82}" y="${-38.5}" font-size="3">ZERO</text>` +
      `</g>`,
  );
  out.push(L(pane, { tone: "lo" }));
  // two knobs with knurled skirts, a power LED and a BNC
  for (const kx of [x + 70, x + 86]) {
    const F = along([kx, yf, 26], [0, 1, 0]);
    out.push(S(G.disc(0, 1.2, 6.5, F, P), { tone: "lo" }));
    out.push(S(G.disc(1.2, 6, 5, F, P), { tone: "mid", inner: L(G.ribsOf(F, 1.4, 5.8, 5, 28, P, { seams: true }), { tone: "lo" }) }));
    out.push(D([at([kx, yf + 6, 29.5])], { size: 0.5, tone: "hi" }));
  }
  out.push(D([at([x + 64, yf, 14])], { size: 1.1, tone: "hi", pulse: true }));
  const bnc = along([x + 84, yf, 11], [0, 1, 0]);
  out.push(S(G.disc(0, 1, 3.4, bnc, P), { tone: "lo" }), S(G.disc(1, 4.5, 2.4, bnc, P), { tone: "mid" }));
  // corner screws on the front
  out.push(D([[x + 3, 3], [x + w - 3, 3], [x + 3, BOX_H - 3], [x + w - 3, BOX_H - 3]].map(([px, pz]) => at([px, yf, pz])), { size: 0.45 }));
  // cable gland on top where the gauge lead enters
  const gl = along([x + 12, y + 16, BOX_H], [0, 0, 1]);
  out.push(S(G.disc(0, 2, 4.5, gl, P), { tone: "mid" }), S(G.disc(2, 5, 3, gl, P), { tone: "mid" }));
  return out.join("");
}

// lead from the gauge: off the beam's back edge, droops, enters the gland from above
function lead() {
  const a = [5, BEAM.y0 - 0.5, BZ + MODEL.H - 0.6];
  const b = [BOX.x + 12, BOX.y + 16, BOX_H + 5];
  const c1 = [a[0], a[1] - 10, a[2] - 34], c2 = [b[0], b[1], b[2] + 22];
  const pts = Array.from({ length: 25 }, (_, i) => {
    const t = i / 24, u = 1 - t;
    return [0, 1, 2].map((j) => u * u * u * a[j] + 3 * u * u * t * c1[j] + 3 * u * t * t * c2[j] + t * t * t * b[j]);
  });
  return `<path class="cb-cable" d="${pathOf(pts.map(at))}"/>`;
}

function column() {
  const out = [];
  out.push(S(k.slabOf(k.insetPlan(COL, -5), 0, 6, P, 3, 0.5), { tone: "mid" }));
  out.push(D(byDepth(k.corners(k.insetPlan(COL, -5), 2.6)).map(([x, y]) => at([x, y, 6])), { size: 0.45 }));
  out.push(S(k.slabOf(COL, 6, BZ - 6, P, 3, 0.6), { tone: "mid", inner: L(k.sideSeam(COL, BZ - 14, P, 3), { tone: "faint" }) }));
  return out.join("");
}

function ruler() {
  const out = [];
  const { x0, x1, y, z0, z1 } = RULER;
  out.push(S(box(x0 - 4, x1 + 4, y - 8, y + 6, 0, 6, 1, 0.4), { tone: "mid" }));
  out.push(D([at([x0 - 1, y + 3, 6]), at([x1 + 1, y + 3, 6])], { size: 0.45 }));
  out.push(S(box(x0, x1, y - 2, y, 6, z1, 0.4, 0.2), { tone: "hi" }));
  let minor = "", mid = "", major = "", nums = "";
  for (let z = 40; z <= 112; z += 2) {
    const len = z % 10 === 0 ? 7 : z % 5 === 0 ? 5 : 3;
    const seg = `M${x0} ${-z}L${x0 + len} ${-z}`;
    z % 10 === 0 ? (major += seg) : z % 5 === 0 ? (mid += seg) : (minor += seg);
    if (z % 10 === 0) nums += `<text class="cb-num" x="${x1 - 1.4}" y="${-z + 1.4}" font-size="3.6" text-anchor="end">${(z - 100) / 1}</text>`;
  }
  out.push(
    `<g transform="${planeY(y + 0.05)}"><path class="iso-line" data-tone="lo" data-free="end" d="${minor}"/><path class="iso-line" data-tone="mid" data-free="end" d="${mid}"/><path class="iso-line" data-tone="hi" data-free="end" d="${major}"/>${nums}</g>`,
  );
  return out.join("");
}

// clamp jaw and its cap screws, over the beam root
function jaw() {
  const out = [];
  const z0 = BZ + MODEL.H;
  out.push(S(k.slabOf(JAW, z0, 12, P, 3, 0.8), { tone: "mid", inner: L(k.sideSeam(JAW, z0 + 4, P, 3), { tone: "faint" }) }));
  for (const [x, y] of byDepth([[-28, -7], [-28, 7], [-11, -7], [-11, 7]])) {
    out.push(S(k.cylinder(x, y, 3.4, z0 + 12, 3.4, P, 24, 0.4), { tone: "mid" }));
    const hex = Array.from({ length: 6 }, (_, i) => [x + 1.5 * Math.cos((i * Math.PI) / 3 + 0.3), y + 1.5 * Math.sin((i * Math.PI) / 3 + 0.3)]);
    out.push(`<path class="cb-hex" d="${k.onTop(hex, z0 + 15.4, P, true)}"/>`);
  }
  return out.join("");
}

// strain gauge glued on the beam top near the clamp (deflection there < 0.03 mm)
function gaugeOnBeam() {
  const out = [];
  const z = BZ + MODEL.H;
  const g = { x: MODEL.GX - 6, y: -3.2, w: 12, d: 6.4, r: 0.4 };
  out.push(S(k.slabOf(g, z, 0.3, P, 2), { tone: "hi", lit: true, crease: "none" }));
  let grid = "";
  for (let i = 0; i < 6; i++) grid += k.lineOnTop([g.x + 2, g.y + 1 + i * 0.88], [g.x + g.w - 1.2, g.y + 1 + i * 0.88], z + 0.3, P);
  out.push(L(grid, { tone: "lo" }));
  // solder tabs and the two leads to the back edge
  for (const ty of [-1.6, 1.6]) {
    const t = { x: g.x - 3.4, y: ty - 1.1, w: 2.6, d: 2.2, r: 0.3 };
    out.push(S(k.slabOf(t, z, 0.35, P, 2), { tone: "mid", crease: "none" }));
  }
  out.push(k.wireSvg(at([g.x - 2.2, -1.6, z + 0.4]), at([5, BEAM.y0, z]), { tone: "mid", size: 0.6 }));
  out.push(k.wireSvg(at([g.x - 2.2, 1.6, z + 0.4]), at([4, BEAM.y0, z]), { via: [at([3.6, 0, z + 0.4])], tone: "mid", size: 0.6 }));
  // detail ring "A"
  const ringPts = Array.from({ length: 49 }, (_, i) => [MODEL.GX + 12 * Math.cos((i * Math.PI) / 24), 12 * Math.sin((i * Math.PI) / 24)]);
  out.push(`<path class="cb-ring" d="${k.onTop(ringPts, z + 0.4, P)}"/>`);
  const tag = at([MODEL.GX - 2, -16, z]);
  out.push(`<text class="cb-tag" x="${tag[0].toFixed(1)}" y="${tag[1].toFixed(1)}" font-size="9">A</text>`);
  return out.join("");
}

// --- Hanger, built at rest and translated by the load-point deflection ----------
const HX = LX;
function hangerBack() {
  const out = [];
  // pointer arm to the ruler
  out.push(S(box(HX + 3, RULER.x0 + 6, RULER.y + 0.2, RULER.y + 2, BZ - 0.6, BZ + 0.4, 0.2, 0.1), { tone: "hi", lit: true }));
  // plate, rod, slotted weights
  const rodTop = BZ - 5;
  const rod = along([HX, 0, PLATE_Z + 3], [0, 0, 1]);
  out.push(S(G.disc(0, rodTop - PLATE_Z - 3, 1.6, rod, P), { tone: "mid" }));
  const F = along([HX, 0, PLATE_Z], [0, 0, 1]);
  out.push(`<path class="iso-halo" d="${k.haloOf({ x: HX - 24, y: -24, w: 48, d: 48, r: 24 }, -PLATE_Z - 2, 1, P)}" style="opacity:.25"/>`);
  out.push(S(G.solidOf([[0, 5], [1.4, 16, 1], [2.6, 24, 1], [3, 26]], F, P), { tone: "mid", inner: L(G.circleOf(F, 3, 23.5, P), { tone: "faint" }) }));
  const hub = along([HX, 0, PLATE_Z + 3], [0, 0, 1]);
  out.push(S(G.disc(0, 2.4, 4, hub, P), { tone: "mid" }));
  for (let i = 0; i < MODEL.nmax; i++) {
    const z = PLATE_Z + 5.4 + i * WEIGHT.h;
    const W = along([HX, 0, z], [0, 0, 1]);
    const a = (i % 2 ? 0.9 : 0.55) + 0.25;
    const slot = k.pathOf([at([HX + 2.2 * Math.cos(a), 2.2 * Math.sin(a), z + WEIGHT.h - 0.4]), at([HX + WEIGHT.r * Math.cos(a), WEIGHT.r * Math.sin(a), z + WEIGHT.h - 0.4])]);
    out.push(`<g data-weight="${i}" style="display:none">${S(G.disc(0, WEIGHT.h - 0.4, WEIGHT.r, W, P), { tone: "hi", crease: "lo", inner: L(G.circleOf(W, WEIGHT.h - 0.4, 2.2, P) + slot, { tone: "lo" }) })}</g>`);
  }
  // back strap of the stirrup
  out.push(S(box(HX - 3, HX + 3, -12.5, -11, BZ - 6, BZ + MODEL.H + 2.5), { tone: "mid" }));
  return out.join("");
}
function hangerFront() {
  const out = [];
  const zt = BZ + MODEL.H;
  out.push(S(box(HX - 3, HX + 3, -12.5, 12.5, BZ - 7, BZ - 4.5), { tone: "mid" }));
  const nut = along([HX, 0, BZ - 9.5], [0, 0, 1]);
  out.push(S(G.disc(0, 2.5, 3, nut, P), { tone: "mid" }));
  out.push(S(box(HX - 3, HX + 3, 11, 12.5, BZ - 6, zt + 2.5), { tone: "mid" }));
  // knife-edge bar across the beam top
  out.push(S(box(HX - 3, HX + 3, -12.5, 12.5, zt + 0.6, zt + 3), { tone: "mid" }));
  out.push(L(k.lineOnTop([HX, -12.5], [HX, 12.5], zt + 3, P), { tone: "lo" }));
  out.push(D([at([HX, 12.5, zt + 1.8]), at([HX, -12.5, zt + 1.8])], { size: 0.45 }));
  return out.join("");
}

// --- Magnified gauge (flat inset on the right) ---------------------------------
const INSET = { cx: 805, cy: 200, r: 160 };
const GRID = { n: 12, len: 150, pitch: 8.6 };
function gridPath(sx, sy) {
  // serpentine centred at the inset centre, scaled sx along the beam, sy across
  const cx = INSET.cx + 30, cy = INSET.cy;
  const { n, len, pitch } = GRID;
  const h = ((n - 1) * pitch) / 2;
  const x0 = cx - (len / 2) * sx, x1 = cx + (len / 2) * sx;
  let d = `M${(x0 - 26).toFixed(2)} ${(cy - h * sy).toFixed(2)}`;
  for (let i = 0; i < n; i++) {
    const y = cy + (-h + i * pitch) * sy;
    const right = i % 2 === 0;
    d += `L${(right ? x1 : x0).toFixed(2)} ${y.toFixed(2)}`;
    if (i < n - 1) d += `L${(right ? x1 : x0).toFixed(2)} ${(y + pitch * sy).toFixed(2)}`;
  }
  d += `L${(x0 - 26).toFixed(2)} ${(cy + h * sy).toFixed(2)}`;
  return d;
}
function inset() {
  const { cx, cy, r } = INSET;
  const out = [];
  out.push(`<defs><clipPath id="cb-lens"><circle cx="${cx}" cy="${cy}" r="${r - 6}"/></clipPath></defs>`);
  out.push(`<circle class="cb-lens-rim" cx="${cx}" cy="${cy}" r="${r}"/>`);
  out.push(`<circle class="cb-lens-ring" cx="${cx}" cy="${cy}" r="${r - 6}"/>`);
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2, l = i % 6 === 0 ? 4 : 2;
    out.push(`<path class="cb-lens-tick" d="M${(cx + (r - 1) * Math.cos(a)).toFixed(1)} ${(cy + (r - 1) * Math.sin(a)).toFixed(1)}L${(cx + (r - 1 - l) * Math.cos(a)).toFixed(1)} ${(cy + (r - 1 - l) * Math.sin(a)).toFixed(1)}"/>`);
  }
  out.push(`<g clip-path="url(#cb-lens)">`);
  out.push(`<rect class="cb-metal" x="${cx - r}" y="${cy - r}" width="${2 * r}" height="${2 * r}"/>`);
  // brushed finish of the beam surface and its two long edges
  for (let y = cy - r + 8; y < cy + r; y += 11) out.push(`<path class="cb-brush" d="M${cx - r} ${y}L${cx + r} ${y + 1.5}"/>`);
  // backing film, pads, grid (moving), ghost of the unloaded grid
  out.push(`<g data-part="film"></g>`);
  out.push(`<path class="cb-ghost" d="${gridPath(1, 1)}"/>`);
  out.push(`<path class="cb-grid" data-part="grid" d="${gridPath(1, 1)}"/>`);
  out.push(`<g data-part="pads"></g>`);
  out.push(`</g>`);
  // labels outside the lens
  out.push(`<text class="cb-in-title" x="${cx}" y="${cy - r - 14}" text-anchor="middle">Dettaglio A · estensimetro visto dall'alto</text>`);
  out.push(`<text class="cb-in-note" x="${cx}" y="${cy - r - 2}" text-anchor="middle">deformazione esagerata ×${MODEL.X} · contorno tenue = scarico</text>`);
  out.push(`<text class="cb-in-val" data-part="v1" x="${cx}" y="${cy + r + 22}" text-anchor="middle">ε = 0 µε · L = L₀(1 + ε)</text>`);
  out.push(`<text class="cb-in-val" data-part="v2" x="${cx}" y="${cy + r + 40}" text-anchor="middle">R = 120.000 Ω · ΔR = G_F ε R = 0.000 Ω</text>`);
  return out.join("");
}

const svg = k.figureSvg({
  width: WIDTH,
  height: HEIGHT,
  className: "cb-svg",
  label:
    "Un dinamometro a mensola: una trave di alluminio sottile è incastrata in un morsetto su una colonna. All'estremo libero una staffa sostiene un piatto con pesi da 100 g. Il carico flette la trave e allunga la faccia superiore, dove è incollato un estensimetro collegato a un amplificatore con display. A destra un ingrandimento dell'estensimetro mostra la griglia che si allunga, in modo esagerato, al crescere del carico.",
  body: [
    base(),
    amplifier(),
    lead(),
    column(),
    ruler(),
    `<g data-part="hback">${hangerBack()}</g>`,
    `<g data-part="beam"></g>`,
    gaugeOnBeam(),
    jaw(),
    `<g data-part="hfront">${hangerFront()}</g>`,
    inset(),
  ],
});

const CSS = `
.cb-svg{--cb-glass:#9fb4c4}
.cb-lcd{fill:#0d1a12;stroke:none}
body[data-theme="light"] .cb-lcd{fill:#c9d8c0}
.cb-seg{fill:#7dffb0;font-family:var(--anatomy-mono);font-weight:600}
.cb-seg-unit{fill:#7dffb0;font-family:var(--anatomy-mono)}
body[data-theme="light"] .cb-seg,body[data-theme="light"] .cb-seg-unit{fill:#1d2a1d}
.cb-num{fill:var(--anatomy-mid);font-family:var(--anatomy-mono)}
.cb-cable{fill:none;stroke:var(--anatomy-mid);stroke-width:1.6;stroke-linecap:round}
.cb-hex{fill:var(--anatomy-faint);stroke:var(--anatomy-lo);stroke-width:.4}
.cb-ring{fill:none;stroke:var(--anatomy-lit);stroke-width:.7;opacity:.7}
.cb-tag{fill:var(--anatomy-lit);font-family:var(--anatomy-mono);font-weight:600}
.cb-lens-rim{fill:var(--anatomy-face);stroke:var(--anatomy-mid);stroke-width:1.2}
.cb-lens-ring{fill:none;stroke:var(--anatomy-lo);stroke-width:.8}
.cb-lens-tick{stroke:var(--anatomy-lo);stroke-width:.7}
.cb-metal{fill:var(--anatomy-top)}
.cb-brush{stroke:var(--anatomy-faint);stroke-width:.8}
.cb-film{fill:#d9a441;opacity:.16;stroke:#c08a2a;stroke-width:.8}
.cb-film-mark{stroke:#c08a2a;stroke-width:1}
.cb-pad{fill:#c9782e;stroke:#8a4c17;stroke-width:.8}
.cb-solder{fill:var(--anatomy-hi)}
.cb-lead{fill:none;stroke:var(--anatomy-hi);stroke-width:2;stroke-linecap:round}
.cb-grid{fill:none;stroke:#e08a3a;stroke-linejoin:round;stroke-width:3.6}
.cb-ghost{fill:none;stroke:var(--anatomy-mid);stroke-width:.8;opacity:.8}
body[data-theme="light"] .cb-grid{stroke:#b8621c}
.cb-in-title{fill:var(--anatomy-strong);font:600 14px ui-sans-serif,system-ui,sans-serif}
.cb-in-note{fill:var(--anatomy-muted);font:11px ui-sans-serif,system-ui,sans-serif}
.cb-in-val{fill:var(--anatomy-text);font:13px var(--anatomy-mono)}
.cb-in-axis{fill:var(--anatomy-muted);font:italic 12px ui-serif,Georgia,serif}
.cb-stage{outline:none;position:relative}
.cb-stage:focus-visible{outline:1px solid var(--anatomy-mid);outline-offset:4px}
.cb-ctl{position:absolute;left:2%;top:2%;display:flex;gap:6px;align-items:center;font:12px var(--anatomy-mono);color:var(--anatomy-text)}
.cb-ctl button{font:600 13px var(--anatomy-mono);color:var(--anatomy-strong);background:var(--anatomy-face);border:1px solid var(--anatomy-lo);border-radius:4px;padding:3px 10px;cursor:pointer}
.cb-ctl button:hover{border-color:var(--anatomy-mid)}
.cb-ctl button:focus-visible{outline:1px solid var(--anatomy-mid)}
body.cb-embed[data-theme="light"]{--anatomy-card:#fff;--anatomy-page:#fff}
body.cb-embed{background:var(--anatomy-card)}
body.cb-embed .iso-page{width:100%;margin:0}
body.cb-embed .iso-figure{margin:0}
body.cb-embed .iso-plate{box-shadow:none;padding:34px 8px 30px}
body.cb-embed .iso-plate-corners{inset:8px 10px}
body.cb-embed .iso-plate .iso-svg{max-height:calc(100vh - 64px);width:auto;max-width:100%;display:block;margin:0 auto}
`;

const live = `
const P = ${JSON.stringify(P)};
const M = ${JSON.stringify(MODEL)};
const GEO = ${JSON.stringify({ LX, EI, BZ, BEAM, INSET, GRID })};
const defl = ${defl.toString()};
const strainOf = ${strainOf.toString()};
${plateSvg.toString()}
${beamPoly.toString()}
${gridPath.toString()}
const INSET = GEO.INSET, GRID = GEO.GRID;
const stage = document.querySelector(".cb-stage");
const svg = stage.querySelector("svg");
const q = (n) => svg.querySelector('[data-part="' + n + '"]');
const beamEl = q("beam"), hback = q("hback"), hfront = q("hfront"), grid = q("grid"), film = q("film"), pads = q("pads");
const volts = q("volts"), v1 = q("v1"), v2 = q("v2");
const weights = [...hback.querySelectorAll("[data-weight]")];
const readout = document.querySelector("[data-readout]");
const count = document.querySelector("[data-count]");
const still = matchMedia("(prefers-reduced-motion: reduce)");
const at = (p) => iso(p, P);
const o = at([0, 0, 0]);
function lensParts(sx, sy) {
  const cx = INSET.cx + 30, cy = INSET.cy;
  const x0 = cx - (GRID.len / 2) * sx, x1 = cx + (GRID.len / 2) * sx;
  const h = ((GRID.n - 1) * GRID.pitch) / 2;
  const fh = 2 * h * sy + 40, fx = x0 - 64, fw = x1 + 14 - fx, top = cy - fh / 2, bot = cy + fh / 2;
  let f = '<rect class="cb-film" x="' + fx.toFixed(2) + '" y="' + top.toFixed(2) + '" width="' + fw.toFixed(2) + '" height="' + fh.toFixed(2) + '" rx="3"/>';
  // alignment marks at mid-length of the grid
  f += '<path class="cb-film-mark" d="M' + (cx - 5) + ' ' + top.toFixed(2) + 'L' + cx + ' ' + (top + 7).toFixed(2) + 'L' + (cx + 5) + ' ' + top.toFixed(2) + 'M' + (cx - 5) + ' ' + bot.toFixed(2) + 'L' + cx + ' ' + (bot - 7).toFixed(2) + 'L' + (cx + 5) + ' ' + bot.toFixed(2) + '"/>';
  film.innerHTML = f;
  let p = "";
  for (const s of [-1, 1]) {
    const py = cy + s * h * sy, px = x0 - 40;
    p += '<path class="cb-lead" d="M' + px.toFixed(2) + ' ' + py.toFixed(2) + 'C' + (px - 40).toFixed(2) + ' ' + py.toFixed(2) + ' ' + (px - 50).toFixed(2) + ' ' + (py + s * 24).toFixed(2) + ' ' + (px - 120).toFixed(2) + ' ' + (py + s * 34).toFixed(2) + '"/>';
    p += '<rect class="cb-pad" x="' + (px - 16).toFixed(2) + '" y="' + (py - 12).toFixed(2) + '" width="30" height="24" rx="2"/>';
    p += '<circle class="cb-solder" cx="' + px.toFixed(2) + '" cy="' + py.toFixed(2) + '" r="5"/>';
  }
  pads.innerHTML = p;
}
let n = 0, F = 0, Fv = 0, last = 0, frame = 0, visible = false, touring = !still.matches, idle = 0, clock = 0, step = 0;
const tour = [3, 6, 10, 10, 4, 0, 0];
function draw() {
  const eps = strainOf(F, M);
  beamEl.innerHTML = plateSvg(beamPoly(F, M, GEO.BZ, GEO.BEAM.x0, GEO.BEAM.x1, GEO.LX, GEO.EI), GEO.BEAM.y0, GEO.BEAM.y1, P, { tone: "hi" });
  const d = defl(F, GEO.LX, GEO.EI, GEO.LX);
  const s = at([0, 0, -d]);
  const tr = "translate(" + (s[0] - o[0]).toFixed(2) + " " + (s[1] - o[1]).toFixed(2) + ")";
  hback.setAttribute("transform", tr);
  hfront.setAttribute("transform", tr);
  const sx = 1 + eps * M.X, sy = 1 - M.nu * eps * M.X;
  grid.setAttribute("d", gridPath(sx, sy));
  grid.style.strokeWidth = (3.6 * sy).toFixed(3);
  lensParts(sx, sy);
  const V = (1.5 * M.G * M.Vi * M.l * M.GF / (M.E * M.B * M.H * M.H)) * F + M.V0;
  const dR = M.GF * eps * M.R;
  volts.textContent = V.toFixed(3);
  v1.textContent = "ε = " + (eps * 1e6).toFixed(0) + " µε · L = L₀(1 + ε)";
  v2.textContent = "R = " + (M.R + dR).toFixed(3) + " Ω · ΔR = G_F ε R = " + dR.toFixed(3) + " Ω";
  weights.forEach((w, i) => (w.style.display = i < n ? "" : "none"));
  const m = n * M.m;
  const text = "m " + m.toFixed(1) + " kg · F " + F.toFixed(2) + " N · freccia " + d.toFixed(1) + " mm · V " + V.toFixed(3) + " V";
  if (readout.textContent !== text) readout.textContent = text;
  count.textContent = n + " × 100 g";
  stage.setAttribute("aria-valuenow", String(n));
  stage.setAttribute("aria-valuetext", text);
}
function tick(now) {
  const dt = last ? Math.min((now - last) / 1000, 1 / 30) : 1 / 60;
  last = now;
  if (touring) {
    clock += dt;
    if (clock > 2.8) { clock = 0; step = (step + 1) % tour.length; n = tour[step]; }
  }
  // beam + hanger as a damped oscillator: ~2.5 Hz, damping ratio 0.12
  const target = n * M.m * M.g, w = 16, z = 0.12;
  for (let i = 0; i < 4; i++) { const h = dt / 4; Fv += (w * w * (target - F) - 2 * z * w * Fv) * h; F += Fv * h; }
  draw();
  const settled = !touring && Math.abs(target - F) < 0.002 && Math.abs(Fv) < 0.01;
  frame = visible && !still.matches && !settled ? requestAnimationFrame(tick) : 0;
}
const run = () => {
  if (still.matches) { F = n * M.m * M.g; Fv = 0; draw(); return; }
  if (!frame && visible) { last = 0; frame = requestAnimationFrame(tick); }
};
const hold = () => { touring = false; clearTimeout(idle); idle = setTimeout(() => { touring = !still.matches; clock = 0; run(); }, 8000); };
const set = (v) => { hold(); n = Math.max(0, Math.min(M.nmax, v)); run(); };
new IntersectionObserver((e) => { visible = e[e.length - 1].isIntersecting; if (visible) run(); }, { rootMargin: "120px 0px" }).observe(stage);
document.querySelector("[data-add]").addEventListener("click", () => set(n + 1));
document.querySelector("[data-del]").addEventListener("click", () => set(n - 1));
stage.addEventListener("keydown", (event) => {
  if (event.key === "ArrowRight" || event.key === "ArrowUp" || event.key === "+") set(n + 1);
  else if (event.key === "ArrowLeft" || event.key === "ArrowDown" || event.key === "-") set(n - 1);
  else return;
  event.preventDefault();
});
draw();
`;

const controls = `<div class="cb-ctl"><button type="button" data-del aria-label="Togli un peso">− 100 g</button><button type="button" data-add aria-label="Aggiungi un peso">+ 100 g</button><span data-count>0 × 100 g</span></div>`;
const body = k.plateHtml({
  fig: "Fig 1",
  title: "Dinamometro a mensola",
  hint: "Pulsanti o ←/→: pesi sul piatto",
  readout: "m 0.0 kg · F 0.00 N · freccia 0.0 mm · V 0.050 V",
  keys: [],
  caption: "",
  body: `<div class="iso-stage cb-stage" tabindex="0" role="slider" aria-label="Dinamometro a mensola: frecce per aggiungere o togliere pesi" aria-valuemin="0" aria-valuemax="${MODEL.nmax}" aria-valuenow="0">${svg}${controls}</div>`,
});

const html = k
  .pageHtml({ title: "Dinamometro a mensola", theme, body, script: kitScript() + live })
  .replace("</style>", `${CSS}</style>`)
  .replace(`<body class="iso"`, `<body class="iso cb-embed"`);
writeFileSync(OUT, html);
console.log("wrote", OUT);
