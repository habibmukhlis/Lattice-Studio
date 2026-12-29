import 'dart:math' as math;
import 'dart:typed_data';

import 'density_fields.dart';
import 'particles.dart';
import 'types.dart';

export 'braille_designs_data.dart';

const List<(int mask, int dx, int dy)> _brailleBitMap = [
  (0x01, 0, 0),
  (0x02, 0, 1),
  (0x04, 0, 2),
  (0x40, 0, 3),
  (0x08, 1, 0),
  (0x10, 1, 1),
  (0x20, 1, 2),
  (0x80, 1, 3),
];

/// Decodes a Unicode Braille string (`U+2800..U+28FF`) into a normalized
/// [CustomFieldData] luminance buffer so every Braille design can run directly
/// inside the interactive dot physics canvas and exporters.
CustomFieldData decodeBrailleToField(
  String text,
  String label, {
  int outSize = 112,
}) {
  final lines = text.replaceAll('\r', '').split('\n');
  while (lines.isNotEmpty &&
      lines.first.trim().replaceAll('\u2800', '').isEmpty) {
    lines.removeAt(0);
  }
  while (lines.isNotEmpty &&
      lines.last.trim().replaceAll('\u2800', '').isEmpty) {
    lines.removeLast();
  }

  if (lines.isEmpty) {
    return CustomFieldData(
      width: 16,
      height: 16,
      values: Float32List(256),
      label: label,
    );
  }

  var maxCols = 0;
  for (final line in lines) {
    if (line.length > maxCols) maxCols = line.length;
  }

  final rawW = maxCols * 2;
  final rawH = lines.length * 4;
  final raw = Float32List(rawW * rawH);

  var minX = rawW;
  var minY = rawH;
  var maxX = 0;
  var maxY = 0;

  for (var row = 0; row < lines.length; row++) {
    final line = lines[row];
    for (var col = 0; col < line.length; col++) {
      final code = line.codeUnitAt(col);
      if (code < 0x2800 || code > 0x28FF) continue;
      final bits = code - 0x2800;
      if (bits == 0) continue;
      for (final (mask, dx, dy) in _brailleBitMap) {
        if ((bits & mask) != 0) {
          final px = col * 2 + dx;
          final py = row * 4 + dy;
          raw[py * rawW + px] = 1.0;
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;
        }
      }
    }
  }

  if (maxX <= minX || maxY <= minY) {
    return CustomFieldData(
      width: 16,
      height: 16,
      values: Float32List(256),
      label: label,
    );
  }

  final cropW = maxX - minX + 1;
  final cropH = maxY - minY + 1;
  final values = Float32List(outSize * outSize);
  const pad = 0.08;
  final inner = outSize * (1.0 - pad * 2.0);
  final scale = math.min(inner / cropW, inner / cropH);
  final drawW = cropW * scale;
  final drawH = cropH * scale;
  final offX = (outSize - drawW) * 0.5;
  final offY = (outSize - drawH) * 0.5;

  for (var oy = 0; oy < outSize; oy++) {
    for (var ox = 0; ox < outSize; ox++) {
      final sx0 = minX + ((ox - offX) / scale);
      final sy0 = minY + ((oy - offY) / scale);
      final sx1 = minX + ((ox + 1 - offX) / scale);
      final sy1 = minY + ((oy + 1 - offY) / scale);
      final xStart = math.max(minX, sx0.floor());
      final xEnd = math.min(maxX, sx1.ceil());
      final yStart = math.max(minY, sy0.floor());
      final yEnd = math.min(maxY, sy1.ceil());
      if (xStart > xEnd || yStart > yEnd) continue;
      var sum = 0.0;
      var cnt = 0;
      for (var py = yStart; py <= yEnd; py++) {
        for (var px = xStart; px <= xEnd; px++) {
          sum += raw[py * rawW + px];
          cnt++;
        }
      }
      if (cnt > 0) {
        values[oy * outSize + ox] = math.min(1.0, (sum / cnt) * 1.45);
      }
    }
  }

  return CustomFieldData(
    width: outSize,
    height: outSize,
    values: values,
    label: label,
  );
}

/// Converts a raw luminance grid into pure Unicode Braille art using centered
/// contrast tone mapping, Sobel edge emphasis, and Atkinson error-diffusion
/// dithering so midtones render as airy stippled gradients instead of solid
/// blocks.
String _renderGridToBrailleTxt(
  Float32List rawGrid,
  int pxW,
  int pxH,
  int targetCols,
  int rows,
  double contrast,
  double density,
) {
  final buf = Float32List(pxW * pxH);
  final densityBias =
      (0.78 + (density - 1.0) * 0.28).clamp(0.55, 1.45).toDouble();

  for (var y = 0; y < pxH; y++) {
    final ym = math.max(0, y - 1);
    final yp = math.min(pxH - 1, y + 1);
    for (var x = 0; x < pxW; x++) {
      final idx = y * pxW + x;
      final raw = rawGrid[idx];
      if (raw <= 0.03) {
        buf[idx] = 0.0;
        continue;
      }
      final xm = math.max(0, x - 1);
      final xp = math.min(pxW - 1, x + 1);
      final gx = rawGrid[y * pxW + xp] - rawGrid[y * pxW + xm];
      final gy = rawGrid[yp * pxW + x] - rawGrid[ym * pxW + x];
      final edge = math.min(1.0, math.sqrt(gx * gx + gy * gy) * 1.9);
      final toned = applyContrastTone(raw, contrast);
      buf[idx] =
          (toned * 0.82 * densityBias + edge * 0.42).clamp(0.0, 0.98).toDouble();
    }
  }

  final lit = Uint8List(pxW * pxH);
  const thresh = 0.5;
  for (var y = 0; y < pxH; y++) {
    for (var x = 0; x < pxW; x++) {
      final idx = y * pxW + x;
      final oldVal = buf[idx];
      final newVal = oldVal >= thresh ? 1 : 0;
      lit[idx] = newVal;
      final err = (oldVal - newVal) / 8.0;
      if (err == 0.0) continue;
      if (x + 1 < pxW) buf[idx + 1] += err;
      if (x + 2 < pxW) buf[idx + 2] += err;
      if (y + 1 < pxH) {
        final r1 = (y + 1) * pxW;
        if (x > 0) buf[r1 + x - 1] += err;
        buf[r1 + x] += err;
        if (x + 1 < pxW) buf[r1 + x + 1] += err;
      }
      if (y + 2 < pxH) buf[(y + 2) * pxW + x] += err;
    }
  }

  final outLines = <String>[];
  for (var r = 0; r < rows; r++) {
    final lineBuf = StringBuffer();
    final by = r * 4;
    for (var c = 0; c < targetCols; c++) {
      final bx = c * 2;
      var bits = 0;
      if (lit[by * pxW + bx] != 0) bits |= 0x01;
      if (lit[(by + 1) * pxW + bx] != 0) bits |= 0x02;
      if (lit[(by + 2) * pxW + bx] != 0) bits |= 0x04;
      if (lit[(by + 3) * pxW + bx] != 0) bits |= 0x40;
      if (lit[by * pxW + bx + 1] != 0) bits |= 0x08;
      if (lit[(by + 1) * pxW + bx + 1] != 0) bits |= 0x10;
      if (lit[(by + 2) * pxW + bx + 1] != 0) bits |= 0x20;
      if (lit[(by + 3) * pxW + bx + 1] != 0) bits |= 0x80;
      lineBuf.writeCharCode(0x2800 + bits);
    }
    outLines.add(lineBuf.toString());
  }
  return outLines.join('\n');
}

/// Converts a [CustomFieldData] luminance buffer into a pure design-only
/// Unicode Braille `.txt` string.
String fieldToBrailleTxt(
  CustomFieldData field, {
  int targetCols = 64,
  double contrast = 1.08,
  double density = 1.0,
}) {
  final aspect = field.height / math.max(1, field.width);
  final rows = math.max(8, ((targetCols * 2 * aspect) / 4).round());
  final pxW = targetCols * 2;
  final pxH = rows * 4;

  final rawGrid = Float32List(pxW * pxH);
  for (var py = 0; py < pxH; py++) {
    final v = (py / math.max(1, pxH - 1)) * (field.height - 1);
    final y0 = v.floor();
    final y1 = math.min(field.height - 1, y0 + 1);
    final fy = v - y0;
    for (var px = 0; px < pxW; px++) {
      final u = (px / math.max(1, pxW - 1)) * (field.width - 1);
      final x0 = u.floor();
      final x1 = math.min(field.width - 1, x0 + 1);
      final fx = u - x0;
      final top = field.values[y0 * field.width + x0] * (1 - fx) +
          field.values[y0 * field.width + x1] * fx;
      final bot = field.values[y1 * field.width + x0] * (1 - fx) +
          field.values[y1 * field.width + x1] * fx;
      rawGrid[py * pxW + px] = top * (1 - fy) + bot * fy;
    }
  }

  return _renderGridToBrailleTxt(
    rawGrid,
    pxW,
    pxH,
    targetCols,
    rows,
    contrast,
    density,
  );
}

/// Converts a procedural [ArtConfig] into a pure design-only Unicode Braille
/// `.txt` string with zero code, headers, or metadata wrappers.
String configToBrailleTxt(ArtConfig config, {int targetCols = 64}) {
  const aspect = 1.2;
  final rows = math.max(10, ((targetCols * 2 * aspect) / 4).round());
  final pxW = targetCols * 2;
  final pxH = rows * 4;

  final rawGrid = Float32List(pxW * pxH);
  for (var py = 0; py < pxH; py++) {
    final ny = ((py + 0.5) / pxH) * 2.0 - 1.0;
    for (var px = 0; px < pxW; px++) {
      final nx = ((px + 0.5) / pxW) * 2.0 - 1.0;
      rawGrid[py * pxW + px] =
          evaluateDensity(config.preset, nx, ny, config.seed);
    }
  }

  return _renderGridToBrailleTxt(
    rawGrid,
    pxW,
    pxH,
    targetCols,
    rows,
    config.contrast,
    config.density,
  );
}
