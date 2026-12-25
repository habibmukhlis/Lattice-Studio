import { BrailleSceneId } from '../engine/brailleDotEngine';
import { getMirrorLayout } from '../engine/particles';
import { ArtConfig, CustomFieldData, DotShape, MirrorSide, PresetId, QualityCap, QUALITY_CAP_LIMITS } from '../engine/types';

export interface EncodedCustomGrid {
  size: number;
  label: string;
  rows: string[];
  classStem: string;
}

/** Converts an arbitrary label into a valid PascalCase identifier stem */
export function toExportPascal(id: string): string {
  const clean = id
    .replace(/\.[^.]+$/, '')
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
  if (!clean) return 'CustomArtwork';
  return /^[0-9]/.test(clean) ? `Art${clean}` : clean;
}

/**
 * Encodes a CustomFieldData buffer into a compact 48×48 4-bit hex density map (0..f)
 * so every interactive code export (Compose, XML, HTML, React, Dart) preserves tonal
 * shading from drawn sketches and uploaded images/SVGs with zero external dependencies.
 */
export function encodeCustomFieldGrid(field: CustomFieldData, size = 48): EncodedCustomGrid {
  const rows: string[] = [];
  const scaleX = field.width / size;
  const scaleY = field.height / size;

  for (let gy = 0; gy < size; gy++) {
    const y0 = Math.floor(gy * scaleY);
    const y1 = Math.max(y0 + 1, Math.min(field.height, Math.ceil((gy + 1) * scaleY)));
    let row = '';
    for (let gx = 0; gx < size; gx++) {
      const x0 = Math.floor(gx * scaleX);
      const x1 = Math.max(x0 + 1, Math.min(field.width, Math.ceil((gx + 1) * scaleX)));
      let sum = 0;
      let peak = 0;
      let count = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const v = field.values[y * field.width + x] ?? 0;
          sum += v;
          if (v > peak) peak = v;
          count++;
        }
      }
      // Blend average + peak so fine sketch lines and SVG strokes remain crisp
      const avg = count > 0 ? sum / count : 0;
      const val = Math.max(0, Math.min(1, avg * 0.55 + peak * 0.45));
      row += Math.round(val * 15).toString(16);
    }
    rows.push(row);
  }

  return {
    size,
    label: field.label || 'Custom Design',
    rows,
    classStem: toExportPascal(field.label || 'CustomDesign'),
  };
}

export function getExportMaxParticles(config: ArtConfig): number {
  return QUALITY_CAP_LIMITS[config.qualityCap] ?? 12000;
}

export function getMirrorSeamSpec(mirrorSide: MirrorSide) {
  const sample = getMirrorLayout(1000, 1000, mirrorSide);
  return {
    seamAxis: sample.seamAxis,
    seamRatio: sample.seamPos / 1000,
    mirrorScale: sample.mirrorScale,
  };
}

/** Shared Kotlin density function for a custom 48×48 hex grid */
export function kotlinCustomDensityFn(grid: EncodedCustomGrid): string {
  const literal = grid.rows.map((r) => `    "${r}"`).join(',\n');
  return `// Embedded 48×48 tonal density map for "${grid.label}" (0=empty .. f=dense)
private const val CUSTOM_FIELD_SIZE = ${grid.size}
private val CUSTOM_FIELD_ROWS = arrayOf(
${literal}
)

private fun evaluateDensity(nx: Float, ny: Float, seed: Int): Float {
    val u = ((nx + 1f) * 0.5f).coerceIn(0f, 0.9999f) * (CUSTOM_FIELD_SIZE - 1)
    val v = ((ny + 1f) * 0.5f).coerceIn(0f, 0.9999f) * (CUSTOM_FIELD_SIZE - 1)
    val x0 = u.toInt()
    val y0 = v.toInt()
    val x1 = min(CUSTOM_FIELD_SIZE - 1, x0 + 1)
    val y1 = min(CUSTOM_FIELD_SIZE - 1, y0 + 1)
    val fx = u - x0
    val fy = v - y0
    fun sample(x: Int, y: Int): Float {
        val ch = CUSTOM_FIELD_ROWS[y][x]
        val nibble = when (ch) {
            in '0'..'9' -> ch - '0'
            in 'a'..'f' -> ch - 'a' + 10
            in 'A'..'F' -> ch - 'A' + 10
            else -> 0
        }
        return nibble / 15f
    }
    val top = sample(x0, y0) + (sample(x1, y0) - sample(x0, y0)) * fx
    val bot = sample(x0, y1) + (sample(x1, y1) - sample(x0, y1)) * fx
    return (top + (bot - top) * fy).coerceIn(0f, 1f)
}`;
}

/** Shared JavaScript/TypeScript density function for a custom 48×48 hex grid */
export function jsCustomDensityFn(grid: EncodedCustomGrid, typed: boolean): string {
  const literal = grid.rows.map((r) => `  "${r}"`).join(',\n');
  const sig = typed
    ? 'function evaluateDensity(nx: number, ny: number, _seed: number): number'
    : 'function evaluateDensity(nx, ny, _seed)';
  return `// Embedded 48×48 tonal density map for "${grid.label}" (0=empty .. f=dense)
const CUSTOM_FIELD_SIZE = ${grid.size};
const CUSTOM_FIELD_ROWS = [
${literal}
];
${sig} {
  const u = Math.max(0, Math.min(0.9999, (nx + 1) * 0.5)) * (CUSTOM_FIELD_SIZE - 1);
  const v = Math.max(0, Math.min(0.9999, (ny + 1) * 0.5)) * (CUSTOM_FIELD_SIZE - 1);
  const x0 = Math.floor(u), y0 = Math.floor(v);
  const x1 = Math.min(CUSTOM_FIELD_SIZE - 1, x0 + 1);
  const y1 = Math.min(CUSTOM_FIELD_SIZE - 1, y0 + 1);
  const fx = u - x0, fy = v - y0;
  const s = (x${typed ? ': number' : ''}, y${typed ? ': number' : ''}) => parseInt(CUSTOM_FIELD_ROWS[y][x], 16) / 15;
  const top = s(x0, y0) + (s(x1, y0) - s(x0, y0)) * fx;
  const bot = s(x0, y1) + (s(x1, y1) - s(x0, y1)) * fx;
  return Math.max(0, Math.min(1, top + (bot - top) * fy));
}`;
}

/** Shared Dart density function for a custom 48×48 hex grid */
export function dartCustomDensityFn(grid: EncodedCustomGrid): string {
  const literal = grid.rows.map((r) => `  '${r}'`).join(',\n');
  return `// Embedded 48×48 tonal density map for "${grid.label}" (0=empty .. f=dense)
const int _kCustomFieldSize = ${grid.size};
const List<String> _kCustomFieldRows = [
${literal}
];

double _sampleCustomCell(int x, int y) =>
    int.parse(_kCustomFieldRows[y][x], radix: 16) / 15.0;

double _evaluateDensity(double nx, double ny, int seed) {
  final u = ((nx + 1.0) * 0.5).clamp(0.0, 0.9999) * (_kCustomFieldSize - 1);
  final v = ((ny + 1.0) * 0.5).clamp(0.0, 0.9999) * (_kCustomFieldSize - 1);
  final x0 = u.floor();
  final y0 = v.floor();
  final x1 = math.min(_kCustomFieldSize - 1, x0 + 1);
  final y1 = math.min(_kCustomFieldSize - 1, y0 + 1);
  final fx = u - x0;
  final fy = v - y0;
  final top = _sampleCustomCell(x0, y0) + (_sampleCustomCell(x1, y0) - _sampleCustomCell(x0, y0)) * fx;
  final bot = _sampleCustomCell(x0, y1) + (_sampleCustomCell(x1, y1) - _sampleCustomCell(x0, y1)) * fx;
  return (top + (bot - top) * fy).clamp(0.0, 1.0);
}`;
}

/** Preset-specific kinetic pose helper for Dart CustomPainter */
export function dartPoseFn(preset: PresetId, hasCustomField: boolean): string {
  if (hasCustomField) {
    return `Offset _poseOffset(double bx, double by, double t) {
  if (t == 0.0) return Offset.zero;
  final breath = math.sin(t * 1.15) * 0.022;
  return Offset(bx * breath, by * breath + math.sin(t * 0.95 + bx * 1.6) * 0.012);
}`;
  }
  switch (preset) {
    case 'orbital-lattice':
      return `Offset _poseOffset(double bx, double by, double t) {
  if (t == 0.0) return Offset.zero;
  const tilt = 0.48;
  final tc = math.cos(tilt);
  final ts = math.sin(tilt);
  final turn = t * 0.16;
  final turnCos = math.cos(turn);
  final turnSin = math.sin(turn);
  final squash = 0.54 + 0.04 * math.sin(t * 0.35);
  final fx = bx * tc + by * ts;
  final fy = (by * tc - bx * ts) / 0.54;
  final along = fx * turnCos - fy * turnSin;
  final across = (fx * turnSin + fy * turnCos) * squash;
  return Offset((along * tc - across * ts) - bx, (along * ts + across * tc) - by);
}`;
    case 'wave-interference':
      return `Offset _poseOffset(double bx, double by, double t) {
  if (t == 0.0) return Offset.zero;
  final d1 = math.sqrt((bx + 0.38) * (bx + 0.38) + (by + 0.28) * (by + 0.28));
  final d2 = math.sqrt((bx - 0.42) * (bx - 0.42) + (by + 0.16) * (by + 0.16));
  final d3 = math.sqrt((bx - 0.02) * (bx - 0.02) + (by - 0.42) * (by - 0.42));
  final h = (math.sin(d1 * 18.0 - t * 2.1) + math.sin(d2 * 18.0 - t * 1.85) + math.sin(d3 * 16.0 - t * 1.95)) / 3.0;
  final n = math.max(0.05, math.sqrt(bx * bx + by * by));
  return Offset((bx / n) * h * 0.018, (by / n) * h * 0.018);
}`;
    case 'constellation-flow':
      return `Offset _poseOffset(double bx, double by, double t) {
  if (t == 0.0) return Offset.zero;
  return Offset(math.cos(t * 0.9 + by * 2.5) * 0.012, math.sin(t * 1.35 + bx * 3.1 + by * 1.4) * 0.026);
}`;
    case 'voronoi-stipple':
      return `Offset _poseOffset(double bx, double by, double t) {
  if (t == 0.0) return Offset.zero;
  final dist = math.sqrt(bx * bx + by * by);
  final s = math.sin(t * 1.15 - dist * 2.4) * 0.018;
  return Offset(bx * s, by * s);
}`;
    case 'topographic-ripple':
    default:
      return `Offset _poseOffset(double bx, double by, double t) {
  if (t == 0.0) return Offset.zero;
  return Offset(math.sin(t * 0.75 + by * 2.2) * 0.008, -math.sin(t * 1.2 - (1.0 - math.sqrt(bx * bx + by * by)) * 3.2) * 0.018);
}`;
  }
}

/** Preset-specific kinetic pose helper for JS/TS exporters */
export function jsPoseFn(preset: PresetId, hasCustomField: boolean, typed: boolean): string {
  const sig = typed
    ? 'function poseOffset(bx: number, by: number, t: number): [number, number]'
    : 'function poseOffset(bx, by, t)';
  if (hasCustomField) {
    return `${sig} {
  if (t === 0) return [0, 0];
  const breath = Math.sin(t * 1.15) * 0.022;
  return [bx * breath, by * breath + Math.sin(t * 0.95 + bx * 1.6) * 0.012];
}`;
  }
  switch (preset) {
    case 'orbital-lattice':
      return `${sig} {
  if (t === 0) return [0, 0];
  const tilt = 0.48, tc = Math.cos(tilt), ts = Math.sin(tilt);
  const turn = t * 0.16, turnCos = Math.cos(turn), turnSin = Math.sin(turn);
  const squash = 0.54 + 0.04 * Math.sin(t * 0.35);
  const fx = bx * tc + by * ts;
  const fy = (by * tc - bx * ts) / 0.54;
  const along = fx * turnCos - fy * turnSin;
  const across = (fx * turnSin + fy * turnCos) * squash;
  return [(along * tc - across * ts) - bx, (along * ts + across * tc) - by];
}`;
    case 'wave-interference':
      return `${sig} {
  if (t === 0) return [0, 0];
  const d1 = Math.hypot(bx + 0.38, by + 0.28);
  const d2 = Math.hypot(bx - 0.42, by + 0.16);
  const d3 = Math.hypot(bx - 0.02, by - 0.42);
  const h = (Math.sin(d1 * 18 - t * 2.1) + Math.sin(d2 * 18 - t * 1.85) + Math.sin(d3 * 16 - t * 1.95)) / 3;
  const n = Math.max(0.05, Math.hypot(bx, by));
  return [(bx / n) * h * 0.018, (by / n) * h * 0.018];
}`;
    case 'constellation-flow':
      return `${sig} {
  if (t === 0) return [0, 0];
  return [Math.cos(t * 0.9 + by * 2.5) * 0.012, Math.sin(t * 1.35 + bx * 3.1 + by * 1.4) * 0.026];
}`;
    case 'voronoi-stipple':
      return `${sig} {
  if (t === 0) return [0, 0];
  const s = Math.sin(t * 1.15 - Math.hypot(bx, by) * 2.4) * 0.018;
  return [bx * s, by * s];
}`;
    case 'topographic-ripple':
    default:
      return `${sig} {
  if (t === 0) return [0, 0];
  return [Math.sin(t * 0.75 + by * 2.2) * 0.008, -Math.sin(t * 1.2 - (1 - Math.hypot(bx, by)) * 3.2) * 0.018];
}`;
  }
}

/** Preset-specific kinetic pose helper for Kotlin exporters */
export function kotlinPoseFn(preset: PresetId, hasCustomField: boolean): string {
  if (hasCustomField) {
    return `private fun poseOffset(bx: Float, by: Float, t: Float): Offset {
    if (t == 0f) return Offset.Zero
    val breath = sin(t * 1.15f) * 0.022f
    return Offset(bx * breath, by * breath + sin(t * 0.95f + bx * 1.6f) * 0.012f)
}`;
  }
  switch (preset) {
    case 'orbital-lattice':
      return `private fun poseOffset(bx: Float, by: Float, t: Float): Offset {
    if (t == 0f) return Offset.Zero
    val tilt = 0.48f
    val tc = cos(tilt)
    val ts = sin(tilt)
    val turn = t * 0.16f
    val turnCos = cos(turn)
    val turnSin = sin(turn)
    val squash = 0.54f + 0.04f * sin(t * 0.35f)
    val fx = bx * tc + by * ts
    val fy = (by * tc - bx * ts) / 0.54f
    val along = fx * turnCos - fy * turnSin
    val across = (fx * turnSin + fy * turnCos) * squash
    return Offset((along * tc - across * ts) - bx, (along * ts + across * tc) - by)
}`;
    case 'wave-interference':
      return `private fun poseOffset(bx: Float, by: Float, t: Float): Offset {
    if (t == 0f) return Offset.Zero
    val d1 = hypot(bx + 0.38f, by + 0.28f)
    val d2 = hypot(bx - 0.42f, by + 0.16f)
    val d3 = hypot(bx - 0.02f, by - 0.42f)
    val h = (sin(d1 * 18f - t * 2.1f) + sin(d2 * 18f - t * 1.85f) + sin(d3 * 16f - t * 1.95f)) / 3f
    val n = max(0.05f, hypot(bx, by))
    return Offset((bx / n) * h * 0.018f, (by / n) * h * 0.018f)
}`;
    case 'constellation-flow':
      return `private fun poseOffset(bx: Float, by: Float, t: Float): Offset {
    if (t == 0f) return Offset.Zero
    return Offset(cos(t * 0.9f + by * 2.5f) * 0.012f, sin(t * 1.35f + bx * 3.1f + by * 1.4f) * 0.026f)
}`;
    case 'voronoi-stipple':
      return `private fun poseOffset(bx: Float, by: Float, t: Float): Offset {
    if (t == 0f) return Offset.Zero
    val s = sin(t * 1.15f - hypot(bx, by) * 2.4f) * 0.018f
    return Offset(bx * s, by * s)
}`;
    case 'topographic-ripple':
    default:
      return `private fun poseOffset(bx: Float, by: Float, t: Float): Offset {
    if (t == 0f) return Offset.Zero
    return Offset(sin(t * 0.75f + by * 2.2f) * 0.008f, -sin(t * 1.2f - (1f - hypot(bx, by)) * 3.2f) * 0.018f)
}`;
  }
}

export function getSvgMaxParticles(qualityCap: QualityCap = 'balanced'): number {
  switch (qualityCap) {
    case 'low':
      return 2200;
    case 'high':
      return 5600;
    case 'balanced':
    default:
      return 3600;
  }
}

/** Shared SVG shape emitter supporting all 8 particle shapes for procedural, custom, and Braille SVGs */
export function renderSvgShapeNode(
  shape: DotShape,
  cx: number,
  cy: number,
  r: number,
  aStr: string,
  fill: string,
  angle = -Math.PI * 0.25
): string {
  switch (shape) {
    case 'square': {
      const s = r * 1.62;
      return `  <rect x="${(cx - s * 0.5).toFixed(1)}" y="${(cy - s * 0.5).toFixed(1)}" width="${s.toFixed(1)}" height="${s.toFixed(1)}" fill="${fill}" fill-opacity="${aStr}" />`;
    }
    case 'diamond': {
      const d = r * 1.18;
      return `  <polygon points="${cx.toFixed(1)},${(cy - d).toFixed(1)} ${(cx + d).toFixed(1)},${cy.toFixed(1)} ${cx.toFixed(1)},${(cy + d).toFixed(1)} ${(cx - d).toFixed(1)},${cy.toFixed(1)}" fill="${fill}" fill-opacity="${aStr}" />`;
    }
    case 'triangle': {
      const d = r * 1.24;
      return `  <polygon points="${cx.toFixed(1)},${(cy - d).toFixed(1)} ${(cx + d * 0.92).toFixed(1)},${(cy + d * 0.72).toFixed(1)} ${(cx - d * 0.92).toFixed(1)},${(cy + d * 0.72).toFixed(1)}" fill="${fill}" fill-opacity="${aStr}" />`;
    }
    case 'star': {
      const o = r * 1.28;
      const inn = r * 0.42;
      const pts = [
        [cx, cy - o],
        [cx + inn * 0.75, cy - inn * 0.75],
        [cx + o, cy],
        [cx + inn * 0.75, cy + inn * 0.75],
        [cx, cy + o],
        [cx - inn * 0.75, cy + inn * 0.75],
        [cx - o, cy],
        [cx - inn * 0.75, cy - inn * 0.75],
      ]
        .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
        .join(' ');
      return `  <polygon points="${pts}" fill="${fill}" fill-opacity="${aStr}" />`;
    }
    case 'ring':
      return `  <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${Math.max(0.85, r).toFixed(1)}" fill="none" stroke="${fill}" stroke-width="${Math.max(0.7, r * 0.36).toFixed(1)}" stroke-opacity="${aStr}" />`;
    case 'cross': {
      const arm = r * 1.18;
      return `  <path d="M${(cx - arm).toFixed(1)},${cy.toFixed(1)}H${(cx + arm).toFixed(1)}M${cx.toFixed(1)},${(cy - arm).toFixed(1)}V${(cy + arm).toFixed(1)}" stroke="${fill}" stroke-width="${Math.max(0.8, r * 0.38).toFixed(1)}" stroke-linecap="round" stroke-opacity="${aStr}" />`;
    }
    case 'line': {
      const len = r * 1.55;
      const dx = Math.cos(angle) * len;
      const dy = Math.sin(angle) * len;
      return `  <line x1="${(cx - dx).toFixed(1)}" y1="${(cy - dy).toFixed(1)}" x2="${(cx + dx).toFixed(1)}" y2="${(cy + dy).toFixed(1)}" stroke="${fill}" stroke-width="${Math.max(0.85, r * 0.44).toFixed(1)}" stroke-linecap="round" stroke-opacity="${aStr}" />`;
    }
    case 'circle':
    default:
      return `  <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${fill}" fill-opacity="${aStr}" />`;
  }
}

/** Shared JS/TS runtime helpers for centered contrast, exposure alpha, and live invert resolution */
export function jsColorContrastHelpers(typed: boolean): string {
  const num = typed ? ': number' : '';
  const bool = typed ? ': boolean' : '';
  const str = typed ? ': string' : '';
  const rgbT = typed ? ': [number, number, number]' : '';
  const rgbRet = typed ? ': [number, number, number]' : '';
  return `function computeContrastNorm(contrast${num})${typed ? ': number' : ''} {
  return Math.max(0.45, Math.min(1.85, contrast / 1.08));
}
function applyContrastTone(shade${num}, contrast${num})${typed ? ': number' : ''} {
  const c = computeContrastNorm(contrast);
  const s = Math.max(0, Math.min(1, shade));
  return Math.max(0, Math.min(1, (s - 0.5) * c + 0.5));
}
function computeExposureAlpha(baseAlpha${num}, contrast${num}, dotScale${num})${typed ? ': number' : ''} {
  const c = computeContrastNorm(contrast);
  const gain = Math.min(1.42, Math.max(0.48, 1.0 + (c - 1.0) * 0.78));
  const rel = Math.max(0.4, Math.min(1.6, dotScale / 0.78));
  const scaleMod = Math.max(0.88, Math.min(1.08, 1.0 - (rel - 1.0) * 0.14));
  return Math.min(1, Math.max(0.14, baseAlpha * gain * scaleMod));
}
function parseRgbHex(h${str})${rgbRet} {
  const clean = h.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function shiftRgb(a${rgbT}, b${rgbT}, k${num})${rgbRet} {
  return [
    Math.min(255, Math.max(0, a[0] + (b[0] - a[0]) * k)),
    Math.min(255, Math.max(0, a[1] + (b[1] - a[1]) * k)),
    Math.min(255, Math.max(0, a[2] + (b[2] - a[2]) * k)),
  ];
}
function resolveEffectiveColors(bg${str}, primary${str}, secondary${str}, invert${bool}, contrast${num}) {
  const bg0 = parseRgbHex(bg), p0 = parseRgbHex(primary), s0 = parseRgbHex(secondary);
  let bgRgb${rgbT} = bg0, pRgb${rgbT} = p0, sRgb${rgbT} = s0;
  if (invert) {
    const lum = (0.2126 * bg0[0] + 0.7152 * bg0[1] + 0.0722 * bg0[2]) / 255;
    if (lum >= 0.45) {
      bgRgb = [p0[0] * 0.4 + 8, p0[1] * 0.42 + 10, p0[2] * 0.4 + 8];
      pRgb = [bg0[0] * 0.96 + 8, bg0[1] * 0.96 + 8, bg0[2] * 0.96 + 8];
      sRgb = [s0[0] * 0.56 + bg0[0] * 0.44, s0[1] * 0.56 + bg0[1] * 0.44, s0[2] * 0.56 + bg0[2] * 0.44];
    } else {
      bgRgb = [p0[0] * 0.96 + 10, p0[1] * 0.96 + 10, p0[2] * 0.96 + 10];
      pRgb = [bg0[0] * 0.8 + 6, bg0[1] * 0.8 + 6, bg0[2] * 0.8 + 6];
      sRgb = [s0[0] * 0.5 + bg0[0] * 0.5, s0[1] * 0.5 + bg0[1] * 0.5, s0[2] * 0.5 + bg0[2] * 0.5];
    }
  }
  const delta = computeContrastNorm(contrast) - 1.0;
  if (Math.abs(delta) > 0.01) {
    const isLight = (0.2126 * bgRgb[0] + 0.7152 * bgRgb[1] + 0.0722 * bgRgb[2]) / 255 >= 0.45;
    if (delta > 0) {
      const amt = Math.min(0.76, delta * 0.92);
      const bgPole${rgbT} = isLight ? [255, 255, 255] : [4, 6, 5];
      const inkPole${rgbT} = isLight ? [6, 8, 7] : [255, 255, 252];
      bgRgb = shiftRgb(bgRgb, bgPole, amt * 0.48);
      pRgb = shiftRgb(pRgb, inkPole, amt);
      sRgb = shiftRgb(sRgb, inkPole, amt * 0.34);
    } else {
      const amt = Math.min(0.66, -delta * 1.18);
      const midGray${rgbT} = isLight ? [208, 210, 206] : [54, 58, 55];
      bgRgb = shiftRgb(bgRgb, midGray, amt * 0.24);
      pRgb = shiftRgb(pRgb, bgRgb, amt * 0.68);
      sRgb = shiftRgb(sRgb, bgRgb, amt * 0.52);
    }
  }
  const toRgb = (c${rgbT}) => 'rgb(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ')';
  return { bg: toRgb(bgRgb), p: pRgb, s: sRgb };
}`;
}

/** Shared Kotlin runtime helpers for centered contrast, exposure alpha, and live invert resolution */
export function kotlinColorContrastHelpers(compose: boolean): string {
  if (compose) {
    return `private fun computeContrastNorm(contrast: Float): Float = (contrast / 1.08f).coerceIn(0.45f, 1.85f)
private fun applyContrastTone(shade: Float, contrast: Float): Float =
    ((shade.coerceIn(0f, 1f) - 0.5f) * computeContrastNorm(contrast) + 0.5f).coerceIn(0f, 1f)
private fun computeExposureAlpha(baseAlpha: Float, contrast: Float, dotScale: Float): Float {
    val c = computeContrastNorm(contrast)
    val gain = (1f + (c - 1f) * 0.78f).coerceIn(0.48f, 1.42f)
    val rel = (dotScale / 0.78f).coerceIn(0.4f, 1.6f)
    val scaleMod = (1f - (rel - 1f) * 0.14f).coerceIn(0.88f, 1.08f)
    return (baseAlpha * gain * scaleMod).coerceIn(0.14f, 1f)
}
private fun shiftColor(a: Color, b: Color, k: Float): Color = lerp(a, b, k.coerceIn(0f, 1f))
private fun resolveEffectiveColors(bg: Color, primary: Color, secondary: Color, invert: Boolean, contrast: Float): Triple<Color, Color, Color> {
    var bgC = bg; var pC = primary; var sC = secondary
    if (invert) {
        val lum = 0.2126f * bg.red + 0.7152f * bg.green + 0.0722f * bg.blue
        if (lum >= 0.45f) {
            bgC = Color((primary.red * 0.4f + 8f / 255f).coerceIn(0f, 1f), (primary.green * 0.42f + 10f / 255f).coerceIn(0f, 1f), (primary.blue * 0.4f + 8f / 255f).coerceIn(0f, 1f))
            pC = Color((bg.red * 0.96f + 8f / 255f).coerceIn(0f, 1f), (bg.green * 0.96f + 8f / 255f).coerceIn(0f, 1f), (bg.blue * 0.96f + 8f / 255f).coerceIn(0f, 1f))
            sC = lerp(secondary, bg, 0.44f)
        } else {
            bgC = Color((primary.red * 0.96f + 10f / 255f).coerceIn(0f, 1f), (primary.green * 0.96f + 10f / 255f).coerceIn(0f, 1f), (primary.blue * 0.96f + 10f / 255f).coerceIn(0f, 1f))
            pC = Color((bg.red * 0.8f + 6f / 255f).coerceIn(0f, 1f), (bg.green * 0.8f + 6f / 255f).coerceIn(0f, 1f), (bg.blue * 0.8f + 6f / 255f).coerceIn(0f, 1f))
            sC = lerp(secondary, bg, 0.5f)
        }
    }
    val delta = computeContrastNorm(contrast) - 1f
    if (abs(delta) > 0.01f) {
        val isLight = (0.2126f * bgC.red + 0.7152f * bgC.green + 0.0722f * bgC.blue) >= 0.45f
        if (delta > 0f) {
            val amt = (delta * 0.92f).coerceAtMost(0.76f)
            val bgPole = if (isLight) Color.White else Color(4, 6, 5)
            val inkPole = if (isLight) Color(6, 8, 7) else Color(255, 255, 252)
            bgC = shiftColor(bgC, bgPole, amt * 0.48f)
            pC = shiftColor(pC, inkPole, amt)
            sC = shiftColor(sC, inkPole, amt * 0.34f)
        } else {
            val amt = (-delta * 1.18f).coerceAtMost(0.66f)
            val midGray = if (isLight) Color(208, 210, 206) else Color(54, 58, 55)
            bgC = shiftColor(bgC, midGray, amt * 0.24f)
            pC = shiftColor(pC, bgC, amt * 0.68f)
            sC = shiftColor(sC, bgC, amt * 0.52f)
        }
    }
    return Triple(bgC, pC, sC)
}`;
  }
  return `private fun computeContrastNorm(contrast: Float): Float = (contrast / 1.08f).coerceIn(0.45f, 1.85f)
private fun applyContrastTone(shade: Float, contrast: Float): Float =
    ((shade.coerceIn(0f, 1f) - 0.5f) * computeContrastNorm(contrast) + 0.5f).coerceIn(0f, 1f)
private fun computeExposureAlpha(baseAlpha: Float, contrast: Float, dotScale: Float): Float {
    val c = computeContrastNorm(contrast)
    val gain = (1f + (c - 1f) * 0.78f).coerceIn(0.48f, 1.42f)
    val rel = (dotScale / 0.78f).coerceIn(0.4f, 1.6f)
    val scaleMod = (1f - (rel - 1f) * 0.14f).coerceIn(0.88f, 1.08f)
    return (baseAlpha * gain * scaleMod).coerceIn(0.14f, 1f)
}
private fun mixArgb(a: Int, b: Int, t: Float): Int {
    val k = t.coerceIn(0f, 1f)
    return Color.rgb(
        (Color.red(a) + (Color.red(b) - Color.red(a)) * k).toInt().coerceIn(0, 255),
        (Color.green(a) + (Color.green(b) - Color.green(a)) * k).toInt().coerceIn(0, 255),
        (Color.blue(a) + (Color.blue(b) - Color.blue(a)) * k).toInt().coerceIn(0, 255)
    )
}
private fun resolveEffectiveColors(bg: Int, primary: Int, secondary: Int, invert: Boolean, contrast: Float): IntArray {
    var bgC = bg; var pC = primary; var sC = secondary
    if (invert) {
        val lum = (0.2126f * Color.red(bg) + 0.7152f * Color.green(bg) + 0.0722f * Color.blue(bg)) / 255f
        if (lum >= 0.45f) {
            bgC = Color.rgb((Color.red(primary) * 0.4f + 8f).toInt().coerceIn(0, 255), (Color.green(primary) * 0.42f + 10f).toInt().coerceIn(0, 255), (Color.blue(primary) * 0.4f + 8f).toInt().coerceIn(0, 255))
            pC = Color.rgb((Color.red(bg) * 0.96f + 8f).toInt().coerceIn(0, 255), (Color.green(bg) * 0.96f + 8f).toInt().coerceIn(0, 255), (Color.blue(bg) * 0.96f + 8f).toInt().coerceIn(0, 255))
            sC = mixArgb(secondary, bg, 0.44f)
        } else {
            bgC = Color.rgb((Color.red(primary) * 0.96f + 10f).toInt().coerceIn(0, 255), (Color.green(primary) * 0.96f + 10f).toInt().coerceIn(0, 255), (Color.blue(primary) * 0.96f + 10f).toInt().coerceIn(0, 255))
            pC = Color.rgb((Color.red(bg) * 0.8f + 6f).toInt().coerceIn(0, 255), (Color.green(bg) * 0.8f + 6f).toInt().coerceIn(0, 255), (Color.blue(bg) * 0.8f + 6f).toInt().coerceIn(0, 255))
            sC = mixArgb(secondary, bg, 0.5f)
        }
    }
    val delta = computeContrastNorm(contrast) - 1f
    if (abs(delta) > 0.01f) {
        val isLight = (0.2126f * Color.red(bgC) + 0.7152f * Color.green(bgC) + 0.0722f * Color.blue(bgC)) / 255f >= 0.45f
        if (delta > 0f) {
            val amt = (delta * 0.92f).coerceAtMost(0.76f)
            val bgPole = if (isLight) Color.WHITE else Color.rgb(4, 6, 5)
            val inkPole = if (isLight) Color.rgb(6, 8, 7) else Color.rgb(255, 255, 252)
            bgC = mixArgb(bgC, bgPole, amt * 0.48f)
            pC = mixArgb(pC, inkPole, amt)
            sC = mixArgb(sC, inkPole, amt * 0.34f)
        } else {
            val amt = (-delta * 1.18f).coerceAtMost(0.66f)
            val midGray = if (isLight) Color.rgb(208, 210, 206) else Color.rgb(54, 58, 55)
            bgC = mixArgb(bgC, midGray, amt * 0.24f)
            pC = mixArgb(pC, bgC, amt * 0.68f)
            sC = mixArgb(sC, bgC, amt * 0.52f)
        }
    }
    return intArrayOf(bgC, pC, sC)
}`;
}

/** Shared Dart runtime helpers for centered contrast, exposure alpha, and live invert resolution */
export function dartColorContrastHelpers(): string {
  return `double _computeContrastNorm(double contrast) => (contrast / 1.08).clamp(0.45, 1.85);
double _applyContrastTone(double shade, double contrast) =>
    ((shade.clamp(0.0, 1.0) - 0.5) * _computeContrastNorm(contrast) + 0.5).clamp(0.0, 1.0);
double _computeExposureAlpha(double baseAlpha, double contrast, double dotScale) {
  final c = _computeContrastNorm(contrast);
  final gain = (1.0 + (c - 1.0) * 0.78).clamp(0.48, 1.42);
  final rel = (dotScale / 0.78).clamp(0.4, 1.6);
  final scaleMod = (1.0 - (rel - 1.0) * 0.14).clamp(0.88, 1.08);
  return (baseAlpha * gain * scaleMod).clamp(0.14, 1.0);
}
List<Color> _resolveEffectiveColors(Color bg, Color primary, Color secondary, bool invert, double contrast) {
  var bgC = bg;
  var pC = primary;
  var sC = secondary;
  if (invert) {
    final lum = 0.2126 * bg.r + 0.7152 * bg.g + 0.0722 * bg.b;
    if (lum >= 0.45) {
      bgC = Color.fromARGB(255, (primary.r * 255 * 0.4 + 8).round().clamp(0, 255), (primary.g * 255 * 0.42 + 10).round().clamp(0, 255), (primary.b * 255 * 0.4 + 8).round().clamp(0, 255));
      pC = Color.fromARGB(255, (bg.r * 255 * 0.96 + 8).round().clamp(0, 255), (bg.g * 255 * 0.96 + 8).round().clamp(0, 255), (bg.b * 255 * 0.96 + 8).round().clamp(0, 255));
      sC = Color.lerp(secondary, bg, 0.44)!;
    } else {
      bgC = Color.fromARGB(255, (primary.r * 255 * 0.96 + 10).round().clamp(0, 255), (primary.g * 255 * 0.96 + 10).round().clamp(0, 255), (primary.b * 255 * 0.96 + 10).round().clamp(0, 255));
      pC = Color.fromARGB(255, (bg.r * 255 * 0.8 + 6).round().clamp(0, 255), (bg.g * 255 * 0.8 + 6).round().clamp(0, 255), (bg.b * 255 * 0.8 + 6).round().clamp(0, 255));
      sC = Color.lerp(secondary, bg, 0.5)!;
    }
  }
  final delta = _computeContrastNorm(contrast) - 1.0;
  if (delta.abs() > 0.01) {
    final isLight = (0.2126 * bgC.r + 0.7152 * bgC.g + 0.0722 * bgC.b) >= 0.45;
    if (delta > 0.0) {
      final amt = math.min(0.76, delta * 0.92);
      final bgPole = isLight ? const Color(0xFFFFFFFF) : const Color(0xFF040605);
      final inkPole = isLight ? const Color(0xFF060807) : const Color(0xFFFFFFFC);
      bgC = Color.lerp(bgC, bgPole, amt * 0.48)!;
      pC = Color.lerp(pC, inkPole, amt)!;
      sC = Color.lerp(sC, inkPole, amt * 0.34)!;
    } else {
      final amt = math.min(0.66, -delta * 1.18);
      final midGray = isLight ? const Color(0xFFD0D2CE) : const Color(0xFF363A37);
      bgC = Color.lerp(bgC, midGray, amt * 0.24)!;
      pC = Color.lerp(pC, bgC, amt * 0.68)!;
      sC = Color.lerp(sC, bgC, amt * 0.52)!;
    }
  }
  return [bgC, pC, sC];
}`;
}

/** Scene-specific kinetic pose helper for Dart Braille CustomPainter exports */
export function dartBraillePoseFn(sceneId: BrailleSceneId): string {
  const bumpHelper = `double _bump(double d, double w) {
  final k = d / w;
  return k.abs() > 3.0 ? 0.0 : math.exp(-k * k);
}\n`;
  switch (sceneId) {
    case 'god':
      return `${bumpHelper}void _poseDots(double t, List<_BrailleDot> dots, double shapeW, double shapeH, double cell, double left, double top) {
  const haloX = 135.0;
  const haloY = 58.0;
  final bob = t == 0.0 ? 0.0 : math.sin(t * 0.9) * 2.2;
  final light = (t * 46.0) % 330.0;
  for (final d in dots) {
    final dx = d.sx - haloX;
    final dy = d.sy - haloY;
    var cx = d.sx;
    var cy = d.sy;
    final fromHalo = math.sqrt(dx * dx + dy * dy);
    final wing = math.pow(((dx.abs() - 34.0) / 80.0).clamp(0.0, 1.0), 1.4).toDouble();
    final isRay = dy < 0.0 && dx > -30.0 && dx < 38.0 && fromHalo > 22.0;
    final lit = t == 0.0 ? 0.0 : _bump(fromHalo - light, 15.0);
    if (isRay) {
      final s = t == 0.0 ? 1.0 : 1.0 + 0.1 * math.sin(t * 1.7 + dx * 0.35);
      cx = haloX + dx * s;
      cy = haloY + (cy - haloY) * s;
      d.alpha = t == 0.0 ? 0.92 : 0.8 + 0.2 * math.sin(t * 2.6 - fromHalo * 0.3);
      d.tone = 1.0;
    } else {
      if (wing > 0.0 && t != 0.0) {
        final beat = math.sin(t * 0.9 - wing * 1.3);
        cy -= beat * wing * 8.0;
        cx += (dx < 0.0 ? -1.0 : 1.0) * beat * wing * 3.0;
      }
      final fade = math.min(1.0, (shapeH - d.sy) / 55.0);
      d.alpha = (0.72 + 0.28 * lit) * math.max(0.18, fade);
      d.tone = lit;
    }
    d.px = left + cx * cell;
    d.py = top + cy * cell + bob;
  }
}`;
    case 'galaxy':
      return `${bumpHelper}void _poseDots(double t, List<_BrailleDot> dots, double shapeW, double shapeH, double cell, double left, double top) {
  const tilt = 30.0 * math.pi / 180.0;
  final tc = math.cos(tilt);
  final ts = math.sin(tilt);
  final turn = t * 0.14;
  final c = math.cos(turn);
  final s = math.sin(turn);
  final squash = 0.5 + (t == 0.0 ? 0.0 : 0.05 * math.sin(t * 0.28));
  final light = (t * 32.0) % 190.0;
  for (final d in dots) {
    final dx = d.sx - shapeW * 0.505;
    final dy = d.sy - shapeH * 0.5;
    final fx = dx * tc + dy * ts;
    final fy = (dy * tc - dx * ts) / 0.5;
    final fromCore = math.sqrt(fx * fx + fy * fy);
    final along = fx * c - fy * s;
    final across = (fx * s + fy * c) * squash;
    d.px = 180.0 + (along * tc - across * ts) * cell;
    d.py = 215.0 + (along * ts + across * tc) * cell;
    final lit = t == 0.0 ? 0.0 : _bump(fromCore - light, 14.0) * 0.65;
    final core = (1.25 - fromCore / 42.0).clamp(0.0, 1.0);
    d.alpha = (0.68 + 0.22 * core + lit * 0.3).clamp(0.18, 1.0);
    d.tone = math.max(core * 0.85, lit);
  }
}`;
    case 'lotus':
      return `${bumpHelper}void _poseDots(double t, List<_BrailleDot> dots, double shapeW, double shapeH, double cell, double left, double top) {
  const waterY = 272.0;
  final hx = shapeW * 0.5;
  final hy = shapeH * 0.75;
  final bob = t == 0.0 ? 0.0 : math.sin(t * 0.9) * 2.8;
  for (final d in dots) {
    final dx = d.sx - hx;
    final dy = d.sy - hy;
    final dist = math.sqrt(dx * dx + dy * dy);
    final open = t == 0.0 ? 1.0 : 1.0 + 0.07 * math.sin(t * 0.95 - dist * 0.07);
    d.px = left + (hx + dx * open) * cell;
    d.py = waterY - (shapeH - hy - dy * open) * cell + bob;
    d.tone = (1.2 - dist / 34.0).clamp(0.0, 1.0);
    d.alpha = 0.9;
  }
}`;
    case 'jellyfish':
      return `${bumpHelper}void _poseDots(double t, List<_BrailleDot> dots, double shapeW, double shapeH, double cell, double left, double top) {
  final midX = shapeW * 0.5;
  final beat = t * 1.75;
  final lift = t == 0.0 ? 0.0 : math.sin(beat - 1.1) * 11.0;
  final driftX = 180.0 + (t == 0.0 ? 0.0 : math.sin(t * 0.35) * 15.0);
  final lean = t == 0.0 ? 0.0 : math.sin(t * 0.35 + 1.2) * 0.12;
  final glowPos = (t * 34.0) % 150.0;
  for (final d in dots) {
    final cx = d.sx - midX;
    final cy = d.sy;
    final tail = math.max(0.0, cy / math.max(1.0, shapeH) - 0.3) / 0.7;
    final squeeze = t == 0.0 ? 1.0 : 1.0 - (0.11 + 0.06 * tail) * math.sin(beat - cy * 0.045);
    final sway = t == 0.0 ? 0.0 : math.sin(t * 1.9 - cy * 0.09 + cx * 0.04) * tail * 5.0;
    final bx = cx * squeeze + sway;
    final by = cy * (t == 0.0 ? 1.0 : 1.0 + 0.04 * math.sin(beat)) - shapeH * 0.5;
    d.px = driftX + (bx - by * lean) * cell;
    d.py = 206.0 + (by + bx * lean) * cell - lift;
    final glow = t == 0.0 ? 0.0 : _bump(cy - glowPos, 11.0);
    d.tone = math.max(1.0 - tail * 2.5, glow).clamp(0.0, 1.0);
    d.alpha = math.max(0.24, 0.9 - 0.34 * tail * (1.0 - glow));
  }
}`;
    case 'flower':
    case 'lilies':
    case 'bouquet':
      return `${bumpHelper}void _poseDots(double t, List<_BrailleDot> dots, double shapeW, double shapeH, double cell, double left, double top) {
  for (final d in dots) {
    final reach = 1.0 - d.sy / math.max(1.0, shapeH);
    final breeze = t == 0.0 ? 0.0 : (math.sin(t * 0.95 - reach * 1.6) + 0.35 * math.sin(t * 2.1 - reach * 3.0)) * reach * math.sqrt(math.max(0.0, reach)) * 9.0;
    d.px = left + d.sx * cell + breeze;
    d.py = top + d.sy * cell;
    d.tone = reach > 0.45 ? 1.0 : 0.15;
    d.alpha = 0.88;
  }
}`;
    case 'brain':
      return `${bumpHelper}void _poseDots(double t, List<_BrailleDot> dots, double shapeW, double shapeH, double cell, double left, double top) {
  final breath = t == 0.0 ? 1.0 : 1.0 + 0.016 * math.sin(t * 1.95);
  final waveFront = (t * 42.0) % 160.0;
  for (final d in dots) {
    final bx = left + d.sx * cell;
    final by = top + d.sy * cell;
    d.px = 180.0 + (bx - 180.0) * breath;
    d.py = 215.0 + (by - 215.0) * breath;
    final pulse = t == 0.0 ? 0.0 : _bump(math.sqrt((bx - 180.0) * (bx - 180.0) + (by - 215.0) * (by - 215.0)) - waveFront, 14.0);
    d.tone = pulse;
    d.alpha = 0.85 + 0.15 * pulse;
  }
}`;
    case 'calm':
      return `${bumpHelper}void _poseDots(double t, List<_BrailleDot> dots, double shapeW, double shapeH, double cell, double left, double top) {
  final bob = t == 0.0 ? 0.0 : math.sin(t * 1.5) * 5.2;
  for (final d in dots) {
    d.px = left + d.sx * cell;
    d.py = top + d.sy * cell + bob;
    d.tone = 0.85;
    d.alpha = 0.94;
  }
}`;
    default:
      return `${bumpHelper}void _poseDots(double t, List<_BrailleDot> dots, double shapeW, double shapeH, double cell, double left, double top) {
  final bob = t == 0.0 ? 0.0 : math.sin(t * 1.2) * 3.0;
  for (final d in dots) {
    d.px = left + d.sx * cell;
    d.py = top + d.sy * cell + bob;
    d.tone = 0.0;
    d.alpha = 0.92;
  }
}`;
  }
}

