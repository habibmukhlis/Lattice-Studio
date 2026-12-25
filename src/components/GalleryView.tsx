import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Download, Pencil, RotateCcw, Trash2, Upload } from 'lucide-react';
import { resolveBrailleSceneId } from '../engine/brailleDotEngine';
import { BRAILLE_DESIGNS, BrailleDesign, fieldToBrailleTxt } from '../engine/brailleLibrary';
import { decodeCustomDesignDataUrl, DESIGN_IMPORT_ACCEPT } from '../engine/customDesigns';
import { ART_PRESETS, ArtConfig, CustomDesign, CustomFieldData, DEFAULT_CONFIG, PresetId } from '../engine/types';
import { BrailleDotCanvas } from './BrailleDotCanvas';
import { ProceduralCanvas } from './ProceduralCanvas';

interface GalleryViewProps {
  activePreset: PresetId;
  activeBrailleId: string | null;
  activeCustomDesignId: string | null;
  customDesigns: CustomDesign[];
  onOpenPreset: (preset: PresetId) => void;
  onOpenBraille: (design: BrailleDesign) => void;
  onOpenCustomDesign: (design: CustomDesign) => void;
  onEditCustomDesign: (design: CustomDesign) => void;
  onDeleteCustomDesign: (id: string) => void;
  onImportFile: (file: File) => Promise<CustomDesign | null>;
  onOpenDrawTab: () => void;
}

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function slugifyName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'custom-design';
}

function CustomDesignGalleryCard({
  design,
  isCurrent,
  onOpen,
  onEdit,
  onDelete,
}: {
  design: CustomDesign;
  isCurrent: boolean;
  onOpen: (design: CustomDesign) => void;
  onEdit: (design: CustomDesign) => void;
  onDelete: (id: string) => void;
}) {
  const [field, setField] = useState<CustomFieldData | null>(null);
  const [replayKey, setReplayKey] = useState(0);

  const isBraille = design.kind === 'braille' && Boolean(design.brailleText);
  const kindLabel = isBraille ? 'Braille .txt' : design.kind === 'image' ? 'Image' : 'Sketch';

  useEffect(() => {
    if (isBraille) {
      setField(null);
      return;
    }
    let cancelled = false;
    decodeCustomDesignDataUrl(design).then((decoded) => {
      if (!cancelled) setField(decoded);
    });
    return () => {
      cancelled = true;
    };
  }, [design, isBraille]);

  const thumbConfig: ArtConfig = useMemo(
    () => ({
      ...DEFAULT_CONFIG,
      dotShape: 'square',
      spacing: 5.5,
      density: 1.25,
      dotScale: 0.84,
      dispersal: 0,
      contrast: 1.15,
      depth3d: 0.28,
      waveSpeed: 0,
      playing: true,
    }),
    []
  );

  return (
    <article
      className={`group rounded-2xl border bg-white overflow-hidden flex flex-col transition-colors ${
        isCurrent ? 'border-[#2E5D36]' : 'border-[#DFE4DC] hover:border-[#BCC7B8]'
      }`}
    >
      <div className="aspect-[4/3] w-full border-b border-[#EAEEE8] relative bg-[#F7FAF2]">
        {isBraille && design.brailleText ? (
          <BrailleDotCanvas
            art={design.brailleText}
            sceneId={resolveBrailleSceneId(design.id)}
            config={thumbConfig}
            interactive
            replayKey={replayKey}
            maxDots={1600}
            className="w-full h-full"
          />
        ) : field ? (
          <ProceduralCanvas
            config={thumbConfig}
            customField={field}
            interactive
            replayKey={replayKey}
            maxParticles={1800}
            snapOnMount
            className="w-full h-full"
          />
        ) : (
          <img src={design.dataUrl} alt={design.name} className="w-full h-full object-contain p-4" />
        )}
        <button
          type="button"
          onClick={() => setReplayKey((k) => k + 1)}
          className="absolute top-2.5 right-2.5 p-1.5 rounded-lg border border-[#D4DCD1] bg-white/90 text-[#2E5D36] hover:bg-white opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
          title="Replay entrance animation"
          aria-label={`Replay ${design.name} intro`}
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="p-4 flex-1 flex flex-col justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-medium text-[#5A645D]">Custom Design · {kindLabel}</p>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onEdit(design)}
                className="p-1 text-[#6B766E] hover:text-[#19201B] cursor-pointer"
                aria-label={`Edit ${design.name}`}
                title="Edit sketch"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onDelete(design.id)}
                className="p-1 text-[#6B766E] hover:text-[#9A342B] cursor-pointer"
                aria-label={`Delete ${design.name}`}
                title="Delete design"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <h3 className="text-[16px] font-semibold text-[#19201B] truncate">{design.name}</h3>
        </div>
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#F0F3EE]">
          <button
            type="button"
            onClick={() => {
              if (isBraille && design.brailleText) {
                downloadTextFile(`${slugifyName(design.name)}.txt`, design.brailleText);
              } else if (field) {
                downloadTextFile(`${slugifyName(design.name)}.txt`, fieldToBrailleTxt(field, 64));
              }
            }}
            disabled={!isBraille && !field}
            className="inline-flex items-center gap-1 text-[12px] font-medium text-[#465249] hover:text-[#19201B] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Download .txt
          </button>
          <button
            type="button"
            onClick={() => onOpen(design)}
            className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#2E5D36] hover:text-[#1F4225] transition-colors cursor-pointer whitespace-nowrap"
          >
            Open in Studio
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </article>
  );
}

function PresetGalleryCard({
  preset,
  isCurrent,
  onOpen,
}: {
  preset: (typeof ART_PRESETS)[number];
  isCurrent: boolean;
  onOpen: (preset: PresetId) => void;
}) {
  const [replayKey, setReplayKey] = useState(0);
  const thumbConfig: ArtConfig = useMemo(
    () => ({
      ...DEFAULT_CONFIG,
      preset: preset.id,
      dotShape: 'square',
      spacing: 5.5,
      density: 1.15,
      dotScale: 0.84,
      dispersal: 0,
      depth3d: 0.28,
      waveSpeed: 0,
      playing: true,
    }),
    [preset.id]
  );

  return (
    <article
      className={`group rounded-2xl border bg-white overflow-hidden flex flex-col transition-colors ${
        isCurrent ? 'border-[#2E5D36]' : 'border-[#DFE4DC] hover:border-[#BCC7B8]'
      }`}
    >
      <div className="aspect-[4/3] w-full border-b border-[#EAEEE8] relative">
        <ProceduralCanvas
          config={thumbConfig}
          interactive
          replayKey={replayKey}
          maxParticles={1800}
          snapOnMount
          className="w-full h-full"
        />
        <button
          type="button"
          onClick={() => setReplayKey((k) => k + 1)}
          className="absolute top-2.5 right-2.5 p-1.5 rounded-lg border border-[#D4DCD1] bg-white/90 text-[#2E5D36] hover:bg-white opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
          title={`Replay: ${preset.introName}`}
          aria-label={`Replay ${preset.name} intro`}
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="p-4 flex-1 flex flex-col justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-[11px] font-medium text-[#5A645D]">{preset.category}</p>
          <h2 className="text-[16px] font-semibold text-[#19201B]">{preset.name}</h2>
          <p className="text-[13px] leading-relaxed text-[#5A645D]">{preset.summary}</p>
        </div>
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#F0F3EE]">
          <span className="text-[11px] font-mono text-[#6B766E] truncate">
            {preset.animationName}
          </span>
          <button
            type="button"
            onClick={() => onOpen(preset.id)}
            className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#2E5D36] hover:text-[#1F4225] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Open in Studio
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </article>
  );
}

function BrailleGalleryCard({
  design,
  isCurrent,
  onOpen,
}: {
  design: BrailleDesign;
  isCurrent: boolean;
  onOpen: (design: BrailleDesign) => void;
}) {
  const sceneId = useMemo(() => resolveBrailleSceneId(design.id), [design.id]);
  const [replayKey, setReplayKey] = useState(0);

  const thumbConfig: ArtConfig = useMemo(
    () => ({
      ...DEFAULT_CONFIG,
      dotShape: 'square',
      spacing: 6,
      density: 1.0,
      dotScale: 0.84,
      dispersal: 0,
      contrast: 1.15,
      depth3d: 0.25,
      waveSpeed: 0,
      playing: true,
    }),
    []
  );

  return (
    <article
      className={`group rounded-2xl border bg-white overflow-hidden flex flex-col transition-colors ${
        isCurrent ? 'border-[#2E5D36]' : 'border-[#DFE4DC] hover:border-[#BCC7B8]'
      }`}
    >
      <div className="aspect-[4/3] w-full border-b border-[#EAEEE8] relative">
        <BrailleDotCanvas
          art={design.text}
          sceneId={sceneId}
          config={thumbConfig}
          interactive
          replayKey={replayKey}
          maxDots={1600}
          className="w-full h-full"
        />
        <button
          type="button"
          onClick={() => setReplayKey((k) => k + 1)}
          className="absolute top-2.5 right-2.5 p-1.5 rounded-lg border border-[#D4DCD1] bg-white/90 text-[#2E5D36] hover:bg-white opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
          title="Replay entrance animation"
          aria-label={`Replay ${design.name} intro`}
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="p-4 flex-1 flex flex-col justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-[11px] font-medium text-[#5A645D]">{design.category}</p>
          <h2 className="text-[16px] font-semibold text-[#19201B]">{design.name}</h2>
          <p className="text-[13px] leading-relaxed text-[#5A645D]">{design.summary}</p>
        </div>
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#F0F3EE]">
          <button
            type="button"
            onClick={() => downloadTextFile(`${design.id}.txt`, design.text)}
            className="inline-flex items-center gap-1 text-[12px] font-medium text-[#465249] hover:text-[#19201B] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Download .txt
          </button>
          <button
            type="button"
            onClick={() => onOpen(design)}
            className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#2E5D36] hover:text-[#1F4225] transition-colors cursor-pointer whitespace-nowrap"
          >
            Open in Studio
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </article>
  );
}

export function GalleryView({
  activePreset,
  activeBrailleId,
  activeCustomDesignId,
  customDesigns,
  onOpenPreset,
  onOpenBraille,
  onOpenCustomDesign,
  onEditCustomDesign,
  onDeleteCustomDesign,
  onImportFile,
  onOpenDrawTab,
}: GalleryViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const customSectionRef = useRef<HTMLElement>(null);
  const [uploadNotice, setUploadNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(
    null
  );

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const imported = await onImportFile(file);
    if (imported) {
      setUploadNotice({ tone: 'ok', text: `Added "${imported.name}" to Custom Designs` });
      customSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      window.setTimeout(() => setUploadNotice(null), 3000);
    } else {
      setUploadNotice({
        tone: 'error',
        text: 'Could not import that file. Choose PNG, JPG, SVG, or Braille .txt.',
      });
      window.setTimeout(() => setUploadNotice(null), 3500);
    }
  };

  return (
    <main className="flex-1 min-h-0 overflow-y-auto studio-scroll">
      <input
        ref={fileInputRef}
        type="file"
        accept={DESIGN_IMPORT_ACCEPT}
        onChange={(e) => {
          void handleFileChange(e);
        }}
        className="hidden"
        aria-label="Upload image, design, or drawing to Gallery"
      />
      <div className="max-w-[1240px] mx-auto px-4 py-6 sm:px-6 sm:py-8 lg:py-10 space-y-10 sm:space-y-12">
        <section className="space-y-5 sm:space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <h1 className="text-[24px] sm:text-[28px] font-semibold tracking-[-0.02em] text-[#19201B]">
                Procedural Art Forms
              </h1>
              <p className="text-[14px] leading-relaxed text-[#5A645D]">
                Every form below runs purely from deterministic math, 3D relief lighting, and spring
                physics—no AI models, no raster dependencies. Drag directly on any preview to test
                its touch response, then open it in the Studio to customize and export.
              </p>
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#2E5D36] bg-white text-[#1F4225] text-[12px] font-semibold hover:bg-[#EBF2EA] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload to Gallery
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {ART_PRESETS.map((preset) => (
              <PresetGalleryCard
                key={preset.id}
                preset={preset}
                isCurrent={!activeBrailleId && !activeCustomDesignId && preset.id === activePreset}
                onOpen={onOpenPreset}
              />
            ))}
          </div>
        </section>

        {/* Custom Designs saved from Draw tab or uploaded */}
        <section ref={customSectionRef} className="space-y-6 pt-6 border-t border-[#DFE4DC]">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <h2 className="text-[24px] font-semibold tracking-[-0.02em] text-[#19201B]">
                Custom Designs
              </h2>
              <p className="text-[14px] leading-relaxed text-[#5A645D]">
                Your saved sketches and uploaded images, SVGs, or Braille .txt designs converted
                into interactive 3D particle artworks.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#D4DCD1] bg-white text-[#1F4225] text-[12px] font-semibold hover:bg-[#F3F5F1] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload File
              </button>
              <button
                type="button"
                onClick={onOpenDrawTab}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2E5D36] text-white text-[12px] font-semibold hover:bg-[#244A2B] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Pencil className="w-3.5 h-3.5" />
                Create Drawing
              </button>
            </div>
          </div>

          {uploadNotice && (
            <p
              role="status"
              className={`text-[12px] font-medium ${
                uploadNotice.tone === 'error' ? 'text-[#9A342B]' : 'text-[#2E5D36]'
              }`}
            >
              {uploadNotice.text}
            </p>
          )}

          {customDesigns.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#C7CFC4] bg-white/70 p-8 text-center space-y-3">
              <p className="text-[14px] font-medium text-[#343E36]">No custom designs yet</p>
              <p className="text-[13px] text-[#6B766E]">
                Upload an image, SVG drawing, or Braille .txt file—or sketch directly in the Draw
                tab to add it here.
              </p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#2E5D36] bg-white text-[#1F4225] text-[12px] font-semibold hover:bg-[#EBF2EA] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload Image, SVG or .txt
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {customDesigns.map((design) => (
                <CustomDesignGalleryCard
                  key={design.id}
                  design={design}
                  isCurrent={activeCustomDesignId === design.id}
                  onOpen={onOpenCustomDesign}
                  onEdit={onEditCustomDesign}
                  onDelete={onDeleteCustomDesign}
                />
              ))}
            </div>
          )}
        </section>

        <section className="space-y-6 pt-6 border-t border-[#DFE4DC]">
          <div className="space-y-1.5 max-w-2xl">
            <h2 className="text-[24px] font-semibold tracking-[-0.02em] text-[#19201B]">
              Braille Dot Collection
            </h2>
            <p className="text-[14px] leading-relaxed text-[#5A645D]">
              Nine dot-matrix designs ready for interactive physics, vector SVG export, or direct
              download as pure design-only .txt files with no code or headers.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {BRAILLE_DESIGNS.map((design) => (
              <BrailleGalleryCard
                key={design.id}
                design={design}
                isCurrent={activeBrailleId === design.id}
                onOpen={onOpenBraille}
              />
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
