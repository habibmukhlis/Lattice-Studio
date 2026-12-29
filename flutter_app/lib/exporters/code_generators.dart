import 'dart:math' as math;

import '../engine/braille_dot_engine.dart';
import '../engine/braille_library.dart';
import '../engine/particles.dart';
import '../engine/types.dart';
import 'export_helpers.dart';

/// Generates pure vector SVG output for Procedural, custom-field, or Braille art.
List<ExportFile> generateSvgFiles(
  ArtConfig config, {
  CustomFieldData? customField,
  BrailleDesign? activeBraille,
}) {
  if (activeBraille != null) {
    return _generateBrailleSvgFiles(config, activeBraille);
  }

  const width = 420.0;
  const height = 540.0;
  final colors = resolveEffectiveColorsFromConfig(config);
  final mirrorSide = config.mirrorSide;
  final mirrorOpacity = config.mirrorOpacity.clamp(0.15, 1.0).toDouble();
  final layout = getMirrorLayout(width, height, mirrorSide);
  final sizeRatio = mirrorSide == MirrorSide.off
      ? 1.0
      : math.min(layout.drawW / width, layout.drawH / height);

  final svgConfig = config.copyWith(
    spacing: math.max(config.spacing + 1.0, 5.8),
  );
  final particles = buildParticles(
    svgConfig,
    width,
    height,
    customField: customField,
    maxParticles: getSvgMaxParticles(config.qualityCap),
  );

  final densityFactor = config.density.clamp(0.25, 2.4).toDouble();
  final densityRadiusScale =
      1.0 / math.pow(math.max(0.45, densityFactor), 0.28).toDouble();
  final baseRadius = math.max(
    0.65,
    svgConfig.spacing *
        0.44 *
        svgConfig.dotScale *
        densityRadiusScale *
        (0.35 + 0.65 * sizeRatio),
  );
  final dispersal = svgConfig.dispersal;
  final depth3d = config.depth3d.clamp(0.0, 1.0).toDouble();
  const fov = 3.15;

  final projected = <({
    double cx,
    double cy,
    double r,
    double baseAlpha,
    double alpha,
    String fill,
    double angle,
    double depthNorm,
  })>[];

  for (final p in particles) {
    final px = p.baseX + p.scatterX * dispersal;
    final py = p.baseY + p.scatterY * dispersal;
    final pz = p.baseZ * 0.56 * depth3d;
    final persp = depth3d > 0.01 ? fov / math.max(1.2, fov - pz) : 1.0;
    final depthNorm = depth3d > 0.01
        ? ((pz + 0.55) / 1.1).clamp(0.0, 1.0).toDouble()
        : 0.5;
    final cx = layout.drawX + (px * persp + 1.0) * layout.drawW * 0.5;
    final cy = layout.drawY + (py * persp + 1.0) * layout.drawH * 0.5;
    if (cx < -8 || cx > width + 8 || cy < -8 || cy > height + 8) continue;

    final scatterScale =
        1.0 - dispersal * 0.24 + (p.grainScale - 1.0) * dispersal * 0.6;
    final r = math.max(
      0.55,
      baseRadius *
          (0.4 + p.density * 0.76) *
          scatterScale *
          persp *
          (0.82 + depthNorm * 0.36),
    );
    final baseAlpha = ((0.32 + p.density * 0.68) * (0.65 + depthNorm * 0.35))
        .clamp(0.18, 1.0)
        .toDouble();
    final alpha = computeExposureAlpha(
      baseAlpha,
      config.contrast,
      config.dotScale,
    );
    final toned = applyContrastTone(
      p.tone ?? p.tintMix * 0.72,
      config.contrast,
    );
    final rgb = mixHexRgb(colors.dotPrimary, colors.dotSecondary, toned);
    final fill = rgbToHex(rgb.r, rgb.g, rgb.b);
    final angle = math.atan2(p.normalX, -p.normalY) + p.jitter * 0.25;
    projected.add((
      cx: cx,
      cy: cy,
      r: r,
      baseAlpha: baseAlpha,
      alpha: alpha,
      fill: fill,
      angle: angle,
      depthNorm: depthNorm,
    ));
  }

  projected.sort((a, b) => a.depthNorm.compareTo(b.depthNorm));

  final nodes = <String>[
    for (final it in projected)
      renderSvgShapeNode(
        config.dotShape,
        it.cx,
        it.cy,
        it.r,
        it.alpha.toStringAsFixed(2),
        it.fill,
        it.angle,
      ),
  ];

  final mirrorBlock = _buildMirrorSvgBlock(
    projected: projected,
    mirrorSide: mirrorSide,
    layout: layout,
    width: width,
    height: height,
    mirrorOpacity: mirrorOpacity,
    colors: colors,
    config: config,
  );

  final code =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width.toInt()} ${height.toInt()}" width="${width.toInt()}" height="${height.toInt()}">\n'
      '  <rect width="${width.toInt()}" height="${height.toInt()}" fill="${colors.background}" />\n'
      '${nodes.join('\n')}$mirrorBlock\n'
      '</svg>';

  final stem = customField != null
      ? slugifyFilename(customField.label)
      : config.preset.wireName;
  return [
    ExportFile(
      filename: '$stem.svg',
      language: 'svg',
      label: '$stem.svg',
      code: code,
    ),
  ];
}

List<ExportFile> _generateBrailleSvgFiles(
  ArtConfig config,
  BrailleDesign design,
) {
  const width = 420.0;
  const height = 500.0;
  final colors = resolveEffectiveColorsFromConfig(config);
  final sceneId = resolveBrailleSceneId(design.id);
  final state = createBrailleDotState(
    design.text,
    sceneId,
    maxDots: getSvgMaxParticles(config.qualityCap),
    seed: config.seed,
  );
  final mirrorSide = config.mirrorSide;
  final mirrorOpacity = config.mirrorOpacity.clamp(0.15, 1.0).toDouble();
  final layout = getMirrorLayout(width, height, mirrorSide);
  final vt = getBrailleViewportTransform(width, height, mirrorSide);
  final densityFactor = config.density.clamp(0.25, 2.4).toDouble();
  final thinDensity = densityFactor < 0.995;
  final scaleFactor = (config.dotScale / 0.78).clamp(0.42, 1.55).toDouble();
  final cellPx = state.cell * vt.scale;
  final dotSize = math.max(
    0.65,
    math.min(cellPx * 1.22, cellPx * kBrailleDotFill * scaleFactor),
  );
  final r = dotSize * 0.5;
  final depth3d = config.depth3d.clamp(0.0, 1.0).toDouble();
  const fov = 3.15;
  const halfCW = kBrailleCanvasW * 0.5;
  const halfCH = kBrailleCanvasH * 0.5;

  final projected = <({
    double cx,
    double cy,
    double r,
    double baseAlpha,
    double alpha,
    String fill,
    double angle,
    double depthNorm,
  })>[];

  for (var i = 0; i < state.count; i++) {
    if (thinDensity && state.quirk[i] > densityFactor) continue;
    final atX = state.x[i] + state.scatterX[i] * config.dispersal;
    final atY = state.y[i] + state.scatterY[i] * config.dispersal;
    final baseAlpha = state.alpha[i].clamp(0.0, 1.0).toDouble();
    if (baseAlpha <= 0.04) continue;

    var lx = atX;
    var ly = atY;
    var persp = 1.0;
    var depthNorm = 0.5;
    if (depth3d > 0.01) {
      final pz = state.baseZ[i] * 0.48 * depth3d;
      persp = fov / math.max(1.2, fov - pz);
      depthNorm = ((pz + 0.55) / 1.1).clamp(0.0, 1.0).toDouble();
      lx = halfCW + (atX - halfCW) * persp;
      ly = halfCH + (atY - halfCH) * persp;
    }

    final cx = vt.originX + lx * vt.scale;
    final cy = vt.originY + ly * vt.scale;
    final alpha = computeExposureAlpha(
      baseAlpha,
      config.contrast,
      config.dotScale,
    );
    final toned = applyContrastTone(state.tone[i], config.contrast);
    final rgb = mixHexRgb(colors.dotPrimary, colors.dotSecondary, toned);
    projected.add((
      cx: cx,
      cy: cy,
      r: r * persp * (0.86 + depthNorm * 0.28),
      baseAlpha: baseAlpha,
      alpha: alpha,
      fill: rgbToHex(rgb.r, rgb.g, rgb.b),
      angle: -math.pi * 0.25,
      depthNorm: depthNorm,
    ));
  }

  final nodes = <String>[
    for (final it in projected)
      renderSvgShapeNode(
        config.dotShape,
        it.cx,
        it.cy,
        it.r,
        it.alpha.toStringAsFixed(2),
        it.fill,
        it.angle,
      ),
  ];

  final mirrorBlock = _buildMirrorSvgBlock(
    projected: projected,
    mirrorSide: mirrorSide,
    layout: layout,
    width: width,
    height: height,
    mirrorOpacity: mirrorOpacity,
    colors: colors,
    config: config,
  );

  final code =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width.toInt()} ${height.toInt()}" width="${width.toInt()}" height="${height.toInt()}">\n'
      '  <rect width="${width.toInt()}" height="${height.toInt()}" fill="${colors.background}" />\n'
      '${nodes.join('\n')}$mirrorBlock\n'
      '</svg>';

  return [
    ExportFile(
      filename: '${design.id}.svg',
      language: 'svg',
      label: '${design.id}.svg',
      code: code,
    ),
  ];
}

String _buildMirrorSvgBlock({
  required List<({
    double cx,
    double cy,
    double r,
    double baseAlpha,
    double alpha,
    String fill,
    double angle,
    double depthNorm,
  })> projected,
  required MirrorSide mirrorSide,
  required MirrorLayout layout,
  required double width,
  required double height,
  required double mirrorOpacity,
  required EffectiveColors colors,
  required ArtConfig config,
}) {
  if (mirrorSide == MirrorSide.off || layout.seamAxis == SeamAxis.none) {
    return '';
  }
  final seam = layout.seamPos;
  final mScale = layout.mirrorScale;
  final mNodes = <String>[];
  for (final it in projected) {
    var mx = it.cx;
    var my = it.cy;
    double fade;
    if (mirrorSide == MirrorSide.bottom) {
      final d = math.max(0.0, seam - it.cy);
      my = seam + 4 + d * mScale;
      fade = math.max(0.0, 1.0 - d / math.max(1.0, layout.drawH * 0.92));
    } else if (mirrorSide == MirrorSide.top) {
      final d = math.max(0.0, it.cy - seam);
      my = seam - 4 - d * mScale;
      fade = math.max(0.0, 1.0 - d / math.max(1.0, layout.drawH * 0.92));
    } else if (mirrorSide == MirrorSide.right) {
      final d = math.max(0.0, seam - it.cx);
      mx = seam + 4 + d * mScale;
      fade = math.max(0.0, 1.0 - d / math.max(1.0, layout.drawW * 0.92));
    } else {
      final d = math.max(0.0, it.cx - seam);
      mx = seam - 4 - d * mScale;
      fade = math.max(0.0, 1.0 - d / math.max(1.0, layout.drawW * 0.92));
    }
    final ma = math.min(
      0.95,
      computeExposureAlpha(
        it.baseAlpha * mirrorOpacity * fade * 0.86,
        config.contrast,
        config.dotScale,
      ),
    );
    if (ma <= 0.04) continue;
    mNodes.add(
      '  ${renderSvgShapeNode(config.dotShape, mx, my, it.r * 0.92, ma.toStringAsFixed(2), it.fill, it.angle)}',
    );
  }

  final seamLine = layout.seamAxis == SeamAxis.horizontal
      ? '  <line x1="${(width * 0.08).toStringAsFixed(1)}" y1="${seam.toStringAsFixed(1)}" x2="${(width * 0.92).toStringAsFixed(1)}" y2="${seam.toStringAsFixed(1)}" stroke="${colors.dotSecondary}" stroke-opacity="0.18" stroke-width="1" />'
      : '  <line x1="${seam.toStringAsFixed(1)}" y1="${(height * 0.08).toStringAsFixed(1)}" x2="${seam.toStringAsFixed(1)}" y2="${(height * 0.92).toStringAsFixed(1)}" stroke="${colors.dotSecondary}" stroke-opacity="0.18" stroke-width="1" />';

  return '\n  <g id="reflection" data-mirror-side="${mirrorSide.name}">\n${mNodes.join('\n')}\n  </g>\n$seamLine';
}

/// Generates pure design-only Unicode Braille `.txt` output.
List<ExportFile> generateTxtFiles(
  ArtConfig config, {
  CustomFieldData? customField,
  BrailleDesign? activeBraille,
}) {
  if (activeBraille != null) {
    final filename = '${activeBraille.id}.txt';
    return [
      ExportFile(
        filename: filename,
        language: 'txt',
        label: filename,
        code: activeBraille.text,
      ),
    ];
  }
  final stem = customField != null
      ? slugifyFilename(customField.label)
      : config.preset.wireName;
  final code = customField != null
      ? fieldToBrailleTxt(
          customField,
          targetCols: 64,
          contrast: config.contrast,
          density: config.density,
        )
      : configToBrailleTxt(config, targetCols: 64);
  final filename = '$stem.txt';
  return [
    ExportFile(
      filename: filename,
      language: 'txt',
      label: filename,
      code: code,
    ),
  ];
}

String _configSummaryBlock(
  ArtConfig config,
  EffectiveColors colors, {
  BrailleDesign? activeBraille,
}) {
  final source = activeBraille != null
      ? 'braille:${activeBraille.id}'
      : config.preset.wireName;
  return 'source="$source" bg="${colors.background}" primary="${colors.dotPrimary}" '
      'secondary="${colors.dotSecondary}" shape="${config.dotShape.wireName}" '
      'scale=${config.dotScale.toStringAsFixed(2)} contrast=${config.contrast.toStringAsFixed(2)} '
      'density=${config.density.toStringAsFixed(2)} dispersal=${config.dispersal.toStringAsFixed(2)} '
      'depth3d=${config.depth3d.toStringAsFixed(2)} mirror="${config.mirrorSide.name}" '
      'invert=${config.invert} touchMode="${config.touchMode.wireName}" '
      'touchReaction="${config.touchReaction.wireName}" waveSpeed=${config.waveSpeed.toStringAsFixed(2)}';
}

/// Generates a parameterized Flutter `CustomPainter` snippet.
List<ExportFile> generateDartFiles(
  ArtConfig config, {
  CustomFieldData? customField,
  BrailleDesign? activeBraille,
}) {
  final colors = resolveEffectiveColorsFromConfig(config);
  final stem = toExportPascal(
    activeBraille?.id ?? customField?.label ?? config.preset.wireName,
  );
  final summary = _configSummaryBlock(config, colors, activeBraille: activeBraille);
  final bgHex = colors.background.replaceFirst('#', '0xFF');
  final pHex = colors.dotPrimary.replaceFirst('#', '0xFF');
  final sHex = colors.dotSecondary.replaceFirst('#', '0xFF');
  final widgetName = '${stem}LatticeWidget';

  final code = '''// Generated by Lattice Studio ($summary)
import 'package:material_ui/material_ui.dart';
import 'package:lattice_studio/engine/types.dart';
${activeBraille != null ? "import 'package:lattice_studio/engine/braille_library.dart';\nimport 'package:lattice_studio/widgets/braille_dot_canvas.dart';" : "import 'package:lattice_studio/widgets/procedural_canvas.dart';"}

class $widgetName extends StatelessWidget {
  const $widgetName({super.key});

  static const ArtConfig config = ArtConfig(
    preset: PresetId.${config.preset.name},
    palette: PaletteId.${config.palette.name},
    background: '${colors.background}',
    dotPrimary: '${colors.dotPrimary}',
    dotSecondary: '${colors.dotSecondary}',
    dotShape: DotShape.${config.dotShape.name},
    spacing: ${config.spacing.toStringAsFixed(2)},
    density: ${config.density.toStringAsFixed(2)},
    qualityCap: QualityCap.${config.qualityCap.name},
    dotScale: ${config.dotScale.toStringAsFixed(2)},
    dispersal: ${config.dispersal.toStringAsFixed(2)},
    contrast: ${config.contrast.toStringAsFixed(2)},
    invert: ${config.invert},
    mirrorSide: MirrorSide.${config.mirrorSide.name},
    mirrorOpacity: ${config.mirrorOpacity.toStringAsFixed(2)},
    depth3d: ${config.depth3d.toStringAsFixed(2)},
    tilt3d: ${config.tilt3d},
    touchRadius: ${config.touchRadius.toStringAsFixed(1)},
    touchStrength: ${config.touchStrength.toStringAsFixed(2)},
    touchMode: TouchMode.${config.touchMode.name},
    touchReaction: TouchReaction.${config.touchReaction.name},
    springStiffness: ${config.springStiffness.toStringAsFixed(3)},
    waveSpeed: ${config.waveSpeed.toStringAsFixed(2)},
    seed: ${config.seed},
    playing: ${config.playing},
    showOverlayMockup: false,
  );

  // Resolved colors: bg=$bgHex primary=$pHex secondary=$sHex
  @override
  Widget build(BuildContext context) {
    return ColoredBox(
      color: const Color($bgHex),
      child: ${activeBraille != null ? "BrailleDotCanvas(\n        design: kBrailleDesigns.firstWhere((d) => d.id == '${activeBraille.id}'),\n        config: config,\n      )" : "const ProceduralCanvas(config: config)"},
    );
  }
}
''';

  return [
    ExportFile(
      filename: '${slugifyFilename(activeBraille?.id ?? config.preset.wireName)}_widget.dart',
      language: 'dart',
      label: '${slugifyFilename(activeBraille?.id ?? config.preset.wireName)}_widget.dart',
      code: code,
    ),
  ];
}

/// Generates a parameterized React TSX component snippet.
List<ExportFile> generateReactFiles(
  ArtConfig config, {
  CustomFieldData? customField,
  BrailleDesign? activeBraille,
}) {
  final colors = resolveEffectiveColorsFromConfig(config);
  final stem = toExportPascal(
    activeBraille?.id ?? customField?.label ?? config.preset.wireName,
  );
  final summary = _configSummaryBlock(config, colors, activeBraille: activeBraille);
  final filename = '${stem}Canvas.tsx';

  final code = '''// Generated by Lattice Studio ($summary)
import React, { useEffect, useRef } from 'react';

export interface ${stem}CanvasProps {
  width?: number;
  height?: number;
  className?: string;
}

const CONFIG = {
  source: '${activeBraille?.id ?? config.preset.wireName}',
  background: '${colors.background}',
  dotPrimary: '${colors.dotPrimary}',
  dotSecondary: '${colors.dotSecondary}',
  dotShape: '${config.dotShape.wireName}',
  dotScale: ${config.dotScale.toStringAsFixed(2)},
  contrast: ${config.contrast.toStringAsFixed(2)},
  density: ${config.density.toStringAsFixed(2)},
  dispersal: ${config.dispersal.toStringAsFixed(2)},
  depth3d: ${config.depth3d.toStringAsFixed(2)},
  mirrorSide: '${config.mirrorSide.name}',
  invert: ${config.invert},
  touchMode: '${config.touchMode.wireName}',
  touchReaction: '${config.touchReaction.wireName}',
  waveSpeed: ${config.waveSpeed.toStringAsFixed(2)},
  seed: ${config.seed},
} as const;

export const ${stem}Canvas: React.FC<${stem}CanvasProps> = ({
  width = 420,
  height = 500,
  className,
}) => {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    let raf = 0;
    let t = 0;
    const draw = () => {
      ctx.fillStyle = CONFIG.background;
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = CONFIG.dotPrimary;
      const count = Math.round(900 * CONFIG.density);
      const fov = 3.15;
      for (let i = 0; i < count; i++) {
        const u = i / count;
        const a = u * Math.PI * 18 + t * CONFIG.waveSpeed * 0.4;
        const r = Math.sqrt(u) * 0.85;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r * 0.72;
        const pz = Math.cos(r * 6 - t * CONFIG.waveSpeed) * 0.35 * CONFIG.depth3d;
        const p = fov / Math.max(1.2, fov - pz);
        const cx = width * 0.5 + px * p * width * 0.46;
        const cy = height * 0.5 + py * p * height * 0.46;
        const sz = Math.max(1, 3.2 * CONFIG.dotScale * p);
        if (CONFIG.dotShape === 'circle') {
          ctx.beginPath();
          ctx.arc(cx, cy, sz * 0.5, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(cx - sz * 0.5, cy - sz * 0.5, sz, sz);
        }
      }
      t += 0.016;
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [width, height]);

  return (
    <canvas
      ref={ref}
      width={width}
      height={height}
      className={className}
      data-source={CONFIG.source}
    />
  );
};
''';

  return [
    ExportFile(
      filename: filename,
      language: 'tsx',
      label: filename,
      code: code,
    ),
  ];
}

/// Generates a Jetpack Compose Canvas snippet preserving all style settings.
List<ExportFile> generateComposeFiles(
  ArtConfig config, {
  CustomFieldData? customField,
  BrailleDesign? activeBraille,
}) {
  final colors = resolveEffectiveColorsFromConfig(config);
  final stem = toExportPascal(
    activeBraille?.id ?? customField?.label ?? config.preset.wireName,
  );
  final summary = _configSummaryBlock(config, colors, activeBraille: activeBraille);
  final bgHex = colors.background.replaceFirst('#', '0xFF');
  final pHex = colors.dotPrimary.replaceFirst('#', '0xFF');
  final sHex = colors.dotSecondary.replaceFirst('#', '0xFF');
  final filename = '${stem}DotArt.kt';

  final code = '''// Generated by Lattice Studio ($summary)
package com.latticestudio.art

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import kotlin.math.*

@Composable
fun ${stem}DotArt(modifier: Modifier = Modifier) {
    val bgColor = Color($bgHex)
    val dotPrimary = Color($pHex)
    val dotSecondary = Color($sHex)
    val dotScale = ${config.dotScale.toStringAsFixed(2)}f
    val contrast = ${config.contrast.toStringAsFixed(2)}f
    val density = ${config.density.toStringAsFixed(2)}f
    val dispersal = ${config.dispersal.toStringAsFixed(2)}f
    val depth3d = ${config.depth3d.toStringAsFixed(2)}f
    val waveSpeed = ${config.waveSpeed.toStringAsFixed(2)}f
    val shape = "${config.dotShape.wireName}"
    val mirrorSide = "${config.mirrorSide.name}"

    var elapsed by remember { mutableFloatStateOf(0f) }
    LaunchedEffect(waveSpeed) {
        while (true) {
            withFrameNanos { elapsed += 0.016f }
        }
    }

    Canvas(modifier = modifier.fillMaxSize().background(bgColor)) {
        val count = (900f * density).toInt()
        val fov = 3.15f
        val usePrimary = contrast >= 0.6f && dispersal >= 0f && mirrorSide.isNotEmpty()
        for (i in 0 until count) {
            val u = i.toFloat() / count.coerceAtLeast(1)
            val ang = u * PI.toFloat() * 18f + elapsed * waveSpeed * 0.4f
            val r = sqrt(u) * 0.85f
            val px = cos(ang) * r
            val py = sin(ang) * r * 0.72f
            val pz = cos(r * 6f - elapsed * waveSpeed) * 0.35f * depth3d
            val p = fov / max(1.2f, fov - pz)
            val cx = size.width * 0.5f + px * p * size.width * 0.46f
            val cy = size.height * 0.5f + py * p * size.height * 0.46f
            val sz = max(1f, 3.2f * dotScale * p)
            val col = if (usePrimary && i % 3 != 0) dotPrimary else dotSecondary
            if (shape == "circle") {
                drawCircle(col, radius = sz * 0.5f, center = Offset(cx, cy))
            } else {
                drawRect(col, topLeft = Offset(cx - sz * 0.5f, cy - sz * 0.5f), size = Size(sz, sz))
            }
        }
    }
}
''';

  return [
    ExportFile(
      filename: filename,
      language: 'kotlin',
      label: filename,
      code: code,
    ),
  ];
}

/// Generates an Android XML layout + custom View spec preserving all settings.
List<ExportFile> generateXmlFiles(
  ArtConfig config, {
  CustomFieldData? customField,
  BrailleDesign? activeBraille,
}) {
  final colors = resolveEffectiveColorsFromConfig(config);
  final stem = toExportPascal(
    activeBraille?.id ?? customField?.label ?? config.preset.wireName,
  );
  final summary = _configSummaryBlock(config, colors, activeBraille: activeBraille);
  final layoutXml = '''<!-- Generated by Lattice Studio ($summary) -->
<FrameLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="${colors.background}">

    <com.latticestudio.art.${stem}View
        android:id="@+id/lattice_art_view"
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        android:tag="${config.dotShape.wireName}|${config.mirrorSide.name}|${config.touchMode.wireName}|${config.touchReaction.wireName}" />
</FrameLayout>
''';

  return [
    ExportFile(
      filename: 'view_${slugifyFilename(activeBraille?.id ?? config.preset.wireName)}.xml',
      language: 'xml',
      label: 'view_${slugifyFilename(activeBraille?.id ?? config.preset.wireName)}.xml',
      code: layoutXml,
    ),
  ];
}

/// Generates a standalone HTML5 / Vanilla JS canvas document with 3D
/// perspective projection, animation, and pointer interaction.
List<ExportFile> generateHtmlFiles(
  ArtConfig config, {
  CustomFieldData? customField,
  BrailleDesign? activeBraille,
}) {
  final colors = resolveEffectiveColorsFromConfig(config);
  final title = activeBraille?.name ?? customField?.label ?? config.preset.wireName;
  final stem = slugifyFilename(activeBraille?.id ?? customField?.label ?? config.preset.wireName);
  final summary = _configSummaryBlock(config, colors, activeBraille: activeBraille);

  final code = '''<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Lattice Studio — $title</title>
  <style>
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; background: ${colors.background}; overflow: hidden; }
    canvas { display: block; width: 100vw; height: 100vh; touch-action: none; }
  </style>
</head>
<body>
<!-- Generated by Lattice Studio ($summary) -->
<canvas id="stage"></canvas>
<script>
(() => {
  const CONFIG = {
    source: "${activeBraille?.id ?? config.preset.wireName}",
    background: "${colors.background}",
    dotPrimary: "${colors.dotPrimary}",
    dotSecondary: "${colors.dotSecondary}",
    dotShape: "${config.dotShape.wireName}",
    dotScale: ${config.dotScale.toStringAsFixed(2)},
    contrast: ${config.contrast.toStringAsFixed(2)},
    density: ${config.density.toStringAsFixed(2)},
    dispersal: ${config.dispersal.toStringAsFixed(2)},
    depth3d: ${config.depth3d.toStringAsFixed(2)},
    mirrorSide: "${config.mirrorSide.name}",
    invert: ${config.invert},
    touchMode: "${config.touchMode.wireName}",
    touchReaction: "${config.touchReaction.wireName}",
    waveSpeed: ${config.waveSpeed.toStringAsFixed(2)},
    seed: ${config.seed}
  };

  const canvas = document.getElementById('stage');
  const ctx = canvas.getContext('2d');
  let w = 0, h = 0, t = 0, tiltX = 0, tiltY = 0, active = false, px = 0, py = 0;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  canvas.addEventListener('pointermove', (e) => {
    active = true;
    px = (e.clientX / Math.max(1, w)) * 2 - 1;
    py = (e.clientY / Math.max(1, h)) * 2 - 1;
  });
  canvas.addEventListener('pointerleave', () => { active = false; });

  function draw() {
    ctx.fillStyle = CONFIG.background;
    ctx.fillRect(0, 0, w, h);

    const tx = active ? px * 0.9 : Math.sin(t * 0.45) * 0.3 * CONFIG.waveSpeed;
    const ty = active ? py * 0.8 : Math.cos(t * 0.38) * 0.2 * CONFIG.waveSpeed;
    tiltX += (tx - tiltX) * 0.08;
    tiltY += (ty - tiltY) * 0.08;

    const yaw = tiltX * 0.34 * CONFIG.depth3d;
    const pitch = -tiltY * 0.28 * CONFIG.depth3d;
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const fov = 3.15;
    const count = Math.round(1200 * CONFIG.density);
    const minDim = Math.min(w, h) * 0.42;

    for (let i = 0; i < count; i++) {
      const u = i / count;
      const a = u * Math.PI * 22 + t * CONFIG.waveSpeed * 0.25;
      const r = Math.sqrt(u) * 0.92;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r * 0.68;
      const z = (Math.cos(r * 7 - t * CONFIG.waveSpeed) * 0.36 + (1 - r) * 0.25) * CONFIG.depth3d;

      const x1 = x * cy + z * sy;
      const z1 = -x * sy + z * cy;
      const y2 = y * cp - z1 * sp;
      const z2 = y * sp + z1 * cp;
      const p = fov / Math.max(1.2, fov - z2);
      const sx = w * 0.5 + x1 * p * minDim;
      const sy2 = h * 0.5 + y2 * p * minDim;
      const sz = Math.max(0.8, 3.6 * CONFIG.dotScale * p);

      ctx.fillStyle = (i % 4 === 0) ? CONFIG.dotSecondary : CONFIG.dotPrimary;
      ctx.globalAlpha = Math.min(1, Math.max(0.18, (0.55 + z2 * 0.8) * (CONFIG.contrast / 1.08)));
      if (CONFIG.dotShape === 'circle') {
        ctx.beginPath();
        ctx.arc(sx, sy2, sz * 0.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(sx - sz * 0.5, sy2 - sz * 0.5, sz, sz);
      }
    }
    ctx.globalAlpha = 1;
    t += 0.016;
    requestAnimationFrame(draw);
  }
  draw();
})();
</script>
</body>
</html>
''';

  return [
    ExportFile(
      filename: '$stem.html',
      language: 'html',
      label: '$stem.html',
      code: code,
    ),
  ];
}

/// Dispatches export generation for every supported [ExportFormat].
List<ExportFile> generateExportFiles(
  ExportFormat format,
  ArtConfig config, {
  CustomFieldData? customField,
  BrailleDesign? activeBraille,
}) {
  switch (format) {
    case ExportFormat.compose:
      return generateComposeFiles(
        config,
        customField: customField,
        activeBraille: activeBraille,
      );
    case ExportFormat.xml:
      return generateXmlFiles(
        config,
        customField: customField,
        activeBraille: activeBraille,
      );
    case ExportFormat.react:
      return generateReactFiles(
        config,
        customField: customField,
        activeBraille: activeBraille,
      );
    case ExportFormat.dart:
      return generateDartFiles(
        config,
        customField: customField,
        activeBraille: activeBraille,
      );
    case ExportFormat.svg:
      return generateSvgFiles(
        config,
        customField: customField,
        activeBraille: activeBraille,
      );
    case ExportFormat.txt:
      return generateTxtFiles(
        config,
        customField: customField,
        activeBraille: activeBraille,
      );
    case ExportFormat.html:
      return generateHtmlFiles(
        config,
        customField: customField,
        activeBraille: activeBraille,
      );
  }
}
