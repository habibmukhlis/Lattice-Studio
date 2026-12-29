import 'dart:math' as math;

import '../engine/types.dart';

class ExportFormatMeta {
  const ExportFormatMeta({
    required this.id,
    required this.label,
    required this.runtime,
  });

  final ExportFormat id;
  final String label;
  final String runtime;
}

/// Ordered export format metadata matching Lattice Studio (`HTML` last).
const List<ExportFormatMeta> kFormatMeta = [
  ExportFormatMeta(
    id: ExportFormat.compose,
    label: 'Compose',
    runtime: 'Kotlin · Jetpack Compose Canvas',
  ),
  ExportFormatMeta(
    id: ExportFormat.xml,
    label: 'XML',
    runtime: 'Android XML · Custom View',
  ),
  ExportFormatMeta(
    id: ExportFormat.react,
    label: 'React',
    runtime: 'TypeScript · React TSX',
  ),
  ExportFormatMeta(
    id: ExportFormat.dart,
    label: 'Dart',
    runtime: 'Dart · Flutter CustomPainter',
  ),
  ExportFormatMeta(
    id: ExportFormat.svg,
    label: 'SVG',
    runtime: 'Pure Vector Snapshot',
  ),
  ExportFormatMeta(
    id: ExportFormat.txt,
    label: 'TXT',
    runtime: 'Design-only Braille Text (.txt)',
  ),
  ExportFormatMeta(
    id: ExportFormat.html,
    label: 'HTML',
    runtime: 'Standalone HTML5 · Vanilla JS',
  ),
];

int getSvgMaxParticles(QualityCap cap) {
  switch (cap) {
    case QualityCap.low:
      return 3200;
    case QualityCap.balanced:
      return 6000;
    case QualityCap.high:
      return 10000;
  }
}

String slugifyFilename(String label) {
  final withoutExt = label.replaceFirst(RegExp(r'\.[^.]+$'), '');
  final slug = withoutExt
      .toLowerCase()
      .replaceAll(RegExp(r'[^a-z0-9]+'), '-')
      .replaceAll(RegExp(r'^-+|-+$'), '');
  return slug.isEmpty ? 'artwork' : slug;
}

String toExportPascal(String id) {
  final withoutExt = id.replaceFirst(RegExp(r'\.[^.]+$'), '');
  final parts = withoutExt
      .split(RegExp(r'[^a-zA-Z0-9]+'))
      .where((p) => p.isNotEmpty)
      .map((p) => '${p[0].toUpperCase()}${p.substring(1)}')
      .join();
  if (parts.isEmpty) return 'CustomArtwork';
  return RegExp(r'^[0-9]').hasMatch(parts) ? 'Art$parts' : parts;
}

/// Renders a single vector particle node for all 8 [DotShape] values.
String renderSvgShapeNode(
  DotShape shape,
  double cx,
  double cy,
  double r,
  String opacity,
  String fill,
  double angle,
) {
  switch (shape) {
    case DotShape.square:
      final s = r * 1.62;
      final x = (cx - s * 0.5).toStringAsFixed(2);
      final y = (cy - s * 0.5).toStringAsFixed(2);
      final sz = s.toStringAsFixed(2);
      return '  <rect x="$x" y="$y" width="$sz" height="$sz" fill="$fill" fill-opacity="$opacity" />';
    case DotShape.diamond:
      final d = r * 1.18;
      final pts =
          '${cx.toStringAsFixed(2)},${(cy - d).toStringAsFixed(2)} '
          '${(cx + d).toStringAsFixed(2)},${cy.toStringAsFixed(2)} '
          '${cx.toStringAsFixed(2)},${(cy + d).toStringAsFixed(2)} '
          '${(cx - d).toStringAsFixed(2)},${cy.toStringAsFixed(2)}';
      return '  <polygon points="$pts" fill="$fill" fill-opacity="$opacity" />';
    case DotShape.triangle:
      final tr = r * 1.24;
      final pts =
          '${cx.toStringAsFixed(2)},${(cy - tr).toStringAsFixed(2)} '
          '${(cx + tr * 0.92).toStringAsFixed(2)},${(cy + tr * 0.72).toStringAsFixed(2)} '
          '${(cx - tr * 0.92).toStringAsFixed(2)},${(cy + tr * 0.72).toStringAsFixed(2)}';
      return '  <polygon points="$pts" fill="$fill" fill-opacity="$opacity" />';
    case DotShape.star:
      final outer = r * 1.28;
      final inner = r * 0.42;
      final pts = [
        '${cx.toStringAsFixed(2)},${(cy - outer).toStringAsFixed(2)}',
        '${(cx + inner * 0.75).toStringAsFixed(2)},${(cy - inner * 0.75).toStringAsFixed(2)}',
        '${(cx + outer).toStringAsFixed(2)},${cy.toStringAsFixed(2)}',
        '${(cx + inner * 0.75).toStringAsFixed(2)},${(cy + inner * 0.75).toStringAsFixed(2)}',
        '${cx.toStringAsFixed(2)},${(cy + outer).toStringAsFixed(2)}',
        '${(cx - inner * 0.75).toStringAsFixed(2)},${(cy + inner * 0.75).toStringAsFixed(2)}',
        '${(cx - outer).toStringAsFixed(2)},${cy.toStringAsFixed(2)}',
        '${(cx - inner * 0.75).toStringAsFixed(2)},${(cy - inner * 0.75).toStringAsFixed(2)}',
      ].join(' ');
      return '  <polygon points="$pts" fill="$fill" fill-opacity="$opacity" />';
    case DotShape.ring:
      final rr = math.max(0.95, r * 1.05);
      final sw = math.max(0.75, r * 0.36).toStringAsFixed(2);
      return '  <circle cx="${cx.toStringAsFixed(2)}" cy="${cy.toStringAsFixed(2)}" r="${rr.toStringAsFixed(2)}" fill="none" stroke="$fill" stroke-opacity="$opacity" stroke-width="$sw" />';
    case DotShape.cross:
      final arm = r * 1.18;
      final sw = math.max(0.75, r * 0.36).toStringAsFixed(2);
      final d =
          'M${(cx - arm).toStringAsFixed(2)},${cy.toStringAsFixed(2)} L${(cx + arm).toStringAsFixed(2)},${cy.toStringAsFixed(2)} '
          'M${cx.toStringAsFixed(2)},${(cy - arm).toStringAsFixed(2)} L${cx.toStringAsFixed(2)},${(cy + arm).toStringAsFixed(2)}';
      return '  <path d="$d" stroke="$fill" stroke-opacity="$opacity" stroke-width="$sw" stroke-linecap="round" fill="none" />';
    case DotShape.line:
      final len = r * 1.55;
      final dx = math.cos(angle) * len;
      final dy = math.sin(angle) * len;
      final sw = math.max(0.75, r * 0.44).toStringAsFixed(2);
      return '  <line x1="${(cx - dx).toStringAsFixed(2)}" y1="${(cy - dy).toStringAsFixed(2)}" x2="${(cx + dx).toStringAsFixed(2)}" y2="${(cy + dy).toStringAsFixed(2)}" stroke="$fill" stroke-opacity="$opacity" stroke-width="$sw" stroke-linecap="round" />';
    case DotShape.circle:
      return '  <circle cx="${cx.toStringAsFixed(2)}" cy="${cy.toStringAsFixed(2)}" r="${r.toStringAsFixed(2)}" fill="$fill" fill-opacity="$opacity" />';
  }
}
