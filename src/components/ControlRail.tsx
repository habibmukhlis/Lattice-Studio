import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Dices, Layers, Pencil, RotateCcw, Trash2, Upload, X } from 'lucide-react';
import { BRAILLE_DESIGNS, BrailleDesign } from '../engine/brailleLibrary';
import { DESIGN_IMPORT_ACCEPT } from '../engine/customDesigns';
import {
  ART_PRESETS,
  ArtConfig,
  CustomDesign,
  CustomFieldData,
  DEFAULT_CONFIG,
  DotShape,
  ImageProcessOptions,
  MirrorSide,
  PALETTES,
  PARTICLE_SHAPES,
  PresetId,
  QUALITY_CAP_LIMITS,
  QUALITY_CAP_OPTIONS,
  TOUCH_MODE_OPTIONS,
  TOUCH_REACTION_OPTIONS,
} from '../engine/types';

type RailTab = 'design' | 'style' | 'touch';
type DesignSource = 'forms' | 'custom' | 'braille';

interface ControlRailProps {
  config: ArtConfig;
  customField: CustomFieldData | null;
  activeBrailleId: string | null;
  activeCustomDesignId: string | null;
  customDesigns: CustomDesign[];
  hasUploadedImage: boolean;
  imageOptions: Required<Omit<ImageProcessOptions, 'maxDim'>>;
  onChange: (patch: Partial<ArtConfig>) => void;
  onImageOptionsChange: (patch: Partial<Omit<ImageProcessOptions, 'maxDim'>>) => void;
  onSelectPreset: (preset: PresetId) => void;
  onSelectBraille: (design: BrailleDesign) => void;
  onSelectCustomDesign: (design: CustomDesign) => void;
  onDeleteCustomDesign: (id: string) => void;
  onEditCustomDesign: (design: CustomDesign) => void;
  onOpenDrawTab: () => void;
  onUploadImage: (file: File) => void;
  onClearCustomField: () => void;
  onReset: () => void;
}

interface SliderRowProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  displayValue: string;
  onChange: (value: number) => void;
}

function SliderRow({ id, label, value, min, max, step, displayValue, onChange }: SliderRowProps) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-[12px] font-medium text-[#343E36]">
          {label}
        </label>
        <span className="text-[11px] font-mono text-[#5A645D] tabular-nums">{displayValue}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="studio-slider"
      />
    </div>
  );
}

function ShapeGlyph({ shape }: { shape: DotShape }) {
  switch (shape) {
    case 'circle':
      return (
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" aria-hidden="true">
          <circle cx="8" cy="8" r="4" fill="currentColor" />
        </svg>
      );
    case 'square':
      return (
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" aria-hidden="true">
          <rect x="4" y="4" width="8" height="8" fill="currentColor" />
        </svg>
      );
    case 'diamond':
      return (
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" aria-hidden="true">
          <polygon points="8,2.5 13.5,8 8,13.5 2.5,8" fill="currentColor" />
        </svg>
      );
    case 'ring':
      return (
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" aria-hidden="true">
          <circle cx="8" cy="8" r="4.2" fill="none" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    case 'cross':
      return (
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" aria-hidden="true">
          <path d="M8 3.2v9.6M3.2 8h9.6" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
        </svg>
      );
    case 'triangle':
      return (
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" aria-hidden="true">
          <polygon points="8,3 13.2,12.2 2.8,12.2" fill="currentColor" />
        </svg>
      );
    case 'line':
      return (
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" aria-hidden="true">
          <path d="M3.5 12.2 12.5 3.8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'star':
      return (
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" aria-hidden="true">
          <polygon
            points="8,2 9.6,6.4 14,8 9.6,9.6 8,14 6.4,9.6 2,8 6.4,6.4"
            fill="currentColor"
          />
        </svg>
      );
  }
}

export function ControlRail({
  config,
  customField,
  activeBrailleId,
  activeCustomDesignId,
  customDesigns,
  hasUploadedImage,
  imageOptions,
  onChange,
  onImageOptionsChange,
  onSelectPreset,
  onSelectBraille,
  onSelectCustomDesign,
  onDeleteCustomDesign,
  onEditCustomDesign,
  onOpenDrawTab,
  onUploadImage,
  onClearCustomField,
  onReset,
}: ControlRailProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [railTab, setRailTab] = useState<RailTab>('design');
  const [designSource, setDesignSource] = useState<DesignSource>(() =>
    activeBrailleId ? 'braille' : activeCustomDesignId ? 'custom' : 'forms'
  );
  const [advancedOpen, setAdvancedOpen] = useState(false);

  // Keep the Design source picker synced when opening items from Gallery or Draw
  useEffect(() => {
    if (activeBrailleId) setDesignSource('braille');
    else if (activeCustomDesignId) setDesignSource('custom');
    else if (!hasUploadedImage) setDesignSource('forms');
  }, [activeBrailleId, activeCustomDesignId, hasUploadedImage]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadImage(file);
    }
    e.target.value = '';
  };

  return (
    <aside
      aria-label="Artwork Controls"
      className="w-full lg:w-[280px] h-full overflow-hidden shrink-0 bg-white lg:border-r border-[#DFE4DC] flex flex-col"
    >
      {/* Compact Header & Tab Bar */}
      <div className="px-4 pt-3 pb-2.5 border-b border-[#EAEEE8] space-y-2.5 shrink-0">
        <div className="flex items-center justify-between">
          <h2 className="text-[12px] font-semibold text-[#19201B]">Controls</h2>
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5A645D] hover:text-[#19201B] transition-colors cursor-pointer"
            title="Reset parameters to defaults"
          >
            <RotateCcw className="w-3 h-3" />
            Reset
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Control categories"
          className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#EFF2EC]"
        >
          {(
            [
              { id: 'design', label: 'Design' },
              { id: 'style', label: 'Style' },
              { id: 'touch', label: 'Touch' },
            ] as const
          ).map((tab) => {
            const active = railTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setRailTab(tab.id)}
                className={`py-1.5 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                  active
                    ? 'bg-white text-[#1F4225] shadow-xs'
                    : 'text-[#5A645D] hover:text-[#19201B]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Active Tab Content */}
      <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-4 space-y-5">
        {railTab === 'design' && (
          <section className="space-y-4">
            {/* Compact Source Picker replacing 3 stacked lists */}
            <div
              role="group"
              aria-label="Design collection"
              className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#F3F6F1] border border-[#E4E9E1]"
            >
              {(
                [
                  { id: 'forms', label: 'Forms', count: ART_PRESETS.length },
                  { id: 'custom', label: 'Custom', count: customDesigns.length },
                  { id: 'braille', label: 'Braille', count: BRAILLE_DESIGNS.length },
                ] as const
              ).map((src) => {
                const active = designSource === src.id;
                return (
                  <button
                    key={src.id}
                    type="button"
                    onClick={() => setDesignSource(src.id)}
                    className={`py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-white text-[#1F4225] shadow-xs font-semibold'
                        : 'text-[#5A645D] hover:text-[#19201B]'
                    }`}
                  >
                    {src.label}
                    {src.count > 0 && (
                      <span className="ml-1 text-[10px] font-mono opacity-60">{src.count}</span>
                    )}
                  </button>
                );
              })}
            </div>

            {designSource === 'forms' && (
              <div className="grid grid-cols-2 lg:grid-cols-1 gap-1">
                {ART_PRESETS.map((preset) => {
                  const active = !customField && config.preset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onSelectPreset(preset.id)}
                      className={`w-full text-left px-3 py-2 rounded-lg text-[12px] transition-colors cursor-pointer whitespace-nowrap truncate ${
                        active
                          ? 'bg-[#E5EFE7] text-[#1F4225] font-semibold'
                          : 'text-[#3F4942] hover:bg-[#F3F5F1] font-medium'
                      }`}
                    >
                      {preset.name}
                    </button>
                  );
                })}
              </div>
            )}

            {designSource === 'custom' && (
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={onOpenDrawTab}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#EBF2EA] text-[12px] font-semibold text-[#1F4225] hover:bg-[#DFEBE0] transition-colors cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  New Drawing
                </button>
                {customDesigns.length === 0 ? (
                  <p className="px-2 py-3 text-center text-[11px] leading-relaxed text-[#6B766E]">
                    No saved drawings yet. Open the Draw tab to sketch shapes or use starter stencils.
                  </p>
                ) : (
                  <div className="space-y-1">
                    {customDesigns.map((design) => {
                      const active = activeCustomDesignId === design.id;
                      return (
                        <div
                          key={design.id}
                          className={`group flex items-center gap-1 pr-1 rounded-lg transition-colors ${
                            active ? 'bg-[#E5EFE7]' : 'hover:bg-[#F3F5F1]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => onSelectCustomDesign(design)}
                            className={`flex-1 min-w-0 text-left px-3 py-1.5 text-[12px] truncate cursor-pointer ${
                              active ? 'text-[#1F4225] font-semibold' : 'text-[#3F4942] font-medium'
                            }`}
                          >
                            {design.name}
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditCustomDesign(design)}
                            className="p-1 text-[#6B766E] hover:text-[#19201B] opacity-70 group-hover:opacity-100 cursor-pointer"
                            aria-label={`Edit ${design.name}`}
                            title="Edit in Draw"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteCustomDesign(design.id)}
                            className="p-1 text-[#6B766E] hover:text-[#9A342B] opacity-70 group-hover:opacity-100 cursor-pointer"
                            aria-label={`Delete ${design.name}`}
                            title="Delete design"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {designSource === 'braille' && (
              <div className="grid grid-cols-2 lg:grid-cols-1 gap-1">
                {BRAILLE_DESIGNS.map((design) => {
                  const active = activeBrailleId === design.id;
                  return (
                    <button
                      key={design.id}
                      type="button"
                      onClick={() => onSelectBraille(design)}
                      className={`w-full text-left px-3 py-1.5 rounded-lg text-[12px] transition-colors cursor-pointer whitespace-nowrap truncate ${
                        active
                          ? 'bg-[#E5EFE7] text-[#1F4225] font-semibold'
                          : 'text-[#3F4942] hover:bg-[#F3F5F1] font-medium'
                      }`}
                    >
                      {design.name}
                    </button>
                  );
                })}
              </div>
            )}

            <hr className="border-[#EAEEE8]" />

            {/* Local image -> particle converter (zero AI) */}
            <div className="space-y-2">
              <input
                ref={fileInputRef}
                type="file"
                accept={DESIGN_IMPORT_ACCEPT}
                onChange={handleFileChange}
                className="hidden"
                aria-label="Upload image, SVG drawing, or Braille .txt"
              />
              {hasUploadedImage && customField && !activeBrailleId ? (
                <div className="rounded-xl border border-[#D4DCD1] bg-[#F7FAF6] p-2.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-[12px] text-[#243127]">
                    <span className="truncate font-semibold">{customField.label}</span>
                    <button
                      type="button"
                      onClick={onClearCustomField}
                      className="p-0.5 text-[#5A645D] hover:text-[#19201B] cursor-pointer"
                      aria-label="Remove custom image"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <SliderRow
                    id="slider-edge-boost"
                    label="Image Detail"
                    value={imageOptions.edgeBoost}
                    min={0}
                    max={1}
                    step={0.05}
                    displayValue={`${Math.round(imageOptions.edgeBoost * 100)}%`}
                    onChange={(edgeBoost) => onImageOptionsChange({ edgeBoost })}
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onImageOptionsChange({ autoContrast: !imageOptions.autoContrast })
                      }
                      className={`py-1 px-2 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
                        imageOptions.autoContrast
                          ? 'border-[#2E5D36] bg-[#E5EFE7] text-[#1F4225]'
                          : 'border-[#DCE2D9] bg-white text-[#5A645D]'
                      }`}
                    >
                      Auto Contrast
                    </button>
                    <button
                      type="button"
                      onClick={() => onImageOptionsChange({ invert: !imageOptions.invert })}
                      className={`py-1 px-2 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
                        imageOptions.invert
                          ? 'border-[#2E5D36] bg-[#E5EFE7] text-[#1F4225]'
                          : 'border-[#DCE2D9] bg-white text-[#5A645D]'
                      }`}
                    >
                      Invert Tone
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-dashed border-[#C7CFC4] text-[12px] font-medium text-[#465249] hover:border-[#2E5D36] hover:text-[#2E5D36] hover:bg-[#F7FAF7] transition-colors cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload Image, SVG or .txt
                </button>
              )}
            </div>
          </section>
        )}

        {railTab === 'style' && (
          <section className="space-y-4">
            <div className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6B766E]">
                Palette
              </h3>
              <div className="grid grid-cols-2 gap-1.5">
                {PALETTES.map((pal) => {
                  const active = config.palette === pal.id;
                  return (
                    <button
                      key={pal.id}
                      type="button"
                      onClick={() =>
                        onChange({
                          palette: pal.id,
                          background: pal.background,
                          dotPrimary: pal.dotPrimary,
                          dotSecondary: pal.dotSecondary,
                        })
                      }
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'border-[#2E5D36] bg-[#F2F7F3] text-[#1D3E23]'
                          : 'border-[#E2E6E0] text-[#465249] hover:border-[#C5CEC2]'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full shrink-0 border border-black/10"
                        style={{ backgroundColor: pal.dotPrimary }}
                      />
                      <span className="truncate">{pal.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6B766E]">
                Particle Shape
              </h3>
              <div
                role="group"
                aria-label="Particle shape"
                className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#EFF2EC]"
              >
                {PARTICLE_SHAPES.map(({ id, label }) => {
                  const active = config.dotShape === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onChange({ dotShape: id })}
                      className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-md text-[10px] font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-white text-[#1F4225] shadow-xs font-semibold'
                          : 'text-[#5A645D] hover:text-[#19201B]'
                      }`}
                      title={label}
                    >
                      <ShapeGlyph shape={id} />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <hr className="border-[#EAEEE8]" />

            <div className="space-y-3.5">
              <SliderRow
                id="slider-density"
                label="Dot Density"
                value={config.density}
                min={0.25}
                max={2.4}
                step={0.05}
                displayValue={`${Math.round(config.density * 100)}%`}
                onChange={(density) => onChange({ density })}
              />
              <SliderRow
                id="slider-dot-scale"
                label="Particle Scale"
                value={config.dotScale}
                min={0.35}
                max={1.15}
                step={0.02}
                displayValue={`${config.dotScale.toFixed(2)}x`}
                onChange={(dotScale) => onChange({ dotScale })}
              />
              <SliderRow
                id="slider-contrast"
                label="Contrast"
                value={config.contrast}
                min={0.65}
                max={1.7}
                step={0.02}
                displayValue={`${Math.round((config.contrast / 1.08) * 100)}%`}
                onChange={(contrast) => onChange({ contrast })}
              />
              <SliderRow
                id="slider-depth3d"
                label="3D Depth & Relief"
                value={config.depth3d}
                min={0}
                max={1}
                step={0.02}
                displayValue={`${Math.round(config.depth3d * 100)}%`}
                onChange={(depth3d) => onChange({ depth3d })}
              />
              <div className="flex items-center justify-between pt-0.5">
                <span className="text-[12px] font-medium text-[#343E36]">3D Pointer Tilt</span>
                <button
                  type="button"
                  aria-label="3D Pointer Tilt"
                  aria-pressed={config.tilt3d}
                  onClick={() => onChange({ tilt3d: !config.tilt3d })}
                  className={`px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
                    config.tilt3d
                      ? 'border-[#2E5D36] bg-[#E5EFE7] text-[#1F4225]'
                      : 'border-[#DCE2D9] bg-white text-[#5A645D]'
                  }`}
                >
                  {config.tilt3d ? 'On' : 'Off'}
                </button>
              </div>
            </div>

            <hr className="border-[#EAEEE8]" />

            {/* Visual Effects: Invert + Reflection / Mirror with Side Selection */}
            <div className="space-y-3">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6B766E]">
                Effects
              </h3>

              <div className="flex items-center justify-between">
                <span className="text-[12px] font-medium text-[#343E36]">Invert Colors</span>
                <button
                  type="button"
                  aria-label="Invert Colors"
                  aria-pressed={config.invert}
                  onClick={() => onChange({ invert: !config.invert })}
                  className={`px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
                    config.invert
                      ? 'border-[#2E5D36] bg-[#E5EFE7] text-[#1F4225]'
                      : 'border-[#DCE2D9] bg-white text-[#5A645D]'
                  }`}
                >
                  {config.invert ? 'On' : 'Off'}
                </button>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-medium text-[#343E36]">Reflection / Mirror</span>
                  <span className="text-[11px] font-mono text-[#5A645D] capitalize">
                    {config.mirrorSide}
                  </span>
                </div>
                <div
                  role="group"
                  aria-label="Reflection mirror side"
                  className="grid grid-cols-5 gap-1 p-1 rounded-lg bg-[#EFF2EC]"
                >
                  {(
                    [
                      { id: 'off', label: 'Off' },
                      { id: 'bottom', label: 'Bottom' },
                      { id: 'top', label: 'Top' },
                      { id: 'left', label: 'Left' },
                      { id: 'right', label: 'Right' },
                    ] as Array<{ id: MirrorSide; label: string }>
                  ).map((side) => {
                    const active = config.mirrorSide === side.id;
                    return (
                      <button
                        key={side.id}
                        type="button"
                        onClick={() => onChange({ mirrorSide: side.id })}
                        className={`py-1.5 text-[10px] font-medium rounded-md transition-colors cursor-pointer ${
                          active
                            ? 'bg-white text-[#1F4225] shadow-xs font-semibold'
                            : 'text-[#5A645D] hover:text-[#19201B]'
                        }`}
                      >
                        {side.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {config.mirrorSide !== 'off' && (
                <SliderRow
                  id="slider-mirror-opacity"
                  label="Reflection Strength"
                  value={config.mirrorOpacity}
                  min={0.2}
                  max={1}
                  step={0.05}
                  displayValue={`${Math.round(config.mirrorOpacity * 100)}%`}
                  onChange={(mirrorOpacity) => onChange({ mirrorOpacity })}
                />
              )}
            </div>
          </section>
        )}

        {railTab === 'touch' && (
          <section className="space-y-4">
            <div className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6B766E]">
                Click / Tap Reaction
              </h3>
              <div
                role="group"
                aria-label="Click and tap reaction style"
                className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#EFF2EC]"
              >
                {TOUCH_REACTION_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={config.touchReaction === opt.id}
                    onClick={() => onChange({ touchReaction: opt.id })}
                    className={`py-1.5 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                      config.touchReaction === opt.id
                        ? 'bg-white text-[#19201B] shadow-xs font-semibold'
                        : 'text-[#5A645D] hover:text-[#19201B]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] leading-snug text-[#6B766E]">
                {TOUCH_REACTION_OPTIONS.find((o) => o.id === config.touchReaction)?.hint}
              </p>
            </div>

            <div className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6B766E]">
                Hover / Touch Mode
              </h3>
              <div
                role="group"
                aria-label="Hover and touch mode"
                className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#EFF2EC]"
              >
                {TOUCH_MODE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={config.touchMode === opt.id}
                    onClick={() => onChange({ touchMode: opt.id })}
                    className={`py-1.5 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                      config.touchMode === opt.id
                        ? 'bg-white text-[#19201B] shadow-xs font-semibold'
                        : 'text-[#5A645D] hover:text-[#19201B]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] leading-snug text-[#6B766E]">
                {TOUCH_MODE_OPTIONS.find((o) => o.id === config.touchMode)?.hint}
              </p>
            </div>

            <div className="space-y-2">
              <SliderRow
                id="slider-dispersal"
                label="Matrix to Cloud"
                value={config.dispersal}
                min={0}
                max={1}
                step={0.01}
                displayValue={`${Math.round(config.dispersal * 100)}%`}
                onChange={(dispersal) => onChange({ dispersal })}
              />
              <div className="flex items-center justify-between text-[11px]">
                <button
                  type="button"
                  onClick={() => onChange({ dispersal: 0 })}
                  className={`font-medium cursor-pointer transition-colors ${
                    config.dispersal < 0.08
                      ? 'text-[#2E5D36] font-semibold'
                      : 'text-[#6B766E] hover:text-[#19201B]'
                  }`}
                >
                  Matrix (0%)
                </button>
                <button
                  type="button"
                  onClick={() => onChange({ dispersal: 0.92 })}
                  className={`font-medium cursor-pointer transition-colors ${
                    config.dispersal > 0.78
                      ? 'text-[#2E5D36] font-semibold'
                      : 'text-[#6B766E] hover:text-[#19201B]'
                  }`}
                >
                  Dispersed (92%)
                </button>
              </div>
            </div>

            <hr className="border-[#EAEEE8]" />

            <div className="space-y-3.5">
              <SliderRow
                id="slider-touch-radius"
                label="Touch Radius"
                value={config.touchRadius}
                min={45}
                max={210}
                step={5}
                displayValue={`${config.touchRadius}px`}
                onChange={(touchRadius) => onChange({ touchRadius })}
              />
              <SliderRow
                id="slider-touch-strength"
                label="Touch Force"
                value={config.touchStrength}
                min={0.3}
                max={2.4}
                step={0.05}
                displayValue={config.touchStrength.toFixed(2)}
                onChange={(touchStrength) => onChange({ touchStrength })}
              />
            </div>

            <p className="text-[11px] leading-relaxed text-[#6B766E]">
              Idle motion is controlled by the <span className="font-medium text-[#343E36]">Animation</span> slider above the stage.
            </p>
          </section>
        )}

        {/* Collapsible Advanced Section (tucked away by default) */}
        <section className="pt-2 border-t border-[#EAEEE8]">
          <button
            type="button"
            onClick={() => setAdvancedOpen((o) => !o)}
            aria-expanded={advancedOpen}
            className="w-full flex items-center justify-between py-1 text-[12px] font-semibold text-[#465249] hover:text-[#19201B] transition-colors cursor-pointer"
          >
            <span>Advanced</span>
            {advancedOpen ? (
              <ChevronDown className="w-3.5 h-3.5 text-[#6B766E]" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-[#6B766E]" />
            )}
          </button>

          {advancedOpen && (
            <div className="pt-3 space-y-3.5">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-[#343E36]">Detail Cap</span>
                  <span className="text-[11px] font-mono text-[#5A645D] tabular-nums">
                    {(QUALITY_CAP_LIMITS[config.qualityCap] / 1000).toFixed(0)}k max
                  </span>
                </div>
                <div
                  role="group"
                  aria-label="Particle detail cap"
                  className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#EFF2EC]"
                >
                  {QUALITY_CAP_OPTIONS.map((opt) => {
                    const active = config.qualityCap === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChange({ qualityCap: opt.id })}
                        aria-pressed={active}
                        className={`py-1.5 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                          active
                            ? 'bg-white text-[#1F4225] shadow-xs font-semibold'
                            : 'text-[#5A645D] hover:text-[#19201B]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <SliderRow
                id="slider-spring"
                label="Spring Return"
                value={config.springStiffness}
                min={0.02}
                max={0.22}
                step={0.005}
                displayValue={config.springStiffness.toFixed(3)}
                onChange={(springStiffness) => onChange({ springStiffness })}
              />

              <div className="flex items-center justify-between pt-0.5">
                <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#343E36]">
                  <Layers className="w-3.5 h-3.5 text-[#6B766E]" />
                  Screen-Time Overlay
                </span>
                <button
                  type="button"
                  onClick={() => onChange({ showOverlayMockup: !config.showOverlayMockup })}
                  className={`px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
                    config.showOverlayMockup
                      ? 'border-[#2E5D36] bg-[#E5EFE7] text-[#1F4225]'
                      : 'border-[#DCE2D9] bg-white text-[#5A645D]'
                  }`}
                >
                  {config.showOverlayMockup ? 'On' : 'Off'}
                </button>
              </div>

              <div className="flex items-center justify-between pt-0.5">
                <span className="text-[12px] font-medium text-[#343E36]">
                  Seed <span className="font-mono text-[#5A645D] tabular-nums">{config.seed}</span>
                </span>
                <button
                  type="button"
                  onClick={() => onChange({ seed: Math.floor(1000 + Math.random() * 8999) })}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#DCE2D9] text-[11px] font-medium text-[#2A332C] hover:bg-[#F3F5F1] transition-colors cursor-pointer"
                >
                  <Dices className="w-3.5 h-3.5" />
                  Shuffle
                </button>
              </div>
              {config.seed !== DEFAULT_CONFIG.seed && (
                <button
                  type="button"
                  onClick={() => onChange({ seed: DEFAULT_CONFIG.seed })}
                  className="w-full text-[11px] text-[#5A645D] hover:text-[#19201B] underline underline-offset-2 cursor-pointer text-left"
                >
                  Restore default seed ({DEFAULT_CONFIG.seed})
                </button>
              )}
            </div>
          )}
        </section>
      </div>
    </aside>
  );
}
