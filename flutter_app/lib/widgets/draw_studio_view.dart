import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../engine/custom_field_rasterizer.dart';
import '../engine/particles.dart';
import '../engine/types.dart';

/// Interactive sketch studio allowing users to draw/erase freehand artwork and
/// apply it to the live particle stage and all 7 export formats.
class DrawStudioView extends StatefulWidget {
  const DrawStudioView({
    super.key,
    required this.config,
    required this.onApplyField,
    this.hasAppliedSketch = false,
  });

  final ArtConfig config;
  final ValueChanged<CustomFieldData> onApplyField;
  final bool hasAppliedSketch;

  @override
  State<DrawStudioView> createState() => _DrawStudioViewState();
}

class _DrawStudioViewState extends State<DrawStudioView> {
  final List<SketchStroke> _strokes = <SketchStroke>[];
  SketchStroke? _activeStroke;
  double _brushWidth = 0.045;
  bool _erase = false;

  void _startStroke(Offset local, Size size) {
    final p = _normalize(local, size);
    final stroke = SketchStroke(
      points: [p],
      width: _brushWidth,
      erase: _erase,
    );
    setState(() {
      _activeStroke = stroke;
      _strokes.add(stroke);
    });
  }

  void _extendStroke(Offset local, Size size) {
    final active = _activeStroke;
    if (active == null) return;
    final p = _normalize(local, size);
    final last = active.points.last;
    final dx = p.x - last.x;
    final dy = p.y - last.y;
    if (dx * dx + dy * dy < 0.000016) return;
    setState(() {
      active.points.add(p);
    });
  }

  void _endStroke() {
    setState(() {
      _activeStroke = null;
    });
  }

  ({double x, double y}) _normalize(Offset local, Size size) {
    return (
      x: (local.dx / math.max(1.0, size.width)).clamp(0.0, 1.0).toDouble(),
      y: (local.dy / math.max(1.0, size.height)).clamp(0.0, 1.0).toDouble(),
    );
  }

  void _undo() {
    if (_strokes.isEmpty) return;
    setState(() {
      _strokes.removeLast();
    });
  }

  void _clear() {
    if (_strokes.isEmpty) return;
    setState(() {
      _strokes.clear();
      _activeStroke = null;
    });
  }

  void _apply() {
    final field = rasterizeStrokesToField(
      _strokes,
      size: 128,
      edgeBoost: 0.35,
      label: 'Custom Sketch',
    );
    widget.onApplyField(field);
  }

  @override
  Widget build(BuildContext context) {
    final colors = resolveEffectiveColorsFromConfig(widget.config);
    final bgRgb = parseHexRgb(colors.background);
    final inkRgb = parseHexRgb(colors.dotPrimary);
    final bgColor = Color.fromRGBO(bgRgb.r, bgRgb.g, bgRgb.b, 1.0);
    final inkColor = Color.fromRGBO(inkRgb.r, inkRgb.g, inkRgb.b, 1.0);

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                ChoiceChip(
                  avatar: Icon(Icons.brush_rounded, size: 16, color: inkColor),
                  label: const Text('Draw'),
                  selected: !_erase,
                  onSelected: (_) => setState(() => _erase = false),
                ),
                const SizedBox(width: 6),
                ChoiceChip(
                  avatar: Icon(
                    Icons.auto_fix_normal_rounded,
                    size: 16,
                    color: inkColor,
                  ),
                  label: const Text('Erase'),
                  selected: _erase,
                  onSelected: (_) => setState(() => _erase = true),
                ),
                const SizedBox(width: 12),
                Text(
                  'Brush',
                  style: Theme.of(context).textTheme.labelSmall?.copyWith(
                    color: inkColor.withValues(alpha: 0.8),
                    fontWeight: FontWeight.w600,
                  ),
                ),
                SizedBox(
                  width: 130,
                  child: Slider(
                    value: _brushWidth,
                    min: 0.015,
                    max: 0.12,
                    activeColor: inkColor,
                    inactiveColor: inkColor.withValues(alpha: 0.2),
                    onChanged: (v) => setState(() => _brushWidth = v),
                  ),
                ),
                IconButton(
                  tooltip: 'Undo',
                  onPressed: _strokes.isEmpty ? null : _undo,
                  icon: Icon(Icons.undo_rounded, color: inkColor),
                ),
                IconButton(
                  tooltip: 'Clear',
                  onPressed: _strokes.isEmpty ? null : _clear,
                  icon: Icon(Icons.delete_outline_rounded, color: inkColor),
                ),
                const SizedBox(width: 8),
                FilledButton.icon(
                  onPressed: _strokes.isEmpty ? null : _apply,
                  icon: const Icon(Icons.auto_awesome_rounded, size: 16),
                  label: const Text('Apply to Stage'),
                ),
              ],
            ),
          ),
        ),
        Expanded(
          child: Center(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: AspectRatio(
                aspectRatio: 1.0,
                child: LayoutBuilder(
                  builder: (context, constraints) {
                    final padSize = Size(
                      constraints.maxWidth,
                      constraints.maxHeight,
                    );
                    return DecoratedBox(
                      decoration: BoxDecoration(
                        color: bgColor,
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(
                          color: inkColor.withValues(alpha: 0.28),
                          width: 1.2,
                        ),
                      ),
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(13),
                        child: Listener(
                          behavior: HitTestBehavior.opaque,
                          onPointerDown: (e) =>
                              _startStroke(e.localPosition, padSize),
                          onPointerMove: (e) =>
                              _extendStroke(e.localPosition, padSize),
                          onPointerUp: (_) => _endStroke(),
                          onPointerCancel: (_) => _endStroke(),
                          child: Stack(
                            fit: StackFit.expand,
                            children: [
                              CustomPaint(
                                painter: _SketchPadPainter(
                                  strokes: _strokes,
                                  backgroundColor: bgColor,
                                  inkColor: inkColor,
                                ),
                              ),
                              if (_strokes.isEmpty)
                                Center(
                                  child: Text(
                                    'Sketch here, then tap Apply to Stage',
                                    style: Theme.of(context)
                                        .textTheme
                                        .bodyMedium
                                        ?.copyWith(
                                          color: inkColor.withValues(
                                            alpha: 0.45,
                                          ),
                                        ),
                                  ),
                                ),
                            ],
                          ),
                        ),
                      ),
                    );
                  },
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

class _SketchPadPainter extends CustomPainter {
  const _SketchPadPainter({
    required this.strokes,
    required this.backgroundColor,
    required this.inkColor,
  });

  final List<SketchStroke> strokes;
  final Color backgroundColor;
  final Color inkColor;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawRect(
      Offset.zero & size,
      Paint()..color = backgroundColor,
    );

    // Subtle registration guide grid
    final gridPaint = Paint()
      ..color = inkColor.withValues(alpha: 0.08)
      ..strokeWidth = 1.0;
    for (var i = 1; i < 4; i++) {
      final x = size.width * (i / 4.0);
      final y = size.height * (i / 4.0);
      canvas.drawLine(Offset(x, 0), Offset(x, size.height), gridPaint);
      canvas.drawLine(Offset(0, y), Offset(size.width, y), gridPaint);
    }

    final minDim = math.min(size.width, size.height);
    for (final stroke in strokes) {
      if (stroke.points.isEmpty) continue;
      final paint = Paint()
        ..color = stroke.erase ? backgroundColor : inkColor
        ..strokeWidth = math.max(1.5, stroke.width * minDim)
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round
        ..style = PaintingStyle.stroke;

      if (stroke.points.length == 1) {
        final p = stroke.points.first;
        canvas.drawCircle(
          Offset(p.x * size.width, p.y * size.height),
          paint.strokeWidth * 0.5,
          paint..style = PaintingStyle.fill,
        );
        continue;
      }

      final path = Path()
        ..moveTo(
          stroke.points.first.x * size.width,
          stroke.points.first.y * size.height,
        );
      for (var i = 1; i < stroke.points.length; i++) {
        path.lineTo(
          stroke.points[i].x * size.width,
          stroke.points[i].y * size.height,
        );
      }
      canvas.drawPath(path, paint);
    }
  }

  @override
  bool shouldRepaint(covariant _SketchPadPainter oldDelegate) => true;
}
