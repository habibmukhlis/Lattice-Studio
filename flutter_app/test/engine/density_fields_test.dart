import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:lattice_studio/engine/density_fields.dart';
import 'package:lattice_studio/engine/types.dart';

void main() {
  group('density_fields', () {
    test('all presets return normalized values in [0, 1]', () {
      for (final preset in PresetId.values) {
        for (var iy = -4; iy <= 4; iy++) {
          for (var ix = -4; ix <= 4; ix++) {
            final v = evaluateDensity(preset, ix * 0.22, iy * 0.22, 4219);
            expect(v, inInclusiveRange(0.0, 1.0),
                reason: '$preset at ($ix, $iy) produced $v');
          }
        }
      }
    });

    test('orbitalLatticeDensity has a bright core at origin', () {
      final center = orbitalLatticeDensity(0, 0, 4219);
      final far = orbitalLatticeDensity(0.95, 0.95, 4219);
      expect(center, greaterThan(0.8));
      expect(far, lessThan(center));
    });

    test('sampleCustomField performs clamped bilinear interpolation', () {
      final field = CustomFieldData(
        width: 2,
        height: 2,
        values: Float32List.fromList([0.0, 1.0, 0.0, 1.0]),
        label: 'test',
      );
      expect(sampleCustomField(0.0, 0.0, field), closeTo(0.5, 1e-4));
      expect(sampleCustomField(-1.0, -1.0, field), closeTo(0.0, 1e-4));
      expect(sampleCustomField(1.0, 1.0, field), closeTo(1.0, 1e-4));
      expect(sampleCustomField(2.1, 0.0, field), equals(0.0));
    });
  });
}
