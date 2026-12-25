import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Circle,
  Download,
  Eraser,
  FlipHorizontal2,
  Grid,
  Minus,
  Paintbrush,
  Redo2,
  RotateCcw,
  Save,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import { fieldToBrailleTxt } from '../engine/brailleLibrary';
import {
  canvasToCustomField,
  DESIGN_IMPORT_ACCEPT,
  importFileToCustomDesign,
  paintStarterStencil,
  STARTER_STENCILS,
  StarterStencilId,
} from '../engine/customDesigns';
import { ArtConfig, CustomDesign, CustomFieldData } from '../engine/types';
import { ProceduralCanvas } from './ProceduralCanvas';

type DrawTool = 'brush' | 'eraser' | 'line' | 'circle';
type SymmetryMode = 'off' | 'mirror-x' | 'quad';

interface DrawViewProps {
  config: ArtConfig;
  customDesigns: CustomDesign[];
  editingDesign: CustomDesign | null;
  onSaveDesign: (design: CustomDesign) => void;
  onDeleteDesign: (id: string) => void;
  onOpenDesignInStudio: (design: CustomDesign) => void;
  onStartEditDesign: (design: CustomDesign | null) => void;
}

const CANVAS_SIZE = 512;
const MAX_HISTORY = 25;

export function DrawView({
  config,
  customDesigns,
  editingDesign,
  onSaveDesign,
  onDeleteDesign,
  onOpenDesignInStudio,
  onStartEditDesign,
}: DrawViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const snapshotRef = useRef<ImageData | null>(null);
  const historyRef = useRef<ImageData[]>([]);
  const redoRef = useRef<ImageData[]>([]);
  const drawingRef = useRef(false);
  const startPtRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lastPtRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const [tool, setTool] = useState<DrawTool>('brush');
  const [symmetry, setSymmetry] = useState<SymmetryMode>('off');
  const [brushSize, setBrushSize] = useState(20);
  const [inkOpacity, setInkOpacity] = useState(0.92);
  const [softness, setSoftness] = useState(0.28);
  const [showGrid, setShowGrid] = useState(true);
  const [designName, setDesignName] = useState('');
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [hasInk, setHasInk] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(
    null
  );
  const [previewField, setPreviewField] = useState<CustomFieldData | null>(null);
  const [replayKey, setReplayKey] = useState(0);
  const [previewAnim, setPreviewAnim] = useState(0);
  const drawFileInputRef = useRef<HTMLInputElement>(null);

  const syncPreview = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setPreviewField(canvasToCustomField(canvas, designName.trim() || 'Custom Sketch', 192));
  }, [designName]);

  const updateHistoryFlags = useCallback(() => {
    setCanUndo(historyRef.current.length > 1);
    setCanRedo(redoRef.current.length > 0);
  }, []);

  const pushHistory = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
    if (!canvas || !ctx) return;
    const snap = ctx.getImageData(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    historyRef.current.push(snap);
    if (historyRef.current.length > MAX_HISTORY) {
      historyRef.current.shift();
    }
    redoRef.current = [];
    updateHistoryFlags();
  }, [updateHistoryFlags]);

  const clearToWhite = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
    if (!canvas || !ctx) return;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    setHasInk(false);
    pushHistory();
    syncPreview();
  }, [pushHistory, syncPreview]);

  const applyStarterStencil = useCallback(
    (stencil: StarterStencilId, label: string) => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d', { willReadFrequently: true });
      if (!canvas || !ctx) return;
      paintStarterStencil(ctx, CANVAS_SIZE, stencil);
      setHasInk(true);
      if (!designName.trim()) setDesignName(label);
      pushHistory();
      syncPreview();
      setReplayKey((k) => k + 1);
    },
    [designName, pushHistory, syncPreview]
  );

  const handleImportToCanvas = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d', { willReadFrequently: true });
      if (!canvas || !ctx) return;

      try {
        const asset = await importFileToCustomDesign(file);
        ctx.save();
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

        if (asset.kind === 'image') {
          const natW = Math.max(1, asset.image.naturalWidth || asset.image.width || CANVAS_SIZE);
          const natH = Math.max(1, asset.image.naturalHeight || asset.image.height || CANVAS_SIZE);
          const pad = CANVAS_SIZE * 0.06;
          const inner = CANVAS_SIZE - pad * 2;
          const scale = Math.min(inner / natW, inner / natH);
          const dw = natW * scale;
          const dh = natH * scale;
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(asset.image, (CANVAS_SIZE - dw) * 0.5, (CANVAS_SIZE - dh) * 0.5, dw, dh);
        } else {
          // Draw imported Braille preview PNG cleanly centered onto canvas
          const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = () => reject(new Error('Could not draw Braille pattern onto canvas.'));
            el.src = asset.design.dataUrl;
          });
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, CANVAS_SIZE, CANVAS_SIZE);
        }
        ctx.restore();

        setHasInk(true);
        setDesignName((prev) => (prev.trim() ? prev : asset.design.name));
        pushHistory();
        syncPreview();
        setReplayKey((k) => k + 1);
        setImportNotice({ tone: 'ok', text: `Loaded "${asset.design.name}" onto canvas` });
        window.setTimeout(() => setImportNotice(null), 2800);
      } catch (err) {
        setImportNotice({
          tone: 'error',
          text:
            err instanceof Error
              ? err.message
              : 'Could not import that file. Try PNG, JPG, SVG, or Braille .txt.',
        });
        window.setTimeout(() => setImportNotice(null), 3500);
      }
    },
    [pushHistory, syncPreview]
  );

  const downloadPreviewTxt = () => {
    if (!previewField) return;
    const slug =
      (designName.trim() || 'custom-design')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'custom-design';
    const blob = new Blob([fieldToBrailleTxt(previewField, 64)], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Initialize blank paper canvas on mount
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
    if (!canvas || !ctx) return;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    historyRef.current = [ctx.getImageData(0, 0, CANVAS_SIZE, CANVAS_SIZE)];
    redoRef.current = [];
    updateHistoryFlags();
    syncPreview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load selected design when editing
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
    if (!canvas || !ctx) return;

    if (!editingDesign) return;
    setDesignName(editingDesign.name);
    const img = new Image();
    img.onload = () => {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
      ctx.drawImage(img, 0, 0, CANVAS_SIZE, CANVAS_SIZE);
      setHasInk(true);
      historyRef.current = [ctx.getImageData(0, 0, CANVAS_SIZE, CANVAS_SIZE)];
      redoRef.current = [];
      updateHistoryFlags();
      syncPreview();
    };
    img.src = editingDesign.dataUrl;
  }, [editingDesign, syncPreview, updateHistoryFlags]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * CANVAS_SIZE,
      y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * CANVAS_SIZE,
    };
  };

  const getSymmetricPoints = (x: number, y: number): Array<[number, number]> => {
    if (symmetry === 'mirror-x') {
      return [
        [x, y],
        [CANVAS_SIZE - x, y],
      ];
    }
    if (symmetry === 'quad') {
      return [
        [x, y],
        [CANVAS_SIZE - x, y],
        [x, CANVAS_SIZE - y],
        [CANVAS_SIZE - x, CANVAS_SIZE - y],
      ];
    }
    return [[x, y]];
  };

  const stampDot = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    isEraser: boolean
  ) => {
    const r = brushSize * 0.5;
    const pts = getSymmetricPoints(x, y);
    for (const [px, py] of pts) {
      if (isEraser) {
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      } else if (softness > 0.05) {
        const innerR = r * Math.max(0.05, 1 - softness);
        const grad = ctx.createRadialGradient(px, py, innerR, px, py, r);
        grad.addColorStop(0, `rgba(18, 24, 19, ${inkOpacity.toFixed(3)})`);
        grad.addColorStop(1, 'rgba(18, 24, 19, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = `rgba(18, 24, 19, ${inkOpacity.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };

  const strokeSegment = (
    ctx: CanvasRenderingContext2D,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    isEraser: boolean
  ) => {
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const step = Math.max(1.5, brushSize * 0.16);
    const steps = Math.max(1, Math.ceil(dist / step));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      stampDot(ctx, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, isEraser);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
    if (!canvas || !ctx) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getCanvasPoint(e);
    drawingRef.current = true;
    startPtRef.current = pt;
    lastPtRef.current = pt;

    if (tool === 'line' || tool === 'circle') {
      snapshotRef.current = ctx.getImageData(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    } else {
      stampDot(ctx, pt.x, pt.y, tool === 'eraser');
      if (tool === 'brush') setHasInk(true);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
    if (!canvas || !ctx) return;

    const pt = getCanvasPoint(e);
    if (tool === 'line' && snapshotRef.current) {
      ctx.putImageData(snapshotRef.current, 0, 0);
      strokeSegment(ctx, startPtRef.current.x, startPtRef.current.y, pt.x, pt.y, false);
    } else if (tool === 'circle' && snapshotRef.current) {
      ctx.putImageData(snapshotRef.current, 0, 0);
      const r = Math.hypot(pt.x - startPtRef.current.x, pt.y - startPtRef.current.y);
      ctx.strokeStyle = `rgba(18, 24, 19, ${inkOpacity.toFixed(3)})`;
      ctx.lineWidth = Math.max(2, brushSize * 0.45);
      ctx.lineCap = 'round';
      const centers = getSymmetricPoints(startPtRef.current.x, startPtRef.current.y);
      for (const [cx, cy] of centers) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else {
      strokeSegment(ctx, lastPtRef.current.x, lastPtRef.current.y, pt.x, pt.y, tool === 'eraser');
      lastPtRef.current = pt;
    }
  };

  const handlePointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    snapshotRef.current = null;
    if (tool !== 'eraser') setHasInk(true);
    pushHistory();
    syncPreview();
  };

  const handleUndo = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
    if (!canvas || !ctx || historyRef.current.length <= 1) return;
    const popped = historyRef.current.pop();
    if (popped) redoRef.current.push(popped);
    const prev = historyRef.current[historyRef.current.length - 1];
    if (prev) ctx.putImageData(prev, 0, 0);
    updateHistoryFlags();
    syncPreview();
  };

  const handleRedo = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
    if (!canvas || !ctx || redoRef.current.length === 0) return;
    const next = redoRef.current.pop();
    if (!next) return;
    historyRef.current.push(next);
    ctx.putImageData(next, 0, 0);
    updateHistoryFlags();
    syncPreview();
  };

  const buildDataUrl = (): string => {
    const canvas = canvasRef.current;
    if (!canvas) return '';
    // Compact 224x224 PNG keeps localStorage fast & lightweight while preserving crisp detail
    const out = document.createElement('canvas');
    out.width = 224;
    out.height = 224;
    const octx = out.getContext('2d');
    if (octx) {
      octx.imageSmoothingEnabled = true;
      octx.imageSmoothingQuality = 'high';
      octx.fillStyle = '#FFFFFF';
      octx.fillRect(0, 0, 224, 224);
      octx.drawImage(canvas, 0, 0, 224, 224);
    }
    return out.toDataURL('image/png');
  };

  const handleSave = (saveAsNew = false) => {
    const trimmed = designName.trim() || `Custom Design ${customDesigns.length + 1}`;
    const dataUrl = buildDataUrl();
    if (!dataUrl) return;
    const design: CustomDesign =
      editingDesign && !saveAsNew
        ? {
            ...editingDesign,
            name: trimmed,
            dataUrl,
          }
        : {
            id: `custom-${Date.now().toString(36)}`,
            name: trimmed,
            createdAt: Date.now(),
            dataUrl,
            width: 224,
            height: 224,
          };
    onSaveDesign(design);
    onStartEditDesign(design);
    setDesignName(trimmed);
    setSavedNotice(`Saved "${trimmed}" to Custom Designs`);
    window.setTimeout(() => setSavedNotice(null), 2200);
  };

  return (
    <main className="flex-1 min-h-0 overflow-y-auto studio-scroll bg-[#F4F6F1]">
      <div className="max-w-[1260px] mx-auto px-3.5 py-4 sm:px-5 lg:px-6 sm:py-6 lg:py-8 space-y-5 sm:space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3 sm:gap-4">
          <div className="space-y-1">
            <h1 className="text-[21px] sm:text-[24px] font-semibold tracking-[-0.02em] text-[#19201B]">
              Custom Drawing Studio
            </h1>
            <p className="text-[13px] text-[#5A645D]">
              Sketch freehand strokes, lines, or symmetrical forms below. Save to add your design
              straight into Custom Designs across the Studio, Gallery, and all export formats.
            </p>
          </div>
          {editingDesign && (
            <button
              type="button"
              onClick={() => {
                onStartEditDesign(null);
                setDesignName('');
                clearToWhite();
              }}
              className="px-3 py-1.5 rounded-lg border border-[#D4DCD1] bg-white text-[12px] font-medium text-[#343E36] hover:bg-[#F3F5F1] transition-colors cursor-pointer"
            >
              Start New Drawing
            </button>
          )}
        </div>

        {/* Main 2-column Workspace: Drawing Canvas + Live Particle Preview */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Interactive Drawing Surface & Toolbar */}
          <section className="lg:col-span-7 bg-white rounded-2xl border border-[#DFE4DC] p-4 sm:p-5 space-y-4">
            {/* Tool & History Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex flex-wrap items-center p-1 rounded-lg bg-[#EFF2EC] gap-0.5">
                {(
                  [
                    { id: 'brush', label: 'Brush', icon: Paintbrush },
                    { id: 'eraser', label: 'Eraser', icon: Eraser },
                    { id: 'line', label: 'Line', icon: Minus },
                    { id: 'circle', label: 'Circle', icon: Circle },
                  ] as const
                ).map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTool(id)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                      tool === id
                        ? 'bg-white text-[#1F4225] shadow-xs'
                        : 'text-[#5A645D] hover:text-[#19201B]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {label}
                  </button>
                ))}
              </div>

              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setShowGrid((g) => !g)}
                  className={`p-1.5 rounded-lg border text-[11px] transition-colors cursor-pointer ${
                    showGrid
                      ? 'border-[#2E5D36] bg-[#E5EFE7] text-[#1F4225]'
                      : 'border-[#DCE2D9] text-[#5A645D] hover:bg-[#F3F5F1]'
                  }`}
                  title="Toggle guide grid"
                  aria-label="Toggle guide grid"
                >
                  <Grid className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={!canUndo}
                  className="p-1.5 rounded-lg border border-[#DCE2D9] text-[#343E36] hover:bg-[#F3F5F1] disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-not-allowed"
                  title="Undo"
                  aria-label="Undo"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleRedo}
                  disabled={!canRedo}
                  className="p-1.5 rounded-lg border border-[#DCE2D9] text-[#343E36] hover:bg-[#F3F5F1] disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-not-allowed"
                  title="Redo"
                  aria-label="Redo"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={clearToWhite}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DCE2D9] text-[11px] font-medium text-[#5A645D] hover:text-[#19201B] hover:bg-[#F3F5F1] transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear
                </button>
                <input
                  ref={drawFileInputRef}
                  type="file"
                  accept={DESIGN_IMPORT_ACCEPT}
                  onChange={(e) => {
                    void handleImportToCanvas(e);
                  }}
                  className="hidden"
                  aria-label="Upload image, SVG, or Braille .txt onto drawing canvas"
                />
                <button
                  type="button"
                  onClick={() => drawFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#2E5D36] bg-[#EBF2EA] text-[11px] font-semibold text-[#1F4225] hover:bg-[#DFEBE0] transition-colors cursor-pointer"
                  aria-label="Upload image, SVG, or Braille .txt onto drawing canvas"
                  title="Upload image, SVG, or Braille .txt onto canvas"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload
                </button>
              </div>
            </div>

            {importNotice && (
              <p
                role="status"
                className={`text-[11px] font-medium ${
                  importNotice.tone === 'error' ? 'text-[#9A342B]' : 'text-[#2E5D36]'
                }`}
              >
                {importNotice.text}
              </p>
            )}

            {/* Canvas Frame */}
            <div className="relative aspect-square max-w-[500px] mx-auto w-full rounded-xl border border-[#CBD3C8] overflow-hidden bg-white shadow-inner">
              <canvas
                ref={canvasRef}
                width={CANVAS_SIZE}
                height={CANVAS_SIZE}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onPointerLeave={handlePointerUp}
                data-testid="draw-canvas"
                className="w-full h-full block cursor-crosshair touch-none"
                aria-label="Custom artwork drawing canvas"
              />
              {showGrid && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 opacity-30"
                  style={{
                    backgroundImage:
                      'linear-gradient(to right, #C8D1C4 1px, transparent 1px), linear-gradient(to bottom, #C8D1C4 1px, transparent 1px)',
                    backgroundSize: '12.5% 12.5%',
                  }}
                />
              )}
              {showGrid && symmetry !== 'off' && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-[#2E5D36]/35"
                />
              )}
              {showGrid && symmetry === 'quad' && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-[#2E5D36]/35"
                />
              )}
            </div>

            {/* Brush Sliders & Symmetry */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[12px]">
                  <label htmlFor="draw-size" className="font-medium text-[#343E36]">
                    Brush Size
                  </label>
                  <span className="font-mono text-[11px] text-[#5A645D] tabular-nums">
                    {brushSize}px
                  </span>
                </div>
                <input
                  id="draw-size"
                  type="range"
                  min={4}
                  max={68}
                  step={1}
                  value={brushSize}
                  onChange={(e) => setBrushSize(parseInt(e.target.value, 10))}
                  className="studio-slider"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[12px]">
                  <label htmlFor="draw-opacity" className="font-medium text-[#343E36]">
                    Ink Density
                  </label>
                  <span className="font-mono text-[11px] text-[#5A645D] tabular-nums">
                    {Math.round(inkOpacity * 100)}%
                  </span>
                </div>
                <input
                  id="draw-opacity"
                  type="range"
                  min={0.15}
                  max={1}
                  step={0.05}
                  value={inkOpacity}
                  onChange={(e) => setInkOpacity(parseFloat(e.target.value))}
                  className="studio-slider"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[12px]">
                  <label htmlFor="draw-softness" className="font-medium text-[#343E36]">
                    Softness
                  </label>
                  <span className="font-mono text-[11px] text-[#5A645D] tabular-nums">
                    {Math.round(softness * 100)}%
                  </span>
                </div>
                <input
                  id="draw-softness"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={softness}
                  onChange={(e) => setSoftness(parseFloat(e.target.value))}
                  className="studio-slider"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EAEEE8]">
              <div className="flex items-center gap-2">
                <FlipHorizontal2 className="w-3.5 h-3.5 text-[#5A645D]" />
                <span className="text-[12px] font-medium text-[#343E36]">Symmetry</span>
              </div>
              <div className="inline-flex items-center p-0.5 rounded-lg bg-[#EFF2EC] gap-0.5">
                {(
                  [
                    { id: 'off', label: 'Off' },
                    { id: 'mirror-x', label: 'Mirror X' },
                    { id: 'quad', label: 'Quad 4×' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSymmetry(m.id)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                      symmetry === m.id
                        ? 'bg-white text-[#1F4225] shadow-xs'
                        : 'text-[#5A645D] hover:text-[#19201B]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Deterministic starter stencils (zero AI) */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EAEEE8]">
              <span className="text-[12px] font-medium text-[#343E36]">Starter Stencils</span>
              <div className="flex flex-wrap items-center gap-1.5">
                {STARTER_STENCILS.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => applyStarterStencil(st.id, st.label)}
                    className="px-2.5 py-1 rounded-md border border-[#D4DCD1] bg-[#F8FAF6] text-[11px] font-medium text-[#2E5D36] hover:bg-[#EBF2EA] transition-colors cursor-pointer"
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Right: Live Particle Preview & Save Form */}
          <section className="lg:col-span-5 space-y-5">
            <div className="bg-white rounded-2xl border border-[#DFE4DC] p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[13px] font-semibold text-[#19201B]">Live Dot Preview</h2>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setReplayKey((k) => k + 1)}
                    disabled={!hasInk && !editingDesign}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2E5D36] hover:text-[#1F4225] disabled:opacity-40 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Replay
                  </button>
                  <button
                    type="button"
                    onClick={downloadPreviewTxt}
                    disabled={!hasInk && !editingDesign}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#465249] hover:text-[#19201B] disabled:opacity-40 cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    .txt
                  </button>
                </div>
              </div>

              <div className="relative aspect-square w-full rounded-xl border border-[#DFE4DC] overflow-hidden">
                <ProceduralCanvas
                  config={{
                    ...config,
                    dotShape: config.dotShape || 'square',
                    dispersal: 0,
                    waveSpeed: previewAnim / 50,
                    playing: true,
                  }}
                  customField={previewField}
                  interactive
                  replayKey={replayKey}
                  maxParticles={4800}
                  snapOnMount
                  testId="draw-preview-canvas"
                  className="w-full h-full"
                />
                {!hasInk && !editingDesign && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6 text-center">
                    <p className="text-[12px] text-[#7A847C]">
                      Sketch on the left or pick a Starter Stencil to see your live square-dot preview
                    </p>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 text-[11px] text-[#5A645D]">
                <label htmlFor="draw-preview-anim" className="font-medium whitespace-nowrap">
                  Preview Motion
                </label>
                <input
                  id="draw-preview-anim"
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={previewAnim}
                  onChange={(e) => setPreviewAnim(parseInt(e.target.value, 10))}
                  className="studio-slider flex-1"
                />
                <span className="font-mono w-7 text-right tabular-nums">{previewAnim}</span>
              </div>

              <div className="space-y-3 pt-1">
                <div className="space-y-1.5">
                  <label htmlFor="design-name" className="text-[12px] font-medium text-[#343E36]">
                    Design Name
                  </label>
                  <input
                    id="design-name"
                    type="text"
                    value={designName}
                    onChange={(e) => setDesignName(e.target.value)}
                    placeholder={`Custom Design ${customDesigns.length + 1}`}
                    className="w-full px-3 py-2 rounded-lg border border-[#D4DCD1] text-[13px] text-[#19201B] placeholder:text-[#8E9890] focus:outline-none focus:border-[#2E5D36]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSave(false)}
                    disabled={!hasInk && !editingDesign}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#2E5D36] text-white text-[12px] font-semibold hover:bg-[#244A2B] disabled:opacity-45 transition-colors cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {editingDesign ? 'Update Design' : 'Save to Custom Designs'}
                  </button>
                  {editingDesign && (
                    <button
                      type="button"
                      onClick={() => handleSave(true)}
                      className="px-3 py-2 rounded-lg border border-[#D4DCD1] text-[12px] font-medium text-[#343E36] hover:bg-[#F3F5F1] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Save Copy
                    </button>
                  )}
                </div>

                {savedNotice && (
                  <p className="text-[12px] font-medium text-[#2E5D36]">{savedNotice}</p>
                )}
              </div>
            </div>

            {/* Saved Custom Designs List */}
            <div className="bg-white rounded-2xl border border-[#DFE4DC] p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[13px] font-semibold text-[#19201B]">Custom Designs</h2>
                <span className="text-[11px] font-mono text-[#6B766E] tabular-nums">
                  {customDesigns.length}
                </span>
              </div>
              {customDesigns.length === 0 ? (
                <p className="text-[12px] text-[#6B766E] leading-relaxed">
                  No saved drawings yet. Draw on the left canvas and click Save to add it to your
                  Custom Designs library.
                </p>
              ) : (
                <ul className="space-y-2 max-h-[260px] overflow-y-auto studio-scroll pr-1">
                  {customDesigns.map((d) => (
                    <li
                      key={d.id}
                      className={`flex items-center gap-3 p-2 rounded-xl border transition-colors ${
                        editingDesign?.id === d.id
                          ? 'border-[#2E5D36] bg-[#F2F7F3]'
                          : 'border-[#E6EAE3] hover:border-[#C7D0C3]'
                      }`}
                    >
                      <img
                        src={d.dataUrl}
                        alt={d.name}
                        className="w-11 h-11 rounded-lg border border-[#DCE2D9] bg-white object-cover shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-[12px] font-semibold text-[#19201B] truncate">{d.name}</p>
                        <button
                          type="button"
                          onClick={() => onStartEditDesign(d)}
                          className="text-[11px] font-medium text-[#5A645D] hover:text-[#19201B] cursor-pointer"
                        >
                          Edit sketch
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenDesignInStudio(d)}
                        className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#2E5D36] hover:text-[#1F4225] cursor-pointer whitespace-nowrap"
                      >
                        Studio
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteDesign(d.id)}
                        className="p-1 text-[#7D867F] hover:text-[#9A342B] cursor-pointer"
                        aria-label={`Delete ${d.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
