import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../engine/braille_library.dart';
import '../engine/types.dart';
import '../exporters/code_generators.dart';
import '../exporters/export_helpers.dart';

/// Shows an interactive modal bottom sheet for previewing and copying exports
/// across all 7 formats (`Compose`, `XML`, `React`, `Dart`, `SVG`, `TXT`, `HTML`).
Future<void> showExportSheet(
  BuildContext context, {
  required ArtConfig config,
  BrailleDesign? activeBraille,
  CustomFieldData? customField,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    builder: (context) => _ExportSheetContent(
      config: config,
      activeBraille: activeBraille,
      customField: customField,
    ),
  );
}

class _ExportSheetContent extends StatefulWidget {
  const _ExportSheetContent({
    required this.config,
    this.activeBraille,
    this.customField,
  });

  final ArtConfig config;
  final BrailleDesign? activeBraille;
  final CustomFieldData? customField;

  @override
  State<_ExportSheetContent> createState() => _ExportSheetContentState();
}

class _ExportSheetContentState extends State<_ExportSheetContent> {
  ExportFormat _format = ExportFormat.svg;
  int _fileIndex = 0;
  bool _copied = false;

  late List<ExportFile> _files;

  @override
  void initState() {
    super.initState();
    _files = generateExportFiles(
      _format,
      widget.config,
      customField: widget.customField,
      activeBraille: widget.activeBraille,
    );
  }

  void _selectFormat(ExportFormat next) {
    if (next == _format) return;
    setState(() {
      _format = next;
      _fileIndex = 0;
      _copied = false;
      _files = generateExportFiles(
        _format,
        widget.config,
        customField: widget.customField,
        activeBraille: widget.activeBraille,
      );
    });
  }

  Future<void> _copyCurrent() async {
    final code = _files[_fileIndex].code;
    await Clipboard.setData(ClipboardData(text: code));
    if (!mounted) return;
    setState(() => _copied = true);
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text('Copied ${_files[_fileIndex].filename}'),
        duration: const Duration(seconds: 2),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final meta = kFormatMeta.firstWhere((m) => m.id == _format);
    final activeFile = _files[_fileIndex.clamp(0, _files.length - 1)];

    return DraggableScrollableSheet(
      expand: false,
      initialChildSize: 0.78,
      minChildSize: 0.45,
      maxChildSize: 0.94,
      builder: (context, scrollController) {
        return Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Export · ${meta.label}',
                          style: Theme.of(context).textTheme.titleMedium
                              ?.copyWith(fontWeight: FontWeight.w600),
                        ),
                        Text(
                          meta.runtime,
                          style: Theme.of(context).textTheme.bodySmall,
                        ),
                      ],
                    ),
                  ),
                  FilledButton.icon(
                    onPressed: _copyCurrent,
                    icon: Icon(
                      _copied ? Icons.check_rounded : Icons.copy_rounded,
                      size: 18,
                    ),
                    label: Text(_copied ? 'Copied' : 'Copy'),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: [
                    for (final item in kFormatMeta) ...[
                      ChoiceChip(
                        label: Text(item.label),
                        selected: _format == item.id,
                        onSelected: (_) => _selectFormat(item.id),
                      ),
                      const SizedBox(width: 6),
                    ],
                  ],
                ),
              ),
              if (_files.length > 1) ...[
                const SizedBox(height: 8),
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: [
                      for (var i = 0; i < _files.length; i++) ...[
                        ChoiceChip(
                          label: Text(_files[i].filename),
                          selected: _fileIndex == i,
                          onSelected: (_) => setState(() {
                            _fileIndex = i;
                            _copied = false;
                          }),
                        ),
                        const SizedBox(width: 6),
                      ],
                    ],
                  ),
                ),
              ],
              const SizedBox(height: 10),
              Text(
                activeFile.filename,
                style: Theme.of(context).textTheme.labelMedium?.copyWith(
                  fontWeight: FontWeight.w600,
                ),
              ),
              const SizedBox(height: 6),
              Expanded(
                child: Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: Theme.of(context).colorScheme.surfaceContainerHighest,
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: SingleChildScrollView(
                    controller: scrollController,
                    child: SingleChildScrollView(
                      scrollDirection: Axis.horizontal,
                      child: SelectableText(
                        activeFile.code,
                        style: const TextStyle(
                          fontFamily: 'monospace',
                          fontSize: 12,
                          height: 1.4,
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}
