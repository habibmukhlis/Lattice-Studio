import 'dart:math' as math;
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/scheduler.dart';
import 'package:material_ui/material_ui.dart';

import '../engine/particles.dart';
import '../engine/types.dart';

const int kShadeBuckets = 12;

class _RenderScratch {
  int capacity = 0;
  Float32List projCx = Float32List(0);
  Float32List projCy = Float32List(0);
  Float32List projRad = Float32List(0);
  Float32List projDepth = Float32List(0);
  Float32List projLight = Float32List(0);
  final List<List<int>> bucketLists =
      List<List<int>>.generate(kShadeBuckets, (_) => <int>[]);
  final List<int> shadowIndices = <int>[];

  void ensure(int n) {
    if (n <= capacity) return;
    capacity = math.max(n, 4096);
    projCx = Float32List(capacity);
    projCy = Float32List(capacity);
    projRad = Float32List(capacity);
    projDepth = Float32List(capacity);
    projLight = Float32List(capacity);
  }
}

void _appendShapePath(
  Path path,
  DotShape shape,
  double cx,
  double cy,
  double rad,
  Particle p,
) {
  switch (shape) {
    case DotShape.square:
      final s = rad * 1.62;
      path.addRect(Rect.fromLTWH(cx - s * 0.5, cy - s * 0.5, s, s));
      break;
    case DotShape.diamond:
      final d = rad * 1.18;
      path.moveTo(cx, cy - d);
      path.lineTo(cx + d, cy);
      path.lineTo(cx, cy + d);
      path.lineTo(cx - d, cy);
      path.close();
      break;
    case DotShape.triangle:
      final r = rad * 1.24;
      path.moveTo(cx, cy - r);
      path.lineTo(cx + r * 0.92, cy + r * 0.72);
      path.lineTo(cx - r * 0.92, cy + r * 0.72);
      path.close();
      break;
    case DotShape.star:
      final outer = rad * 1.28;
      final inner = rad * 0.42;
      path.moveTo(cx, cy - outer);
      path.lineTo(cx + inner * 0.75, cy - inner * 0.75);
      path.lineTo(cx + outer, cy);
      path.lineTo(cx + inner * 0.75, cy + inner * 0.75);
      path.lineTo(cx, cy + outer);
      path.lineTo(cx - inner * 0.75, cy + inner * 0.75);
      path.lineTo(cx - outer, cy);
      path.lineTo(cx - inner * 0.75, cy - inner * 0.75);
      path.close();
      break;
    case DotShape.ring:
      final r = math.max(0.95, rad * 1.05);
      path.addOval(Rect.fromCircle(center: Offset(cx, cy), radius: r));
      break;
    case DotShape.cross:
      final arm = rad * 1.18;
      path.moveTo(cx - arm, cy);
      path.lineTo(cx + arm, cy);
      path.moveTo(cx, cy - arm);
      path.lineTo(cx, cy + arm);
      break;
    case DotShape.line:
      final len = rad * 1.55;
      final ang = math.atan2(p.normalX, -p.normalY) + p.jitter * 0.25;
      final dx = math.cos(ang) * len;
      final dy = math.sin(ang) * len;
      path.moveTo(cx - dx, cy - dy);
      path.lineTo(cx + dx, cy + dy);
      break;
    case DotShape.circle:
      path.addOval(Rect.fromCircle(center: Offset(cx, cy), radius: rad));
      break;
  }
}

/// Pure 3D-aware [CustomPainter] porting `renderParticlesToCanvas` from
/// `src/engine/particles.ts`.
///
/// Supports all 8 [DotShape] values, perspective tilt, Lambertian relief
/// lighting, cast shadow depth layer, 12-bucket shade batching, and directional
/// [MirrorSide] reflections with atmospheric fade.
class ProceduralParticlePainter extends CustomPainter {
  ProceduralParticlePainter({
    required this.particles,
    required this.config,
    required this.getElapsed,
    required this.getTiltX,
    required this.getTiltY,
    required Listenable repaint,
  }) : _scratch = _RenderScratch(),
       super(repaint: repaint);

  final List<Particle> particles;
  final ArtConfig config;
  final double Function() getElapsed;
  final double Function() getTiltX;
  final double Function() getTiltY;
  final _RenderScratch _scratch;

  @override
  void paint(Canvas canvas, Size size) {
    final width = size.width;
    final height = size.height;
    if (width <= 0 || height <= 0) return;

    final colors = resolveEffectiveColorsFromConfig(config);
    final bg = parseHexRgb(colors.background);
    final c1 = parseHexRgb(colors.dotPrimary);
    final c2 = parseHexRgb(colors.dotSecondary);

    final bgPaint = Paint()
      ..style = PaintingStyle.fill
      ..color = Color.fromRGBO(bg.r, bg.g, bg.b, 1.0);
    canvas.drawRect(Offset.zero & size, bgPaint);

    final count = particles.length;
    if (count == 0) return;

    final elapsed = getElapsed();
    final tiltX = getTiltX();
    final tiltY = getTiltY();

    _scratch.ensure(count);
    for (var b = 0; b < kShadeBuckets; b++) {
      _scratch.bucketLists[b].clear();
    }
    _scratch.shadowIndices.clear();

    final mirrorSide = config.mirrorSide;
    final mirrorOpacity = config.mirrorOpacity.clamp(0.15, 1.0).toDouble();
    final layout = getMirrorLayout(width, height, mirrorSide);
    final halfW = layout.drawW * 0.5;
    final halfH = layout.drawH * 0.5;
    final sizeRatio = mirrorSide == MirrorSide.off
        ? 1.0
        : math.min(
            layout.drawW / math.max(1.0, width),
            layout.drawH / math.max(1.0, height),
          );

    final densityFactor = config.density.clamp(0.25, 2.4).toDouble();
    final densityRadiusScale =
        1.0 / math.pow(math.max(0.45, densityFactor), 0.28).toDouble();
    final baseRadius = math.max(
      0.55,
      config.spacing *
          0.44 *
          config.dotScale *
          densityRadiusScale *
          (0.35 + 0.65 * sizeRatio),
    );
    final dispersal = config.dispersal;
    final depth3d = config.depth3d.clamp(0.0, 1.0).toDouble();
    final waveSpeed = math.max(0.0, config.waveSpeed);
    final animAmp = math.min(1.0, waveSpeed * 0.5);
    final animRate = animAmp > 0 ? 0.35 + animAmp * 1.15 : 0.0;

    final yaw = tiltX * 0.34 * depth3d;
    final pitch = -tiltY * 0.28 * depth3d;
    final cosY = math.cos(yaw);
    final sinY = math.sin(yaw);
    final cosP = math.cos(pitch);
    final sinP = math.sin(pitch);
    const fov = 3.15;
    final zScale = 0.56 * depth3d;

    const lx = -0.52;
    const ly = -0.56;
    const lz = 0.64;

    final drawShadows =
        depth3d > 0.22 &&
        count <= 5200 &&
        (config.dotShape != DotShape.star || count <= 3200);
    final shadowOffX = 2.2 + depth3d * 4.8 + tiltX * 2.0 * depth3d;
    final shadowOffY = 2.8 + depth3d * 5.8 + tiltY * 2.0 * depth3d;

    final projCx = _scratch.projCx;
    final projCy = _scratch.projCy;
    final projRad = _scratch.projRad;
    final projDepth = _scratch.projDepth;
    final projLight = _scratch.projLight;
    final bucketLists = _scratch.bucketLists;
    final shadowIndices = _scratch.shadowIndices;

    for (var i = 0; i < count; i++) {
      final p = particles[i];
      final shown = p.shown ?? 1.0;
      if (shown <= 0.04) continue;

      final restX = p.poseX ?? p.baseX;
      final restY = p.poseY ?? p.baseY;
      final px = restX + p.offsetX;
      final py = restY + p.offsetY;
      final pz = (p.baseZ + p.offsetZ) * zScale;

      var rx = px;
      var ry = py;
      var rz = pz;
      var persp = 1.0;
      var depthNorm = 0.5;
      var light = 1.0;

      if (depth3d > 0.01) {
        final x1 = px * cosY + pz * sinY;
        final z1 = -px * sinY + pz * cosY;
        final y2 = py * cosP - z1 * sinP;
        final z2 = py * sinP + z1 * cosP;
        rx = x1;
        ry = y2;
        rz = z2;
        final denom = math.max(1.2, fov - rz);
        persp = fov / denom;
        depthNorm = ((rz + 0.55) / 1.1).clamp(0.0, 1.0).toDouble();

        final nSq = (p.normalX * p.normalX + p.normalY * p.normalY)
            .clamp(0.0, 0.95)
            .toDouble();
        final nz = math.sqrt(math.max(0.05, 1.0 - nSq));
        final ndl = math.max(0.0, p.normalX * lx + p.normalY * ly + nz * lz);
        light = 0.72 + ndl * 0.54;
      }

      final cx = layout.drawX + (rx * persp + 1.0) * halfW;
      final cy = layout.drawY + (ry * persp + 1.0) * halfH;
      if (cx < -10 || cx > width + 10 || cy < -10 || cy > height + 10) continue;

      final heat = p.heat ?? 0.0;
      final heatBoost = 1.0 + math.min(0.38, heat * 0.28);
      final shimmer = animAmp > 0
          ? 1.0 -
                0.05 * animAmp +
                0.05 * animAmp * math.sin(elapsed * animRate * 1.8 + p.phase)
          : 1.0;
      final dispersalScale = dispersal > 0.65
          ? 0.64 + (p.grainScale - 0.58) * 0.72
          : 1.0 - dispersal * 0.22 + (p.grainScale - 1.0) * dispersal * 0.58;
      final depthRadBoost = depth3d > 0.01 ? 0.84 + depthNorm * 0.34 : 1.0;
      final rad = math.max(
        0.5,
        baseRadius *
            (0.48 + p.density * 0.62) *
            shimmer *
            dispersalScale *
            persp *
            depthRadBoost *
            heatBoost *
            (0.35 + shown * 0.65),
      );

      projCx[i] = cx;
      projCy[i] = cy;
      projRad[i] = rad;
      projDepth[i] = depthNorm;
      projLight[i] = light;

      final baseTone = p.tone ?? p.tintMix * 0.72;
      final warmth = math.min(1.0, heat);
      final rawShade = baseTone + (1.0 - 2.0 * baseTone) * warmth;
      final shade = applyContrastTone(rawShade, config.contrast);
      final sIdx = (shade * (kShadeBuckets - 1))
          .round()
          .clamp(0, kShadeBuckets - 1);
      bucketLists[sIdx].add(i);

      if (drawShadows && depthNorm > 0.48 && p.density > 0.38 && shown > 0.5) {
        shadowIndices.add(i);
      }
    }

    final shape = config.dotShape;
    final isStroked =
        shape == DotShape.ring ||
        shape == DotShape.cross ||
        shape == DotShape.line;

    final paint = Paint()
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round
      ..style = isStroked ? PaintingStyle.stroke : PaintingStyle.fill;

    // Soft cast depth shadow layer beneath elevated foreground particles
    if (shadowIndices.isNotEmpty) {
      final shadowAlpha = math.min(0.2, 0.06 + depth3d * 0.14);
      paint
        ..color = Color.fromRGBO(
          (bg.r * 0.72).round().clamp(0, 255),
          (bg.g * 0.74).round().clamp(0, 255),
          (bg.b * 0.72).round().clamp(0, 255),
          shadowAlpha,
        )
        ..strokeWidth = math.max(0.85, baseRadius * 0.4);
      final shadowShape =
          (shape == DotShape.line ||
              shape == DotShape.cross ||
              shape == DotShape.ring)
          ? shape
          : (shape == DotShape.square ? DotShape.square : DotShape.circle);
      final shadowPath = Path();
      for (var k = 0; k < shadowIndices.length; k++) {
        final i = shadowIndices[k];
        final lift = 0.42 + projDepth[i] * 0.78;
        _appendShapePath(
          shadowPath,
          shadowShape,
          projCx[i] + shadowOffX * lift,
          projCy[i] + shadowOffY * lift,
          projRad[i] * 0.9,
          particles[i],
        );
      }
      canvas.drawPath(shadowPath, paint);
    }

    final baseLayerAlpha = dispersal > 0.5 ? 0.82 : 0.94;
    paint.strokeWidth = math.max(
      0.8,
      baseRadius * (shape == DotShape.line ? 0.46 : 0.36),
    );

    // 12-shade batched ink -> accent gradient LUT
    for (var s = 0; s < kShadeBuckets; s++) {
      final idxs = bucketLists[s];
      if (idxs.isEmpty) continue;
      final t = s / (kShadeBuckets - 1);
      final r = (c1.r + (c2.r - c1.r) * t).round().clamp(0, 255);
      final g = (c1.g + (c2.g - c1.g) * t).round().clamp(0, 255);
      final b = (c1.b + (c2.b - c1.b) * t).round().clamp(0, 255);
      final toneWeight = 1.0 - t * 0.14;
      final alpha = computeExposureAlpha(
        baseLayerAlpha * toneWeight,
        config.contrast,
        config.dotScale,
      );
      paint.color = Color.fromRGBO(r, g, b, alpha);

      final bucketPath = Path();
      for (var k = 0; k < idxs.length; k++) {
        final i = idxs[k];
        _appendShapePath(
          bucketPath,
          shape,
          projCx[i],
          projCy[i],
          projRad[i] * (0.9 + projLight[i] * 0.1),
          particles[i],
        );
      }
      canvas.drawPath(bucketPath, paint);
    }

    // Optional directional Reflection / Mirror plane
    if (mirrorSide != MirrorSide.off && layout.seamAxis != SeamAxis.none) {
      final mirrorRect = Rect.fromLTWH(
        layout.mirrorX,
        layout.mirrorY,
        layout.mirrorW,
        layout.mirrorH,
      );
      canvas.save();
      canvas.clipRect(mirrorRect);

      final seam = layout.seamPos;
      final mScale = layout.mirrorScale;
      final mirrorAlpha = math.min(
        0.95,
        computeExposureAlpha(
          mirrorOpacity * 0.86,
          config.contrast,
          config.dotScale,
        ),
      );
      paint.strokeWidth = math.max(
        0.75,
        baseRadius * (shape == DotShape.line ? 0.44 : 0.34),
      );

      for (var s = 0; s < kShadeBuckets; s++) {
        final idxs = bucketLists[s];
        if (idxs.isEmpty) continue;
        final t = s / (kShadeBuckets - 1);
        final r = (c1.r + (c2.r - c1.r) * t).round().clamp(0, 255);
        final g = (c1.g + (c2.g - c1.g) * t).round().clamp(0, 255);
        final b = (c1.b + (c2.b - c1.b) * t).round().clamp(0, 255);
        paint.color = Color.fromRGBO(r, g, b, mirrorAlpha);

        final mirrorPath = Path();
        for (var k = 0; k < idxs.length; k++) {
          final i = idxs[k];
          var mx = projCx[i];
          var my = projCy[i];
          if (mirrorSide == MirrorSide.bottom) {
            final d = math.max(0.0, seam - projCy[i]);
            final ripple = animAmp > 0
                ? math.sin(d * 0.14 - elapsed * animRate * 2.1) *
                      (1.2 + d * 0.03) *
                      animAmp
                : 0.0;
            mx = projCx[i] + ripple;
            my = seam + 4 + d * mScale;
          } else if (mirrorSide == MirrorSide.top) {
            final d = math.max(0.0, projCy[i] - seam);
            final ripple = animAmp > 0
                ? math.sin(d * 0.14 - elapsed * animRate * 2.1) *
                      (1.2 + d * 0.03) *
                      animAmp
                : 0.0;
            mx = projCx[i] + ripple;
            my = seam - 4 - d * mScale;
          } else if (mirrorSide == MirrorSide.right) {
            final d = math.max(0.0, seam - projCx[i]);
            final ripple = animAmp > 0
                ? math.sin(d * 0.14 - elapsed * animRate * 2.1) *
                      (1.2 + d * 0.03) *
                      animAmp
                : 0.0;
            mx = seam + 4 + d * mScale;
            my = projCy[i] + ripple;
          } else {
            final d = math.max(0.0, projCx[i] - seam);
            final ripple = animAmp > 0
                ? math.sin(d * 0.14 - elapsed * animRate * 2.1) *
                      (1.2 + d * 0.03) *
                      animAmp
                : 0.0;
            mx = seam - 4 - d * mScale;
            my = projCy[i] + ripple;
          }
          _appendShapePath(
            mirrorPath,
            shape,
            mx,
            my,
            projRad[i] * 0.92,
            particles[i],
          );
        }
        canvas.drawPath(mirrorPath, paint);
      }

      // Smooth atmospheric fade dissolving reflection into the background
      final Offset gradFrom;
      final Offset gradTo;
      switch (mirrorSide) {
        case MirrorSide.bottom:
          gradFrom = Offset(0, seam);
          gradTo = Offset(0, height);
          break;
        case MirrorSide.top:
          gradFrom = Offset(0, seam);
          gradTo = const Offset(0, 0);
          break;
        case MirrorSide.right:
          gradFrom = Offset(seam, 0);
          gradTo = Offset(width, 0);
          break;
        case MirrorSide.left:
          gradFrom = Offset(seam, 0);
          gradTo = const Offset(0, 0);
          break;
        case MirrorSide.off:
          gradFrom = Offset.zero;
          gradTo = Offset.zero;
          break;
      }
      final nearFade = math.max(0.06, 0.42 - mirrorOpacity * 0.34);
      final midFade = (0.72 - mirrorOpacity * 0.22).clamp(0.0, 1.0).toDouble();
      final fadePaint = Paint()
        ..style = PaintingStyle.fill
        ..shader = ui.Gradient.linear(
          gradFrom,
          gradTo,
          <Color>[
            Color.fromRGBO(bg.r, bg.g, bg.b, nearFade),
            Color.fromRGBO(bg.r, bg.g, bg.b, midFade),
            Color.fromRGBO(bg.r, bg.g, bg.b, 0.98),
          ],
          const <double>[0.0, 0.7, 1.0],
        );
      canvas.drawRect(mirrorRect, fadePaint);
      canvas.restore();

      // Subtle mirror horizon hairline
      final hairlinePaint = Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.0
        ..color = Color.fromRGBO(c2.r, c2.g, c2.b, 0.18);
      if (layout.seamAxis == SeamAxis.horizontal) {
        canvas.drawLine(
          Offset(width * 0.08, seam + 0.5),
          Offset(width * 0.92, seam + 0.5),
          hairlinePaint,
        );
      } else {
        canvas.drawLine(
          Offset(seam + 0.5, height * 0.08),
          Offset(seam + 0.5, height * 0.92),
          hairlinePaint,
        );
      }
    }
  }

  @override
  bool shouldRepaint(covariant ProceduralParticlePainter oldDelegate) {
    return oldDelegate.particles != particles || oldDelegate.config != config;
  }
}

/// Interactive Flutter widget driving [ProceduralParticlePainter] with a
/// 60fps [Ticker], damped pointer parallax tilt, and expanding tap waves.
class ProceduralCanvas extends StatefulWidget {
  const ProceduralCanvas({
    super.key,
    required this.config,
    this.customField,
    this.maxParticles,
  });

  final ArtConfig config;
  final CustomFieldData? customField;
  final int? maxParticles;

  @override
  State<ProceduralCanvas> createState() => _ProceduralCanvasState();
}

class _ProceduralCanvasState extends State<ProceduralCanvas>
    with SingleTickerProviderStateMixin {
  late final Ticker _ticker;
  final PointerState _pointer = PointerState();
  final ValueNotifier<int> _frame = ValueNotifier<int>(0);

  List<Particle> _particles = <Particle>[];
  Size _lastSize = Size.zero;
  Duration? _lastTick;
  double _elapsed = 0.0;
  double _lastPointerTime = 0.0;

  @override
  void initState() {
    super.initState();
    _ticker = createTicker(_onTick);
    if (widget.config.playing) {
      _ticker.start();
    }
  }

  @override
  void didUpdateWidget(covariant ProceduralCanvas oldWidget) {
    super.didUpdateWidget(oldWidget);
    final oldCfg = oldWidget.config;
    final newCfg = widget.config;
    final needsRebuild =
        oldCfg.preset != newCfg.preset ||
        oldCfg.spacing != newCfg.spacing ||
        oldCfg.density != newCfg.density ||
        oldCfg.seed != newCfg.seed ||
        oldCfg.qualityCap != newCfg.qualityCap ||
        oldWidget.customField != widget.customField ||
        oldWidget.maxParticles != widget.maxParticles;

    if (needsRebuild && _lastSize.width > 0 && _lastSize.height > 0) {
      _rebuildParticles(_lastSize, triggerIntro: oldCfg.preset != newCfg.preset);
    }

    if (newCfg.playing && !_ticker.isActive) {
      _lastTick = null;
      _ticker.start();
    } else if (!newCfg.playing && _ticker.isActive) {
      _ticker.stop();
      _lastTick = null;
    }

    _frame.value++;
  }

  @override
  void dispose() {
    _ticker.dispose();
    _frame.dispose();
    super.dispose();
  }

  void _rebuildParticles(Size size, {bool triggerIntro = false}) {
    _lastSize = size;
    final cap = widget.maxParticles ?? widget.config.qualityCap.limit;
    _particles = buildParticles(
      widget.config,
      size.width,
      size.height,
      customField: widget.customField,
      maxParticles: cap,
    );
    poseParticles(
      _particles,
      widget.config.preset,
      0.0,
      hasCustomField: widget.customField != null,
    );
    if (triggerIntro) {
      triggerParticleIntro(
        _particles,
        widget.config.preset,
        hasCustomField: widget.customField != null,
      );
    }
  }

  void _onTick(Duration now) {
    if (!widget.config.playing) return;
    final prev = _lastTick;
    _lastTick = now;
    final dt = prev == null
        ? 1 / 60.0
        : ((now - prev).inMicroseconds / 1000000.0).clamp(0.001, 0.05);
    _elapsed += dt;

    if (_particles.isNotEmpty && _lastSize.width > 0 && _lastSize.height > 0) {
      stepParticles(
        _particles,
        _pointer,
        widget.config,
        _lastSize.width,
        _lastSize.height,
        dt,
        _elapsed,
        hasCustomField: widget.customField != null,
      );
      _frame.value++;
    }
  }

  ({double nx, double ny}) _toNormalized(Offset local) {
    final layout = getMirrorLayout(
      _lastSize.width,
      _lastSize.height,
      widget.config.mirrorSide,
    );
    final w = math.max(1.0, layout.drawW);
    final h = math.max(1.0, layout.drawH);
    final nx = ((local.dx - layout.drawX) / w) * 2.0 - 1.0;
    final ny = ((local.dy - layout.drawY) / h) * 2.0 - 1.0;
    return (nx: nx, ny: ny);
  }

  void _updatePointer(Offset local, {bool active = true}) {
    final n = _toNormalized(local);
    final now = _elapsed;
    final dt = math.max(0.016, now - _lastPointerTime);
    _lastPointerTime = now;
    _pointer.vx = ((n.nx - _pointer.nx) / dt).clamp(-6.0, 6.0);
    _pointer.vy = ((n.ny - _pointer.ny) / dt).clamp(-6.0, 6.0);
    _pointer.nx = n.nx;
    _pointer.ny = n.ny;
    _pointer.active = active;
  }

  void _handlePointerDown(PointerDownEvent event) {
    _updatePointer(event.localPosition, active: true);
    _pointer.burst = 1.0;
    _pointer.burstX = _pointer.nx;
    _pointer.burstY = _pointer.ny;
    _pointer.waves.add(
      ParticleWave(x: _pointer.nx, y: _pointer.ny, power: 1.0, radius: 0.0),
    );
    if (_pointer.waves.length > 6) {
      _pointer.waves.removeAt(0);
    }
    _frame.value++;
  }

  void _handlePointerMove(PointerEvent event) {
    _updatePointer(event.localPosition, active: true);
  }

  void _handlePointerExit() {
    _pointer.active = false;
    _pointer.vx = 0.0;
    _pointer.vy = 0.0;
  }

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final size = Size(
          constraints.maxWidth.isFinite ? constraints.maxWidth : 400.0,
          constraints.maxHeight.isFinite ? constraints.maxHeight : 400.0,
        );
        if ((size.width - _lastSize.width).abs() > 0.5 ||
            (size.height - _lastSize.height).abs() > 0.5 ||
            _particles.isEmpty) {
          _rebuildParticles(size);
        }

        return MouseRegion(
          onHover: _handlePointerMove,
          onExit: (_) => _handlePointerExit(),
          child: Listener(
            behavior: HitTestBehavior.opaque,
            onPointerDown: _handlePointerDown,
            onPointerMove: _handlePointerMove,
            onPointerUp: (_) => _handlePointerExit(),
            onPointerCancel: (_) => _handlePointerExit(),
            child: RepaintBoundary(
              child: CustomPaint(
                size: size,
                painter: ProceduralParticlePainter(
                  particles: _particles,
                  config: widget.config,
                  getElapsed: () => _elapsed,
                  getTiltX: () => _pointer.tiltX,
                  getTiltY: () => _pointer.tiltY,
                  repaint: _frame,
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}
