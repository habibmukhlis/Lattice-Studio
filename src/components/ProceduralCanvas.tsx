import React, { useEffect, useRef } from 'react';
import { MoreVertical, Share2 } from 'lucide-react';
import {
  buildParticles,
  getMirrorLayout,
  renderParticlesToCanvas,
  resolveEffectiveColors,
  stepParticles,
  triggerParticleIntro,
} from '../engine/particles';
import {
  ArtConfig,
  CustomFieldData,
  PALETTES,
  Particle,
  PointerState,
  WEEKLY_BARS,
} from '../engine/types';

interface ProceduralCanvasProps {
  config: ArtConfig;
  customField?: CustomFieldData | null;
  interactive?: boolean;
  maxParticles?: number;
  showOverlay?: boolean;
  replayKey?: number;
  onParticleCountChange?: (count: number) => void;
  className?: string;
  testId?: string;
  snapOnMount?: boolean;
}

/**
 * Reusable interactive 60fps Canvas renderer with zero React setState inside rAF.
 * Smoothly handles matrix <-> dispersed morphing, pointer drag wake, and click bursts.
 */
export function ProceduralCanvas({
  config,
  customField = null,
  interactive = true,
  maxParticles = 12000,
  showOverlay = false,
  replayKey = 0,
  onParticleCountChange,
  className = '',
  testId,
  snapOnMount = false,
}: ProceduralCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const configRef = useRef<ArtConfig>(config);
  const customFieldRef = useRef<CustomFieldData | null>(customField);
  const countCbRef = useRef(onParticleCountChange);
  const maxParticlesRef = useRef(maxParticles);
  const snapOnMountRef = useRef(snapOnMount);
  const particlesRef = useRef<Particle[]>([]);
  const dimsRef = useRef({ width: 0, height: 0 });
  const dirtyRef = useRef(true);
  const wakeRef = useRef<() => void>(() => {});
  const prevDispersalRef = useRef(config.dispersal);
  const prevReplayRef = useRef(replayKey);
  const pointerRef = useRef<PointerState>({
    active: false,
    nx: 0,
    ny: 0,
    vx: 0,
    vy: 0,
    tiltX: 0,
    tiltY: 0,
    burst: 0,
    burstX: 0,
    burstY: 0,
    waves: [],
  });

  // Always keep latest physics/visual config accessible inside rAF without restarting loop
  useEffect(() => {
    configRef.current = config;
    if (!config.playing && prevDispersalRef.current !== config.dispersal) {
      const pts = particlesRef.current;
      const d = config.dispersal;
      for (let i = 0; i < pts.length; i++) {
        pts[i].offsetX = pts[i].scatterX * d;
        pts[i].offsetY = pts[i].scatterY * d;
        pts[i].vx = 0;
        pts[i].vy = 0;
      }
    }
    prevDispersalRef.current = config.dispersal;
    dirtyRef.current = true;
    wakeRef.current();
  }, [config]);

  useEffect(() => {
    customFieldRef.current = customField;
    maxParticlesRef.current = maxParticles;
    snapOnMountRef.current = snapOnMount;
  }, [customField, maxParticles, snapOnMount]);

  useEffect(() => {
    countCbRef.current = onParticleCountChange;
  }, [onParticleCountChange]);

  // Rebuild particle field strictly when structural parameters change (after first measure)
  useEffect(() => {
    customFieldRef.current = customField;
    maxParticlesRef.current = maxParticles;
    snapOnMountRef.current = snapOnMount;
    const { width, height } = dimsRef.current;
    if (width <= 0 || height <= 0) return;
    const pts = buildParticles(configRef.current, width, height, customField, maxParticles);
    if (snapOnMount || !configRef.current.playing) {
      const d = configRef.current.dispersal;
      for (let i = 0; i < pts.length; i++) {
        pts[i].offsetX = pts[i].scatterX * d;
        pts[i].offsetY = pts[i].scatterY * d;
      }
    }
    particlesRef.current = pts;
    dirtyRef.current = true;
    countCbRef.current?.(pts.length);
    wakeRef.current();
  }, [
    config.preset,
    config.spacing,
    config.density,
    config.contrast,
    config.seed,
    customField,
    maxParticles,
    snapOnMount,
  ]);

  // Trigger choreographed entrance transition when Replay Intro is clicked or an import requests it
  useEffect(() => {
    if (replayKey === prevReplayRef.current) return;
    prevReplayRef.current = replayKey;
    if (particlesRef.current.length > 0) {
      triggerParticleIntro(
        particlesRef.current,
        configRef.current.preset,
        Boolean(customFieldRef.current)
      );
      dirtyRef.current = true;
      wakeRef.current();
    }
  }, [replayKey]);

  // Mount canvas observer & on-demand animation loop once
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let disposed = false;

    const loop = (now: number) => {
      rafId = 0;
      if (disposed) return;

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const cfg = configRef.current;
      const p = pointerRef.current;
      const hasIdleAnim = cfg.playing && cfg.waveSpeed > 0;
      const hasWaves = Boolean(p.waves && p.waves.length > 0);
      const activeInteraction = p.active || p.burst > 0.005 || hasWaves;
      const needsTiltSettle =
        Math.abs(p.tiltX) > 0.002 || Math.abs(p.tiltY) > 0.002;

      if (hasIdleAnim) {
        elapsed += dt;
      }

      let stillMoving = false;
      if (hasIdleAnim || activeInteraction || needsTiltSettle || dirtyRef.current) {
        const { width, height } = dimsRef.current;
        if (width > 0 && height > 0) {
          stepParticles(
            particlesRef.current,
            p,
            cfg,
            width,
            height,
            dt,
            elapsed,
            Boolean(customFieldRef.current)
          );
          renderParticlesToCanvas(
            ctx,
            particlesRef.current,
            cfg,
            width,
            height,
            elapsed,
            p.tiltX,
            p.tiltY
          );
          if (!hasIdleAnim && !activeInteraction) {
            const pts = particlesRef.current;
            const d = cfg.dispersal;
            for (let i = 0; i < pts.length; i++) {
              const pt = pts[i];
              if (
                (pt.wait ?? 0) > 0 ||
                (pt.shown ?? 1) < 0.99 ||
                (pt.heat ?? 0) > 0.015 ||
                Math.abs(pt.vx) > 0.004 ||
                Math.abs(pt.vy) > 0.004 ||
                Math.abs(pt.vz) > 0.004 ||
                Math.abs(pt.offsetX - pt.scatterX * d) > 0.0015 ||
                Math.abs(pt.offsetY - pt.scatterY * d) > 0.0015
              ) {
                stillMoving = true;
                break;
              }
            }
          }
        }
        p.vx *= Math.exp(-10 * dt);
        p.vy *= Math.exp(-10 * dt);
        dirtyRef.current = stillMoving;
      }

      if (hasIdleAnim || activeInteraction || needsTiltSettle || stillMoving) {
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
      const pts = buildParticles(
        configRef.current,
        width,
        height,
        customFieldRef.current,
        maxParticlesRef.current
      );
      if (snapOnMountRef.current || !configRef.current.playing) {
        const d = configRef.current.dispersal;
        for (let i = 0; i < pts.length; i++) {
          pts[i].offsetX = pts[i].scatterX * d;
          pts[i].offsetY = pts[i].scatterY * d;
        }
      }
      particlesRef.current = pts;
      dirtyRef.current = true;
      countCbRef.current?.(pts.length);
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

  const toNorm = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const layout = getMirrorLayout(
      Math.max(1, rect.width),
      Math.max(1, rect.height),
      configRef.current.mirrorSide ?? 'off'
    );
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;
    return {
      nx: ((localX - layout.drawX) / Math.max(1, layout.drawW)) * 2 - 1,
      ny: ((localY - layout.drawY) / Math.max(1, layout.drawH)) * 2 - 1,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    const { nx, ny } = toNorm(e);
    const p = pointerRef.current;
    if (p.active) {
      p.vx = Math.max(-8, Math.min(8, (nx - p.nx) * 26));
      p.vy = Math.max(-8, Math.min(8, (ny - p.ny) * 26));
    }
    p.active = true;
    p.nx = nx;
    p.ny = ny;
    wakeRef.current();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    const { nx, ny } = toNorm(e);
    const p = pointerRef.current;
    const reaction = configRef.current.touchReaction ?? 'wave';
    p.active = true;
    p.nx = nx;
    p.ny = ny;
    if (!p.waves) p.waves = [];
    if (reaction === 'ripple') {
      while (p.waves.length > 2) p.waves.shift();
      p.burst = 0;
      p.waves.push({ x: nx, y: ny, power: 1.0, radius: 0 });
      p.waves.push({ x: nx, y: ny, power: 0.68, radius: -0.45 });
    } else if (reaction === 'pulse') {
      if (p.waves.length >= 4) p.waves.shift();
      p.burst = 0.72;
      p.burstX = nx;
      p.burstY = ny;
      p.waves.push({ x: nx, y: ny, power: 0.58, radius: 0 });
    } else if (reaction === 'scatter') {
      if (p.waves.length >= 4) p.waves.shift();
      p.burst = 0.9;
      p.burstX = nx;
      p.burstY = ny;
      p.waves.push({ x: nx, y: ny, power: 0.85, radius: 0 });
    } else {
      // Default 'wave' — crisp Braille-style expanding ring without scatter burst
      if (p.waves.length >= 4) p.waves.shift();
      p.burst = 0;
      p.waves.push({ x: nx, y: ny, power: 1.0, radius: 0 });
    }
    wakeRef.current();
  };

  const handlePointerLeave = () => {
    pointerRef.current.active = false;
    pointerRef.current.vx = 0;
    pointerRef.current.vy = 0;
    dirtyRef.current = true;
    wakeRef.current();
  };

  const activePalette = PALETTES.find((pal) => pal.id === config.palette) ?? PALETTES[0];
  const effectiveColors = resolveEffectiveColors(config);

  return (
    <div
      ref={containerRef}
      data-testid={testId}
      data-preset={config.preset}
      data-dispersal={config.dispersal.toFixed(2)}
      data-invert={config.invert ? 'true' : 'false'}
      data-mirror={config.mirrorSide}
      data-touch-mode={config.touchMode}
      data-touch-reaction={config.touchReaction}
      className={`relative overflow-hidden select-none ${className}`}
      style={{ backgroundColor: effectiveColors.background }}
    >
      <canvas
        ref={canvasRef}
        onPointerMove={handlePointerMove}
        onPointerDown={handlePointerDown}
        onPointerLeave={handlePointerLeave}
        className={`block w-full h-full ${interactive ? 'cursor-crosshair touch-none' : 'pointer-events-none'}`}
        aria-label={`${config.preset} interactive procedural canvas`}
      />

      {/* Optional screen-time mockup overlay recreating the reference Curbox layout */}
      {showOverlay && (
        <div
          className="pointer-events-none absolute inset-0 flex flex-col justify-between p-6 sm:p-7"
          style={{ color: config.invert ? effectiveColors.dotPrimary : activePalette.inkText }}
        >
          <div className="pt-[18%] flex items-start justify-between">
            <div
              className="rounded-xl px-2 py-1 -ml-2"
              style={{
                background: `radial-gradient(ellipse at 40% 50%, ${effectiveColors.background}E6 42%, transparent 82%)`,
              }}
            >
              <p className="text-[11px] tracking-[0.08em] uppercase font-semibold opacity-85">
                Total · Dec 23
              </p>
              <p className="mt-1 text-[44px] sm:text-[52px] leading-none font-medium tracking-[-0.03em] tabular-nums">
                5h 28m
              </p>
            </div>
            <div
              className="flex items-center gap-2.5 p-1.5 rounded-full"
              style={{
                color: config.invert ? effectiveColors.dotPrimary : activePalette.accentBarActive,
                backgroundColor: `${effectiveColors.background}CC`,
              }}
            >
              <Share2 className="w-4 h-4" strokeWidth={2.2} />
              <MoreVertical className="w-4 h-4" strokeWidth={2.2} />
            </div>
          </div>

          <div className="pb-[10%] px-2 grid grid-cols-7 gap-2 items-end h-[42%]">
            {WEEKLY_BARS.map((bar, idx) => (
              <div key={idx} className="flex flex-col items-center justify-end h-full gap-2.5">
                <div className="flex-1 w-full flex items-end justify-center">
                  {bar.ratio > 0 && (
                    <div
                      className="w-[14px] sm:w-[16px] rounded-full transition-opacity duration-200"
                      style={{
                        height: `${Math.round(bar.ratio * 100)}%`,
                        backgroundColor: bar.active
                          ? activePalette.accentBarActive
                          : activePalette.accentBar,
                        opacity: bar.active ? 0.96 : 0.84,
                      }}
                    />
                  )}
                </div>
                <span
                  className="text-[11px] font-medium"
                  style={{
                    color: bar.active ? activePalette.accentBarActive : activePalette.inkText,
                    opacity: bar.active ? 1 : 0.72,
                  }}
                >
                  {bar.day}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
