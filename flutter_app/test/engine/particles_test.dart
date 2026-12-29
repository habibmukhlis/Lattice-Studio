import 'package:flutter_test/flutter_test.dart';
import 'package:lattice_studio/engine/particles.dart';
import 'package:lattice_studio/engine/types.dart';

void main() {
  group('particles', () {
    test('createRng is deterministic for identical seeds', () {
      final a = createRng(4219);
      final b = createRng(4219);
      for (var i = 0; i < 10; i++) {
        expect(a(), equals(b()));
      }
    });

    test('buildParticles respects maxParticles cap and normalizes coordinates',
        () {
      final list = buildParticles(kDefaultConfig, 400, 400, maxParticles: 500);
      expect(list, isNotEmpty);
      expect(list.length, lessThanOrEqualTo(500));
      for (final p in list) {
        expect(p.baseX, inInclusiveRange(-1.0, 1.0));
        expect(p.baseY, inInclusiveRange(-1.0, 1.0));
        expect(p.baseZ, inInclusiveRange(-0.2, 1.0));
        expect(p.density, inInclusiveRange(0.0, 1.0));
      }
    });

    test('poseParticles rests at base coordinates when t == 0', () {
      final list = buildParticles(
        kDefaultConfig.copyWith(preset: PresetId.orbitalLattice),
        240,
        240,
        maxParticles: 200,
      );
      poseParticles(list, PresetId.orbitalLattice, 0.0);
      for (final p in list) {
        expect(p.poseX, equals(p.baseX));
        expect(p.poseY, equals(p.baseY));
        expect(p.poseAlpha, equals(1.0));
      }
    });

    test('poseParticles animates orbitalLattice without collapsing', () {
      final list = buildParticles(
        kDefaultConfig.copyWith(preset: PresetId.orbitalLattice),
        240,
        240,
        maxParticles: 200,
      );
      poseParticles(list, PresetId.orbitalLattice, 1.5);
      final moved = list.any((p) => (p.poseX! - p.baseX).abs() > 1e-4);
      expect(moved, isTrue);
    });

    test('triggerParticleIntro sets non-zero offsets and shown == 0', () {
      final list = buildParticles(kDefaultConfig, 240, 240, maxParticles: 150);
      triggerParticleIntro(list, kDefaultConfig.preset);
      expect(list.every((p) => p.shown == 0), isTrue);
      expect(
        list.any((p) => p.offsetX.abs() > 1e-3 || p.offsetY.abs() > 1e-3),
        isTrue,
      );
    });

    test('stepParticles springs particles toward rest and damps tilt', () {
      final list = buildParticles(kDefaultConfig, 240, 240, maxParticles: 100);
      final p0 = list.first;
      p0.offsetX = 0.5;
      p0.offsetY = -0.4;
      final pointer = PointerState(
        active: true,
        nx: 0.8,
        ny: -0.6,
      );

      for (var i = 0; i < 40; i++) {
        stepParticles(list, pointer, kDefaultConfig, 240, 240, 0.016, i * 0.016);
      }

      expect(p0.offsetX.abs(), lessThan(0.5));
      expect(pointer.tiltX, greaterThan(0.0));
      expect(pointer.tiltY, lessThan(0.0));
    });

    test('stepParticles applies repel vs attract pointer forces', () {
      final repelList = buildParticles(
        kDefaultConfig.copyWith(touchMode: TouchMode.repel, touchRadius: 200),
        200,
        200,
        maxParticles: 120,
      );
      final attractList = buildParticles(
        kDefaultConfig.copyWith(touchMode: TouchMode.attract, touchRadius: 200),
        200,
        200,
        maxParticles: 120,
      );
      final target = repelList.firstWhere(
        (p) => (p.baseX - 0.1).abs() < 0.2 && p.baseX > 0.02,
        orElse: () => repelList.first,
      );
      final idx = repelList.indexOf(target);

      final ptrA = PointerState(active: true, nx: 0.0, ny: 0.0);
      final ptrB = PointerState(active: true, nx: 0.0, ny: 0.0);
      stepParticles(
        repelList,
        ptrA,
        kDefaultConfig.copyWith(touchMode: TouchMode.repel, touchRadius: 200),
        200,
        200,
        0.03,
        0.03,
      );
      stepParticles(
        attractList,
        ptrB,
        kDefaultConfig.copyWith(touchMode: TouchMode.attract, touchRadius: 200),
        200,
        200,
        0.03,
        0.03,
      );

      final repelDot = repelList[idx].vx * target.baseX +
          repelList[idx].vy * target.baseY;
      final attractDot = attractList[idx].vx * target.baseX +
          attractList[idx].vy * target.baseY;
      expect(repelDot, greaterThan(0));
      expect(attractDot, lessThan(0));
    });

    test('stepParticles advances and expires ParticleWave rings', () {
      final list = buildParticles(kDefaultConfig, 200, 200, maxParticles: 60);
      final pointer = PointerState(
        waves: [ParticleWave(x: 0.0, y: 0.0, power: 1.0, radius: 2.55)],
      );
      stepParticles(list, pointer, kDefaultConfig, 200, 200, 0.03, 0.03);
      expect(pointer.waves, isEmpty);
    });

    test('color helpers parse, mix, and format hex correctly', () {
      expect(parseHexRgb('#244A73'), equals((r: 36, g: 74, b: 115)));
      expect(parseHexRgb('#fff'), equals((r: 255, g: 255, b: 255)));
      expect(rgbToHex(36, 74, 115), equals('#244A73'));
      expect(mixHexRgb('#000000', '#FFFFFF', 0.5),
          equals((r: 128, g: 128, b: 128)));
      expect(mixHexRgb('#000000', '#FFFFFF', -1.0), equals((r: 0, g: 0, b: 0)));
      expect(
          mixHexRgb('#000000', '#FFFFFF', 2.0), equals((r: 255, g: 255, b: 255)));
    });

    test('contrast and exposure helpers behave symmetrically and clamp', () {
      expect(computeContrastNorm(1.08), closeTo(1.0, 1e-6));
      expect(applyContrastTone(0.5, 1.8), closeTo(0.5, 1e-6));
      expect(applyContrastTone(0.8, 1.8), greaterThan(applyContrastTone(0.8, 0.6)));
      expect(applyContrastTone(0.2, 1.8), lessThan(applyContrastTone(0.2, 0.6)));
      expect(computeScaleExposureFactor(0.78), closeTo(1.0, 1e-6));
      expect(computeScaleExposureFactor(0.3), greaterThan(1.0));
      expect(computeScaleExposureFactor(1.05), lessThan(1.0));
      expect(computeExposureAlpha(0.8, 1.8, 0.78),
          greaterThan(computeExposureAlpha(0.8, 0.6, 0.78)));
    });

    test('resolveEffectiveColors handles normal, inverted, and contrast shifts',
        () {
      double lum(String hex) {
        final c = parseHexRgb(hex);
        return (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) / 255.0;
      }

      final normal = resolveEffectiveColors(
        background: '#F7FAF2',
        dotPrimary: '#445C46',
        dotSecondary: '#7B8B7B',
      );
      expect(normal.background, equals('#F7FAF2'));
      expect(normal.dotPrimary, equals('#445C46'));

      final invertedLight = resolveEffectiveColors(
        background: '#F7FAF2',
        dotPrimary: '#445C46',
        dotSecondary: '#7B8B7B',
        invert: true,
      );
      expect(lum(invertedLight.background), lessThan(0.35));
      expect(lum(invertedLight.dotPrimary), greaterThan(0.8));

      final invertedDark = resolveEffectiveColors(
        background: '#111412',
        dotPrimary: '#E4ECE5',
        dotSecondary: '#8A998C',
        invert: true,
      );
      expect(lum(invertedDark.background), greaterThan(0.75));
      expect(lum(invertedDark.dotPrimary), lessThan(0.2));

      final highContrast = resolveEffectiveColors(
        background: '#F7FAF2',
        dotPrimary: '#445C46',
        dotSecondary: '#7B8B7B',
        contrast: 1.8,
      );
      final lowContrast = resolveEffectiveColors(
        background: '#F7FAF2',
        dotPrimary: '#445C46',
        dotSecondary: '#7B8B7B',
        contrast: 0.6,
      );
      expect(lum(highContrast.dotPrimary), lessThan(lum(normal.dotPrimary)));
      expect(lum(lowContrast.dotPrimary), greaterThan(lum(normal.dotPrimary)));
    });

    test('getMirrorLayout computes expected bounds for every MirrorSide', () {
      final off = getMirrorLayout(400, 300, MirrorSide.off);
      expect(off.seamAxis, equals(SeamAxis.none));
      expect(off.drawW, equals(400));
      expect(off.drawH, equals(300));

      final bottom = getMirrorLayout(400, 300, MirrorSide.bottom);
      expect(bottom.seamAxis, equals(SeamAxis.horizontal));
      expect(bottom.drawH, closeTo(186, 1e-6));
      expect(bottom.mirrorY, closeTo(186, 1e-6));

      final top = getMirrorLayout(400, 300, MirrorSide.top);
      expect(top.seamAxis, equals(SeamAxis.horizontal));
      expect(top.mirrorH, closeTo(114, 1e-6));

      final right = getMirrorLayout(400, 300, MirrorSide.right);
      expect(right.seamAxis, equals(SeamAxis.vertical));
      expect(right.drawW, closeTo(224, 1e-6));

      final left = getMirrorLayout(400, 300, MirrorSide.left);
      expect(left.seamAxis, equals(SeamAxis.vertical));
      expect(left.mirrorW, closeTo(176, 1e-6));
    });
  });
}
