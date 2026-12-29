import 'package:flutter_test/flutter_test.dart';
import 'package:lattice_studio/engine/braille_library.dart';
import 'package:lattice_studio/engine/types.dart';

bool _isOnlyBrailleAndNewlines(String s, {bool allowSpace = false}) {
  for (final code in s.codeUnits) {
    if (code == 0x0A || (allowSpace && code == 0x20)) continue;
    if (code < 0x2800 || code > 0x28FF) return false;
  }
  return true;
}

int _countLitDots(String s) {
  var total = 0;
  for (final code in s.codeUnits) {
    if (code < 0x2800 || code > 0x28FF) continue;
    var bits = code - 0x2800;
    while (bits != 0) {
      total += bits & 1;
      bits >>= 1;
    }
  }
  return total;
}

void main() {
  group('braille_library', () {
    test('kBrailleDesigns contains all 9 verbatim Braille artworks', () {
      expect(kBrailleDesigns, hasLength(9));
      final ids = kBrailleDesigns.map((d) => d.id).toSet();
      expect(
        ids,
        containsAll([
          'human-brain',
          'lily-stem',
          'floral-swirl',
          'winged-angel',
          'tulip-bouquet',
          'jellyfish',
          'lotus-flower',
          'meditating-figure',
          'spiral-galaxy',
        ]),
      );
      for (final d in kBrailleDesigns) {
        expect(d.text.trim(), isNotEmpty);
        expect(_isOnlyBrailleAndNewlines(d.text, allowSpace: true), isTrue,
            reason: '${d.id} contains unexpected characters');
        expect(_countLitDots(d.text), greaterThan(100),
            reason: '${d.id} should have ink dots');
      }
    });

    test('decodeBrailleToField decodes human-brain into normalized buffer', () {
      final brain = kBrailleDesigns.firstWhere((d) => d.id == 'human-brain');
      final field = decodeBrailleToField(brain.text, brain.name);
      expect(field.width, equals(112));
      expect(field.height, equals(112));
      expect(field.values.length, equals(112 * 112));
      var nonZero = 0;
      for (final v in field.values) {
        expect(v, inInclusiveRange(0.0, 1.0));
        if (v > 0.0) nonZero++;
      }
      expect(nonZero, greaterThan(500));

      final empty = decodeBrailleToField('\u2800\u2800\n\u2800', 'empty');
      expect(empty.width, equals(16));
      expect(empty.height, equals(16));
      expect(empty.values.every((v) => v == 0.0), isTrue);
    });

    test('fieldToBrailleTxt emits pure Braille and reacts to density', () {
      final brain = kBrailleDesigns.firstWhere((d) => d.id == 'human-brain');
      final field = decodeBrailleToField(brain.text, brain.name);
      final low = fieldToBrailleTxt(field, targetCols: 40, density: 0.4);
      final high = fieldToBrailleTxt(field, targetCols: 40, density: 2.0);
      expect(_isOnlyBrailleAndNewlines(low), isTrue);
      expect(_isOnlyBrailleAndNewlines(high), isTrue);
      expect(low.split('\n').first.length, equals(40));
      expect(_countLitDots(low), greaterThan(50));
      expect(_countLitDots(high), greaterThan(_countLitDots(low)));
    });

    test('configToBrailleTxt emits pure Braille and reacts to contrast', () {
      final base = configToBrailleTxt(
        kDefaultConfig.copyWith(preset: PresetId.orbitalLattice),
        targetCols: 48,
      );
      final lowContrast = configToBrailleTxt(
        kDefaultConfig.copyWith(preset: PresetId.orbitalLattice, contrast: 0.6),
        targetCols: 48,
      );
      final highContrast = configToBrailleTxt(
        kDefaultConfig.copyWith(preset: PresetId.orbitalLattice, contrast: 1.8),
        targetCols: 48,
      );
      expect(_isOnlyBrailleAndNewlines(base), isTrue);
      expect(_countLitDots(base), greaterThan(100));
      expect(lowContrast, isNot(equals(highContrast)));
    });
  });
}
