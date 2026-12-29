import 'dart:math' as math;

import 'types.dart';

double _clamp01(double v) => v <= 0 ? 0 : (v >= 1 ? 1 : v);

double _smoothstep(double edge0, double edge1, double x) {
  final t = _clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

int _imul32(int a, int b) => ((a & 0xFFFFFFFF) * (b & 0xFFFFFFFF)).toSigned(32);

double _hash2D(int ix, int iy, int seed) {
  var n = (_imul32(ix, 374761393) +
          _imul32(iy, 668265263) +
          _imul32(seed, 1442695041))
      .toSigned(32);
  n = (n ^ ((n & 0xFFFFFFFF) >> 13)).toSigned(32);
  n = _imul32(n, 1274126177);
  final u = (n ^ ((n & 0xFFFFFFFF) >> 16)) & 0xFFFFFFFF;
  return u / 4294967295.0;
}

double _hypot(double x, double y) => math.sqrt(x * x + y * y);

double _valueNoise(double x, double y, int seed) {
  final ix = x.floor();
  final iy = y.floor();
  final fx = x - ix;
  final fy = y - iy;
  final ux = fx * fx * (3 - 2 * fx);
  final uy = fy * fy * (3 - 2 * fy);
  final a = _hash2D(ix, iy, seed);
  final b = _hash2D(ix + 1, iy, seed);
  final c = _hash2D(ix, iy + 1, seed);
  final d = _hash2D(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

double _fbm(double x, double y, int seed) {
  var sum = 0.0;
  var amp = 0.5;
  var freq = 1.0;
  for (var i = 0; i < 4; i++) {
    sum += amp * _valueNoise(x * freq, y * freq, seed + i * 31);
    freq *= 2.02;
    amp *= 0.5;
  }
  return sum;
}

/// Crisp multi-peak topographic elevation contour etching.
double topographicDensity(double nx, double ny, [int seed = 4219]) {
  final n1 = _fbm(nx * 1.65 + 0.4, ny * 1.65 - 0.25, seed);
  final n2 = _fbm(nx * 2.85 - 1.1, ny * 2.85 + 0.7, seed + 41);
  final peakA =
      math.exp(-math.pow(_hypot(nx + 0.22, ny + 0.16) / 0.56, 2)) * 0.58;
  final peakB =
      math.exp(-math.pow(_hypot(nx - 0.34, ny - 0.24) / 0.44, 2)) * 0.42;
  final elevation = n1 * 0.44 + n2 * 0.16 + peakA + peakB;

  final phase = elevation * 13.5;
  final frac = phase - phase.floor();
  final distToLine = math.min(frac, 1 - frac);
  final primaryLine = 1 - _smoothstep(0.095, 0.195, distToLine);
  final isIndex = phase.floor() % 3 == 0 ? 1.0 : 0.8;
  final summitStipple = _smoothstep(0.68, 1.02, elevation) *
      (0.34 + 0.24 * _fbm(nx * 11, ny * 11, seed + 9));

  final vignette = 1 - _smoothstep(0.76, 1.01, _hypot(nx * 0.98, ny * 0.96));
  final val = math.max(primaryLine * isIndex, summitStipple) * vignette;
  return val < 0.08 ? 0 : _clamp01(val);
}

/// Inclined logarithmic spiral galaxy & astrolabe armillary rings.
double orbitalLatticeDensity(double nx, double ny, [int seed = 4219]) {
  const tilt = 0.48;
  final tc = math.cos(tilt);
  final ts = math.sin(tilt);
  final rx = nx * tc + ny * ts;
  final ry = (ny * tc - nx * ts) / 0.54;
  final r = _hypot(rx, ry);
  final angle = math.atan2(ry, rx) + (seed % 11) * 0.37;

  final logR = math.log(r + 0.12);
  final armWave = math.cos(angle * 2.0 - logR * 5.2);
  final armCrisp = math.pow(math.max(0.0, 0.5 + 0.5 * armWave), 4.6).toDouble();
  final subArmWave = math.cos(angle * 4.0 - logR * 7.8 + 1.1);
  final subArms =
      math.pow(math.max(0.0, 0.5 + 0.5 * subArmWave), 6.2).toDouble() * 0.65;

  final ringDist = math.sin(r * 16.5).abs();
  final thinRing = (1 - _smoothstep(0.0, 0.11, ringDist)) *
      _smoothstep(0.18, 0.35, r) *
      0.42;

  final core = math.exp(-math.pow(r / 0.24, 2)) * 0.96;
  final dust = _fbm(rx * 5.8, ry * 5.8, seed + 23);
  final diskFade = 1 - _smoothstep(0.72, 1.05, r);
  final val = math.max(
        core,
        (armCrisp * 0.92 + subArms) * (0.62 + 0.48 * dust) + thinRing,
      ) *
      diskFade;

  final starHash = _hash2D(
    ((nx + 1) * 42).floor(),
    ((ny + 1) * 42).floor(),
    seed + 131,
  );
  final star = starHash > 0.986 && r > 0.46 && r < 1.02 ? 0.85 : 0.0;
  final out = math.max(val, star);
  return out < 0.08 ? 0 : _clamp01(out);
}

/// High-contrast 3-source Chladni standing-wave interference etching.
double waveInterferenceDensity(double nx, double ny, [int seed = 4219]) {
  final phase = (seed % 100) * 0.06;
  final d1 = _hypot(nx + 0.38, ny + 0.28);
  final d2 = _hypot(nx - 0.42, ny + 0.16);
  final d3 = _hypot(nx - 0.02, ny - 0.42);
  final w = (math.sin(d1 * 21.0 + phase) +
          math.sin(d2 * 21.0 - phase * 0.6) +
          math.sin(d3 * 19.5 + 0.7)) /
      3.0;

  final crest = math.pow(math.max(0.0, 1 - w.abs() * 2.4), 1.9).toDouble();
  final nodePeak =
      math.pow(math.max(0.0, (w.abs() - 0.48) / 0.52), 2.2).toDouble() * 0.75;
  final sourcePin = math.max(
    1 - _smoothstep(0.03, 0.08, d1),
    math.max(
      1 - _smoothstep(0.03, 0.08, d2),
      1 - _smoothstep(0.03, 0.08, d3),
    ),
  );
  final mask = 1 - _smoothstep(0.74, 1.0, _hypot(nx * 0.96, ny * 0.94));
  final val = math.max(crest * 0.92, math.max(nodePeak, sourcePin)) * mask;
  return val < 0.09 ? 0 : _clamp01(val);
}

/// Delicate calligraphic silk ribbons & drifting stipple constellations.
double constellationFlowDensity(double nx, double ny, [int seed = 4219]) {
  final off = (seed % 13) * 0.27;
  var val = 0.0;

  for (var i = 0; i < 7; i++) {
    final t = i / 6.0 - 0.5;
    final baseY = t * 1.18;
    final wave = math.sin(nx * 2.4 + off + i * 0.42) *
            (0.24 - t.abs() * 0.14) +
        math.cos(nx * 4.1 - i * 0.65) * 0.065;
    final dist = (ny - (baseY + wave)).abs();
    final strand = 1 - _smoothstep(0.012, 0.048, dist);
    final weight = 0.62 + 0.38 * (1 - t.abs() * 1.3);
    val = math.max(val, strand * weight);
  }

  final echoDist = (ny - math.sin(nx * 1.85 - off) * 0.48).abs();
  final echoBand = (1 - _smoothstep(0.015, 0.095, echoDist)) * 0.48;
  val = math.max(val, echoBand);

  final nodeWave =
      math.pow(0.5 + 0.5 * math.sin(nx * 14.0 + ny * 9.0 + off), 10.0).toDouble();
  final beads = val > 0.25 ? nodeWave * 0.45 : 0.0;

  final sideMask = 1 - _smoothstep(0.84, 1.02, nx.abs());
  final vertMask = 1 - _smoothstep(0.82, 1.02, ny.abs());
  final out = (val + beads) * sideMask * vertMask;
  return out < 0.09 ? 0 : _clamp01(out);
}

/// Crisp Voronoi botanical/mineral cell walls with delicate nucleus stars.
double voronoiStippleDensity(double nx, double ny, [int seed = 4219]) {
  const scale = 3.2;
  final sx = (nx + 1) * scale;
  final sy = (ny + 1) * scale;
  final ix = sx.floor();
  final iy = sy.floor();
  var f1 = 99.0;
  var f2 = 99.0;

  for (var dy = -1; dy <= 1; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      final cx = ix + dx;
      final cy = iy + dy;
      final px = cx + _hash2D(cx, cy, seed) * 0.78 + 0.11;
      final py = cy + _hash2D(cx, cy, seed + 73) * 0.78 + 0.11;
      final dist = _hypot(sx - px, sy - py);
      if (dist < f1) {
        f2 = f1;
        f1 = dist;
      } else if (dist < f2) {
        f2 = dist;
      }
    }
  }

  final diff = f2 - f1;
  final membrane = 1 - _smoothstep(0.0, 0.155, diff);
  final echoVein = (1 - _smoothstep(0.0, 0.068, (diff - 0.3).abs())) * 0.56;
  final seedDot = (1 - _smoothstep(0.05, 0.15, f1)) * 0.9;
  final mask = 1 - _smoothstep(0.76, 1.01, _hypot(nx * 0.96, ny * 0.95));
  final val = math.max(membrane, math.max(echoVein, seedDot)) * mask;
  return val < 0.09 ? 0 : _clamp01(val);
}

/// Sample a custom uploaded luminance buffer using clamped bilinear lookup.
double sampleCustomField(double nx, double ny, CustomFieldData field) {
  final u = (nx * 0.5 + 0.5) * (field.width - 1);
  final v = (ny * 0.5 + 0.5) * (field.height - 1);
  if (u < -0.5 || u > field.width - 0.5 || v < -0.5 || v > field.height - 0.5) {
    return 0;
  }
  final cu = math.max(0.0, math.min(field.width - 1.0001, u));
  final cv = math.max(0.0, math.min(field.height - 1.0001, v));
  final x0 = cu.floor();
  final y0 = cv.floor();
  final x1 = math.min(field.width - 1, x0 + 1);
  final y1 = math.min(field.height - 1, y0 + 1);
  final fx = cu - x0;
  final fy = cv - y0;
  final w = field.width;
  final a = field.values[y0 * w + x0];
  final b = field.values[y0 * w + x1];
  final c = field.values[y1 * w + x0];
  final d = field.values[y1 * w + x1];
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

double evaluateDensity(
  PresetId preset,
  double nx,
  double ny,
  int seed, [
  CustomFieldData? customField,
]) {
  if (customField != null) {
    return sampleCustomField(nx, ny, customField);
  }
  switch (preset) {
    case PresetId.topographicRipple:
      return topographicDensity(nx, ny, seed);
    case PresetId.orbitalLattice:
      return orbitalLatticeDensity(nx, ny, seed);
    case PresetId.waveInterference:
      return waveInterferenceDensity(nx, ny, seed);
    case PresetId.constellationFlow:
      return constellationFlowDensity(nx, ny, seed);
    case PresetId.voronoiStipple:
      return voronoiStippleDensity(nx, ny, seed);
  }
}
