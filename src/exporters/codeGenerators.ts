import { configToBrailleTxt, fieldToBrailleTxt } from '../engine/brailleLibrary';
import {
  applyContrastTone,
  buildParticles,
  computeExposureAlpha,
  getMirrorLayout,
  mixHexRgb,
  resolveEffectiveColors,
  rgbToHex,
} from '../engine/particles';
import { ArtConfig, CustomFieldData, ExportFile, ExportFormat } from '../engine/types';
import {
  generateBrailleComposeFiles,
  generateBrailleHtmlFiles,
  generateBrailleReactFiles,
  generateBrailleSvgFiles,
  generateBrailleXmlFiles,
} from './brailleExporters';
import { generateBrailleDartFiles } from './dartExporters';
import { getSvgMaxParticles, renderSvgShapeNode } from './exportHelpers';
import {
  generateParityComposeFiles,
  generateParityDartFiles,
  generateParityHtmlFiles,
  generateParityReactFiles,
  generateParityXmlFiles,
} from './parityExporters';

export function generateComposeFiles(config: ArtConfig): ExportFile[] {
  return generateParityComposeFiles(config);
}

export function generateXmlFiles(config: ArtConfig): ExportFile[] {
  return generateParityXmlFiles(config);
}

export function generateHtmlFiles(config: ArtConfig): ExportFile[] {
  return generateParityHtmlFiles(config);
}

export function generateReactFiles(config: ArtConfig): ExportFile[] {
  return generateParityReactFiles(config);
}

export function generateSvgFiles(config: ArtConfig, customField?: CustomFieldData | null): ExportFile[] {
  const width = 420;
  const height = 540;
  const colors = resolveEffectiveColors(config);
  const mirrorSide = config.mirrorSide ?? 'off';
  const mirrorOpacity = Math.max(0.15, Math.min(1, config.mirrorOpacity ?? 0.55));
  const layout = getMirrorLayout(width, height, mirrorSide);
  const sizeRatio = mirrorSide === 'off' ? 1 : Math.min(layout.drawW / width, layout.drawH / height);

  const svgConfig: ArtConfig = {
    ...config,
    spacing: Math.max(config.spacing + 1.0, 5.8),
  };
  const particles = buildParticles(
    svgConfig,
    width,
    height,
    customField,
    getSvgMaxParticles(config.qualityCap)
  );
  const densityFactor = Math.max(0.25, Math.min(2.4, config.density ?? 1.0));
  const densityRadiusScale = 1 / Math.pow(Math.max(0.45, densityFactor), 0.28);
  const baseRadius = Math.max(
    0.65,
    svgConfig.spacing * 0.44 * svgConfig.dotScale * densityRadiusScale * (0.35 + 0.65 * sizeRatio)
  );
  const dispersal = svgConfig.dispersal;
  const depth3d = Math.max(0, Math.min(1, config.depth3d ?? 0));
  const fov = 3.15;

  const projected = particles
    .map((p) => {
      const px = p.baseX + p.scatterX * dispersal;
      const py = p.baseY + p.scatterY * dispersal;
      const pz = p.baseZ * 0.56 * depth3d;
      const persp = depth3d > 0.01 ? fov / Math.max(1.2, fov - pz) : 1;
      const depthNorm = depth3d > 0.01 ? Math.min(1, Math.max(0, (pz + 0.55) / 1.1)) : 0.5;
      const cx = layout.drawX + (px * persp + 1) * layout.drawW * 0.5;
      const cy = layout.drawY + (py * persp + 1) * layout.drawH * 0.5;
      const scatterScale = 1 - dispersal * 0.24 + (p.grainScale - 1) * dispersal * 0.6;
      const r = Math.max(
        0.55,
        baseRadius * (0.4 + p.density * 0.76) * scatterScale * persp * (0.82 + depthNorm * 0.36)
      );
      const baseAlpha = Math.min(1, Math.max(0.18, (0.32 + p.density * 0.68) * (0.65 + depthNorm * 0.35)));
      const alpha = computeExposureAlpha(baseAlpha, config.contrast, config.dotScale);
      const toned = applyContrastTone(p.tone ?? p.tintMix * 0.72, config.contrast);
      const [cr, cg, cb] = mixHexRgb(colors.dotPrimary, colors.dotSecondary, toned);
      const fill = rgbToHex(cr, cg, cb);
      const angle = Math.atan2(p.normalX, -p.normalY) + p.jitter * 0.25;
      return { cx, cy, r, baseAlpha, alpha, fill, angle, depthNorm };
    })
    .filter((it) => it.cx >= -8 && it.cx <= width + 8 && it.cy >= -8 && it.cy <= height + 8)
    .sort((a, b) => a.depthNorm - b.depthNorm);

  const nodes: string[] = [];
  for (const { cx, cy, r, alpha, fill, angle } of projected) {
    nodes.push(renderSvgShapeNode(config.dotShape, cx, cy, r, alpha.toFixed(2), fill, angle));
  }

  let mirrorBlock = '';
  if (mirrorSide !== 'off' && layout.seamAxis !== 'none') {
    const seam = layout.seamPos;
    const mScale = layout.mirrorScale;
    const mNodes: string[] = [];
    for (const { cx, cy, r, baseAlpha, fill, angle } of projected) {
      let mx = cx;
      let my = cy;
      let fade = 1;
      if (mirrorSide === 'bottom') {
        const d = Math.max(0, seam - cy);
        my = seam + 4 + d * mScale;
        fade = Math.max(0, 1 - d / Math.max(1, layout.drawH * 0.92));
      } else if (mirrorSide === 'top') {
        const d = Math.max(0, cy - seam);
        my = seam - 4 - d * mScale;
        fade = Math.max(0, 1 - d / Math.max(1, layout.drawH * 0.92));
      } else if (mirrorSide === 'right') {
        const d = Math.max(0, seam - cx);
        mx = seam + 4 + d * mScale;
        fade = Math.max(0, 1 - d / Math.max(1, layout.drawW * 0.92));
      } else {
        const d = Math.max(0, cx - seam);
        mx = seam - 4 - d * mScale;
        fade = Math.max(0, 1 - d / Math.max(1, layout.drawW * 0.92));
      }
      const ma = Math.min(0.95, computeExposureAlpha(baseAlpha * mirrorOpacity * fade * 0.86, config.contrast, config.dotScale));
      if (ma <= 0.04) continue;
      mNodes.push('  ' + renderSvgShapeNode(config.dotShape, mx, my, r * 0.92, ma.toFixed(2), fill, angle));
    }
    const seamLine =
      layout.seamAxis === 'horizontal'
        ? `  <line x1="${(width * 0.08).toFixed(1)}" y1="${seam.toFixed(1)}" x2="${(width * 0.92).toFixed(1)}" y2="${seam.toFixed(1)}" stroke="${colors.dotSecondary}" stroke-opacity="0.18" stroke-width="1" />`
        : `  <line x1="${seam.toFixed(1)}" y1="${(height * 0.08).toFixed(1)}" x2="${seam.toFixed(1)}" y2="${(height * 0.92).toFixed(1)}" stroke="${colors.dotSecondary}" stroke-opacity="0.18" stroke-width="1" />`;
    mirrorBlock = `\n  <g id="reflection" data-mirror-side="${mirrorSide}">\n${mNodes.join('\n')}\n  </g>\n${seamLine}`;
  }

  const code = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <rect width="${width}" height="${height}" fill="${colors.background}" />
${nodes.join('\n')}${mirrorBlock}
</svg>`;

  const stem = customField ? slugifyFilename(customField.label) : config.preset;
  return [
    { filename: `${stem}.svg`, language: 'svg', label: `${stem}.svg`, code },
  ];
}

function slugifyFilename(label: string): string {
  const base = label
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || 'artwork';
}

export function generateTxtFiles(
  config: ArtConfig,
  customField?: CustomFieldData | null,
  activeBraille?: { id: string; text: string } | null
): ExportFile[] {
  if (activeBraille) {
    const filename = `${activeBraille.id}.txt`;
    return [
      {
        filename,
        language: 'txt',
        label: filename,
        code: activeBraille.text,
      },
    ];
  }
  const stem = customField ? slugifyFilename(customField.label) : config.preset;
  const code = customField
    ? fieldToBrailleTxt(customField, 64, { contrast: config.contrast, density: config.density })
    : configToBrailleTxt(config, 64);
  const filename = `${stem}.txt`;
  return [{ filename, language: 'txt', label: filename, code }];
}

export function generateExportFiles(
  format: ExportFormat,
  config: ArtConfig,
  customField?: CustomFieldData | null,
  activeBraille?: { id: string; text: string } | null
): ExportFile[] {
  switch (format) {
    case 'compose':
      return activeBraille
        ? generateBrailleComposeFiles(config, activeBraille)
        : generateParityComposeFiles(config, customField);
    case 'xml':
      return activeBraille
        ? generateBrailleXmlFiles(config, activeBraille)
        : generateParityXmlFiles(config, customField);
    case 'html':
      return activeBraille
        ? generateBrailleHtmlFiles(config, activeBraille)
        : generateParityHtmlFiles(config, customField);
    case 'react':
      return activeBraille
        ? generateBrailleReactFiles(config, activeBraille)
        : generateParityReactFiles(config, customField);
    case 'dart':
      return activeBraille
        ? generateBrailleDartFiles(config, activeBraille)
        : generateParityDartFiles(config, customField);
    case 'svg':
      return activeBraille
        ? generateBrailleSvgFiles(config, activeBraille)
        : generateSvgFiles(config, customField);
    case 'txt':
      return generateTxtFiles(config, customField, activeBraille);
  }
}

export const FORMAT_META: { id: ExportFormat; label: string; runtime: string }[] = [
  { id: 'compose', label: 'Compose', runtime: 'Kotlin · Jetpack Compose Canvas' },
  { id: 'xml', label: 'XML', runtime: 'Android XML · Custom View' },
  { id: 'react', label: 'React', runtime: 'TypeScript · React TSX' },
  { id: 'dart', label: 'Dart', runtime: 'Dart · Flutter CustomPainter' },
  { id: 'svg', label: 'SVG', runtime: 'Pure Vector Snapshot' },
  { id: 'txt', label: 'TXT', runtime: 'Design-only Braille Text (.txt)' },
  { id: 'html', label: 'HTML', runtime: 'Standalone HTML5 · Vanilla JS' },
];
