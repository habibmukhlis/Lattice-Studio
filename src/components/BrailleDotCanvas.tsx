import React, { useEffect, useRef } from 'react';
import {
  BRAILLE_CANVAS_H,
  BRAILLE_CANVAS_W,
  BRAILLE_MAX_WAVES,
  BrailleDotState,
  BraillePointer,
  BrailleSceneId,
  createBrailleDotState,
  getBrailleEffectiveDotCount,
  getBrailleViewportTransform,
  renderBrailleDots,
  stepBrailleDots,
  triggerBrailleIntro,
} from '../engine/brailleDotEngine';
import { resolveEffectiveColors } from '../engine/particles';
import { ArtConfig, DEFAULT_CONFIG } from '../engine/types';
import { ScreenTimeOverlay } from './ScreenTimeOverlay';

interface BrailleDotCanvasProps {
  art: string;
  sceneId: BrailleSceneId;
  config: Pick<
    ArtConfig,
    'background' | 'dotPrimary' | 'dotSecondary' | 'dotShape' | 'dotScale' | 'depth3d' | 'waveSpeed' | 'playing' | 'touchRadius' | 'touchStrength'
  > &
    Partial<
      Pick<
        ArtConfig,
        | 'contrast'
        | 'invert'
        | 'mirrorSide'
        | 'mirrorOpacity'
        | 'touchMode'
        | 'touchReaction'
        | 'density'
        | 'tilt3d'
        | 'dispersal'
        | 'springStiffness'
        | 'seed'
        | 'palette'
        | 'showOverlayMockup'
      >
    >;
  interactive?: boolean;
  maxDots?: number;
  showOverlay?: boolean;
  replayKey?: number;
  waveKey?: number;
  onDotCountChange?: (count: number) => void;
  className?: string;
  testId?: string;
}

/**
 * Interactive 60fps Canvas running the Kotlin-faithful DotArtView / DotStageView
 * Braille dot simulation with Square dots as the crisp default, heat-based color shift,
 * expanding ring waves on tap, and authentic per-design scene animations.
 */
export function BrailleDotCanvas({
  art,
  sceneId,
  config,
  interactive = true,
  maxDots = 16384,
  showOverlay = false,
  replayKey = 0,
  waveKey = 0,
  onDotCountChange,
  className = '',
  testId,
}: BrailleDotCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const configRef = useRef(config);
  const countCbRef = useRef(onDotCountChange);
  const stateRef = useRef<BrailleDotState | null>(null);
  const dimsRef = useRef({ width: 0, height: 0 });
  const dirtyRef = useRef(true);
  const wakeRef = useRef<() => void>(() => {});
  const prevDispersalRef = useRef(config.dispersal ?? 0);
  const pointerRef = useRef<BraillePointer>({
    touching: false,
    x: 0,
    y: 0,
    waves: [],
    tiltX: 0,
    tiltY: 0,
  });
  const lastReplayRef = useRef(replayKey);
  const lastWaveRef = useRef(waveKey);
  const seed = config.seed ?? 7;

  useEffect(() => {
    configRef.current = config;
    const dispersal = Math.max(0, Math.min(1, config.dispersal ?? 0));
    const state = stateRef.current;
    if (state && !config.playing && Math.abs(prevDispersalRef.current - dispersal) > 1e-4) {
      for (let i = 0; i < state.count; i++) {
        state.offX[i] = state.scatterX[i] * dispersal;
        state.offY[i] = state.scatterY[i] * dispersal;
        state.speedX[i] = 0;
        state.speedY[i] = 0;
      }
      state.lastDispersal = dispersal;
    }
    prevDispersalRef.current = dispersal;
    dirtyRef.current = true;
    wakeRef.current();
  }, [config]);

  useEffect(() => {
    countCbRef.current = onDotCountChange;
  }, [onDotCountChange]);

  // Decode Braille shape whenever text, scene, dot budget, or seed changes
  useEffect(() => {
    const state = createBrailleDotState(art, sceneId, maxDots, seed);
    const dispersal = Math.max(0, Math.min(1, configRef.current.dispersal ?? 0));
    if (dispersal > 0) {
      for (let i = 0; i < state.count; i++) {
        state.offX[i] = state.scatterX[i] * dispersal;
        state.offY[i] = state.scatterY[i] * dispersal;
      }
      state.lastDispersal = dispersal;
    }
    stateRef.current = state;
    pointerRef.current.waves.length = 0;
    pointerRef.current.touching = false;
    dirtyRef.current = true;
    countCbRef.current?.(getBrailleEffectiveDotCount(state.count, configRef.current.density));
    wakeRef.current();
  }, [art, sceneId, maxDots, seed]);

  // Keep reported effective dot count synced when density changes
  useEffect(() => {
    const state = stateRef.current;
    if (!state) return;
    countCbRef.current?.(getBrailleEffectiveDotCount(state.count, config.density));
  }, [art, sceneId, maxDots, seed, config.density]);

  // Replay authentic Kotlin entrance transition when requested
  useEffect(() => {
    if (replayKey === lastReplayRef.current) return;
    lastReplayRef.current = replayKey;
    const state = stateRef.current;
    if (!state) return;
    triggerBrailleIntro(state);
    dirtyRef.current = true;
    wakeRef.current();
  }, [replayKey]);

  // Send expanding ring wave from center when requested
  useEffect(() => {
    if (waveKey === lastWaveRef.current) return;
    lastWaveRef.current = waveKey;
    const state = stateRef.current;
    if (!state) return;
    const p = pointerRef.current;
    if (p.waves.length >= BRAILLE_MAX_WAVES) p.waves.shift();
    p.waves.push({
      x: BRAILLE_CANVAS_W * 0.5,
      y: BRAILLE_CANVAS_H * 0.48,
      power: 0.9,
      radius: 0,
    });
    state.disturbed = true;
    dirtyRef.current = true;
    wakeRef.current();
  }, [waveKey]);

  // Mount ResizeObserver & on-demand animation loop
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTime = performance.now();
    let disposed = false;

    const loop = (now: number) => {
      rafId = 0;
      if (disposed) return;

      const dt = Math.min(0.04, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const state = stateRef.current;
      const cfg = configRef.current;
      const p = pointerRef.current;
      const animAmp = cfg.playing ? Math.min(1, Math.max(0, cfg.waveSpeed * 0.5)) : 0;
      const touchR = Math.max(36, Math.min(120, cfg.touchRadius * 0.58));
      const touchForce = 6500 * Math.max(0.35, Math.min(2.2, cfg.touchStrength * 0.78));
      const dispersal = Math.max(0, Math.min(1, cfg.dispersal ?? 0));
      const tiltSettle = Math.abs(p.tiltX ?? 0) > 0.002 || Math.abs(p.tiltY ?? 0) > 0.002;
      const dispersalChanged = state ? Math.abs(dispersal - state.lastDispersal) > 1e-4 : false;

      let keepRunning = false;
      if (state) {
        if (
          animAmp > 0 ||
          state.disturbed ||
          p.touching ||
          p.waves.length > 0 ||
          tiltSettle ||
          dispersalChanged ||
          dirtyRef.current
        ) {
          keepRunning = stepBrailleDots(
            state,
            p,
            dt,
            animAmp,
            touchR,
            touchForce,
            cfg.touchMode ?? 'repel',
            cfg.touchReaction ?? 'wave',
            {
              dispersal,
              springStiffness: cfg.springStiffness ?? 0.08,
              tilt3d: cfg.tilt3d ?? false,
              depth3d: cfg.depth3d ?? 0,
            }
          );
          const { width, height } = dimsRef.current;
          if (width > 0 && height > 0) {
            renderBrailleDots(ctx, state, cfg, width, height, p.tiltX ?? 0, p.tiltY ?? 0);
          }
          dirtyRef.current = false;
        }
      }

      if (keepRunning) {
        rafId = requestAnimationFrame(loop);
      }
    };

    const wake = () => {
      if (disposed || rafId !== 0) return;
      lastTime = performance.now();
      rafId = requestAnimationFrame(loop);
    };
    wakeRef.current = wake;

    let resizeRafId = 0;
    const resize = () => {
      if (disposed) return;
      const rect = container.getBoundingClientRect();
      const width = Math.max(120, Math.round(rect.width));
      const height = Math.max(120, Math.round(rect.height));
      if (width === dimsRef.current.width && height === dimsRef.current.height) {
        return;
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      dimsRef.current = { width, height };
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      dirtyRef.current = true;
      wake();
    };

    const scheduleResize = () => {
      if (resizeRafId !== 0) cancelAnimationFrame(resizeRafId);
      resizeRafId = requestAnimationFrame(() => {
        resizeRafId = 0;
        resize();
      });
    };

    const ro = new ResizeObserver(scheduleResize);
    ro.observe(container);
    resize();

    return () => {
      disposed = true;
      if (rafId !== 0) cancelAnimationFrame(rafId);
      if (resizeRafId !== 0) cancelAnimationFrame(resizeRafId);
      ro.disconnect();
      wakeRef.current = () => {};
    };
  }, []);

  const toLogical = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const { scale, originX, originY } = getBrailleViewportTransform(
      rect.width,
      rect.height,
      configRef.current.mirrorSide ?? 'off'
    );
    return {
      x: (e.clientX - rect.left - originX) / Math.max(0.01, scale),
      y: (e.clientY - rect.top - originY) / Math.max(0.01, scale),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!interactive || !stateRef.current) return;
    const pt = toLogical(e);
    const p = pointerRef.current;
    const reaction = configRef.current.touchReaction ?? 'wave';
    p.touching = true;
    p.x = pt.x;
    p.y = pt.y;
    if (reaction === 'ripple') {
      while (p.waves.length > BRAILLE_MAX_WAVES - 2) p.waves.shift();
      p.waves.push({ x: pt.x, y: pt.y, power: 0.92, radius: 0 });
      p.waves.push({ x: pt.x, y: pt.y, power: 0.62, radius: -110 });
    } else {
      if (p.waves.length >= BRAILLE_MAX_WAVES) p.waves.shift();
      p.waves.push({ x: pt.x, y: pt.y, power: reaction === 'pulse' ? 0.78 : 0.9, radius: 0 });
    }
    stateRef.current.disturbed = true;
    dirtyRef.current = true;
    wakeRef.current();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!interactive || !stateRef.current) return;
    const pt = toLogical(e);
    const p = pointerRef.current;
    p.touching = true;
    p.x = pt.x;
    p.y = pt.y;
    stateRef.current.disturbed = true;
    wakeRef.current();
  };

  const handlePointerUpOrLeave = () => {
    pointerRef.current.touching = false;
    dirtyRef.current = true;
    wakeRef.current();
  };

  const effectiveColors = resolveEffectiveColors(config);

  return (
    <div
      ref={containerRef}
      data-testid={testId}
      data-braille-scene={sceneId}
      data-dot-shape={config.dotShape}
      data-contrast={(config.contrast ?? DEFAULT_CONFIG.contrast).toFixed(2)}
      data-density={(config.density ?? DEFAULT_CONFIG.density).toFixed(2)}
      data-dispersal={(config.dispersal ?? 0).toFixed(2)}
      data-invert={config.invert ? 'true' : 'false'}
      data-mirror={config.mirrorSide ?? 'off'}
      data-touch-mode={config.touchMode ?? 'repel'}
      data-touch-reaction={config.touchReaction ?? 'wave'}
      className={`relative overflow-hidden select-none ${className}`}
      style={{ backgroundColor: effectiveColors.background }}
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrLeave}
        onPointerLeave={handlePointerUpOrLeave}
        onPointerCancel={handlePointerUpOrLeave}
        className={`block w-full h-full ${interactive ? 'cursor-crosshair touch-none' : 'pointer-events-none'}`}
        aria-label={`${sceneId} interactive Braille dot canvas`}
      />
      {showOverlay && (
        <ScreenTimeOverlay
          config={{
            palette: config.palette ?? DEFAULT_CONFIG.palette,
            background: config.background,
            dotPrimary: config.dotPrimary,
            dotSecondary: config.dotSecondary,
            invert: Boolean(config.invert),
            contrast: config.contrast ?? DEFAULT_CONFIG.contrast,
          }}
        />
      )}
    </div>
  );
}
