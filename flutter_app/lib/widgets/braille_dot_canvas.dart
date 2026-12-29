import 'dart:math' as math;
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/scheduler.dart';
import 'package:material_ui/material_ui.dart';

import '../engine/braille_dot_engine.dart';
import '../engine/braille_library.dart';
import '../engine/particles.dart';
import '../engine/types.dart';

const int _kShadeSteps = 12;
const int _kAlphaTiers = 3;
const List<double> _kAlphaTierBases = [0.34, 0.66, 0.94];
const int _kTotalBuckets = _kShadeSteps * _kAlphaTiers;

class _BrailleRenderScratch {
  int capacity = 0;
  Float32List alphaScratch = Float32List(0);
  Float32List projX = Float32List(0);
  Float32List projY = Float32List(0);
  Float32List projSize = Float32List(0);
  final List<List<int>> buckets =
      List<List<int>>.generate(_kTotalBuckets, (_) => <int>[]);

  void ensure(int needed) {
    if (needed <= capacity) return;
    capacity = math.max(needed, 4096);
    alphaScratch = Float32List(capacity);
    projX = Float32List(capacity);
    projY = Float32List(capacity);
    projSize = Float32List(capacity);
  }
}

void _drawBrailleShape(
  Path path,
  DotShape shape,
  double cx,
  double cy,
  double size,
) {
  final r = size * 0.5;
  switch (shape) {
    case DotShape.circle:
      path.addOval(Rect.fromCircle(center: Offset(cx, cy), radius: r));
      break;
    case DotShape.diamond:
      path.moveTo(cx, cy - r * 1.15);
      path.lineTo(cx + r * 1.15, cy);
      path.lineTo(cx, cy + r * 1.15);
      path.lineTo(cx - r * 1.15, cy);
      path.close();
      break;
    case DotShape.triangle:
      path.moveTo(cx, cy - r * 1.2);
      path.lineTo(cx + r * 1.1, cy + r * 0.9);
      path.lineTo(cx - r * 1.1, cy + r * 0.9);
      path.close();
      break;
    case DotShape.star:
      final o = r * 1.24;
      final inn = r * 0.42;
      path.moveTo(cx, cy - o);
      path.lineTo(cx + inn * 0.75, cy - inn * 0.75);
      path.lineTo(cx + o, cy);
      path.lineTo(cx + inn * 0.75, cy + inn * 0.75);
      path.lineTo(cx, cy + o);
      path.lineTo(cx - inn * 0.75, cy + inn * 0.75);
      path.lineTo(cx - o, cy);
      path.lineTo(cx - inn * 0.75, cy - inn * 0.75);
      path.close();
      break;
    case DotShape.ring:
      path.addOval(
        Rect.fromCircle(center: Offset(cx, cy), radius: math.max(0.8, r * 0.95)),
      );
      break;
    case DotShape.cross:
      path.moveTo(cx - r * 1.1, cy);
      path.lineTo(cx + r * 1.1, cy);
      path.moveTo(cx, cy - r * 1.1);
      path.lineTo(cx, cy + r * 1.1);
      break;
    case DotShape.line:
      path.moveTo(cx - r, cy + r);
      path.lineTo(cx + r, cy - r);
      break;
    case DotShape.square:
      path.addRect(Rect.fromLTWH(cx - r, cy - r, size, size));
      break;
  }
}

/// CustomPainter porting `renderBrailleDots` from `src/engine/brailleDotEngine.ts`.
///
/// Renders into 12 shades × 3 alpha tiers (36 buckets), supporting all 8
/// [DotShape] values, decoupled scale/contrast/exposure, deterministic density
/// thinning and micro-stipple, 3D tilt/relief shadows, and mirror reflections.
class BrailleDotPainter extends CustomPainter {
  BrailleDotPainter({
    required this.state,
    required this.config,
    required this.getTiltX,
    required this.getTiltY,
    required Listenable repaint,
  }) : _scratch = _BrailleRenderScratch(),
       super(repaint: repaint);

  final BrailleDotState state;
  final ArtConfig config;
  final double Function() getTiltX;
  final double Function() getTiltY;
  final _BrailleRenderScratch _scratch;

  @override
  void paint(Canvas canvas, Size size) {
    final width = size.width;
    final height = size.height;
    if (width <= 0 || height <= 0) return;

    final colors = resolveEffectiveColorsFromConfig(config);
    final bg = parseHexRgb(colors.background);
    final c2 = parseHexRgb(colors.dotSecondary);

    final bgPaint = Paint()
      ..style = PaintingStyle.fill
      ..color = Color.fromRGBO(bg.r, bg.g, bg.b, 1.0);
    canvas.drawRect(Offset.zero & size, bgPaint);

    final count = state.count;
    if (count == 0) return;

    final densityFactor = config.density.clamp(0.25, 2.4).toDouble();
    final emitMicro = densityFactor > 1.02;
    final extraFrac = emitMicro
        ? math.min(1.0, (densityFactor - 1.0) / 1.4)
        : 0.0;
    _scratch.ensure(emitMicro ? count * 2 : count);

    final mirrorSide = config.mirrorSide;
    final mirrorOpacity = config.mirrorOpacity.clamp(0.15, 1.0).toDouble();
    final depth3d = config.depth3d.clamp(0.0, 1.0).toDouble();
    final tiltX = getTiltX();
    final tiltY = getTiltY();

    final vt = getBrailleViewportTransform(width, height, mirrorSide);
    final scaleFactor = (config.dotScale / 0.78).clamp(0.42, 1.55).toDouble();
    final cellPx = state.cell * vt.scale;
    final rawDot = cellPx * kBrailleDotFill * scaleFactor;
    final dotSize = math.max(0.45, math.min(cellPx * 1.22, rawDot));
    final shape = config.dotShape;
    final isStroked =
        shape == DotShape.ring ||
        shape == DotShape.cross ||
        shape == DotShape.line;

    final shadeRgb = List<({int r, int g, int b})>.generate(
      _kShadeSteps,
      (s) => mixHexRgb(
        colors.dotPrimary,
        colors.dotSecondary,
        s / (_kShadeSteps - 1),
      ),
    );
    for (var b = 0; b < _kTotalBuckets; b++) {
      _scratch.buckets[b].clear();
    }

    final yaw = tiltX * 0.34 * depth3d;
    final pitch = -tiltY * 0.28 * depth3d;
    final cosY = math.cos(yaw);
    final sinY = math.sin(yaw);
    final cosP = math.cos(pitch);
    final sinP = math.sin(pitch);
    const fov = 3.15;
    final zScale = 0.48 * depth3d;
    const halfCW = kBrailleCanvasW * 0.5;
    const halfCH = kBrailleCanvasH * 0.5;

    final thinDensity = densityFactor < 0.995;
    final microOffset = cellPx * 0.42;

    final alphaScratch = _scratch.alphaScratch;
    final projX = _scratch.projX;
    final projY = _scratch.projY;
    final projSize = _scratch.projSize;
    final buckets = _scratch.buckets;

    for (var i = 0; i < count; i++) {
      if (thinDensity && state.quirk[i] > densityFactor) {
        alphaScratch[i] = 0.0;
        continue;
      }
      final atX = state.x[i] + state.offX[i];
      final atY = state.y[i] + state.offY[i];
      final edge = math
          .min(atY / 10.0, (kBrailleCanvasH - atY) / 14.0)
          .clamp(0.0, 1.0)
          .toDouble();
      final a = state.alpha[i] * state.shown[i] * edge;
      if (a <= 0.04) {
        alphaScratch[i] = 0.0;
        continue;
      }
      alphaScratch[i] = a;

      var lx = atX;
      var ly = atY;
      var persp = 1.0;
      var depthSize = 1.0;
      if (depth3d > 0.01) {
        final nx = (atX - halfCW) / halfCW;
        final ny = (atY - halfCH) / halfCH;
        final pz = state.baseZ[i] * zScale;
        final x1 = nx * cosY + pz * sinY;
        final z1 = -nx * sinY + pz * cosY;
        final y2 = ny * cosP - z1 * sinP;
        final z2 = ny * sinP + z1 * cosP;
        final denom = math.max(1.2, fov - z2);
        persp = fov / denom;
        final depthNorm = ((z2 + 0.55) / 1.1).clamp(0.0, 1.0).toDouble();
        depthSize = 0.86 + depthNorm * 0.28;
        lx = halfCW + x1 * persp * halfCW;
        ly = halfCH + y2 * persp * halfCH;
      }

      final px = vt.originX + lx * vt.scale;
      final py = vt.originY + ly * vt.scale;
      final boost = 1.0 + math.min(0.42, state.heat[i] * 0.28);
      final sz = dotSize * boost * persp * depthSize;

      projX[i] = px;
      projY[i] = py;
      projSize[i] = sz;

      final warmth = math.min(1.0, state.heat[i]);
      final rawShade = state.tone[i] + (1.0 - 2.0 * state.tone[i]) * warmth;
      final shade = applyContrastTone(rawShade, config.contrast);
      final sIdx = (shade * (_kShadeSteps - 1))
          .round()
          .clamp(0, _kShadeSteps - 1);
      final tier = a < 0.45 ? 0 : (a < 0.78 ? 1 : 2);
      final bucketIdx = tier * _kShadeSteps + sIdx;
      buckets[bucketIdx].add(i);

      if (emitMicro && state.quirk[i] < extraFrac) {
        final mIdx = count + i;
        final ox = ((i & 1) != 0 ? 1.0 : -1.0) * microOffset;
        final oy = ((i & 2) != 0 ? 1.0 : -1.0) * microOffset;
        projX[mIdx] = px + ox;
        projY[mIdx] = py + oy;
        projSize[mIdx] = math.max(0.4, sz * 0.76);
        buckets[bucketIdx].add(mIdx);
      }
    }

    // Subtle depth shadow behind elevated dots when 3D depth > 15%
    if (depth3d > 0.15) {
      final shOffX = 1.1 + depth3d * 2.8 + tiltX * 1.4 * depth3d;
      final shOffY = 1.3 + depth3d * 3.4 + tiltY * 1.4 * depth3d;
      final shadowStep = count > 6000 ? 3 : 2;
      final shadowPaint = Paint()
        ..style = PaintingStyle.fill
        ..color = Color.fromRGBO(
          c2.r,
          c2.g,
          c2.b,
          math.min(0.18, depth3d * 0.15),
        );
      final shadowPath = Path();
      for (var i = 0; i < count; i += shadowStep) {
        if (alphaScratch[i] < 0.45) continue;
        final sz = projSize[i];
        final sx = projX[i] + shOffX;
        final sy = projY[i] + shOffY;
        shadowPath.addRect(Rect.fromLTWH(sx - sz * 0.5, sy - sz * 0.5, sz, sz));
      }
      canvas.drawPath(shadowPath, shadowPaint);
    }

    final paint = Paint()
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round
      ..strokeWidth = math.max(0.85, dotSize * 0.34)
      ..style = isStroked ? PaintingStyle.stroke : PaintingStyle.fill;

    for (var tier = 0; tier < _kAlphaTiers; tier++) {
      final tierAlpha = computeExposureAlpha(
        _kAlphaTierBases[tier],
        config.contrast,
        config.dotScale,
      );
      for (var s = 0; s < _kShadeSteps; s++) {
        final idxs = buckets[tier * _kShadeSteps + s];
        if (idxs.isEmpty) continue;
        final rgb = shadeRgb[s];
        paint.color = Color.fromRGBO(rgb.r, rgb.g, rgb.b, tierAlpha);
        final path = Path();
        for (var k = 0; k < idxs.length; k++) {
          final i = idxs[k];
          _drawBrailleShape(path, shape, projX[i], projY[i], projSize[i]);
        }
        canvas.drawPath(path, paint);
      }
    }

    // Optional directional Reflection / Mirror plane
    if (mirrorSide != MirrorSide.off) {
      final layout = getMirrorLayout(width, height, mirrorSide);
      final seam = layout.seamPos;
      final mScale = layout.mirrorScale;
      final rippleOn = state.time > 0.0;

      final mirrorRect = Rect.fromLTWH(
        layout.mirrorX,
        layout.mirrorY,
        layout.mirrorW,
        layout.mirrorH,
      );
      canvas.save();
      canvas.clipRect(mirrorRect);

      final mirrorAlphaBase = math.min(
        0.95,
        computeExposureAlpha(
          mirrorOpacity * 0.86,
          config.contrast,
          config.dotScale,
        ),
      );
      for (var tier = 0; tier < _kAlphaTiers; tier++) {
        final tierMult = tier == 0 ? 0.45 : (tier == 1 ? 0.78 : 1.0);
        final alpha = math.min(0.95, mirrorAlphaBase * tierMult);
        for (var s = 0; s < _kShadeSteps; s++) {
          final idxs = buckets[tier * _kShadeSteps + s];
          if (idxs.isEmpty) continue;
          final rgb = shadeRgb[s];
          paint.color = Color.fromRGBO(rgb.r, rgb.g, rgb.b, alpha);
          final path = Path();
          for (var k = 0; k < idxs.length; k++) {
            final i = idxs[k];
            final px = projX[i];
            final py = projY[i];
            var mx = px;
            var my = py;
            if (mirrorSide == MirrorSide.bottom) {
              final d = math.max(0.0, seam - py);
              final ripple = rippleOn
                  ? math.sin(d * 0.14 - state.time * 1.9) * (1.2 + d * 0.03)
                  : 0.0;
              mx = px + ripple;
              my = seam + 4 + d * mScale;
            } else if (mirrorSide == MirrorSide.top) {
              final d = math.max(0.0, py - seam);
              final ripple = rippleOn
                  ? math.sin(d * 0.14 - state.time * 1.9) * (1.2 + d * 0.03)
                  : 0.0;
              mx = px + ripple;
              my = seam - 4 - d * mScale;
            } else if (mirrorSide == MirrorSide.right) {
              final d = math.max(0.0, seam - px);
              final ripple = rippleOn
                  ? math.sin(d * 0.14 - state.time * 1.9) * (1.2 + d * 0.03)
                  : 0.0;
              mx = seam + 4 + d * mScale;
              my = py + ripple;
            } else {
              final d = math.max(0.0, px - seam);
              final ripple = rippleOn
                  ? math.sin(d * 0.14 - state.time * 1.9) * (1.2 + d * 0.03)
                  : 0.0;
              mx = seam - 4 - d * mScale;
              my = py + ripple;
            }
            _drawBrailleShape(path, shape, mx, my, projSize[i] * 0.92);
          }
          canvas.drawPath(path, paint);
        }
      }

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
  bool shouldRepaint(covariant BrailleDotPainter oldDelegate) {
    return oldDelegate.state != state || oldDelegate.config != config;
  }
}

/// Interactive Flutter widget driving [BrailleDotPainter] with bespoke
/// per-scene Braille animations, pointer parallax tilt, and expanding tap waves.
class BrailleDotCanvas extends StatefulWidget {
  const BrailleDotCanvas({
    super.key,
    required this.design,
    required this.config,
    this.maxDots,
  });

  final BrailleDesign design;
  final ArtConfig config;
  final int? maxDots;

  @override
  State<BrailleDotCanvas> createState() => _BrailleDotCanvasState();
}

class _BrailleDotCanvasState extends State<BrailleDotCanvas>
    with SingleTickerProviderStateMixin {
  late final Ticker _ticker;
  final BraillePointer _pointer = BraillePointer();
  final ValueNotifier<int> _frame = ValueNotifier<int>(0);

  late BrailleDotState _state;
  Size _lastSize = Size.zero;
  Duration? _lastTick;

  @override
  void initState() {
    super.initState();
    _state = _buildState(triggerIntro: false);
    _ticker = createTicker(_onTick);
    if (widget.config.playing) {
      _ticker.start();
    }
  }

  BrailleDotState _buildState({required bool triggerIntro}) {
    final cap = widget.maxDots ?? widget.config.qualityCap.limit;
    final sceneId = resolveBrailleSceneId(widget.design.id);
    final next = createBrailleDotState(
      widget.design.text,
      sceneId,
      maxDots: cap,
      seed: widget.config.seed,
    );
    if (triggerIntro) {
      triggerBrailleIntro(next);
    }
    return next;
  }

  @override
  void didUpdateWidget(covariant BrailleDotCanvas oldWidget) {
    super.didUpdateWidget(oldWidget);
    final designChanged = oldWidget.design.id != widget.design.id;
    final rebuildNeeded =
        designChanged ||
        oldWidget.config.seed != widget.config.seed ||
        oldWidget.config.qualityCap != widget.config.qualityCap ||
        oldWidget.maxDots != widget.maxDots;

    if (rebuildNeeded) {
      _pointer.waves.clear();
      _state = _buildState(triggerIntro: designChanged);
    }

    if (widget.config.playing && !_ticker.isActive) {
      _lastTick = null;
      _ticker.start();
    } else if (!widget.config.playing && _ticker.isActive) {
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

  void _onTick(Duration now) {
    if (!widget.config.playing) return;
    final prev = _lastTick;
    _lastTick = now;
    final dt = prev == null
        ? 1 / 60.0
        : ((now - prev).inMicroseconds / 1000000.0).clamp(0.001, 0.05);
    final animAmp = (widget.config.waveSpeed * 0.5).clamp(0.0, 1.0).toDouble();
    final radiusLogical = widget.config.touchRadius * 0.6;
    final forceLogical = widget.config.touchStrength * 4800.0;

    final moving = stepBrailleDots(
      _state,
      _pointer,
      dt,
      animAmp,
      touchRadius: radiusLogical,
      touchForce: forceLogical,
      touchMode: widget.config.touchMode,
      touchReaction: widget.config.touchReaction,
      options: BrailleStepOptions(
        dispersal: widget.config.dispersal,
        springStiffness: widget.config.springStiffness,
        tilt3d: widget.config.tilt3d,
        depth3d: widget.config.depth3d,
      ),
    );
    if (moving) {
      _frame.value++;
    }
  }

  ({double x, double y}) _toLogical(Offset local) {
    final vt = getBrailleViewportTransform(
      _lastSize.width,
      _lastSize.height,
      widget.config.mirrorSide,
    );
    final s = math.max(1e-4, vt.scale);
    return (
      x: (local.dx - vt.originX) / s,
      y: (local.dy - vt.originY) / s,
    );
  }

  void _handlePointerMove(PointerEvent event) {
    if (_lastSize.width <= 0 || _lastSize.height <= 0) return;
    final pt = _toLogical(event.localPosition);
    _pointer.x = pt.x;
    _pointer.y = pt.y;
    _pointer.touching = true;
    _state.disturbed = true;
  }

  void _handlePointerDown(PointerDownEvent event) {
    if (_lastSize.width <= 0 || _lastSize.height <= 0) return;
    final pt = _toLogical(event.localPosition);
    _pointer.x = pt.x;
    _pointer.y = pt.y;
    _pointer.touching = true;
    if (_pointer.waves.length >= kBrailleMaxWaves) {
      _pointer.waves.removeAt(0);
    }
    _pointer.waves.add(
      BrailleWave(x: pt.x, y: pt.y, power: 1.0, radius: 0.0),
    );
    _state.disturbed = true;
    _frame.value++;
  }

  void _handlePointerExit() {
    _pointer.touching = false;
  }

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final size = Size(
          constraints.maxWidth.isFinite ? constraints.maxWidth : 400.0,
          constraints.maxHeight.isFinite ? constraints.maxHeight : 400.0,
        );
        _lastSize = size;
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
                painter: BrailleDotPainter(
                  state: _state,
                  config: widget.config,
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
