import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:lattice_studio/engine/custom_field_rasterizer.dart';

void main() {
  group('custom_field_rasterizer', () {
    test('empty strokes produce a zeroed buffer', () {
      final field = rasterizeStrokesToField(const [], size: 32);
      expect(field.width, equals(32));
      expect(field.height, equals(32));
      expect(field.values.every((v) => v == 0.0), isTrue);
    });

    test('line stroke rasterizes within [0, 1] with non-zero ink pixels', () {
      final field = rasterizeStrokesToField(
        [
          SketchStroke(
            points: const [(x: 0.2, y: 0.5), (x: 0.8, y: 0.5)],
            width: 0.08,
          ),
        ],
        size: 64,
        label: 'Test Line',
      );
      expect(field.label, equals('Test Line'));
      var lit = 0;
      for (final v in field.values) {
        expect(v, inInclusiveRange(0.0, 1.0));
        if (v > 0.2) lit++;
      }
      expect(lit, greaterThan(40));
      // Center of line must be strongly filled
      expect(field.values[32 * 64 + 32], greaterThan(0.7));
    });

    test('eraser stroke clears previously drawn pixels', () {
      final drawn = rasterizeStrokesToField(
        [
          SketchStroke(points: const [(x: 0.5, y: 0.5)], width: 0.2),
        ],
        size: 64,
        edgeBoost: 0.0,
      );
      final erased = rasterizeStrokesToField(
        [
          SketchStroke(points: const [(x: 0.5, y: 0.5)], width: 0.2),
          SketchStroke(
            points: const [(x: 0.5, y: 0.5)],
            width: 0.25,
            erase: true,
          ),
        ],
        size: 64,
        edgeBoost: 0.0,
      );
      expect(drawn.values[32 * 64 + 32], greaterThan(0.9));
      expect(erased.values[32 * 64 + 32], equals(0.0));
    });
  });

  group('extractCustomFieldFromRgba', () {
    Uint8List buildBoxImage({
      required int size,
      required int bg,
      required int fg,
    }) {
      final rgba = Uint8List(size * size * 4);
      final lo = size ~/ 3;
      final hi = (size * 2) ~/ 3;
      for (var y = 0; y < size; y++) {
        for (var x = 0; x < size; x++) {
          final inside = x >= lo && x < hi && y >= lo && y < hi;
          final c = inside ? fg : bg;
          final base = (y * size + x) * 4;
          rgba[base] = c;
          rgba[base + 1] = c;
          rgba[base + 2] = c;
          rgba[base + 3] = 255;
        }
      }
      return rgba;
    }

    test('dark shape on white background produces high shape density', () {
      const size = 24;
      final rgba = buildBoxImage(size: size, bg: 255, fg: 0);
      final field = extractCustomFieldFromRgba(rgba, size, size);

      expect(field.width, equals(size));
      expect(field.height, equals(size));
      for (final v in field.values) {
        expect(v, inInclusiveRange(0.0, 1.0));
      }
      // Center of shape is high density; interior background near edge is ~0
      expect(field.values[12 * size + 12], greaterThan(0.8));
      expect(field.values[2 * size + 2], closeTo(0.0, 1e-4));
    });

    test('light shape on dark background auto-detects polarity and invert flips',
        () {
      const size = 24;
      final rgba = buildBoxImage(size: size, bg: 0, fg: 255);

      final autoField = extractCustomFieldFromRgba(rgba, size, size);
      for (final v in autoField.values) {
        expect(v, inInclusiveRange(0.0, 1.0));
      }
      expect(autoField.values[12 * size + 12], greaterThan(0.8));
      expect(autoField.values[2 * size + 2], closeTo(0.0, 1e-4));

      final flipped = extractCustomFieldFromRgba(
        rgba,
        size,
        size,
        invert: true,
      );
      expect(flipped.values[12 * size + 12], closeTo(0.0, 1e-4));
      expect(flipped.values[2 * size + 2], greaterThan(0.8));
    });

    test('transparent pixels composite onto white paper', () {
      const size = 16;
      final rgba = Uint8List(size * size * 4); // all alpha = 0 -> white
      final field = extractCustomFieldFromRgba(rgba, size, size);
      expect(field.values.every((v) => v == 0.0), isTrue);
    });
  });
}
