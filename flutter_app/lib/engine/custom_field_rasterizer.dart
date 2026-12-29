import 'dart:math' as math;
import 'dart:typed_data';

import 'types.dart';

/// A single freehand brush or eraser stroke in normalized `[0, 1]` canvas coordinates.
class SketchStroke {
  SketchStroke({
    required this.points,
    this.width = 0.045,
    this.erase = false,
  });

  final List<({double x, double y})> points;
  final double width;
  final bool erase;
}

/// Rasterizes normalized `[0, 1]` brush and eraser strokes into a
/// [CustomFieldData] luminance buffer with soft anti-aliased stamps and
/// optional Sobel edge emphasis.
CustomFieldData rasterizeStrokesToField(
  List<SketchStroke> strokes, {
  int size = 128,
  double edgeBoost = 0.35,
  String label = 'Custom Sketch',
}) {
  final safeSize = size.clamp(16, 256);
  final buf = Float32List(safeSize * safeSize);

  void stampCircle(double cx, double cy, double radius, bool erase) {
    final minX = math.max(0, (cx - radius - 1.0).floor());
    final maxX = math.min(safeSize - 1, (cx + radius + 1.0).ceil());
    final minY = math.max(0, (cy - radius - 1.0).floor());
    final maxY = math.min(safeSize - 1, (cy + radius + 1.0).ceil());
    final feather = math.max(0.85, radius * 0.25);

    for (var y = minY; y <= maxY; y++) {
      final dy = y + 0.5 - cy;
      final rowOff = y * safeSize;
      for (var x = minX; x <= maxX; x++) {
        final dx = x + 0.5 - cx;
        final dist = math.sqrt(dx * dx + dy * dy);
        if (dist > radius + feather) continue;
        final alpha = dist <= radius
            ? 1.0
            : (1.0 - (dist - radius) / feather).clamp(0.0, 1.0).toDouble();
        final idx = rowOff + x;
        if (erase) {
          buf[idx] = (buf[idx] * (1.0 - alpha)).clamp(0.0, 1.0).toDouble();
        } else {
          if (alpha > buf[idx]) buf[idx] = alpha;
        }
      }
    }
  }

  for (final stroke in strokes) {
    if (stroke.points.isEmpty) continue;
    final radius = math.max(0.9, stroke.width * safeSize * 0.5);
    final stepSize = math.max(0.5, radius * 0.4);

    if (stroke.points.length == 1) {
      final p = stroke.points.first;
      stampCircle(p.x * safeSize, p.y * safeSize, radius, stroke.erase);
      continue;
    }

    for (var i = 0; i < stroke.points.length - 1; i++) {
      final a = stroke.points[i];
      final b = stroke.points[i + 1];
      final ax = a.x * safeSize;
      final ay = a.y * safeSize;
      final bx = b.x * safeSize;
      final by = b.y * safeSize;
      final dx = bx - ax;
      final dy = by - ay;
      final dist = math.sqrt(dx * dx + dy * dy);
      final steps = math.max(1, (dist / stepSize).ceil());
      for (var s = 0; s <= steps; s++) {
        final t = s / steps;
        stampCircle(ax + dx * t, ay + dy * t, radius, stroke.erase);
      }
    }
  }

  if (edgeBoost <= 0.005) {
    return CustomFieldData(
      width: safeSize,
      height: safeSize,
      values: buf,
      label: label,
    );
  }

  final out = Float32List(safeSize * safeSize);
  final boost = edgeBoost.clamp(0.0, 1.0).toDouble();
  for (var y = 0; y < safeSize; y++) {
    final ym = math.max(0, y - 1);
    final yp = math.min(safeSize - 1, y + 1);
    for (var x = 0; x < safeSize; x++) {
      final xm = math.max(0, x - 1);
      final xp = math.min(safeSize - 1, x + 1);
      final idx = y * safeSize + x;
      final c = buf[idx];
      if (c <= 0.005 &&
          buf[ym * safeSize + x] <= 0.005 &&
          buf[yp * safeSize + x] <= 0.005 &&
          buf[y * safeSize + xm] <= 0.005 &&
          buf[y * safeSize + xp] <= 0.005) {
        continue;
      }

      final tl = buf[ym * safeSize + xm];
      final tc = buf[ym * safeSize + x];
      final tr = buf[ym * safeSize + xp];
      final ml = buf[y * safeSize + xm];
      final mr = buf[y * safeSize + xp];
      final bl = buf[yp * safeSize + xm];
      final bc = buf[yp * safeSize + x];
      final br = buf[yp * safeSize + xp];

      final gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      final gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      final edge = math.min(1.0, math.sqrt(gx * gx + gy * gy) * 0.42);
      final val = c * (1.0 - boost * 0.14) + edge * boost * 0.45;
      out[idx] = val < 0.03 ? 0.0 : val.clamp(0.0, 1.0).toDouble();
    }
  }

  return CustomFieldData(
    width: safeSize,
    height: safeSize,
    values: out,
    label: label,
  );
}

/// Converts a raw RGBA pixel buffer (`width * height * 4` bytes) into a
/// normalized [CustomFieldData] halftone density buffer.
///
/// Mirrors `extractCustomFieldFromImage` in `src/engine/particles.ts`:
/// - Rec. 709 perceptual luminance with alpha compositing onto white (`255`).
/// - Automatic border brightness polarity detection (`avgBorderLum < 0.32`),
///   XOR'd with [invert].
/// - 2nd–98th percentile histogram auto-contrast stretch and gentle S-curve.
/// - Sobel edge preservation and unsharp detail sharpening via [edgeBoost].
CustomFieldData extractCustomFieldFromRgba(
  Uint8List rgba,
  int width,
  int height, {
  String label = 'Uploaded Image',
  bool invert = false,
  double edgeBoost = 0.38,
  bool autoContrast = true,
}) {
  final count = width * height;
  if (width <= 0 || height <= 0 || rgba.length < count * 4) {
    return CustomFieldData(
      width: math.max(1, width),
      height: math.max(1, height),
      values: Float32List(math.max(1, width) * math.max(1, height)),
      label: label,
    );
  }

  final boost = edgeBoost.clamp(0.0, 1.0).toDouble();
  final lumArr = Float32List(count);
  var borderLumSum = 0.0;
  var borderCount = 0;

  for (var y = 0; y < height; y++) {
    for (var x = 0; x < width; x++) {
      final idx = y * width + x;
      final base = idx * 4;
      final r = rgba[base];
      final g = rgba[base + 1];
      final b = rgba[base + 2];
      final a = rgba[base + 3] / 255.0;
      final compR = r * a + 255.0 * (1.0 - a);
      final compG = g * a + 255.0 * (1.0 - a);
      final compB = b * a + 255.0 * (1.0 - a);
      final lum = (0.2126 * compR + 0.7152 * compG + 0.0722 * compB) / 255.0;
      lumArr[idx] = lum;

      if (x <= 2 || x >= width - 3 || y <= 2 || y >= height - 3) {
        borderLumSum += lum;
        borderCount++;
      }
    }
  }

  final avgBorderLum = borderCount > 0 ? borderLumSum / borderCount : 1.0;
  final autoDarkBg = avgBorderLum < 0.32;
  final effectiveInvert = invert ? !autoDarkBg : autoDarkBg;

  final tone = Float32List(count);
  final histogram = Uint32List(256);
  for (var i = 0; i < count; i++) {
    final d = effectiveInvert ? lumArr[i] : 1.0 - lumArr[i];
    tone[i] = d;
    final bin = (d * 255.0).round().clamp(0, 255);
    histogram[bin]++;
  }

  var pLow = 0.0;
  var pHigh = 1.0;
  if (autoContrast && count > 64) {
    final lowTarget = count * 0.02;
    final highTarget = count * 0.98;
    var cum = 0;
    for (var b = 0; b < 256; b++) {
      cum += histogram[b];
      if (cum >= lowTarget) {
        pLow = b / 255.0;
        break;
      }
    }
    cum = 0;
    for (var b = 0; b < 256; b++) {
      cum += histogram[b];
      if (cum >= highTarget) {
        pHigh = b / 255.0;
        break;
      }
    }
    if (pHigh - pLow < 0.16) {
      pLow = 0.0;
      pHigh = 1.0;
    }
  }

  final invRange = 1.0 / math.max(0.05, pHigh - pLow);
  final stretched = Float32List(count);
  for (var i = 0; i < count; i++) {
    final norm = ((tone[i] - pLow) * invRange).clamp(0.0, 1.0).toDouble();
    stretched[i] = norm < 0.03
        ? 0.0
        : norm * norm * (3.0 - 2.0 * norm) * 0.3 + norm * 0.7;
  }

  if (boost <= 0.005 || width < 3 || height < 3) {
    return CustomFieldData(
      width: width,
      height: height,
      values: stretched,
      label: label,
    );
  }

  final values = Float32List(count);
  for (var y = 1; y < height - 1; y++) {
    for (var x = 1; x < width - 1; x++) {
      final idx = y * width + x;
      final c = stretched[idx];
      final tl = stretched[(y - 1) * width + (x - 1)];
      final tc = stretched[(y - 1) * width + x];
      final tr = stretched[(y - 1) * width + (x + 1)];
      final ml = stretched[y * width + (x - 1)];
      final mr = stretched[y * width + (x + 1)];
      final bl = stretched[(y + 1) * width + (x - 1)];
      final bc = stretched[(y + 1) * width + x];
      final br = stretched[(y + 1) * width + (x + 1)];

      final gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      final gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      final edge = math.min(1.0, math.sqrt(gx * gx + gy * gy) * 0.42);
      final blur = (tc + bc + ml + mr) * 0.25;
      final sharp = c + (c - blur) * (0.45 + boost * 0.75);

      final combined = sharp * (1.0 - boost * 0.16) + edge * boost * 0.55;
      values[idx] = combined < 0.04
          ? 0.0
          : combined.clamp(0.0, 1.0).toDouble();
    }
  }

  return CustomFieldData(
    width: width,
    height: height,
    values: values,
    label: label,
  );
}
