import { CustomFieldData, PresetId } from './types';

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function hash2D(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    sum += amp * valueNoise(x * freq, y * freq, seed + i * 31);
    freq *= 2.02;
    amp *= 0.5;
  }
  return sum;
}

/** Crisp multi-peak topographic elevation contour etching */
export function topographicDensity(nx: number, ny: number, seed = 4219): number {
  const n1 = fbm(nx * 1.65 + 0.4, ny * 1.65 - 0.25, seed);
  const n2 = fbm(nx * 2.85 - 1.1, ny * 2.85 + 0.7, seed + 41);
  // Two sculpted mountain peaks + gentle basin for iconic map composition
  const peakA = Math.exp(-Math.pow(Math.hypot(nx + 0.22, ny + 0.16) / 0.56, 2)) * 0.58;
  const peakB = Math.exp(-Math.pow(Math.hypot(nx - 0.34, ny - 0.24) / 0.44, 2)) * 0.42;
  const elevation = n1 * 0.44 + n2 * 0.16 + peakA + peakB;

  // Razor-sharp continuous contour lines with generous white breathing room between tiers
  const phase = elevation * 13.5;
  const frac = phase - Math.floor(phase);
  const distToLine = Math.min(frac, 1 - frac);
  const primaryLine = 1 - smoothstep(0.095, 0.195, distToLine);
  // Every 3rd contour is a bolder index contour with subtle shadow hatching
  const isIndex = Math.floor(phase) % 3 === 0 ? 1 : 0.8;
  const summitStipple = smoothstep(0.68, 1.02, elevation) * (0.34 + 0.24 * fbm(nx * 11, ny * 11, seed + 9));

  const vignette = 1 - smoothstep(0.76, 1.01, Math.hypot(nx * 0.98, ny * 0.96));
  const val = Math.max(primaryLine * isIndex, summitStipple) * vignette;
  return val < 0.08 ? 0 : clamp01(val);
}

/** Inclined logarithmic spiral galaxy & astrolabe armillary rings */
export function orbitalLatticeDensity(nx: number, ny: number, seed = 4219): number {
  const tilt = 0.48; // ~27 deg inclination matching classic engraved galaxy
  const tc = Math.cos(tilt);
  const ts = Math.sin(tilt);
  const rx = nx * tc + ny * ts;
  const ry = (ny * tc - nx * ts) / 0.54; // elliptical foreshortening
  const r = Math.hypot(rx, ry);
  const angle = Math.atan2(ry, rx) + (seed % 11) * 0.37;

  // Crisp 3-arm logarithmic spiral ribbons with subtle feather breakup
  const logR = Math.log(r + 0.12);
  const armWave = Math.cos(angle * 2.0 - logR * 5.2);
  const armCrisp = Math.pow(Math.max(0, 0.5 + 0.5 * armWave), 4.6);
  const subArmWave = Math.cos(angle * 4.0 - logR * 7.8 + 1.1);
  const subArms = Math.pow(Math.max(0, 0.5 + 0.5 * subArmWave), 6.2) * 0.65;

  // Fine engraved concentric astrolabe orbits
  const ringDist = Math.abs(Math.sin(r * 16.5));
  const thinRing = (1 - smoothstep(0.0, 0.11, ringDist)) * smoothstep(0.18, 0.35, r) * 0.42;

  // Bright sculptural core + delicate outer dust halo
  const core = Math.exp(-Math.pow(r / 0.24, 2)) * 0.96;
  const dust = fbm(rx * 5.8, ry * 5.8, seed + 23);
  const diskFade = 1 - smoothstep(0.72, 1.05, r);
  const val = Math.max(core, (armCrisp * 0.92 + subArms) * (0.62 + 0.48 * dust) + thinRing) * diskFade;

  // Scattered outer pinpoint stars for depth
  const starHash = hash2D(Math.floor((nx + 1) * 42), Math.floor((ny + 1) * 42), seed + 131);
  const star = starHash > 0.986 && r > 0.46 && r < 1.02 ? 0.85 : 0;
  const out = Math.max(val, star);
  return out < 0.08 ? 0 : clamp01(out);
}

/** High-contrast 3-source Chladni standing-wave interference etching */
export function waveInterferenceDensity(nx: number, ny: number, seed = 4219): number {
  const phase = (seed % 100) * 0.06;
  const d1 = Math.hypot(nx + 0.38, ny + 0.28);
  const d2 = Math.hypot(nx - 0.42, ny + 0.16);
  const d3 = Math.hypot(nx - 0.02, ny - 0.42);
  const w =
    (Math.sin(d1 * 21.0 + phase) + Math.sin(d2 * 21.0 - phase * 0.6) + Math.sin(d3 * 19.5 + 0.7)) /
    3.0;

  // Sharp nodal contours + subtle secondary crest filaments (Chladni plate aesthetic)
  const crest = Math.pow(Math.max(0, 1 - Math.abs(w) * 2.4), 1.9);
  const nodePeak = Math.pow(Math.max(0, Math.abs(w) - 0.48) / 0.52, 2.2) * 0.75;
  const sourcePin = Math.max(
    1 - smoothstep(0.03, 0.08, d1),
    1 - smoothstep(0.03, 0.08, d2),
    1 - smoothstep(0.03, 0.08, d3)
  );
  const mask = 1 - smoothstep(0.74, 1.0, Math.hypot(nx * 0.96, ny * 0.94));
  const val = Math.max(crest * 0.92, nodePeak, sourcePin) * mask;
  return val < 0.09 ? 0 : clamp01(val);
}

/** Delicate calligraphic silk ribbons & drifting stipple constellations */
export function constellationFlowDensity(nx: number, ny: number, seed = 4219): number {
  const off = (seed % 13) * 0.27;
  let val = 0;

  // 7 razor-sharp flowing silk stream lines curving gracefully across the frame
  for (let i = 0; i < 7; i++) {
    const t = i / 6 - 0.5;
    const baseY = t * 1.18;
    const wave =
      Math.sin(nx * 2.4 + off + i * 0.42) * (0.24 - Math.abs(t) * 0.14) +
      Math.cos(nx * 4.1 - i * 0.65) * 0.065;
    const dist = Math.abs(ny - (baseY + wave));
    const strand = 1 - smoothstep(0.012, 0.048, dist);
    const weight = 0.62 + 0.38 * (1 - Math.abs(t) * 1.3);
    val = Math.max(val, strand * weight);
  }

  // Secondary delicate harmonic echo wave crossing obliquely
  const echoDist = Math.abs(ny - Math.sin(nx * 1.85 - off) * 0.48);
  const echoBand = (1 - smoothstep(0.015, 0.095, echoDist)) * 0.48;
  val = Math.max(val, echoBand);

  // Subtle constellation bead accents riding along curves
  const nodeWave = Math.pow(0.5 + 0.5 * Math.sin(nx * 14.0 + ny * 9.0 + off), 10.0);
  const beads = val > 0.25 ? nodeWave * 0.45 : 0;

  const sideMask = 1 - smoothstep(0.84, 1.02, Math.abs(nx));
  const vertMask = 1 - smoothstep(0.82, 1.02, Math.abs(ny));
  const out = (val + beads) * sideMask * vertMask;
  return out < 0.09 ? 0 : clamp01(out);
}

/** Crisp Voronoi botanical/mineral cell walls with delicate nucleus stars */
export function voronoiStippleDensity(nx: number, ny: number, seed = 4219): number {
  const scale = 3.2;
  const sx = (nx + 1) * scale;
  const sy = (ny + 1) * scale;
  const ix = Math.floor(sx);
  const iy = Math.floor(sy);
  let f1 = 99;
  let f2 = 99;

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = ix + dx;
      const cy = iy + dy;
      const px = cx + hash2D(cx, cy, seed) * 0.78 + 0.11;
      const py = cy + hash2D(cx, cy, seed + 73) * 0.78 + 0.11;
      const dist = Math.hypot(sx - px, sy - py);
      if (dist < f1) {
        f2 = f1;
        f1 = dist;
      } else if (dist < f2) {
        f2 = dist;
      }
    }
  }

  const diff = f2 - f1;
  // Crisp continuous cell membranes with delicate inner parallel echo vein
  const membrane = 1 - smoothstep(0.0, 0.155, diff);
  const echoVein = (1 - smoothstep(0.0, 0.068, Math.abs(diff - 0.3))) * 0.56;
  const seedDot = (1 - smoothstep(0.05, 0.15, f1)) * 0.9;
  const mask = 1 - smoothstep(0.76, 1.01, Math.hypot(nx * 0.96, ny * 0.95));
  const val = Math.max(membrane, echoVein, seedDot) * mask;
  return val < 0.09 ? 0 : clamp01(val);
}

/** Sample a custom uploaded luminance buffer using clamped bilinear lookup */
export function sampleCustomField(nx: number, ny: number, field: CustomFieldData): number {
  const u = (nx * 0.5 + 0.5) * (field.width - 1);
  const v = (ny * 0.5 + 0.5) * (field.height - 1);
  if (u < -0.5 || u > field.width - 0.5 || v < -0.5 || v > field.height - 0.5) return 0;
  const cu = Math.max(0, Math.min(field.width - 1.0001, u));
  const cv = Math.max(0, Math.min(field.height - 1.0001, v));
  const x0 = Math.floor(cu);
  const y0 = Math.floor(cv);
  const x1 = Math.min(field.width - 1, x0 + 1);
  const y1 = Math.min(field.height - 1, y0 + 1);
  const fx = cu - x0;
  const fy = cv - y0;
  const w = field.width;
  const a = field.values[y0 * w + x0];
  const b = field.values[y0 * w + x1];
  const c = field.values[y1 * w + x0];
  const d = field.values[y1 * w + x1];
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

export function evaluateDensity(
  preset: PresetId,
  nx: number,
  ny: number,
  seed: number,
  customField?: CustomFieldData | null
): number {
  if (customField) {
    return sampleCustomField(nx, ny, customField);
  }
  switch (preset) {
    case 'topographic-ripple':
      return topographicDensity(nx, ny, seed);
    case 'orbital-lattice':
      return orbitalLatticeDensity(nx, ny, seed);
    case 'wave-interference':
      return waveInterferenceDensity(nx, ny, seed);
    case 'constellation-flow':
      return constellationFlowDensity(nx, ny, seed);
    case 'voronoi-stipple':
      return voronoiStippleDensity(nx, ny, seed);
  }
}
