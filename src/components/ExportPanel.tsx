import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Code2, Copy, Download, Eye, RotateCcw, SplitSquareVertical } from 'lucide-react';
import {
  getBrailleSceneSpec,
  resolveBrailleSceneId,
} from '../engine/brailleDotEngine';
import { resolveEffectiveColors } from '../engine/particles';
import {
  ArtConfig,
  CustomFieldData,
  ExportFile,
  ExportFormat,
  QUALITY_CAP_LIMITS,
} from '../engine/types';
import { FORMAT_META, generateExportFiles } from '../exporters/codeGenerators';
import { HighlightedCode } from '../exporters/highlight';
import { BrailleDotCanvas } from './BrailleDotCanvas';
import { ProceduralCanvas } from './ProceduralCanvas';

type PanelMode = 'code' | 'preview' | 'split';

interface ExportPanelProps {
  config: ArtConfig;
  customField: CustomFieldData | null;
  activeBraille: { id: string; text: string } | null;
  format: ExportFormat;
  onFormatChange: (format: ExportFormat) => void;
}

function triggerDownload(file: ExportFile) {
  const mime =
    file.language === 'svg'
      ? 'image/svg+xml'
      : file.language === 'html'
      ? 'text/html'
      : 'text/plain';
  const blob = new Blob([file.code], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function ExportPanel({
  config,
  customField,
  activeBraille,
  format,
  onFormatChange,
}: ExportPanelProps) {
  const [panelMode, setPanelMode] = useState<PanelMode>('code');
  const [txtPreviewMode, setTxtPreviewMode] = useState<'dots' | 'raw'>('dots');
  const [replayKey, setReplayKey] = useState(0);
  const [activeFileIdx, setActiveFileIdx] = useState(0);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const codeScrollRef = useRef<HTMLDivElement>(null);

  const files = useMemo(
    () => generateExportFiles(format, config, customField, activeBraille),
    [format, config, customField, activeBraille]
  );

  const safeIdx = Math.min(activeFileIdx, Math.max(0, files.length - 1));
  const activeFile = files[safeIdx];
  const meta = FORMAT_META.find((m) => m.id === format) ?? FORMAT_META[0];

  useEffect(() => {
    if (codeScrollRef.current) {
      codeScrollRef.current.scrollTop = 0;
      codeScrollRef.current.scrollLeft = 0;
    }
  }, [format, activeFile?.filename]);

  const handleFormatSelect = (next: ExportFormat) => {
    onFormatChange(next);
    setActiveFileIdx(0);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.code);
      setCopiedKey(`${format}-${safeIdx}`);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Fallback copy via textarea if clipboard permission is blocked
      const ta = document.createElement('textarea');
      ta.value = activeFile.code;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedKey(`${format}-${safeIdx}`);
      window.setTimeout(() => setCopiedKey(null), 1600);
    }
  };

  const handleDownloadAll = () => {
    files.forEach((f, idx) => {
      window.setTimeout(() => triggerDownload(f), idx * 140);
    });
  };

  const svgDataUri = useMemo(() => {
    if (format !== 'svg' || !activeFile) return '';
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(activeFile.code)}`;
  }, [format, activeFile]);

  const isCopied = copiedKey === `${format}-${safeIdx}`;

  const renderFormatPreview = () => {
    if (format === 'html') {
      return (
        <div className="h-full w-full flex flex-col bg-[#F3F5F1]">
          <div className="px-3 py-1.5 border-b border-[#E2E6E0] flex items-center justify-between text-[11px] text-[#5A645D]">
            <span>Standalone HTML/CSS/JS iframe preview</span>
            <span className="font-mono tabular-nums">sandboxed</span>
          </div>
          <div className="flex-1 min-h-[260px] p-3">
            <iframe
              key={`${activeBraille?.id ?? ''}-${customField?.label ?? ''}-${config.preset}-${config.seed}-${config.palette}-${config.dotShape}-${config.invert}-${config.mirrorSide}-${config.mirrorOpacity}-${config.dispersal}-${config.spacing}-${config.density}-${config.dotScale}-${config.contrast}-${config.depth3d}-${config.tilt3d}-${config.touchMode}-${config.touchReaction}-${config.springStiffness}-${config.waveSpeed}-${config.qualityCap}-${config.playing}`}
              title="HTML/CSS Export Live Preview"
              srcDoc={activeFile.code}
              sandbox="allow-scripts"
              className="w-full h-full rounded-xl border border-[#DCE2D9] bg-white"
            />
          </div>
        </div>
      );
    }

    if (format === 'txt') {
      const txtLines = activeFile.code.split('\n');
      const maxLineLen = txtLines.reduce((m, l) => Math.max(m, l.length), 1);
      const compactSize = maxLineLen > 120 ? 'text-[3.5px] leading-[1.08]' : maxLineLen > 85 ? 'text-[4.8px] leading-[1.08]' : 'text-[6.5px] leading-[1.08]';
      const sceneId = resolveBrailleSceneId(activeBraille?.id);
      const spec = getBrailleSceneSpec(sceneId);
      return (
        <div className="h-full w-full flex flex-col bg-[#F3F5F1]">
          <div className="px-3 py-1.5 border-b border-[#E2E6E0] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5A645D]">
            <div className="inline-flex items-center p-0.5 rounded-md bg-[#E5EAE2]">
              <button
                type="button"
                onClick={() => setTxtPreviewMode('dots')}
                className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer transition-colors ${
                  txtPreviewMode === 'dots' ? 'bg-white text-[#1F4225] shadow-xs' : 'text-[#5A645D]'
                }`}
              >
                Animated Dots
              </button>
              <button
                type="button"
                onClick={() => setTxtPreviewMode('raw')}
                className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer transition-colors ${
                  txtPreviewMode === 'raw' ? 'bg-white text-[#1F4225] shadow-xs' : 'text-[#5A645D]'
                }`}
              >
                Raw Text
              </button>
            </div>
            <div className="flex items-center gap-2">
              {txtPreviewMode === 'dots' && (
                <button
                  type="button"
                  onClick={() => setReplayKey((k) => k + 1)}
                  className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#2E5D36] hover:text-[#1F4225] cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Replay
                </button>
              )}
              <span className="font-mono tabular-nums">
                {txtPreviewMode === 'dots' ? spec.animationName : `${maxLineLen}×${txtLines.length}`}
              </span>
            </div>
          </div>
          {txtPreviewMode === 'dots' ? (
            <div className="flex-1 min-h-[260px] p-4 flex items-center justify-center">
              <div className="relative h-full max-h-[380px] aspect-[3/4] rounded-[22px] overflow-hidden border border-[#CFD6CC] bg-white shadow-sm">
                <BrailleDotCanvas
                  art={activeFile.code}
                  sceneId={sceneId}
                  config={config}
                  interactive
                  maxDots={QUALITY_CAP_LIMITS[config.qualityCap]}
                  replayKey={replayKey}
                  testId="txt-dot-preview"
                  className="w-full h-full"
                />
              </div>
            </div>
          ) : (
            <div className="flex-1 min-h-[260px] p-4 flex items-center justify-center overflow-auto studio-scroll">
              <div
                className="rounded-xl border border-[#DCE2D9] p-4 shadow-xs max-w-full overflow-auto"
                style={{
                  backgroundColor: resolveEffectiveColors(config).background,
                  color: resolveEffectiveColors(config).dotPrimary,
                }}
              >
                <pre
                  className={`font-mono whitespace-pre select-all ${compactSize}`}
                  data-testid="txt-preview-art"
                >
                  {activeFile.code}
                </pre>
              </div>
            </div>
          )}
        </div>
      );
    }

    if (format === 'svg') {
      return (
        <div className="h-full w-full flex flex-col bg-[#F3F5F1]">
          <div className="px-3 py-1.5 border-b border-[#E2E6E0] flex items-center justify-between text-[11px] text-[#5A645D]">
            <span>Pure vector SVG snapshot</span>
            <span className="font-mono tabular-nums">
              {(activeFile.code.length / 1024).toFixed(1)} KB
            </span>
          </div>
          <div className="flex-1 min-h-[260px] p-4 flex items-center justify-center">
            <img
              src={svgDataUri}
              alt={`${config.preset} vector SVG export preview`}
              className="max-h-full max-w-full rounded-xl border border-[#DCE2D9] shadow-xs"
            />
          </div>
        </div>
      );
    }

    const platformLabel =
      format === 'compose'
        ? 'Jetpack Compose Canvas Preview'
        : format === 'xml'
        ? 'Android XML + Custom View Preview'
        : format === 'dart'
        ? 'Flutter CustomPainter Preview'
        : 'React TSX Component Preview';

    return (
      <div className="h-full w-full flex flex-col bg-[#F3F5F1]">
        <div className="px-3 py-1.5 border-b border-[#E2E6E0] flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px] text-[#5A645D]">
          <span className="truncate">{platformLabel}</span>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setReplayKey((k) => k + 1)}
              className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#2E5D36] hover:text-[#1F4225] cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Replay
            </button>
            <span className="font-mono tabular-nums">
              {format === 'compose'
                ? `${config.dotShape} · ${Math.round(config.density * 100)}%`
                : format === 'xml'
                ? `app:dotShape="${config.dotShape}"`
                : format === 'dart'
                ? `CustomPaint · ${config.dotShape}`
                : `<Canvas depth3d={${config.depth3d.toFixed(2)}} />`}
            </span>
          </div>
        </div>
        <div className="flex-1 min-h-[260px] p-4 flex items-center justify-center">
          <div className="relative h-full max-h-[380px] aspect-[3/4] rounded-[22px] overflow-hidden border border-[#CFD6CC] bg-white shadow-sm">
            {format !== 'react' && (
              <div className="h-5 w-full bg-[#19201B]/[0.03] border-b border-[#E2E6E0] flex items-center justify-center">
                <div className="w-10 h-1 rounded-full bg-[#B9C2B6]" />
              </div>
            )}
            {activeBraille ? (
              <BrailleDotCanvas
                art={activeBraille.text}
                sceneId={resolveBrailleSceneId(activeBraille.id)}
                config={config}
                interactive
                maxDots={QUALITY_CAP_LIMITS[config.qualityCap]}
                showOverlay={config.showOverlayMockup}
                replayKey={replayKey}
                className={format !== 'react' ? 'w-full h-[calc(100%-20px)]' : 'w-full h-full'}
              />
            ) : (
              <ProceduralCanvas
                config={config}
                customField={customField}
                interactive
                replayKey={replayKey}
                maxParticles={4200}
                showOverlay={config.showOverlayMockup}
                className={format !== 'react' ? 'w-full h-[calc(100%-20px)]' : 'w-full h-full'}
              />
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <aside
      aria-label="Real-time Code Export"
      className="w-full lg:w-[460px] xl:w-[500px] h-full min-h-0 overflow-hidden shrink-0 bg-white lg:border-l border-[#DFE4DC] flex flex-col"
    >
      {/* Format Tabs */}
      <div className="px-3.5 sm:px-4 pt-3 pb-2.5 border-b border-[#E2E6E0] space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[13px] font-semibold text-[#19201B] whitespace-nowrap">
            Export Code
          </h2>
          <div
            role="group"
            aria-label="Export panel view mode"
            className="inline-flex items-center p-0.5 rounded-lg bg-[#EFF2EC]"
          >
            {(
              [
                { id: 'code', label: 'Code', icon: Code2 },
                { id: 'preview', label: 'Preview', icon: Eye },
                { id: 'split', label: 'Split', icon: SplitSquareVertical },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setPanelMode(id)}
                className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  panelMode === id
                    ? 'bg-white text-[#19201B] shadow-xs'
                    : 'text-[#5A645D] hover:text-[#19201B]'
                }`}
              >
                <Icon className="w-3 h-3" />
                {label}
              </button>
            ))}
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Output format"
          className="grid grid-cols-4 sm:grid-cols-7 gap-1 p-1 rounded-lg bg-[#EFF2EC]"
        >
          {FORMAT_META.map((item) => {
            const active = format === item.id;
            return (
              <button
                key={item.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => handleFormatSelect(item.id)}
                className={`py-1.5 text-[10px] sm:text-[11px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-white text-[#1F4225] shadow-xs'
                    : 'text-[#5A645D] hover:text-[#19201B]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2 text-[11px] text-[#5A645D]">
          <span className="truncate">{meta.runtime}</span>
          <span className="font-mono tabular-nums shrink-0">
            {activeFile.code.split('\n').length} lines
          </span>
        </div>

        {/* Multi-file tabs (Android XML bundle) */}
        {files.length > 1 && (
          <div className="flex items-center gap-1 overflow-x-auto pt-0.5">
            {files.map((f, idx) => (
              <button
                key={f.filename}
                type="button"
                onClick={() => setActiveFileIdx(idx)}
                className={`px-2.5 py-1 text-[11px] font-mono rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  idx === safeIdx
                    ? 'bg-[#E5EFE7] text-[#1F4225] font-medium'
                    : 'text-[#5A645D] hover:bg-[#F3F5F1]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Main Content Area: Code / Preview / Split */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#FAFBF8]">
        {panelMode === 'code' && (
          <div ref={codeScrollRef} className="flex-1 overflow-auto studio-scroll">
            {format === 'txt' ? (
              <pre className="p-4 font-mono text-[10px] leading-[1.12] text-[#1F2921] whitespace-pre select-all">
                {activeFile.code}
              </pre>
            ) : (
              <HighlightedCode code={activeFile.code} />
            )}
          </div>
        )}
        {panelMode === 'preview' && (
          <div className="flex-1 min-h-0 overflow-hidden">{renderFormatPreview()}</div>
        )}
        {panelMode === 'split' && (
          <>
            <div className="h-[46%] min-h-[210px] border-b border-[#E2E6E0] overflow-hidden">
              {renderFormatPreview()}
            </div>
            <div className="flex-1 overflow-auto studio-scroll">
              {format === 'txt' ? (
                <pre className="p-4 font-mono text-[10px] leading-[1.12] text-[#1F2921] whitespace-pre select-all">
                  {activeFile.code}
                </pre>
              ) : (
                <HighlightedCode code={activeFile.code} />
              )}
            </div>
          </>
        )}
      </div>

      {/* Footer Export Actions */}
      <div className="px-3.5 sm:px-4 py-2.5 sm:py-3 border-t border-[#E2E6E0] bg-white flex flex-wrap items-center justify-between gap-2 shrink-0">
        <span className="text-[11px] font-mono text-[#5A645D] truncate min-w-0 flex-1">
          {activeFile.filename}
        </span>
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {files.length > 1 && (
            <button
              type="button"
              onClick={handleDownloadAll}
              className="px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-[12px] font-medium rounded-lg border border-[#D4DCD1] text-[#2A332C] hover:bg-[#F3F5F1] transition-colors cursor-pointer whitespace-nowrap"
            >
              All ({files.length})
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-[12px] font-medium rounded-lg border border-[#D4DCD1] text-[#2A332C] hover:bg-[#F3F5F1] transition-colors cursor-pointer whitespace-nowrap"
          >
            {isCopied ? <Check className="w-3.5 h-3.5 text-[#2E5D36]" /> : <Copy className="w-3.5 h-3.5" />}
            {isCopied ? 'Copied' : 'Copy'}
          </button>
          <button
            type="button"
            onClick={() => triggerDownload(activeFile)}
            className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 text-[11px] sm:text-[12px] font-medium rounded-lg bg-[#2E5D36] text-white hover:bg-[#244A2B] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Download
          </button>
        </div>
      </div>
    </aside>
  );
}
