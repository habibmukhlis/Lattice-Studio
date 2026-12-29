import 'package:flutter_test/flutter_test.dart';
import 'package:lattice_studio/engine/braille_dot_engine.dart';
import 'package:lattice_studio/engine/braille_library.dart';
import 'package:lattice_studio/engine/types.dart';

void main() {
  BrailleDesign designById(String id) =>
      kBrailleDesigns.firstWhere((d) => d.id == id);

  group('braille_dot_engine', () {
    test('resolveBrailleSceneId and getBrailleSceneSpec map all 9 designs', () {
      const mapping = {
        'winged-angel': BrailleSceneId.god,
        'spiral-galaxy': BrailleSceneId.galaxy,
        'floral-swirl': BrailleSceneId.flower,
        'lily-stem': BrailleSceneId.lilies,
        'lotus-flower': BrailleSceneId.lotus,
        'tulip-bouquet': BrailleSceneId.bouquet,
        'jellyfish': BrailleSceneId.jellyfish,
        'human-brain': BrailleSceneId.brain,
        'meditating-figure': BrailleSceneId.calm,
      };
      mapping.forEach((id, expectedScene) {
        final resolved = resolveBrailleSceneId(id);
        expect(resolved, equals(expectedScene));
        final spec = getBrailleSceneSpec(resolved);
        expect(spec.id, equals(expectedScene));
        expect(spec.cell, greaterThan(0));
        expect(spec.label, isNotEmpty);
      });
      expect(resolveBrailleSceneId('unknown'), equals(BrailleSceneId.generic));
      expect(resolveBrailleSceneId(null), equals(BrailleSceneId.generic));
    });

    test('decodeBrailleShape sorts by Hilbert curve, groups tulips, caps dots',
        () {
      final bouquet = designById('tulip-bouquet');
      final shape = decodeBrailleShape(
        bouquet.text,
        stripSpaces: true,
        bouquetGroups: true,
        maxDots: 500,
      );
      expect(shape.count, lessThanOrEqualTo(500));
      expect(shape.count, greaterThan(0));
      expect(shape.groups.any((g) => g > 0), isTrue);

      final empty = decodeBrailleShape('\u2800  \n\u2800');
      expect(empty.count, equals(1));
      expect(empty.width, equals(1));
      expect(empty.height, equals(1));
    });

    test('createBrailleDotState allocates extra dots for lotus/flower/jelly',
        () {
      final lotus = createBrailleDotState(
        designById('lotus-flower').text,
        BrailleSceneId.lotus,
        maxDots: 600,
      );
      expect(lotus.count, equals(lotus.shapeCount * 2));

      final flower = createBrailleDotState(
        designById('floral-swirl').text,
        BrailleSceneId.flower,
        maxDots: 400,
      );
      expect(flower.count, equals(flower.shapeCount + 36));

      final lilies = createBrailleDotState(
        designById('lily-stem').text,
        BrailleSceneId.lilies,
        maxDots: 400,
      );
      expect(lilies.count, equals(lilies.shapeCount + 36));

      final jelly = createBrailleDotState(
        designById('jellyfish').text,
        BrailleSceneId.jellyfish,
        maxDots: 400,
      );
      expect(jelly.count, equals(jelly.shapeCount + 45));
    });

    test('poseBrailleDots animates god, galaxy, lotus, jellyfish, and brain',
        () {
      for (final (id, scene) in [
        ('winged-angel', BrailleSceneId.god),
        ('spiral-galaxy', BrailleSceneId.galaxy),
        ('lotus-flower', BrailleSceneId.lotus),
        ('jellyfish', BrailleSceneId.jellyfish),
        ('human-brain', BrailleSceneId.brain),
      ]) {
        final state = createBrailleDotState(
          designById(id).text,
          scene,
          maxDots: 200,
        );
        final x0 = List<double>.from(state.x);
        final y0 = List<double>.from(state.y);
        poseBrailleDots(state, 1.8);
        var moved = false;
        for (var i = 0; i < state.shapeCount; i++) {
          if ((state.x[i] - x0[i]).abs() > 1e-3 ||
              (state.y[i] - y0[i]).abs() > 1e-3) {
            moved = true;
            break;
          }
        }
        expect(moved, isTrue, reason: '$scene should animate when time > 0');
      }
    });

    test('triggerBrailleIntro and stepBrailleDots drive physics and tilt', () {
      final state = createBrailleDotState(
        designById('human-brain').text,
        BrailleSceneId.brain,
        maxDots: 200,
      );
      triggerBrailleIntro(state);
      expect(state.disturbed, isTrue);
      expect(state.shown.every((s) => s == 0.0), isTrue);

      final pointer = BraillePointer(
        touching: true,
        x: 280,
        y: 120,
        waves: [BrailleWave(x: 180, y: 215, power: 1.0, radius: 520)],
      );

      for (var i = 0; i < 30; i++) {
        stepBrailleDots(
          state,
          pointer,
          0.02,
          0.6,
          touchMode: TouchMode.repel,
          touchReaction: TouchReaction.wave,
          options: const BrailleStepOptions(tilt3d: true, depth3d: 0.5),
        );
      }

      expect(pointer.waves, isEmpty);
      expect(pointer.tiltX, greaterThan(0.0));
      expect(pointer.tiltY, lessThan(0.0));
      expect(state.shown.any((s) => s > 0.0), isTrue);
    });

    test('stepBrailleDots applies opposite forces for repel vs attract', () {
      final repelState = createBrailleDotState(
        designById('human-brain').text,
        BrailleSceneId.brain,
        maxDots: 120,
      );
      final attractState = createBrailleDotState(
        designById('human-brain').text,
        BrailleSceneId.brain,
        maxDots: 120,
      );
      // Pick a dot strictly to the right of the center pointer
      var idx = 0;
      for (var i = 0; i < repelState.shapeCount; i++) {
        if (repelState.x[i] - 180 > 15 && (repelState.y[i] - 215).abs() < 20) {
          idx = i;
          break;
        }
      }
      final ptrA = BraillePointer(touching: true, x: 180, y: 215);
      final ptrB = BraillePointer(touching: true, x: 180, y: 215);
      stepBrailleDots(
        repelState,
        ptrA,
        0.02,
        0.0,
        touchRadius: 200,
        touchMode: TouchMode.repel,
      );
      stepBrailleDots(
        attractState,
        ptrB,
        0.02,
        0.0,
        touchRadius: 200,
        touchMode: TouchMode.attract,
      );

      final dx = repelState.x[idx] - 180;
      expect(repelState.speedX[idx] * dx, greaterThan(0));
      expect(attractState.speedX[idx] * dx, lessThan(0));
    });

    test('getBrailleEffectiveDotCount and viewport transform scale cleanly',
        () {
      expect(getBrailleEffectiveDotCount(1000, 0.5), equals(500));
      expect(getBrailleEffectiveDotCount(1000, 1.0), equals(1000));
      expect(getBrailleEffectiveDotCount(1000, 2.4), equals(2000));

      final off = getBrailleViewportTransform(720, 860, MirrorSide.off);
      expect(off.scale, closeTo(2.0, 1e-6));
      expect(off.originX, closeTo(0.0, 1e-6));
      expect(off.originY, closeTo(0.0, 1e-6));

      final bottom = getBrailleViewportTransform(720, 860, MirrorSide.bottom);
      expect(bottom.scale, lessThan(off.scale));
      expect(bottom.originY, lessThan(860 * 0.62));
    });
  });
}
