import { getBrailleSceneSpec, resolveBrailleSceneId } from '../engine/brailleDotEngine';
import { resolveEffectiveColors } from '../engine/particles';
import { ArtConfig, ExportFile, PresetId } from '../engine/types';

function toPascal(id: string): string {
  return id
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

function hexToDartColor(hex: string): string {
  const clean = hex.replace('#', '').toUpperCase().padStart(6, '0').slice(0, 6);
  return `Color(0xFF${clean})`;
}

function escapeDartRaw(str: string): string {
  return str.replace(/\\/g, '\\\\').replace(/'''/g, "\\'\\'\\'");
}

function dartDensityFn(preset: PresetId): string {
  switch (preset) {
    case 'orbital-lattice':
      return `double _evaluateDensity(double nx, double ny, int seed) {
  final angleOffset = (seed % 360) * math.pi / 180.0;
  final cosT = math.cos(0.42);
  final sinT = math.sin(0.42);
  final x = nx * cosT + ny * sinT;
  final y = (ny * cosT - nx * sinT) / 0.54;
  final r = math.sqrt(x * x + y * y);
  if (r > 1.32) return 0.0;
  final theta = math.atan2(y, x) + angleOffset;
  final spiral = math.cos(theta * 2.0 - r * 7.6);
  final arm = math.pow(math.max(0.0, spiral * 0.5 + 0.5), 2.1).toDouble();
  final core = math.exp(-r * r * 18.0);
  final halo = math.exp(-r * r * 1.9) * (0.35 + 0.65 * arm);
  final ring = math.exp(-math.pow((r - 0.72) / 0.14, 2)) * (0.4 + 0.6 * arm);
  return math.min(1.0, math.max(core, halo * 0.85 + ring * 0.55));
}`;
    case 'wave-interference':
      return `double _evaluateDensity(double nx, double ny, int seed) {
  final phase = (seed % 100) * 0.0628;
  final d1 = math.sqrt((nx + 0.38) * (nx + 0.38) + (ny + 0.28) * (ny + 0.28));
  final d2 = math.sqrt((nx - 0.42) * (nx - 0.42) + (ny + 0.16) * (ny + 0.16));
  final d3 = math.sqrt((nx - 0.02) * (nx - 0.02) + (ny - 0.42) * (ny - 0.42));
  final sum = (math.sin(d1 * 21.0 + phase) + math.sin(d2 * 19.0 - phase * 0.6) + math.sin(d3 * 17.0 + phase * 0.3)) / 3.0;
  final ridge = math.pow(math.max(0.0, sum), 1.65).toDouble();
  final env = math.exp(-(nx * nx + ny * ny) * 1.45);
  return math.min(1.0, ridge * env * 1.25);
}`;
    case 'constellation-flow':
      return `double _evaluateDensity(double nx, double ny, int seed) {
  final shift = (seed % 50) * 0.04;
  var best = 0.0;
  for (var k = -3; k <= 3; k++) {
    final cy = k * 0.21 + math.sin(nx * 2.6 + shift + k * 0.7) * 0.16 + math.cos(nx * 1.4 - k) * 0.08;
    final dist = (ny - cy).abs();
    final band = math.exp(-(dist * dist) / (0.0014 + 0.0012 * (k.abs() / 3.0)));
    if (band > best) best = band;
  }
  final env = math.exp(-(nx * nx * 0.9 + ny * ny * 1.35));
  return math.min(1.0, best * env);
}`;
    case 'voronoi-stipple':
      return `double _evaluateDensity(double nx, double ny, int seed) {
  var minD = 9.0;
  var secD = 9.0;
  for (var i = 0; i < 14; i++) {
    final s = seed + i * 7919;
    final px = (math.sin(s * 0.173) * 0.76);
    final py = (math.cos(s * 0.241) * 0.76);
    final d = math.sqrt((nx - px) * (nx - px) + (ny - py) * (ny - py));
    if (d < minD) {
      secD = minD;
      minD = d;
    } else if (d < secD) {
      secD = d;
    }
  }
  final edge = math.exp(-math.pow((secD - minD) / 0.075, 2));
  final core = math.exp(-math.pow(minD / 0.08, 2)) * 0.85;
  final env = math.exp(-(nx * nx + ny * ny) * 1.05);
  return math.min(1.0, math.max(edge, core) * env);
}`;
    case 'topographic-ripple':
    default:
      return `double _evaluateDensity(double nx, double ny, int seed) {
  final phase = (seed % 360) * 0.01745;
  final d1 = math.sqrt((nx + 0.12) * (nx + 0.12) + (ny + 0.06) * (ny + 0.06));
  final d2 = math.sqrt((nx - 0.34) * (nx - 0.34) + (ny - 0.22) * (ny - 0.22));
  final d3 = math.sqrt((nx + 0.28) * (nx + 0.28) + (ny - 0.32) * (ny - 0.32));
  final elev = math.exp(-d1 * d1 * 2.4) * 1.15 + math.exp(-d2 * d2 * 3.6) * 0.72 + math.exp(-d3 * d3 * 4.2) * 0.56;
  final contour = math.pow((math.cos(elev * 24.0 + phase) * 0.5 + 0.5), 3.6).toDouble();
  final env = math.exp(-(nx * nx + ny * ny) * 1.35);
  return math.min(1.0, contour * env * 1.25);
}`;
  }
}

export function generateDartFiles(config: ArtConfig): ExportFile[] {
  const name = `${toPascal(config.preset)}Canvas`;
  const colors = resolveEffectiveColors(config);
  const densityFn = dartDensityFn(config.preset);

  const code = `import 'dart:math' as math;
import 'package:flutter/material.dart';

/// Interactive ${toPascal(config.preset)} generative artwork for Flutter CustomPainter.
/// Generated deterministically by Lattice Studio (zero external packages, zero AI).
class ${name} extends StatefulWidget {
  const ${name}({
    super.key,
    this.dispersal = ${config.dispersal.toFixed(2)},
    this.spacing = ${config.spacing.toFixed(1)},
    this.density = ${config.density.toFixed(2)},
    this.contrast = ${config.contrast.toFixed(2)},
    this.depth3d = ${config.depth3d.toFixed(2)},
    this.dotShape = '${config.dotShape}',
    this.dotScale = ${config.dotScale.toFixed(2)},
    this.invert = ${config.invert ? 'true' : 'false'},
    this.mirrorSide = '${config.mirrorSide}',
    this.mirrorOpacity = ${config.mirrorOpacity.toFixed(2)},
    this.touchRadius = ${config.touchRadius.toFixed(1)},
    this.touchStrength = ${config.touchStrength.toFixed(2)},
    this.touchMode = '${config.touchMode}',
    this.springStiffness = ${config.springStiffness.toFixed(3)},
    this.waveSpeed = ${config.waveSpeed.toFixed(2)},
    this.seed = ${config.seed},
    this.backgroundColor = const ${hexToDartColor(colors.background)},
    this.dotPrimary = const ${hexToDartColor(colors.dotPrimary)},
    this.dotSecondary = const ${hexToDartColor(colors.dotSecondary)},
  });

  final double dispersal;
  final double spacing;
  final double density;
  final double contrast;
  final double depth3d;
  final String dotShape;
  final double dotScale;
  final bool invert;
  final String mirrorSide;
  final double mirrorOpacity;
  final double touchRadius;
  final double touchStrength;
  final String touchMode;
  final double springStiffness;
  final double waveSpeed;
  final int seed;
  final Color backgroundColor;
  final Color dotPrimary;
  final Color dotSecondary;

  @override
  State<${name}> createState() => _${name}State();
}

class _Particle {
  _Particle({
    required this.baseX,
    required this.baseY,
    required this.scatterX,
    required this.scatterY,
    required this.density,
    required this.phase,
    required this.jitter,
    required this.tintMix,
  });

  final double baseX;
  final double baseY;
  final double scatterX;
  final double scatterY;
  final double density;
  final double phase;
  final double jitter;
  final double tintMix;
  double offsetX = 0.0;
  double offsetY = 0.0;
  double vx = 0.0;
  double vy = 0.0;
  double heat = 0.0;
}

class _WaveRing {
  _WaveRing(this.x, this.y, {this.radius = 0.0, this.power = 1.0});
  final double x;
  final double y;
  double radius;
  final double power;
}

class _SeededRng {
  _SeededRng(int seed) : _state = seed & 0xFFFFFFFF;
  int _state;

  double nextDouble() {
    _state = (_state + 0x6D2B79F5) & 0xFFFFFFFF;
    var t = _state;
    t = ((t ^ (t >> 15)) * (t | 1)) & 0xFFFFFFFF;
    t = (t ^ (t + (((t ^ (t >> 7)) * (t | 61)) & 0xFFFFFFFF))) & 0xFFFFFFFF;
    return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296.0;
  }
}

${densityFn}

class _${name}State extends State<${name}> with SingleTickerProviderStateMixin {
  late final AnimationController _ticker;
  final List<_Particle> _particles = [];
  final List<_WaveRing> _waves = [];
  Size _lastSize = Size.zero;
  double _elapsed = 0.0;
  double _lastTick = 0.0;
  bool _pointerActive = false;
  double _pointerNx = 0.0;
  double _pointerNy = 0.0;

  @override
  void initState() {
    super.initState();
    _ticker = AnimationController(vsync: this, duration: const Duration(seconds: 60))
      ..addListener(_step)
      ..repeat();
  }

  @override
  void dispose() {
    _ticker.dispose();
    super.dispose();
  }

  Rect _primaryRect(Size size) {
    switch (widget.mirrorSide) {
      case 'bottom':
        final seam = size.height * 0.62;
        final w = size.width * 0.62;
        return Rect.fromLTWH((size.width - w) * 0.5, 0, w, seam);
      case 'top':
        final seam = size.height * 0.38;
        final w = size.width * 0.62;
        return Rect.fromLTWH((size.width - w) * 0.5, seam, w, size.height - seam);
      case 'right':
        final seam = size.width * 0.56;
        final h = size.height * 0.56;
        return Rect.fromLTWH(0, (size.height - h) * 0.5, seam, h);
      case 'left':
        final seam = size.width * 0.44;
        final h = size.height * 0.56;
        return Rect.fromLTWH(seam, (size.height - h) * 0.5, size.width - seam, h);
      default:
        return Offset.zero & size;
    }
  }

  void _ensureParticles(Size size) {
    if (size == _lastSize && _particles.isNotEmpty) return;
    _lastSize = size;
    _particles.clear();
    final densityFactor = widget.density.clamp(0.25, 2.4);
    final step = math.max(3.2, widget.spacing / math.sqrt(densityFactor));
    final cols = (size.width / step).floor().clamp(16, 160);
    final rows = (size.height / step).floor().clamp(16, 160);
    final contrastPow = 1.0 / math.max(0.4, widget.contrast);
    final rng = _SeededRng(widget.seed);

    for (var row = 0; row < rows; row++) {
      final ny = ((row + 0.5) / rows) * 2.0 - 1.0;
      for (var col = 0; col < cols; col++) {
        final nx = ((col + 0.5) / cols) * 2.0 - 1.0;
        final raw = _evaluateDensity(nx, ny, widget.seed);
        if (raw <= 0.04) continue;
        final d = math.pow(raw, contrastPow).toDouble();
        final angle = rng.nextDouble() * math.pi * 2.0;
        final spread = (0.04 + math.pow(rng.nextDouble(), 0.72) * 0.24) * (1.18 - d * 0.45);
        _particles.add(_Particle(
          baseX: nx,
          baseY: ny,
          scatterX: math.cos(angle) * spread,
          scatterY: math.sin(angle) * spread,
          density: d,
          phase: rng.nextDouble() * math.pi * 2.0,
          jitter: rng.nextDouble(),
          tintMix: (1.0 - d * 0.9 + (rng.nextDouble() - 0.5) * 0.35).clamp(0.0, 1.0),
        ));
      }
    }
  }

  void _step() {
    final now = _ticker.lastElapsedDuration?.inMicroseconds ?? 0;
    final dt = (_lastTick == 0.0) ? 0.016 : ((now - _lastTick) / 1e6).clamp(0.001, 0.05);
    _lastTick = now.toDouble();
    final animAmp = (widget.waveSpeed * 0.5).clamp(0.0, 1.0);
    if (animAmp > 0.0) _elapsed += dt;

    for (var i = _waves.length - 1; i >= 0; i--) {
      _waves[i].radius += 2.65 * dt;
      if (_waves[i].radius > 2.6) _waves.removeAt(i);
    }

    final minDim = math.max(100.0, math.min(_lastSize.width, _lastSize.height));
    final touchR = (widget.touchRadius / minDim) * 2.0;
    final stiffness = widget.springStiffness * 68.0;
    final damping = math.exp(-5.6 * dt);
    final cooling = math.exp(-2.6 * dt);

    for (final p in _particles) {
      p.heat *= cooling;
      final targetX = p.scatterX * widget.dispersal;
      final targetY = p.scatterY * widget.dispersal;
      var ax = (targetX - p.offsetX) * stiffness;
      var ay = (targetY - p.offsetY) * stiffness;
      final cx = p.baseX + p.offsetX;
      final cy = p.baseY + p.offsetY;

      if (_pointerActive) {
        final dx = cx - _pointerNx;
        final dy = cy - _pointerNy;
        final dist = math.sqrt(dx * dx + dy * dy);
        if (dist < touchR && dist > 1e-4) {
          final falloff = 1.0 - dist / touchR;
          final f = falloff * falloff * widget.touchStrength * 4.2;
          final dir = widget.touchMode == 'attract' ? -1.0 : 1.0;
          ax += (dx / dist) * f * dir;
          ay += (dy / dist) * f * dir;
          if (falloff * 1.2 > p.heat) p.heat = (falloff * 1.2).clamp(0.0, 1.0);
        }
      }

      for (final w in _waves) {
        final dx = cx - w.x;
        final dy = cy - w.y;
        final dist = math.sqrt(dx * dx + dy * dy);
        final off = (dist - w.radius).abs();
        if (off < 0.2 && dist > 1e-4) {
          final near = (1.0 - off / 0.2) * w.power;
          ax += (dx / dist) * near * 10.5 * widget.touchStrength;
          ay += (dy / dist) * near * 10.5 * widget.touchStrength;
          if (near > p.heat) p.heat = near.clamp(0.0, 1.0);
        }
      }

      p.vx = (p.vx + ax * dt) * damping;
      p.vy = (p.vy + ay * dt) * damping;
      p.offsetX = (p.offsetX + p.vx * dt).clamp(-1.2, 1.2);
      p.offsetY = (p.offsetY + p.vy * dt).clamp(-1.2, 1.2);
    }

    setState(() {});
  }

  void _updatePointer(Offset local, Size size, {bool launchWave = false}) {
    final rect = _primaryRect(size);
    _pointerNx = ((local.dx - rect.left) / math.max(1.0, rect.width)) * 2.0 - 1.0;
    _pointerNy = ((local.dy - rect.top) / math.max(1.0, rect.height)) * 2.0 - 1.0;
    _pointerActive = true;
    if (launchWave) {
      if (_waves.length >= 4) _waves.removeAt(0);
      _waves.add(_WaveRing(_pointerNx, _pointerNy));
    }
  }

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final size = Size(constraints.maxWidth, constraints.maxHeight);
        _ensureParticles(size);
        return GestureDetector(
          onPanDown: (d) => _updatePointer(d.localPosition, size, launchWave: true),
          onPanUpdate: (d) => _updatePointer(d.localPosition, size),
          onPanEnd: (_) => _pointerActive = false,
          onPanCancel: () => _pointerActive = false,
          child: CustomPaint(
            size: size,
            painter: _${name}Painter(
              particles: _particles,
              elapsed: _elapsed,
              waveSpeed: widget.waveSpeed,
              spacing: widget.spacing,
              density: widget.density,
              dotScale: widget.dotScale,
              dotShape: widget.dotShape,
              mirrorSide: widget.mirrorSide,
              mirrorOpacity: widget.mirrorOpacity,
              backgroundColor: widget.backgroundColor,
              dotPrimary: widget.dotPrimary,
              dotSecondary: widget.dotSecondary,
              primaryRect: _primaryRect(size),
            ),
          ),
        );
      },
    );
  }
}

class _${name}Painter extends CustomPainter {
  _${name}Painter({
    required this.particles,
    required this.elapsed,
    required this.waveSpeed,
    required this.spacing,
    required this.density,
    required this.dotScale,
    required this.dotShape,
    required this.mirrorSide,
    required this.mirrorOpacity,
    required this.backgroundColor,
    required this.dotPrimary,
    required this.dotSecondary,
    required this.primaryRect,
  });

  final List<_Particle> particles;
  final double elapsed;
  final double waveSpeed;
  final double spacing;
  final double density;
  final double dotScale;
  final String dotShape;
  final String mirrorSide;
  final double mirrorOpacity;
  final Color backgroundColor;
  final Color dotPrimary;
  final Color dotSecondary;
  final Rect primaryRect;

  void _drawShape(Canvas canvas, Offset center, double r, Paint paint) {
    switch (dotShape) {
      case 'square':
        final s = r * 1.62;
        canvas.drawRect(Rect.fromCenter(center: center, width: s, height: s), paint);
        break;
      case 'diamond':
        final d = r * 1.18;
        final path = Path()
          ..moveTo(center.dx, center.dy - d)
          ..lineTo(center.dx + d, center.dy)
          ..lineTo(center.dx, center.dy + d)
          ..lineTo(center.dx - d, center.dy)
          ..close();
        canvas.drawPath(path, paint);
        break;
      case 'triangle':
        final t = r * 1.24;
        final path = Path()
          ..moveTo(center.dx, center.dy - t)
          ..lineTo(center.dx + t * 0.92, center.dy + t * 0.72)
          ..lineTo(center.dx - t * 0.92, center.dy + t * 0.72)
          ..close();
        canvas.drawPath(path, paint);
        break;
      case 'ring':
        final stroke = Paint()
          ..color = paint.color
          ..style = PaintingStyle.stroke
          ..strokeWidth = math.max(0.8, r * 0.36);
        canvas.drawCircle(center, math.max(0.95, r * 1.05), stroke);
        break;
      case 'cross':
        final arm = r * 1.18;
        final stroke = Paint()
          ..color = paint.color
          ..strokeWidth = math.max(0.8, r * 0.36)
          ..strokeCap = StrokeCap.round;
        canvas.drawLine(Offset(center.dx - arm, center.dy), Offset(center.dx + arm, center.dy), stroke);
        canvas.drawLine(Offset(center.dx, center.dy - arm), Offset(center.dx, center.dy + arm), stroke);
        break;
      case 'line':
        final len = r * 1.5;
        final stroke = Paint()
          ..color = paint.color
          ..strokeWidth = math.max(0.8, r * 0.44)
          ..strokeCap = StrokeCap.round;
        canvas.drawLine(Offset(center.dx - len * 0.7, center.dy + len * 0.5), Offset(center.dx + len * 0.7, center.dy - len * 0.5), stroke);
        break;
      case 'star':
        final o = r * 1.28;
        final n = r * 0.42;
        final path = Path()
          ..moveTo(center.dx, center.dy - o)
          ..lineTo(center.dx + n * 0.75, center.dy - n * 0.75)
          ..lineTo(center.dx + o, center.dy)
          ..lineTo(center.dx + n * 0.75, center.dy + n * 0.75)
          ..lineTo(center.dx, center.dy + o)
          ..lineTo(center.dx - n * 0.75, center.dy + n * 0.75)
          ..lineTo(center.dx - o, center.dy)
          ..lineTo(center.dx - n * 0.75, center.dy - n * 0.75)
          ..close();
        canvas.drawPath(path, paint);
        break;
      case 'circle':
      default:
        canvas.drawCircle(center, r, paint);
        break;
    }
  }

  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawRect(Offset.zero & size, Paint()..color = backgroundColor);
    final densityScale = 1.0 / math.pow(math.max(0.45, density), 0.28);
    final baseR = math.max(0.6, spacing * 0.44 * dotScale * densityScale);
    final animAmp = (waveSpeed * 0.5).clamp(0.0, 1.0);
    final paint = Paint()..isAntiAlias = true;

    for (final p in particles) {
      final breath = animAmp > 0 ? math.sin(elapsed * 1.6 + p.phase) * 0.012 * animAmp : 0.0;
      final px = p.baseX + p.offsetX + breath;
      final py = p.baseY + p.offsetY;
      final cx = primaryRect.left + (px + 1.0) * 0.5 * primaryRect.width;
      final cy = primaryRect.top + (py + 1.0) * 0.5 * primaryRect.height;
      final r = math.max(0.5, baseR * (0.48 + p.density * 0.62) * (1.0 + p.heat * 0.25));
      final shade = (p.tintMix * 0.72 + (1.0 - 2.0 * p.tintMix * 0.72) * p.heat.clamp(0.0, 1.0)).clamp(0.0, 1.0);
      paint.color = Color.lerp(dotPrimary, dotSecondary, shade)!.withValues(alpha: 0.9);
      _drawShape(canvas, Offset(cx, cy), r, paint);

      if (mirrorSide != 'off') {
        double mx = cx;
        double my = cy;
        var fade = 1.0;
        if (mirrorSide == 'bottom') {
          final seam = size.height * 0.62;
          final d = math.max(0.0, seam - cy);
          my = seam + 4.0 + d * 0.62;
          fade = (1.0 - d / math.max(1.0, primaryRect.height * 0.92)).clamp(0.0, 1.0);
        } else if (mirrorSide == 'top') {
          final seam = size.height * 0.38;
          final d = math.max(0.0, cy - seam);
          my = seam - 4.0 - d * 0.62;
          fade = (1.0 - d / math.max(1.0, primaryRect.height * 0.92)).clamp(0.0, 1.0);
        } else if (mirrorSide == 'right') {
          final seam = size.width * 0.56;
          final d = math.max(0.0, seam - cx);
          mx = seam + 4.0 + d * 0.78;
          fade = (1.0 - d / math.max(1.0, primaryRect.width * 0.92)).clamp(0.0, 1.0);
        } else {
          final seam = size.width * 0.44;
          final d = math.max(0.0, cx - seam);
          mx = seam - 4.0 - d * 0.78;
          fade = (1.0 - d / math.max(1.0, primaryRect.width * 0.92)).clamp(0.0, 1.0);
        }
        final ma = mirrorOpacity * fade * 0.85;
        if (ma > 0.04) {
          paint.color = paint.color.withValues(alpha: ma);
          _drawShape(canvas, Offset(mx, my), r * 0.92, paint);
        }
      }
    }
  }

  @override
  bool shouldRepaint(covariant _${name}Painter oldDelegate) => true;
}
`;

  return [{ filename: `${name}.dart`, language: 'dart', label: `${name}.dart`, code }];
}

export function generateBrailleDartFiles(
  config: ArtConfig,
  braille: { id: string; text: string }
): ExportFile[] {
  const sceneId = resolveBrailleSceneId(braille.id);
  const spec = getBrailleSceneSpec(sceneId);
  const name = `${toPascal(braille.id)}DotCanvas`;
  const colors = resolveEffectiveColors(config);
  const rawArt = escapeDartRaw(braille.text);

  const code = `import 'dart:math' as math;
import 'package:flutter/material.dart';

/// Interactive Braille dot artwork for Flutter CustomPainter.
/// Scene: ${spec.label} (${spec.animationName}) · Generated by Lattice Studio.
const String _kBrailleArt = r'''
${rawArt}
''';

class ${name} extends StatefulWidget {
  const ${name}({
    super.key,
    this.dotShape = '${config.dotShape}',
    this.dotScale = ${config.dotScale.toFixed(2)},
    this.invert = ${config.invert ? 'true' : 'false'},
    this.mirrorSide = '${config.mirrorSide}',
    this.mirrorOpacity = ${config.mirrorOpacity.toFixed(2)},
    this.waveSpeed = ${config.waveSpeed.toFixed(2)},
    this.touchRadius = ${config.touchRadius.toFixed(1)},
    this.backgroundColor = const ${hexToDartColor(colors.background)},
    this.dotPrimary = const ${hexToDartColor(colors.dotPrimary)},
    this.dotSecondary = const ${hexToDartColor(colors.dotSecondary)},
  });

  final String dotShape;
  final double dotScale;
  final bool invert;
  final String mirrorSide;
  final double mirrorOpacity;
  final double waveSpeed;
  final double touchRadius;
  final Color backgroundColor;
  final Color dotPrimary;
  final Color dotSecondary;

  @override
  State<${name}> createState() => _${name}State();
}

class _BrailleDot {
  _BrailleDot(this.bx, this.by, this.normX, this.normY);
  final double bx;
  final double by;
  final double normX;
  final double normY;
  double ox = 0.0;
  double oy = 0.0;
  double vx = 0.0;
  double vy = 0.0;
  double heat = 0.0;
}

class _TapWave {
  _TapWave(this.x, this.y, {this.radius = 0.0});
  final double x;
  final double y;
  double radius;
}

List<_BrailleDot> _decodeFromBraille(String art) {
  const bxOffsets = [0, 0, 0, 1, 1, 1, 0, 1];
  const byOffsets = [0, 1, 2, 0, 1, 2, 3, 3];
  final lines = art.replaceAll('\\r\\n', '\\n').split('\\n');
  final rawPts = <Offset>[];
  var maxX = 1.0;
  var maxY = 1.0;

  for (var r = 0; r < lines.length; r++) {
    final runes = lines[r].runes.toList();
    for (var c = 0; c < runes.length; c++) {
      final code = runes[c];
      if (code < 0x2800 || code > 0x28FF) continue;
      final bits = code - 0x2800;
      if (bits == 0) continue;
      for (var b = 0; b < 8; b++) {
        if ((bits & (1 << b)) == 0) continue;
        final x = c * 2.0 + bxOffsets[b];
        final y = r * 4.0 + byOffsets[b];
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
        rawPts.add(Offset(x, y));
      }
    }
  }

  final out = <_BrailleDot>[];
  for (final pt in rawPts) {
    out.add(_BrailleDot(
      (pt.dx / maxX) * 320.0 + 20.0,
      (pt.dy / maxY) * 380.0 + 24.0,
      pt.dx / maxX,
      pt.dy / maxY,
    ));
  }
  return out;
}

class _${name}State extends State<${name}> with SingleTickerProviderStateMixin {
  late final AnimationController _ticker;
  late final List<_BrailleDot> _dots = _decodeFromBraille(_kBrailleArt);
  final List<_TapWave> _waves = [];
  double _elapsed = 0.0;
  double _lastUs = 0.0;
  bool _touching = false;
  double _tx = 180.0;
  double _ty = 215.0;

  @override
  void initState() {
    super.initState();
    _ticker = AnimationController(vsync: this, duration: const Duration(seconds: 60))
      ..addListener(_step)
      ..repeat();
  }

  @override
  void dispose() {
    _ticker.dispose();
    super.dispose();
  }

  void _step() {
    final nowUs = (_ticker.lastElapsedDuration?.inMicroseconds ?? 0).toDouble();
    final dt = _lastUs == 0.0 ? 0.016 : ((nowUs - _lastUs) / 1e6).clamp(0.001, 0.04);
    _lastUs = nowUs;
    final animAmp = (widget.waveSpeed * 0.5).clamp(0.0, 1.0);
    if (animAmp > 0.0) _elapsed += dt;

    for (var i = _waves.length - 1; i >= 0; i--) {
      _waves[i].radius += 220.0 * dt;
      if (_waves[i].radius > 440.0) _waves.removeAt(i);
    }

    final touchR = (widget.touchRadius * 0.58).clamp(36.0, 120.0);
    final damp = math.exp(-5.4 * dt);
    final cool = math.exp(-2.8 * dt);

    for (final d in _dots) {
      d.heat *= cool;
      var ax = -d.ox * 18.0;
      var ay = -d.oy * 18.0;
      final cx = d.bx + d.ox;
      final cy = d.by + d.oy;

      if (_touching) {
        final dx = cx - _tx;
        final dy = cy - _ty;
        final dist = math.sqrt(dx * dx + dy * dy);
        if (dist < touchR && dist > 0.5) {
          final f = (1.0 - dist / touchR);
          ax += (dx / dist) * f * f * 4800.0;
          ay += (dy / dist) * f * f * 4800.0;
          if (f > d.heat) d.heat = f;
        }
      }

      for (final w in _waves) {
        final dx = cx - w.x;
        final dy = cy - w.y;
        final dist = math.sqrt(dx * dx + dy * dy);
        final off = (dist - w.radius).abs();
        if (off < 28.0 && dist > 0.5) {
          final near = 1.0 - off / 28.0;
          ax += (dx / dist) * near * 2800.0;
          ay += (dy / dist) * near * 2800.0;
          if (near > d.heat) d.heat = near;
        }
      }

      d.vx = (d.vx + ax * dt) * damp;
      d.vy = (d.vy + ay * dt) * damp;
      d.ox += d.vx * dt;
      d.oy += d.vy * dt;
    }

    setState(() {});
  }

  void _toLogical(Offset local, Size size, {bool wave = false}) {
    final w = widget.mirrorSide == 'left' || widget.mirrorSide == 'right' ? size.width * 0.56 : size.width;
    final h = widget.mirrorSide == 'top' || widget.mirrorSide == 'bottom' ? size.height * 0.62 : size.height;
    final scale = math.min(w / 360.0, h / 430.0);
    final ox = (size.width - 360.0 * scale) * 0.5;
    final oy = (size.height - 430.0 * scale) * 0.5;
    _tx = (local.dx - ox) / math.max(0.01, scale);
    _ty = (local.dy - oy) / math.max(0.01, scale);
    _touching = true;
    if (wave) {
      if (_waves.length >= 4) _waves.removeAt(0);
      _waves.add(_TapWave(_tx, _ty));
    }
  }

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final size = Size(constraints.maxWidth, constraints.maxHeight);
        return GestureDetector(
          onPanDown: (d) => _toLogical(d.localPosition, size, wave: true),
          onPanUpdate: (d) => _toLogical(d.localPosition, size),
          onPanEnd: (_) => _touching = false,
          onPanCancel: () => _touching = false,
          child: CustomPaint(
            size: size,
            painter: _${name}Painter(
              dots: _dots,
              elapsed: _elapsed,
              waveSpeed: widget.waveSpeed,
              dotShape: widget.dotShape,
              dotScale: widget.dotScale,
              mirrorSide: widget.mirrorSide,
              mirrorOpacity: widget.mirrorOpacity,
              backgroundColor: widget.backgroundColor,
              dotPrimary: widget.dotPrimary,
              dotSecondary: widget.dotSecondary,
            ),
          ),
        );
      },
    );
  }
}

class _${name}Painter extends CustomPainter {
  _${name}Painter({
    required this.dots,
    required this.elapsed,
    required this.waveSpeed,
    required this.dotShape,
    required this.dotScale,
    required this.mirrorSide,
    required this.mirrorOpacity,
    required this.backgroundColor,
    required this.dotPrimary,
    required this.dotSecondary,
  });

  final List<_BrailleDot> dots;
  final double elapsed;
  final double waveSpeed;
  final String dotShape;
  final double dotScale;
  final String mirrorSide;
  final double mirrorOpacity;
  final Color backgroundColor;
  final Color dotPrimary;
  final Color dotSecondary;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawRect(Offset.zero & size, Paint()..color = backgroundColor);
    final isVert = mirrorSide == 'left' || mirrorSide == 'right';
    final isHoriz = mirrorSide == 'top' || mirrorSide == 'bottom';
    final boxW = isVert ? size.width * 0.56 : size.width;
    final boxH = isHoriz ? size.height * 0.62 : size.height;
    final scale = math.min(boxW / 360.0, boxH / 430.0);
    final originX = mirrorSide == 'right' ? 0.0 : mirrorSide == 'left' ? size.width - 360.0 * scale : (size.width - 360.0 * scale) * 0.5;
    final originY = mirrorSide == 'bottom' ? 0.0 : mirrorSide == 'top' ? size.height - 430.0 * scale : (size.height - 430.0 * scale) * 0.5;
    final s = math.max(1.2, 3.1 * dotScale * scale);
    final animAmp = (waveSpeed * 0.5).clamp(0.0, 1.0);
    final paint = Paint()..isAntiAlias = true;

    for (final d in dots) {
      final breath = animAmp > 0 ? math.sin(elapsed * 2.0 + d.normY * 4.0) * 1.1 * animAmp : 0.0;
      final cx = originX + (d.bx + d.ox + breath) * scale;
      final cy = originY + (d.by + d.oy) * scale;
      paint.color = Color.lerp(dotPrimary, dotSecondary, d.heat.clamp(0.0, 1.0))!;
      if (dotShape == 'circle') {
        canvas.drawCircle(Offset(cx, cy), s * 0.5, paint);
      } else {
        canvas.drawRect(Rect.fromCenter(center: Offset(cx, cy), width: s, height: s), paint);
      }

      if (mirrorSide != 'off') {
        var mx = cx;
        var my = cy;
        var fade = 1.0;
        if (mirrorSide == 'bottom') {
          final seam = size.height * 0.62;
          final dist = math.max(0.0, seam - cy);
          my = seam + 4.0 + dist * 0.62;
          fade = (1.0 - dist / math.max(1.0, boxH)).clamp(0.0, 1.0);
        } else if (mirrorSide == 'top') {
          final seam = size.height * 0.38;
          final dist = math.max(0.0, cy - seam);
          my = seam - 4.0 - dist * 0.62;
          fade = (1.0 - dist / math.max(1.0, boxH)).clamp(0.0, 1.0);
        } else if (mirrorSide == 'right') {
          final seam = size.width * 0.56;
          final dist = math.max(0.0, seam - cx);
          mx = seam + 4.0 + dist * 0.78;
          fade = (1.0 - dist / math.max(1.0, boxW)).clamp(0.0, 1.0);
        } else {
          final seam = size.width * 0.44;
          final dist = math.max(0.0, cx - seam);
          mx = seam - 4.0 - dist * 0.78;
          fade = (1.0 - dist / math.max(1.0, boxW)).clamp(0.0, 1.0);
        }
        final ma = mirrorOpacity * fade * 0.85;
        if (ma > 0.04) {
          paint.color = paint.color.withValues(alpha: ma);
          if (dotShape == 'circle') {
            canvas.drawCircle(Offset(mx, my), s * 0.46, paint);
          } else {
            canvas.drawRect(Rect.fromCenter(center: Offset(mx, my), width: s * 0.92, height: s * 0.92), paint);
          }
        }
      }
    }
  }

  @override
  bool shouldRepaint(covariant _${name}Painter oldDelegate) => true;
}
`;

  return [{ filename: `${name}.dart`, language: 'dart', label: `${name}.dart`, code }];
}
