import 'package:flutter_test/flutter_test.dart';
import 'package:lattice_studio/engine/braille_library.dart';
import 'package:lattice_studio/engine/types.dart';
import 'package:lattice_studio/exporters/code_generators.dart';
import 'package:lattice_studio/exporters/export_helpers.dart';

bool _isOnlyBrailleAndNewlines(String s) {
  for (final code in s.codeUnits) {
    if (code == 0x0A) continue;
    if (code < 0x2800 || code > 0x28FF) return false;
  }
  return true;
}

void main() {
  final brain = kBrailleDesigns.firstWhere((d) => d.id == 'human-brain');

  group('exporters', () {
    test('kFormatMeta lists 7 formats with HTML last', () {
      expect(kFormatMeta, hasLength(7));
      expect(kFormatMeta.last.id, equals(ExportFormat.html));
      expect(
        kFormatMeta.map((m) => m.id).toList(),
        equals([
          ExportFormat.compose,
          ExportFormat.xml,
          ExportFormat.react,
          ExportFormat.dart,
          ExportFormat.svg,
          ExportFormat.txt,
          ExportFormat.html,
        ]),
      );
    });

    test('every ExportFormat generates non-empty files in both modes', () {
      final cfg = kDefaultConfig.copyWith(
        preset: PresetId.orbitalLattice,
        dotShape: DotShape.diamond,
        contrast: 1.4,
        depth3d: 0.65,
        waveSpeed: 1.1,
      );
      for (final fmt in ExportFormat.values) {
        final procFiles = generateExportFiles(fmt, cfg);
        expect(procFiles, isNotEmpty, reason: 'procedural $fmt empty');
        expect(procFiles.first.code.trim(), isNotEmpty);

        final brailleFiles = generateExportFiles(
          fmt,
          cfg,
          activeBraille: brain,
        );
        expect(brailleFiles, isNotEmpty, reason: 'braille $fmt empty');
        expect(brailleFiles.first.code.trim(), isNotEmpty);
      }
    });

    test('generateSvgFiles emits hex colors, all 8 shapes, and reflection', () {
      for (final shape in DotShape.values) {
        final cfg = kDefaultConfig.copyWith(
          dotShape: shape,
          spacing: 10.0,
          qualityCap: QualityCap.low,
          mirrorSide: MirrorSide.bottom,
        );
        final files = generateSvgFiles(cfg);
        final svg = files.first.code;
        expect(svg, startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
        expect(svg, contains('fill="#'));
        expect(svg, isNot(contains('rgb(')));
        expect(svg, contains('<g id="reflection" data-mirror-side="bottom">'));
      }

      final brailleSvg = generateSvgFiles(
        kDefaultConfig.copyWith(
          dotShape: DotShape.star,
          qualityCap: QualityCap.low,
          mirrorSide: MirrorSide.right,
        ),
        activeBraille: brain,
      ).first.code;
      expect(brailleSvg, contains('<polygon'));
      expect(
        brailleSvg,
        contains('<g id="reflection" data-mirror-side="right">'),
      );
    });

    test('generateTxtFiles returns verbatim Braille or pure procedural Braille',
        () {
      final verbatim = generateTxtFiles(
        kDefaultConfig,
        activeBraille: brain,
      ).first;
      expect(verbatim.filename, equals('human-brain.txt'));
      expect(verbatim.code, equals(brain.text));

      final proc = generateTxtFiles(
        kDefaultConfig.copyWith(preset: PresetId.topographicRipple),
      ).first;
      expect(proc.filename, equals('topographic-ripple.txt'));
      expect(_isOnlyBrailleAndNewlines(proc.code), isTrue);
    });
  });
}
