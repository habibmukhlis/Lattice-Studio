import { getMirrorLayout } from '../engine/particles';
import { ArtConfig, CustomFieldData, MirrorSide, PresetId, QUALITY_CAP_LIMITS } from '../engine/types';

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
  final turn = t * 0.16;
  final c = math.cos(turn) - 1.0;
  final s = math.sin(turn);
  return Offset(bx * c - by * s * 0.55, bx * s * 0.55 + by * c * 0.55);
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
  const turn = t * 0.16, c = Math.cos(turn) - 1, s = Math.sin(turn);
  return [bx * c - by * s * 0.55, bx * s * 0.55 + by * c * 0.55];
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
    val turn = t * 0.16f
    val c = cos(turn) - 1f
    val s = sin(turn)
    return Offset(bx * c - by * s * 0.55f, bx * s * 0.55f + by * c * 0.55f)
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
