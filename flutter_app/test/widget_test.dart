import 'package:flutter_test/flutter_test.dart';
import 'package:lattice_studio/main.dart';
import 'package:lattice_studio/widgets/braille_dot_canvas.dart';
import 'package:lattice_studio/widgets/draw_studio_view.dart';
import 'package:lattice_studio/widgets/procedural_canvas.dart';

void main() {
  testWidgets(
    'LatticeStudioApp switches presets, Braille designs, Draw, and Export',
    (WidgetTester tester) async {
      await tester.pumpWidget(const LatticeStudioApp());
      await tester.pump(const Duration(milliseconds: 50));

      expect(find.byType(ProceduralCanvas), findsOneWidget);
      expect(find.byType(BrailleDotCanvas), findsNothing);
      expect(find.text('Lattice Studio'), findsOneWidget);
      expect(find.text('Procedural'), findsOneWidget);
      expect(find.text('Braille'), findsOneWidget);
      expect(find.text('Draw'), findsOneWidget);
      expect(find.text('Invert'), findsOneWidget);
      expect(find.text('Style'), findsOneWidget);
      expect(find.text('Density'), findsOneWidget);
      expect(find.text('Dispersal'), findsOneWidget);

      // Switch procedural preset
      final orbitalChip = find.text('Orbital Lattice');
      await tester.ensureVisible(orbitalChip);
      await tester.pump(const Duration(milliseconds: 50));
      await tester.tap(orbitalChip);
      await tester.pump(const Duration(milliseconds: 50));

      // Switch to Braille collection and select Human Brain
      await tester.tap(find.text('Braille'));
      await tester.pump(const Duration(milliseconds: 50));
      expect(find.byType(BrailleDotCanvas), findsOneWidget);
      expect(find.byType(ProceduralCanvas), findsNothing);

      final brainChip = find.text('Human Brain');
      await tester.ensureVisible(brainChip);
      await tester.pump(const Duration(milliseconds: 50));
      await tester.tap(brainChip);
      await tester.pump(const Duration(milliseconds: 50));

      // Open Style panel and change Palette & DotShape
      await tester.tap(find.text('Style'));
      await tester.pump(const Duration(milliseconds: 50));
      expect(find.text('Palette'), findsOneWidget);
      expect(find.text('Shape'), findsOneWidget);
      expect(find.text('Mirror'), findsOneWidget);
      expect(find.text('Touch Mode'), findsOneWidget);
      expect(find.text('Reaction'), findsOneWidget);

      final cobaltChip = find.text('Cobalt Print');
      await tester.ensureVisible(cobaltChip);
      await tester.pump(const Duration(milliseconds: 50));
      await tester.tap(cobaltChip);
      await tester.pump(const Duration(milliseconds: 50));

      final diamondChip = find.text('Diamond');
      await tester.ensureVisible(diamondChip);
      await tester.pump(const Duration(milliseconds: 50));
      await tester.tap(diamondChip);
      await tester.pump(const Duration(milliseconds: 50));

      expect(find.byType(BrailleDotCanvas), findsOneWidget);

      // Switch to Draw studio
      await tester.tap(find.text('Draw'));
      await tester.pump(const Duration(milliseconds: 50));
      expect(find.byType(DrawStudioView), findsOneWidget);
      expect(find.text('Apply to Stage'), findsOneWidget);

      // Switch back to Procedural
      await tester.tap(find.text('Procedural'));
      await tester.pump(const Duration(milliseconds: 50));
      expect(find.byType(ProceduralCanvas), findsOneWidget);
      expect(find.byType(BrailleDotCanvas), findsNothing);

      // Open Export sheet and verify format tabs and Copy button
      await tester.tap(find.text('Export'));
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.text('Compose'), findsOneWidget);
      expect(find.text('SVG'), findsOneWidget);
      expect(find.text('TXT'), findsOneWidget);
      expect(find.text('HTML'), findsOneWidget);
      expect(find.text('Copy'), findsOneWidget);
    },
  );
}
