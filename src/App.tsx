import { useCallback, useEffect, useRef, useState } from 'react';
import { Code2, Eye, Pause, Play, RotateCcw, SlidersHorizontal, Upload } from 'lucide-react';
import { BrailleDotCanvas } from './components/BrailleDotCanvas';
import { ControlRail } from './components/ControlRail';
import { DrawView } from './components/DrawView';
import { ExportPanel } from './components/ExportPanel';
import { GalleryView } from './components/GalleryView';
import { ProceduralCanvas } from './components/ProceduralCanvas';
import { getBrailleSceneSpec, resolveBrailleSceneId } from './engine/brailleDotEngine';
import { BRAILLE_DESIGNS, BrailleDesign, decodeBrailleToField } from './engine/brailleLibrary';
import {
  decodeCustomDesignDataUrl,
  DESIGN_IMPORT_ACCEPT,
  importFileToCustomDesign,
  loadCustomDesigns,
  saveCustomDesigns,
} from './engine/customDesigns';
import { extractCustomFieldFromImage, getParticleChoreographyMeta } from './engine/particles';
import {
  ART_PRESETS,
  ArtConfig,
  CustomDesign,
  CustomFieldData,
  DEFAULT_CONFIG,
  ExportFormat,
  ImageProcessOptions,
  PresetId,
  QUALITY_CAP_LIMITS,
  StageFrame,
} from './engine/types';

type ActiveView = 'studio' | 'draw' | 'gallery';
type MobileStudioPane = 'canvas' | 'controls' | 'export';

const DEFAULT_IMAGE_OPTIONS: Required<Omit<ImageProcessOptions, 'maxDim'>> = {
  edgeBoost: 0.38,
  autoContrast: true,
  invert: false,
};

export default function App() {
  const [view, setView] = useState<ActiveView>('studio');
  const [mobileStudioPane, setMobileStudioPane] = useState<MobileStudioPane>('canvas');
  const [config, setConfig] = useState<ArtConfig>(DEFAULT_CONFIG);
  const [format, setFormat] = useState<ExportFormat>('compose');
  const [stageFrame, setStageFrame] = useState<StageFrame>('phone');
  const [customField, setCustomField] = useState<CustomFieldData | null>(null);
  const [activeBrailleId, setActiveBrailleId] = useState<string | null>(null);
  const [activeCustomDesignId, setActiveCustomDesignId] = useState<string | null>(null);
  const [customDesigns, setCustomDesigns] = useState<CustomDesign[]>(() => loadCustomDesigns());
  const [editingDesign, setEditingDesign] = useState<CustomDesign | null>(null);
  const [particleCount, setParticleCount] = useState(0);
  const [replayKey, setReplayKey] = useState(0);
  const [hasUploadedImage, setHasUploadedImage] = useState(false);
  const [imageOptions, setImageOptions] =
    useState<Required<Omit<ImageProcessOptions, 'maxDim'>>>(DEFAULT_IMAGE_OPTIONS);
  const [importFeedback, setImportFeedback] = useState<{ tone: 'ok' | 'error'; text: string } | null>(
    null
  );

  const uploadedImgRef = useRef<{ img: HTMLImageElement; label: string } | null>(null);
  const studioFileInputRef = useRef<HTMLInputElement>(null);
  const feedbackTimerRef = useRef<number | null>(null);

  const showImportFeedback = useCallback((tone: 'ok' | 'error', text: string) => {
    setImportFeedback({ tone, text });
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setImportFeedback(null);
      feedbackTimerRef.current = null;
    }, 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) window.clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  useEffect(() => {
    saveCustomDesigns(customDesigns);
  }, [customDesigns]);

  const patchConfig = useCallback((patch: Partial<ArtConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleSelectPreset = useCallback((presetId: PresetId) => {
    const meta = ART_PRESETS.find((p) => p.id === presetId);
    uploadedImgRef.current = null;
    setHasUploadedImage(false);
    setActiveBrailleId(null);
    setActiveCustomDesignId(null);
    setCustomField(null);
    setConfig((prev) => ({
      ...prev,
      preset: presetId,
      dotShape: meta?.recommendedShape ?? 'circle',
      spacing: meta?.recommendedSpacing ?? prev.spacing,
      dotScale: meta?.recommendedDotScale ?? prev.dotScale,
    }));
  }, []);

  const handleSelectBraille = useCallback((design: BrailleDesign) => {
    uploadedImgRef.current = null;
    setHasUploadedImage(false);
    const field = decodeBrailleToField(design.text, design.name);
    setActiveBrailleId(design.id);
    setActiveCustomDesignId(null);
    setCustomField(field);
    setConfig((prev) => ({
      ...prev,
      spacing: 5.5,
      dotScale: 0.82,
      dispersal: 0,
      contrast: 1.15,
    }));
  }, []);

  const handleSelectCustomDesign = useCallback(async (design: CustomDesign) => {
    uploadedImgRef.current = null;
    setHasUploadedImage(false);
    const field = await decodeCustomDesignDataUrl(design);
    setActiveBrailleId(null);
    setActiveCustomDesignId(design.id);
    setCustomField(field);
    setConfig((prev) => ({
      ...prev,
      spacing: 5.5,
      dotScale: 0.84,
      dispersal: 0,
      contrast: 1.12,
    }));
  }, []);

  const handleSaveCustomDesign = useCallback(
    async (design: CustomDesign) => {
      setCustomDesigns((prev) => {
        const idx = prev.findIndex((item) => item.id === design.id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = design;
          return copy;
        }
        return [design, ...prev];
      });
      if (activeCustomDesignId === design.id) {
        const field = await decodeCustomDesignDataUrl(design);
        setCustomField(field);
      }
    },
    [activeCustomDesignId]
  );

  const handleDeleteCustomDesign = useCallback(
    (id: string) => {
      setCustomDesigns((prev) => prev.filter((item) => item.id !== id));
      if (activeCustomDesignId === id) {
        setActiveCustomDesignId(null);
        setCustomField(null);
      }
      if (editingDesign?.id === id) {
        setEditingDesign(null);
      }
    },
    [activeCustomDesignId, editingDesign]
  );

  const handleEditCustomDesign = useCallback((design: CustomDesign) => {
    setEditingDesign(design);
    setView('draw');
  }, []);

  const handleImportFile = useCallback(
    async (file: File, openInStudio = true): Promise<CustomDesign | null> => {
      try {
        const asset = await importFileToCustomDesign(file);
        setCustomDesigns((prev) => [asset.design, ...prev]);

        if (openInStudio) {
          if (asset.kind === 'braille') {
            uploadedImgRef.current = null;
            setHasUploadedImage(false);
            setActiveBrailleId(null);
            setActiveCustomDesignId(asset.design.id);
            setCustomField(asset.field);
            setConfig((prev) => ({
              ...prev,
              spacing: 5.5,
              dotScale: 0.82,
              dispersal: 0,
              contrast: 1.15,
            }));
          } else {
            uploadedImgRef.current = { img: asset.image, label: asset.label };
            setHasUploadedImage(true);
            const field = extractCustomFieldFromImage(asset.image, asset.label, {
              maxDim: 224,
              ...imageOptions,
            });
            setActiveBrailleId(null);
            setActiveCustomDesignId(asset.design.id);
            setCustomField(field);
            setConfig((prev) => ({
              ...prev,
              dispersal: 0,
              spacing: Math.min(prev.spacing, 5.0),
              density: Math.max(prev.density, 1.25),
            }));
          }
          setReplayKey((k) => k + 1);
        }

        showImportFeedback(
          'ok',
          openInStudio
            ? `Imported "${asset.design.name}"`
            : `Added "${asset.design.name}" to Custom Designs`
        );
        return asset.design;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Could not import that file. Try PNG, JPG, SVG, or Braille .txt.';
        showImportFeedback('error', message);
        return null;
      }
    },
    [imageOptions, showImportFeedback]
  );

  const handleStudioFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void handleImportFile(file, true);
    }
    e.target.value = '';
  };

  const handleImageOptionsChange = useCallback(
    (patch: Partial<Omit<ImageProcessOptions, 'maxDim'>>) => {
      setImageOptions((prev) => {
        const next = { ...prev, ...patch };
        if (uploadedImgRef.current) {
          const { img, label } = uploadedImgRef.current;
          setCustomField(
            extractCustomFieldFromImage(img, label, {
              maxDim: 224,
              ...next,
            })
          );
        }
        return next;
      });
    },
    []
  );

  const handleReset = useCallback(() => {
    uploadedImgRef.current = null;
    setHasUploadedImage(false);
    setImageOptions(DEFAULT_IMAGE_OPTIONS);
    setActiveBrailleId(null);
    setActiveCustomDesignId(null);
    setCustomField(null);
    setConfig(DEFAULT_CONFIG);
  }, []);

  const handleOpenPresetFromGallery = useCallback(
    (presetId: PresetId) => {
      handleSelectPreset(presetId);
      setMobileStudioPane('canvas');
      setView('studio');
    },
    [handleSelectPreset]
  );

  const handleOpenBrailleFromGallery = useCallback(
    (design: BrailleDesign) => {
      handleSelectBraille(design);
      setMobileStudioPane('canvas');
      setView('studio');
    },
    [handleSelectBraille]
  );

  const handleOpenCustomDesignInStudio = useCallback(
    async (design: CustomDesign) => {
      await handleSelectCustomDesign(design);
      setMobileStudioPane('canvas');
      setView('studio');
    },
    [handleSelectCustomDesign]
  );

  const activeBrailleDesign = activeBrailleId
    ? BRAILLE_DESIGNS.find((d) => d.id === activeBrailleId) ?? null
    : null;
  const activeCustomDesign = activeCustomDesignId
    ? customDesigns.find((d) => d.id === activeCustomDesignId) ?? null
    : null;
  const activeBrailleProp = activeBrailleDesign
    ? { id: activeBrailleDesign.id, text: activeBrailleDesign.text }
    : activeCustomDesign?.kind === 'braille' && activeCustomDesign.brailleText
    ? { id: activeCustomDesign.id, text: activeCustomDesign.brailleText }
    : null;

  const activePresetMeta =
    ART_PRESETS.find((p) => p.id === config.preset) ?? ART_PRESETS[0];

  const frameClass =
    stageFrame === 'phone'
      ? 'w-full max-w-[360px] sm:max-w-[390px] aspect-[9/12] max-h-full lg:max-h-[calc(100vh-200px)]'
      : stageFrame === 'square'
      ? 'w-full max-w-[360px] sm:max-w-[490px] aspect-square max-h-full lg:max-h-[calc(100vh-200px)]'
      : 'w-full h-full';

  const stageBoxClass =
    mobileStudioPane === 'controls'
      ? `h-full w-auto max-w-full aspect-[4/3] lg:h-auto lg:aspect-auto ${
          stageFrame === 'phone'
            ? 'lg:w-full lg:max-w-[390px] lg:aspect-[9/12] lg:max-h-[calc(100vh-200px)]'
            : stageFrame === 'square'
            ? 'lg:w-full lg:max-w-[490px] lg:aspect-square lg:max-h-[calc(100vh-200px)]'
            : 'lg:w-full lg:h-full'
        }`
      : frameClass;

  return (
    <div className="h-[100dvh] w-full flex flex-col bg-[#F6F7F4] text-[#19201B] overflow-hidden">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="h-12 sm:h-14 shrink-0 px-3.5 sm:px-5 lg:px-6 bg-white border-b border-[#DFE4DC] flex items-center justify-between gap-3 sm:gap-8">
        {/* Zone 1: Brand mark + single text wordmark */}
        <button
          type="button"
          onClick={() => setView('studio')}
          className="inline-flex items-center gap-2 text-[15px] sm:text-[17px] font-bold tracking-[-0.02em] text-[#19201B] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <img
            src="/logo.svg"
            alt=""
            width={26}
            height={26}
            className="w-6 h-6 sm:w-[26px] sm:h-[26px] rounded-[6px] shrink-0"
          />
          <span>Lattice Studio</span>
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav aria-label="Primary" className="flex items-center gap-4 sm:gap-6">
          {(
            [
              { id: 'studio', label: 'Studio' },
              { id: 'draw', label: 'Draw' },
              { id: 'gallery', label: 'Gallery' },
            ] as const
          ).map((tab) => {
            const active = view === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setView(tab.id)}
                className={`relative py-1 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'text-[#19201B] font-semibold'
                    : 'text-[#5A645D] hover:text-[#19201B]'
                }`}
              >
                {tab.label}
                {active && (
                  <span className="absolute inset-x-0 -bottom-[11px] sm:-bottom-[15px] h-[2px] bg-[#2E5D36]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Primary shortcut (hidden on desktop Studio where Export panel is already open) */}
        {view !== 'studio' ? (
          <button
            type="button"
            onClick={() => {
              setView('studio');
              setMobileStudioPane('export');
              setFormat('compose');
            }}
            className="hidden sm:inline-flex items-center px-3.5 py-1.5 rounded-lg bg-[#2E5D36] text-white text-[12px] font-semibold hover:bg-[#244A2B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Export Code
          </button>
        ) : (
          <div className="hidden sm:block w-[96px] shrink-0" aria-hidden="true" />
        )}
      </header>

      {/* Main Content */}
      {view === 'draw' && (
        <DrawView
          config={config}
          customDesigns={customDesigns}
          editingDesign={editingDesign}
          onSaveDesign={handleSaveCustomDesign}
          onDeleteDesign={handleDeleteCustomDesign}
          onOpenDesignInStudio={handleOpenCustomDesignInStudio}
          onStartEditDesign={setEditingDesign}
        />
      )}

      {view === 'gallery' && (
        <GalleryView
          activePreset={config.preset}
          activeBrailleId={activeBrailleId}
          activeCustomDesignId={activeCustomDesignId}
          customDesigns={customDesigns}
          onOpenPreset={handleOpenPresetFromGallery}
          onOpenBraille={handleOpenBrailleFromGallery}
          onOpenCustomDesign={handleOpenCustomDesignInStudio}
          onEditCustomDesign={handleEditCustomDesign}
          onDeleteCustomDesign={handleDeleteCustomDesign}
          onImportFile={(file) => handleImportFile(file, false)}
          onOpenDrawTab={() => {
            setEditingDesign(null);
            setView('draw');
          }}
        />
      )}

      {view === 'studio' && (
        <>
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
            {/* Left Controls */}
            <div
              className={`${
                mobileStudioPane === 'controls'
                  ? 'flex-1 min-h-0 flex flex-col order-2'
                  : 'hidden'
              } lg:flex lg:flex-none lg:order-none lg:h-full`}
            >
              <ControlRail
                config={config}
                customField={customField}
                activeBrailleId={activeBrailleId}
                activeCustomDesignId={activeCustomDesignId}
                customDesigns={customDesigns}
                hasUploadedImage={hasUploadedImage}
                imageOptions={imageOptions}
                onChange={patchConfig}
                onImageOptionsChange={handleImageOptionsChange}
                onSelectPreset={handleSelectPreset}
                onSelectBraille={handleSelectBraille}
                onSelectCustomDesign={handleSelectCustomDesign}
                onDeleteCustomDesign={handleDeleteCustomDesign}
                onEditCustomDesign={handleEditCustomDesign}
                onOpenDrawTab={() => {
                  setEditingDesign(null);
                  setView('draw');
                }}
                onUploadImage={(file) => {
                  void handleImportFile(file, true);
                }}
                onClearCustomField={() => {
                  uploadedImgRef.current = null;
                  setHasUploadedImage(false);
                  setActiveBrailleId(null);
                  setActiveCustomDesignId(null);
                  setCustomField(null);
                }}
                onReset={handleReset}
              />
            </div>

            {/* Center Interactive Stage (full-screen on mobile Canvas, pinned live preview on mobile Controls, 3-col center on Desktop) */}
            <main
              className={`${
                mobileStudioPane === 'canvas'
                  ? 'flex-1 min-h-0 flex flex-col'
                  : mobileStudioPane === 'controls'
                  ? 'shrink-0 h-[33dvh] min-h-[184px] max-h-[248px] order-1 flex flex-col border-b border-[#DFE4DC]'
                  : 'hidden'
              } lg:flex lg:flex-1 lg:h-auto lg:min-h-0 lg:max-h-none lg:order-none lg:border-b-0 min-w-0 bg-[#F1F3EE]`}
            >
              {/* Single-line Stage Toolbar (wraps Card/Square/Full cleanly onto row 2 on < sm) */}
              <div
                className={`${
                  mobileStudioPane === 'controls' ? 'hidden lg:flex' : 'flex'
                } px-3 sm:px-4 py-2 bg-[#F6F7F4] border-b border-[#DFE4DC] flex-wrap sm:flex-nowrap items-center justify-between gap-x-2 gap-y-1.5 shrink-0`}
              >
                <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => patchConfig({ playing: !config.playing })}
                    className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg border border-[#D4DCD1] bg-white text-[11px] font-medium text-[#2A332C] hover:bg-[#F3F5F1] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    aria-label={config.playing ? 'Pause animation' : 'Play animation'}
                  >
                    {config.playing ? (
                      <Pause className="w-3 h-3" />
                    ) : (
                      <Play className="w-3 h-3" />
                    )}
                    <span className="hidden xs:inline sm:inline">
                      {config.playing ? 'Pause' : 'Play'}
                    </span>
                  </button>

                  <div className="inline-flex items-center gap-1.5 sm:gap-2 px-2 sm:px-2.5 py-1 rounded-lg border border-[#D4DCD1] bg-white min-w-0">
                    <label
                      htmlFor="toolbar-animation-slider"
                      className="text-[11px] font-medium text-[#343E36] whitespace-nowrap"
                    >
                      <span className="sm:hidden">Anim</span>
                      <span className="hidden sm:inline">Animation</span>
                    </label>
                    <input
                      id="toolbar-animation-slider"
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={Math.round(config.waveSpeed * 50)}
                      onChange={(e) =>
                        patchConfig({
                          waveSpeed: parseInt(e.target.value, 10) / 50,
                          playing: true,
                        })
                      }
                      className="studio-slider w-16 sm:w-24"
                    />
                    <span className="w-5 sm:w-6 text-right text-[11px] font-mono text-[#5A645D] tabular-nums">
                      {Math.round(config.waveSpeed * 50)}
                    </span>
                  </div>

                  {config.dispersal < 0.08 && (
                    <button
                      type="button"
                      onClick={() => setReplayKey((k) => k + 1)}
                      className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg border border-[#D4DCD1] bg-white text-[11px] font-medium text-[#2E5D36] hover:bg-[#F3F5F1] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      aria-label="Replay Intro"
                      title="Replay Intro"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span className="hidden sm:inline">Replay Intro</span>
                    </button>
                  )}
                </div>

                {/* Quick Upload right on the main canvas for mobile / small displays */}
                <div className="lg:hidden flex items-center shrink-0">
                  <input
                    ref={studioFileInputRef}
                    type="file"
                    accept={DESIGN_IMPORT_ACCEPT}
                    onChange={handleStudioFileChange}
                    className="hidden"
                    aria-label="Upload image, design, or drawing"
                  />
                  <button
                    type="button"
                    onClick={() => studioFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#2E5D36] text-white text-[11px] font-semibold hover:bg-[#244A2B] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    aria-label="Upload image, design, or drawing"
                    title="Upload image, SVG, or Braille .txt"
                  >
                    <Upload className="w-3 h-3" />
                    <span>Upload</span>
                  </button>
                </div>

                <div
                  role="group"
                  aria-label="Canvas aspect ratio"
                  className="grid grid-cols-3 w-full sm:w-auto sm:inline-flex items-center p-0.5 rounded-lg bg-[#E5EAE2] shrink-0"
                >
                  {(
                    [
                      { id: 'phone', label: 'Card' },
                      { id: 'square', label: 'Square' },
                      { id: 'wide', label: 'Full' },
                    ] as const
                  ).map((fr) => (
                    <button
                      key={fr.id}
                      type="button"
                      onClick={() => setStageFrame(fr.id)}
                      className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap text-center ${
                        stageFrame === fr.id
                          ? 'bg-white text-[#19201B] shadow-xs'
                          : 'text-[#556058] hover:text-[#19201B]'
                      }`}
                    >
                      {fr.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Canvas Viewport */}
              <div
                className={`relative flex-1 min-h-0 ${
                  mobileStudioPane === 'controls' ? 'p-2.5 lg:p-6' : 'p-3 sm:p-6'
                } flex items-center justify-center overflow-hidden`}
              >
                {importFeedback && (
                  <div
                    role="status"
                    className={`absolute top-3 left-1/2 -translate-x-1/2 z-10 max-w-[90%] px-3 py-1.5 rounded-lg border text-[11px] font-medium shadow-sm whitespace-nowrap truncate ${
                      importFeedback.tone === 'error'
                        ? 'bg-[#FDF2F0] border-[#E7C2BC] text-[#8E2B20]'
                        : 'bg-white border-[#C8D8CA] text-[#1F4225]'
                    }`}
                  >
                    {importFeedback.text}
                  </div>
                )}
                <div
                  className={`${stageBoxClass} rounded-[18px] sm:rounded-[20px] border border-[#D4DCD1] overflow-hidden shadow-[0_8px_30px_rgba(25,32,27,0.06)] transition-[max-width,aspect-ratio] duration-200`}
                >
                  {activeBrailleProp && config.dispersal < 0.08 ? (
                    <BrailleDotCanvas
                      art={activeBrailleProp.text}
                      sceneId={resolveBrailleSceneId(activeBrailleProp.id)}
                      config={config}
                      interactive
                      replayKey={replayKey}
                      onDotCountChange={setParticleCount}
                      testId="studio-canvas"
                      className="w-full h-full"
                    />
                  ) : (
                    <ProceduralCanvas
                      config={config}
                      customField={customField}
                      interactive
                      replayKey={replayKey}
                      maxParticles={QUALITY_CAP_LIMITS[config.qualityCap]}
                      showOverlay={config.showOverlayMockup}
                      onParticleCountChange={setParticleCount}
                      testId="studio-canvas"
                      className="w-full h-full"
                    />
                  )}
                </div>
              </div>

              {/* Quiet unboxed caption bar (zero pills) */}
              <div
                className={`${
                  mobileStudioPane === 'controls' ? 'hidden lg:flex' : 'flex'
                } px-3.5 sm:px-5 py-2 sm:py-2.5 border-t border-[#DFE4DC] bg-[#F6F7F4] flex-wrap items-center justify-between gap-2 text-[11px] text-[#5A645D] shrink-0`}
              >
                <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 truncate">
                  <span className="font-medium text-[#19201B] truncate">
                    {customField ? customField.label : activePresetMeta.name}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums shrink-0">
                    {particleCount.toLocaleString()}{' '}
                    {config.dotShape === 'circle'
                      ? 'dots'
                      : config.dotShape === 'square'
                      ? 'squares'
                      : 'particles'}
                  </span>
                  <span aria-hidden="true" className="hidden sm:inline">
                    ·
                  </span>
                  <span className="hidden sm:inline font-mono tabular-nums truncate">
                    {activeBrailleProp && config.dispersal < 0.08
                      ? getBrailleSceneSpec(resolveBrailleSceneId(activeBrailleProp.id)).animationName
                      : getParticleChoreographyMeta(config.preset, Boolean(customField)).animationName}
                  </span>
                </div>
                <span className="hidden sm:inline shrink-0">
                  Tap for {config.touchReaction} · Drag to {config.touchMode}
                </span>
              </div>
            </main>

            {/* Right Real-Time Code Exporter & Live Format Preview */}
            <div
              className={`${
                mobileStudioPane === 'export' ? 'flex-1 min-h-0 flex flex-col' : 'hidden'
              } lg:flex lg:flex-none lg:h-full`}
            >
              <ExportPanel
                config={config}
                customField={customField}
                activeBraille={activeBrailleProp}
                format={format}
                onFormatChange={setFormat}
              />
            </div>
          </div>

          {/* Mobile Studio Bottom Switcher (< lg only) */}
          <nav
            aria-label="Studio workspace view"
            className="lg:hidden shrink-0 px-2.5 py-1.5 bg-white border-t border-[#DFE4DC] grid grid-cols-3 gap-1.5"
          >
            {(
              [
                { id: 'canvas', label: 'Canvas', icon: Eye },
                { id: 'controls', label: 'Controls', icon: SlidersHorizontal },
                { id: 'export', label: 'Export', icon: Code2 },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = mobileStudioPane === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setMobileStudioPane(id)}
                  className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-[12px] font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#E5EFE7] text-[#1F4225]'
                      : 'text-[#5A645D] hover:bg-[#F3F5F1] hover:text-[#19201B]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              );
            })}
          </nav>
        </>
      )}
    </div>
  );
}
