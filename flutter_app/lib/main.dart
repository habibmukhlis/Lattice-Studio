import 'package:material_ui/material_ui.dart';

import 'engine/braille_library.dart';
import 'engine/particles.dart';
import 'engine/types.dart';
import 'widgets/braille_dot_canvas.dart';
import 'widgets/draw_studio_view.dart';
import 'widgets/export_sheet.dart';
import 'widgets/procedural_canvas.dart';

void main() {
  runApp(const LatticeStudioApp());
}

class LatticeStudioApp extends StatelessWidget {
  const LatticeStudioApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Lattice Studio',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: .fromSeed(
          seedColor: const Color(0xFF445C46),
          surface: const Color(0xFFF7FAF2),
        ),
      ),
      home: const LatticeStudioHome(),
    );
  }
}

enum _CollectionMode { procedural, braille, draw }

class LatticeStudioHome extends StatefulWidget {
  const LatticeStudioHome({super.key});

  @override
  State<LatticeStudioHome> createState() => _LatticeStudioHomeState();
}

class _LatticeStudioHomeState extends State<LatticeStudioHome> {
  ArtConfig _config = kDefaultConfig;
  _CollectionMode _mode = _CollectionMode.procedural;
  BrailleDesign _activeBrailleDesign = kBrailleDesigns.first;
  CustomFieldData? _customField;
  bool _showStylePanel = false;

  Color _parseColor(String hex) {
    final rgb = parseHexRgb(hex);
    return Color.fromRGBO(rgb.r, rgb.g, rgb.b, 1.0);
  }

  void _selectProceduralPreset(PresetId preset) {
    setState(() {
      _mode = _CollectionMode.procedural;
      _customField = null;
      _config = _config.copyWith(preset: preset);
    });
  }

  void _selectBrailleDesign(BrailleDesign design) {
    setState(() {
      _mode = _CollectionMode.braille;
      _activeBrailleDesign = design;
    });
  }

  void _applyCustomSketch(CustomFieldData field) {
    setState(() {
      _customField = field;
      _mode = _CollectionMode.procedural;
    });
  }

  void _selectPalette(PalettePreset palette) {
    setState(() {
      _config = _config.copyWith(
        palette: palette.id,
        background: palette.background,
        dotPrimary: palette.dotPrimary,
        dotSecondary: palette.dotSecondary,
      );
    });
  }

  void _setMode(_CollectionMode mode) {
    if (mode == _mode) return;
    if (mode == _CollectionMode.procedural) {
      setState(() => _mode = _CollectionMode.procedural);
    } else if (mode == _CollectionMode.braille) {
      _selectBrailleDesign(_activeBrailleDesign);
    } else {
      setState(() => _mode = _CollectionMode.draw);
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = resolveEffectiveColorsFromConfig(_config);
    final bgColor = _parseColor(colors.background);
    final inkColor = _parseColor(colors.dotPrimary);

    return Scaffold(
      backgroundColor: bgColor,
      body: SafeArea(
        child: Column(
          children: [
            _TopPresetBar(
              config: _config,
              mode: _mode,
              activeBrailleId: _activeBrailleDesign.id,
              hasCustomField: _customField != null,
              inkColor: inkColor,
              showStylePanel: _showStylePanel,
              onSetMode: _setMode,
              onSelectPreset: _selectProceduralPreset,
              onSelectBraille: _selectBrailleDesign,
              onToggleInvert: () => setState(
                () => _config = _config.copyWith(invert: !_config.invert),
              ),
              onTogglePlaying: () => setState(
                () => _config = _config.copyWith(playing: !_config.playing),
              ),
              onToggleStylePanel: () =>
                  setState(() => _showStylePanel = !_showStylePanel),
              onOpenExport: () => showExportSheet(
                context,
                config: _config,
                activeBraille: _mode == _CollectionMode.braille
                    ? _activeBrailleDesign
                    : null,
                customField: _mode == _CollectionMode.braille
                    ? null
                    : _customField,
              ),
            ),
            Expanded(
              child: switch (_mode) {
                _CollectionMode.braille => BrailleDotCanvas(
                  design: _activeBrailleDesign,
                  config: _config,
                ),
                _CollectionMode.draw => DrawStudioView(
                  config: _config,
                  hasAppliedSketch: _customField != null,
                  onApplyField: _applyCustomSketch,
                ),
                _CollectionMode.procedural => ProceduralCanvas(
                  config: _config,
                  customField: _customField,
                ),
              },
            ),
            if (_showStylePanel)
              _StyleCustomizationPanel(
                config: _config,
                inkColor: inkColor,
                bgColor: bgColor,
                onChanged: (next) => setState(() => _config = next),
                onSelectPalette: _selectPalette,
              ),
            _BottomControlBar(
              config: _config,
              inkColor: inkColor,
              bgColor: bgColor,
              onChanged: (next) => setState(() => _config = next),
            ),
          ],
        ),
      ),
    );
  }
}

class _TopPresetBar extends StatelessWidget {
  const _TopPresetBar({
    required this.config,
    required this.mode,
    required this.activeBrailleId,
    required this.hasCustomField,
    required this.inkColor,
    required this.showStylePanel,
    required this.onSetMode,
    required this.onSelectPreset,
    required this.onSelectBraille,
    required this.onToggleInvert,
    required this.onTogglePlaying,
    required this.onToggleStylePanel,
    required this.onOpenExport,
  });

  final ArtConfig config;
  final _CollectionMode mode;
  final String? activeBrailleId;
  final bool hasCustomField;
  final Color inkColor;
  final bool showStylePanel;
  final ValueChanged<_CollectionMode> onSetMode;
  final ValueChanged<PresetId> onSelectPreset;
  final ValueChanged<BrailleDesign> onSelectBraille;
  final VoidCallback onToggleInvert;
  final VoidCallback onTogglePlaying;
  final VoidCallback onToggleStylePanel;
  final VoidCallback onOpenExport;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(
        border: Border(
          bottom: BorderSide(color: inkColor.withValues(alpha: 0.14)),
        ),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            children: [
              Text(
                'Lattice Studio',
                style: Theme.of(context).textTheme.titleMedium?.copyWith(
                  color: inkColor,
                  fontWeight: FontWeight.w600,
                ),
              ),
              const Spacer(),
              ActionChip(
                avatar: Icon(Icons.code_rounded, size: 16, color: inkColor),
                label: const Text('Export'),
                onPressed: onOpenExport,
              ),
              const SizedBox(width: 6),
              FilterChip(
                label: const Text('Style'),
                selected: showStylePanel,
                onSelected: (_) => onToggleStylePanel(),
              ),
              const SizedBox(width: 6),
              FilterChip(
                label: const Text('Invert'),
                selected: config.invert,
                onSelected: (_) => onToggleInvert(),
              ),
              const SizedBox(width: 4),
              IconButton(
                tooltip: config.playing ? 'Pause' : 'Play',
                onPressed: onTogglePlaying,
                icon: Icon(
                  config.playing
                      ? Icons.pause_rounded
                      : Icons.play_arrow_rounded,
                  color: inkColor,
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Row(
            children: [
              ChoiceChip(
                label: const Text('Procedural'),
                selected: mode == _CollectionMode.procedural,
                onSelected: (_) => onSetMode(_CollectionMode.procedural),
              ),
              const SizedBox(width: 6),
              ChoiceChip(
                label: const Text('Braille'),
                selected: mode == _CollectionMode.braille,
                onSelected: (_) => onSetMode(_CollectionMode.braille),
              ),
              const SizedBox(width: 6),
              ChoiceChip(
                label: const Text('Draw'),
                selected: mode == _CollectionMode.draw,
                onSelected: (_) => onSetMode(_CollectionMode.draw),
              ),
              const SizedBox(width: 10),
              Container(
                width: 1,
                height: 22,
                color: inkColor.withValues(alpha: 0.2),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: [
                      if (mode == _CollectionMode.procedural) ...[
                        if (hasCustomField) ...[
                          Chip(
                            label: const Text('Custom Sketch'),
                            avatar: Icon(
                              Icons.brush_rounded,
                              size: 14,
                              color: inkColor,
                            ),
                          ),
                          const SizedBox(width: 6),
                        ],
                        for (final preset in kArtPresets) ...[
                          ChoiceChip(
                            label: Text(preset.name),
                            selected:
                                !hasCustomField && config.preset == preset.id,
                            onSelected: (_) => onSelectPreset(preset.id),
                          ),
                          const SizedBox(width: 6),
                        ],
                      ] else if (mode == _CollectionMode.braille)
                        for (final design in kBrailleDesigns) ...[
                          ChoiceChip(
                            label: Text(design.name),
                            selected: activeBrailleId == design.id,
                            onSelected: (_) => onSelectBraille(design),
                          ),
                          const SizedBox(width: 6),
                        ]
                      else
                        Text(
                          'Freehand Sketch Studio',
                          style: Theme.of(context).textTheme.labelMedium
                              ?.copyWith(color: inkColor.withValues(alpha: 0.7)),
                        ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _StyleCustomizationPanel extends StatelessWidget {
  const _StyleCustomizationPanel({
    required this.config,
    required this.inkColor,
    required this.bgColor,
    required this.onChanged,
    required this.onSelectPalette,
  });

  final ArtConfig config;
  final Color inkColor;
  final Color bgColor;
  final ValueChanged<ArtConfig> onChanged;
  final ValueChanged<PalettePreset> onSelectPalette;

  String _capLabel(String value) =>
      value.isEmpty ? value : '${value[0].toUpperCase()}${value.substring(1)}';

  @override
  Widget build(BuildContext context) {
    return Container(
      constraints: const BoxConstraints(maxHeight: 220),
      width: double.infinity,
      decoration: BoxDecoration(
        color: bgColor,
        border: Border(
          top: BorderSide(color: inkColor.withValues(alpha: 0.14)),
        ),
      ),
      child: SingleChildScrollView(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            _ChipGroupRow(
              label: 'Palette',
              inkColor: inkColor,
              children: [
                for (final p in kPalettes)
                  ChoiceChip(
                    avatar: Container(
                      width: 12,
                      height: 12,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: Color.fromRGBO(
                          parseHexRgb(p.dotPrimary).r,
                          parseHexRgb(p.dotPrimary).g,
                          parseHexRgb(p.dotPrimary).b,
                          1.0,
                        ),
                        border: Border.all(
                          color: inkColor.withValues(alpha: 0.3),
                        ),
                      ),
                    ),
                    label: Text(p.name),
                    selected: config.palette == p.id,
                    onSelected: (_) => onSelectPalette(p),
                  ),
              ],
            ),
            const SizedBox(height: 8),
            _ChipGroupRow(
              label: 'Shape',
              inkColor: inkColor,
              children: [
                for (final shape in DotShape.values)
                  ChoiceChip(
                    label: Text(shape.label),
                    selected: config.dotShape == shape,
                    onSelected: (_) =>
                        onChanged(config.copyWith(dotShape: shape)),
                  ),
              ],
            ),
            const SizedBox(height: 8),
            _ChipGroupRow(
              label: 'Mirror',
              inkColor: inkColor,
              children: [
                for (final side in MirrorSide.values)
                  ChoiceChip(
                    label: Text(_capLabel(side.name)),
                    selected: config.mirrorSide == side,
                    onSelected: (_) =>
                        onChanged(config.copyWith(mirrorSide: side)),
                  ),
              ],
            ),
            const SizedBox(height: 8),
            _ChipGroupRow(
              label: 'Touch Mode',
              inkColor: inkColor,
              children: [
                for (final tm in TouchMode.values)
                  ChoiceChip(
                    label: Text(tm.label),
                    selected: config.touchMode == tm,
                    onSelected: (_) =>
                        onChanged(config.copyWith(touchMode: tm)),
                  ),
              ],
            ),
            const SizedBox(height: 8),
            _ChipGroupRow(
              label: 'Reaction',
              inkColor: inkColor,
              children: [
                for (final tr in TouchReaction.values)
                  ChoiceChip(
                    label: Text(tr.label),
                    selected: config.touchReaction == tr,
                    onSelected: (_) =>
                        onChanged(config.copyWith(touchReaction: tr)),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _ChipGroupRow extends StatelessWidget {
  const _ChipGroupRow({
    required this.label,
    required this.inkColor,
    required this.children,
  });

  final String label;
  final Color inkColor;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        SizedBox(
          width: 84,
          child: Text(
            label,
            style: Theme.of(context).textTheme.labelSmall?.copyWith(
              color: inkColor.withValues(alpha: 0.8),
              fontWeight: FontWeight.w600,
            ),
          ),
        ),
        Expanded(
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                for (final child in children) ...[
                  child,
                  const SizedBox(width: 6),
                ],
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class _BottomControlBar extends StatelessWidget {
  const _BottomControlBar({
    required this.config,
    required this.inkColor,
    required this.bgColor,
    required this.onChanged,
  });

  final ArtConfig config;
  final Color inkColor;
  final Color bgColor;
  final ValueChanged<ArtConfig> onChanged;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      decoration: BoxDecoration(
        color: bgColor,
        border: Border(
          top: BorderSide(color: inkColor.withValues(alpha: 0.14)),
        ),
      ),
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: Row(
          children: [
            _CompactSlider(
              label: 'Scale',
              valueText: config.dotScale.toStringAsFixed(2),
              value: config.dotScale,
              min: 0.3,
              max: 1.05,
              inkColor: inkColor,
              onChanged: (v) => onChanged(config.copyWith(dotScale: v)),
            ),
            const SizedBox(width: 14),
            _CompactSlider(
              label: 'Contrast',
              valueText: config.contrast.toStringAsFixed(2),
              value: config.contrast,
              min: 0.6,
              max: 1.8,
              inkColor: inkColor,
              onChanged: (v) => onChanged(config.copyWith(contrast: v)),
            ),
            const SizedBox(width: 14),
            _CompactSlider(
              label: 'Density',
              valueText: config.density.toStringAsFixed(2),
              value: config.density,
              min: 0.25,
              max: 2.4,
              inkColor: inkColor,
              onChanged: (v) => onChanged(config.copyWith(density: v)),
            ),
            const SizedBox(width: 14),
            _CompactSlider(
              label: 'Dispersal',
              valueText: '${(config.dispersal * 100).round()}%',
              value: config.dispersal,
              min: 0.0,
              max: 1.0,
              inkColor: inkColor,
              onChanged: (v) => onChanged(config.copyWith(dispersal: v)),
            ),
            const SizedBox(width: 14),
            _CompactSlider(
              label: 'Depth 3D',
              valueText: '${(config.depth3d * 100).round()}%',
              value: config.depth3d,
              min: 0.0,
              max: 1.0,
              inkColor: inkColor,
              onChanged: (v) => onChanged(config.copyWith(depth3d: v)),
            ),
            const SizedBox(width: 14),
            _CompactSlider(
              label: 'Motion',
              valueText: '${(config.waveSpeed * 50).round()}',
              value: config.waveSpeed,
              min: 0.0,
              max: 2.0,
              inkColor: inkColor,
              onChanged: (v) => onChanged(config.copyWith(waveSpeed: v)),
            ),
          ],
        ),
      ),
    );
  }
}

class _CompactSlider extends StatelessWidget {
  const _CompactSlider({
    required this.label,
    required this.valueText,
    required this.value,
    required this.min,
    required this.max,
    required this.inkColor,
    required this.onChanged,
  });

  final String label;
  final String valueText;
  final double value;
  final double min;
  final double max;
  final Color inkColor;
  final ValueChanged<double> onChanged;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 150,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                label,
                style: Theme.of(context).textTheme.labelSmall?.copyWith(
                  color: inkColor.withValues(alpha: 0.8),
                  fontWeight: FontWeight.w600,
                ),
              ),
              Text(
                valueText,
                style: Theme.of(context).textTheme.labelSmall?.copyWith(
                  color: inkColor,
                ),
              ),
            ],
          ),
          SliderTheme(
            data: SliderTheme.of(context).copyWith(
              activeTrackColor: inkColor,
              thumbColor: inkColor,
              inactiveTrackColor: inkColor.withValues(alpha: 0.2),
              trackHeight: 2.5,
              thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 6),
              overlayShape: const RoundSliderOverlayShape(overlayRadius: 12),
            ),
            child: Slider(
              value: value.clamp(min, max).toDouble(),
              min: min,
              max: max,
              onChanged: onChanged,
            ),
          ),
        ],
      ),
    );
  }
}
