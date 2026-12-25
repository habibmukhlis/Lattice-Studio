import { evaluateDensity } from './densityFields';
import {
  ArtConfig,
  CustomFieldData,
  ImageProcessOptions,
  MirrorSide,
  Particle,
  PointerState,
} from './types';

/** Fast deterministic PRNG (Mulberry32) so seeds always reproduce exact art */
export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates a deterministic array of halftone / stipple particles spanning [-1, 1]
 * with density-controlled sampling, surface elevation (baseZ), local normals,
 * and precomputed organic scatter targets.
 */
export function buildParticles(
  config: ArtConfig,
  width: number,
  height: number,
  customField?: CustomFieldData | null,
  maxParticles = 18000
): Particle[] {
  const safeW = Math.max(120, width);
  const safeH = Math.max(120, height);

  const densityFactor = Math.max(0.25, Math.min(2.4, config.density ?? 1.0));
  let step = Math.max(2.6, config.spacing / Math.sqrt(densityFactor));
  let cols = Math.floor(safeW / step);
  let rows = Math.floor(safeH / step);

  // Guard against excessive particle counts on very large viewports or extreme density
  if (cols * rows > maxParticles * 1.65) {
    const scale = Math.sqrt((cols * rows) / (maxParticles * 1.65));
    step *= scale;
    cols = Math.max(16, Math.floor(safeW / step));
    rows = Math.max(16, Math.floor(safeH / step));
  }

  const rawThreshold = Math.max(0.015, 0.055 - densityFactor * 0.02);

  // Sample the full canvas uniformly; if a dense design exceeds maxParticles,
  // widen step and re-sample so the bottom of the image is never cut off.
  let particles: Particle[] = [];
  const maxPasses = 4;
  for (let pass = 0; pass < maxPasses; pass++) {
    const passRng = createRng(config.seed);
    const normEps = 2.0 / Math.max(24, Math.min(cols, rows));
    const current: Particle[] = [];

    for (let row = 0; row < rows; row++) {
      const ny = ((row + 0.5) / rows) * 2 - 1;
      for (let col = 0; col < cols; col++) {
        const nx = ((col + 0.5) / cols) * 2 - 1;
        const raw = evaluateDensity(config.preset, nx, ny, config.seed, customField);
        if (raw <= rawThreshold) continue;

        // Keep particle density faithful to the artwork so Particle Scale controls
        // pure relative size while Contrast drives tonal separation and exposure at render time.
        const density = Math.min(1, Math.max(0.001, raw));
        // Higher density preserves delicate low-density details; lower density thins edges cleanly
        const rCull = passRng();
        const cullThresh = Math.max(0.08, 0.22 - densityFactor * 0.06);
        if (density < cullThresh && rCull > density * (3.6 + densityFactor * 1.8)) continue;

        // Finite-difference surface gradient gives crisp normals for directional 3D lighting
        const dxR = evaluateDensity(config.preset, nx + normEps, ny, config.seed, customField);
        const dxL = evaluateDensity(config.preset, nx - normEps, ny, config.seed, customField);
        const dyD = evaluateDensity(config.preset, nx, ny + normEps, config.seed, customField);
        const dyU = evaluateDensity(config.preset, nx, ny - normEps, config.seed, customField);
        const gx = (dxL - dxR) * 2.2;
        const gy = (dyU - dyD) * 2.2;
        const gLen = Math.hypot(gx, gy, 1.0);

        // Sculpted elevation combines local density relief with gentle spherical curvature
        const radialLift = Math.max(0, 1 - Math.hypot(nx, ny) * 0.72) * 0.26;
        const baseZ = Math.min(1, Math.max(-0.2, density * 0.86 + radialLift - 0.14));

        const angle = passRng() * Math.PI * 2;
        const spreadMag = (0.04 + Math.pow(passRng(), 0.72) * 0.24) * (1.18 - density * 0.45);
        const radialBoost = Math.hypot(nx, ny) * 0.075;
        const scatterX = Math.cos(angle) * spreadMag + nx * radialBoost * passRng();
        const scatterY = Math.sin(angle) * spreadMag + ny * radialBoost * passRng() - passRng() * 0.035;

        const tintMix = Math.min(1, Math.max(0, 1 - density * 0.9 + (passRng() - 0.5) * 0.35));
        current.push({
          baseX: nx,
          baseY: ny,
          scatterX,
          scatterY,
          offsetX: 0,
          offsetY: 0,
          vx: 0,
          vy: 0,
          density,
          phase: passRng() * Math.PI * 2,
          jitter: passRng(),
          tintMix,
          baseZ,
          offsetZ: 0,
          vz: 0,
          normalX: gx / gLen,
          normalY: gy / gLen,
          grainScale: 0.58 + passRng() * 0.65,
          poseX: nx,
          poseY: ny,
          poseAlpha: 1,
          tone: tintMix * 0.72,
          baseTone: tintMix * 0.72,
          heat: 0,
          wait: 0,
          shown: 1,
        });
      }
    }

    if (current.length <= maxParticles || pass === maxPasses - 1) {
      particles = current;
      break;
    }

    const scale = Math.sqrt(current.length / maxParticles) * 1.04;
    step *= scale;
    cols = Math.max(16, Math.floor(safeW / step));
    rows = Math.max(16, Math.floor(safeH / step));
  }

  // Final safety net: evenly thin across the full artwork instead of dropping the bottom rows
  if (particles.length > maxParticles) {
    const thinned: Particle[] = new Array(maxParticles);
    for (let i = 0; i < maxParticles; i++) {
      thinned[i] = particles[Math.floor((i * particles.length) / maxParticles)];
    }
    return thinned;
  }

  return particles;
}

function pulseBump(dist: number, width: number): number {
  const d = dist / width;
  return Math.abs(d) > 3 ? 0 : Math.exp(-d * d);
}

/**
 * Returns concise choreography metadata for any Art Form preset or custom design.
 */
export function getParticleChoreographyMeta(
  preset: ArtConfig['preset'],
  hasCustomField = false
): { animationName: string; introName: string } {
  if (hasCustomField) {
    return {
      animationName: 'Relief breath · Light sweep',
      introName: 'Radial spiral assemble',
    };
  }
  switch (preset) {
    case 'topographic-ripple':
      return { animationName: 'Contour ridge sweep · Peak pulse', introName: 'Elevation strata rise' };
    case 'orbital-lattice':
      return { animationName: 'Tilted disk orbit · Core wave', introName: 'Orbital swirl gather' };
    case 'wave-interference':
      return { animationName: 'Standing wave breathe · Node glow', introName: 'Three-node convergence' };
    case 'constellation-flow':
      return { animationName: 'Ribbon drift · Light stream', introName: 'Streams sweep from margins' };
    case 'voronoi-stipple':
      return { animationName: 'Facet breathe · Mineral pulse', introName: 'Cell facets burst & lock' };
  }
}

/**
 * Signature scene-specific kinetic pose matching the Braille Dot Collection quality.
 * When t === 0, every particle rests strictly at its clean base coordinates.
 */
export function poseParticles(
  particles: Particle[],
  preset: ArtConfig['preset'],
  t: number,
  hasCustomField = false
): void {
  const count = particles.length;
  const active = t !== 0;

  if (hasCustomField) {
    const wavePos = active ? (t * 0.62) % 1.95 : -10;
    const breath = active ? 1 + Math.sin(t * 1.15) * 0.022 : 1;
    for (let i = 0; i < count; i++) {
      const p = particles[i];
      const baseTone = p.baseTone ?? p.tintMix * 0.72;
      if (!active) {
        p.poseX = p.baseX;
        p.poseY = p.baseY;
        p.tone = baseTone;
        p.poseAlpha = 1;
        continue;
      }
      const dist = Math.hypot(p.baseX, p.baseY);
      const lit = pulseBump(dist - wavePos, 0.22);
      p.poseX = p.baseX * breath;
      p.poseY = p.baseY * breath + Math.sin(t * 0.95 + p.baseX * 1.6) * 0.012;
      p.tone = Math.max(baseTone, lit);
      p.poseAlpha = 0.84 + 0.16 * lit;
    }
    return;
  }

  switch (preset) {
    case 'topographic-ripple': {
      const scanY = active ? 1.15 - ((t * 0.55) % 2.4) : -10;
      for (let i = 0; i < count; i++) {
        const p = particles[i];
        const baseTone = p.baseTone ?? p.tintMix * 0.72;
        if (!active) {
          p.poseX = p.baseX;
          p.poseY = p.baseY;
          p.tone = baseTone;
          p.poseAlpha = 1;
          continue;
        }
        const lift = Math.sin(t * 1.2 - p.baseZ * 4.2) * 0.018 * p.density;
        const lit = pulseBump(p.baseY - scanY + p.baseZ * 0.25, 0.2);
        p.poseX = p.baseX + Math.sin(t * 0.75 + p.baseY * 2.2) * 0.008;
        p.poseY = p.baseY - lift;
        p.tone = Math.max(baseTone * 0.75, lit);
        p.poseAlpha = 0.78 + 0.22 * lit;
      }
      break;
    }

    case 'orbital-lattice': {
      const tilt = 0.48;
      const tc = Math.cos(tilt);
      const ts = Math.sin(tilt);
      const turn = active ? t * 0.16 : 0;
      const turnCos = Math.cos(turn);
      const turnSin = Math.sin(turn);
      const squash = 0.54 + (active ? 0.04 * Math.sin(t * 0.35) : 0);
      const light = active ? (t * 0.48) % 1.4 : -10;
      for (let i = 0; i < count; i++) {
        const p = particles[i];
        const baseTone = p.baseTone ?? p.tintMix * 0.72;
        if (!active) {
          p.poseX = p.baseX;
          p.poseY = p.baseY;
          p.tone = baseTone;
          p.poseAlpha = 1;
          continue;
        }
        const fx = p.baseX * tc + p.baseY * ts;
        const fy = (p.baseY * tc - p.baseX * ts) / 0.54;
        const fromCore = Math.hypot(fx, fy);
        const along = fx * turnCos - fy * turnSin;
        const across = (fx * turnSin + fy * turnCos) * squash;
        p.poseX = along * tc - across * ts;
        p.poseY = along * ts + across * tc;
        const lit = pulseBump(fromCore - light, 0.16) * 0.75;
        const core = Math.min(1, Math.max(0, 1.05 - fromCore * 1.4));
        const twinkle = i % 7 === 0 ? 0.22 * Math.sin(t * 2.4 + i) : 0;
        p.tone = Math.max(core * 0.85, lit);
        p.poseAlpha = Math.min(1, Math.max(0.28, 0.74 + core * 0.2 + lit * 0.22 + twinkle));
      }
      break;
    }

    case 'wave-interference': {
      const pulseR = active ? (t * 0.6) % 1.85 : -10;
      for (let i = 0; i < count; i++) {
        const p = particles[i];
        const baseTone = p.baseTone ?? p.tintMix * 0.72;
        if (!active) {
          p.poseX = p.baseX;
          p.poseY = p.baseY;
          p.tone = baseTone;
          p.poseAlpha = 1;
          continue;
        }
        const d1 = Math.hypot(p.baseX + 0.38, p.baseY + 0.28);
        const d2 = Math.hypot(p.baseX - 0.42, p.baseY + 0.16);
        const d3 = Math.hypot(p.baseX - 0.02, p.baseY - 0.42);
        const harmonic =
          (Math.sin(d1 * 18 - t * 2.1) + Math.sin(d2 * 18 - t * 1.85) + Math.sin(d3 * 16 - t * 1.95)) / 3;
        const radial = harmonic * 0.018;
        const normD = Math.max(0.05, Math.hypot(p.baseX, p.baseY));
        p.poseX = p.baseX + (p.baseX / normD) * radial;
        p.poseY = p.baseY + (p.baseY / normD) * radial;
        const lit = Math.max(
          pulseBump(d1 - pulseR, 0.14),
          pulseBump(d2 - pulseR * 0.9, 0.14),
          pulseBump(d3 - pulseR * 1.05, 0.14)
        );
        p.tone = Math.max(baseTone * 0.65, lit);
        p.poseAlpha = 0.72 + 0.28 * Math.max(0, 0.5 + 0.5 * harmonic, lit);
      }
      break;
    }

    case 'constellation-flow': {
      const sweepX = active ? -1.2 + ((t * 0.85) % 2.4) : -10;
      for (let i = 0; i < count; i++) {
        const p = particles[i];
        const baseTone = p.baseTone ?? p.tintMix * 0.72;
        if (!active) {
          p.poseX = p.baseX;
          p.poseY = p.baseY;
          p.tone = baseTone;
          p.poseAlpha = 1;
          continue;
        }
        const wave = Math.sin(t * 1.35 + p.baseX * 3.1 + p.baseY * 1.4) * 0.026;
        const flowX = Math.cos(t * 0.9 + p.baseY * 2.5) * 0.012;
        const lit = pulseBump(p.baseX - sweepX + p.baseY * 0.18, 0.22);
        p.poseX = p.baseX + flowX;
        p.poseY = p.baseY + wave;
        p.tone = Math.max(baseTone * 0.7, lit);
        p.poseAlpha = 0.78 + 0.22 * lit;
      }
      break;
    }

    case 'voronoi-stipple':
    default: {
      const pulseR = active ? (t * 0.52) % 1.45 : -10;
      for (let i = 0; i < count; i++) {
        const p = particles[i];
        const baseTone = p.baseTone ?? p.tintMix * 0.72;
        if (!active) {
          p.poseX = p.baseX;
          p.poseY = p.baseY;
          p.tone = baseTone;
          p.poseAlpha = 1;
          continue;
        }
        const dist = Math.hypot(p.baseX, p.baseY);
        const lit = pulseBump(dist - pulseR, 0.18);
        const scale = 1 + Math.sin(t * 1.15 - dist * 2.4) * 0.018;
        p.poseX = p.baseX * scale;
        p.poseY = p.baseY * scale;
        p.tone = Math.max(baseTone * 0.72, lit);
        p.poseAlpha = 0.8 + 0.2 * lit;
      }
      break;
    }
  }
}

/**
 * Triggers a choreographed staggered entrance transition matching the Braille Dot Collection.
 */
export function triggerParticleIntro(
  particles: Particle[],
  preset: ArtConfig['preset'],
  hasCustomField = false
): void {
  const count = particles.length;
  for (let i = 0; i < count; i++) {
    const p = particles[i];
    const x = p.baseX;
    const y = p.baseY;
    const q = p.jitter;
    let sx = x * 1.25 - y * 0.7;
    let sy = y * 1.25 + x * 0.7;
    let delay = Math.hypot(x, y) * 0.38;

    if (!hasCustomField) {
      if (preset === 'topographic-ripple') {
        sx = x * 0.94;
        sy = 1.18;
        delay = (1 - p.baseZ) * 0.42 + q * 0.08;
      } else if (preset === 'orbital-lattice') {
        const ang = Math.atan2(y, x) + 1.5;
        const r = Math.hypot(x, y) * 1.38 + 0.18;
        sx = Math.cos(ang) * r;
        sy = Math.sin(ang) * r;
        delay = Math.hypot(x, y) * 0.42;
      } else if (preset === 'wave-interference') {
        const d1 = Math.hypot(x + 0.38, y + 0.28);
        const d2 = Math.hypot(x - 0.42, y + 0.16);
        const d3 = Math.hypot(x - 0.02, y - 0.42);
        const minD = Math.min(d1, d2, d3);
        const cx = minD === d1 ? -0.38 : minD === d2 ? 0.42 : 0.02;
        const cy = minD === d1 ? -0.28 : minD === d2 ? -0.16 : 0.42;
        sx = cx + (x - cx) * 0.12;
        sy = cy + (y - cy) * 0.12;
        delay = minD * 0.55;
      } else if (preset === 'constellation-flow') {
        sx = x < 0 ? -1.25 : 1.25;
        sy = y * 0.86;
        delay = (1 - Math.abs(x)) * 0.42 + q * 0.06;
      } else if (preset === 'voronoi-stipple') {
        const dist = Math.max(0.08, Math.hypot(x, y));
        sx = x + (x / dist) * (0.28 + q * 0.42);
        sy = y + (y / dist) * (0.28 + q * 0.42);
        delay = q * 0.22;
      }
    }

    p.offsetX = sx - x;
    p.offsetY = sy - y;
    p.offsetZ = 0.25 * q;
    p.vx = p.offsetY * 1.45;
    p.vy = -p.offsetX * 1.45;
    p.vz = 0;
    p.heat = 0.55 + q * 0.45;
    p.wait = delay + q * 0.1;
    p.shown = 0;
  }
}

/**
 * Advances particle spring physics, 3D z-ripples, damped parallax tilt,
 * and touch interactions by dt seconds (zero-GC in-place mutation).
 */
export function stepParticles(
  particles: Particle[],
  pointer: PointerState,
  config: ArtConfig,
  canvasWidth: number,
  canvasHeight: number,
  dt: number,
  elapsed: number,
  hasCustomField = false
): void {
  const safeDt = Math.min(0.05, Math.max(0.001, dt));
  const minDim = Math.max(100, Math.min(canvasWidth, canvasHeight));
  const touchRadiusN = (config.touchRadius / minDim) * 2;
  const radiusSq = touchRadiusN * touchRadiusN;

  const stiffness = config.springStiffness * 68;
  const damping = Math.exp(-5.6 * safeDt);
  const cooling = Math.exp(-2.6 * safeDt);
  const appearing = Math.min(1, safeDt * 5.2);
  const strength = config.touchStrength * 0.92;
  const hasBurst = pointer.burst > 0.01;
  const burstR = touchRadiusN * 1.45;
  const burstRSq = burstR * burstR;
  const dispersal = config.dispersal;
  const waveSpeed = Math.max(0, config.waveSpeed);
  const animAmp = Math.min(1, waveSpeed * 0.5); // 0..1 from 0..100 slider
  const animRate = animAmp > 0 ? 0.35 + animAmp * 1.15 : 0;

  // Pose signature kinetic choreography (rests cleanly at base coords when animAmp === 0)
  poseParticles(particles, config.preset, animAmp > 0 ? elapsed * animRate : 0, hasCustomField);

  // Advance expanding radial tap Wave rings
  const waves = pointer.waves;
  if (waves && waves.length > 0) {
    for (let w = waves.length - 1; w >= 0; w--) {
      waves[w].radius += 2.65 * safeDt;
      if (waves[w].radius > 2.6) {
        waves.splice(w, 1);
      }
    }
  }
  const hasWaves = Boolean(waves && waves.length > 0);
  const reaction = config.touchReaction ?? 'wave';
  const waveBand = reaction === 'ripple' ? 0.34 : reaction === 'pulse' ? 0.38 : 0.2;
  const waveForce =
    (reaction === 'pulse' ? 7.2 : reaction === 'ripple' ? 9.6 : reaction === 'scatter' ? 12.2 : 11.5) *
    strength;

  // Smoothly update global 3D parallax camera tilt toward pointer (or gentle idle orbit when animation > 0)
  const targetTiltX =
    config.tilt3d && pointer.active
      ? pointer.nx * 0.95
      : config.tilt3d && config.depth3d > 0.05 && animAmp > 0
      ? Math.sin(elapsed * animRate * 0.55) * 0.34 * animAmp
      : 0;
  const targetTiltY =
    config.tilt3d && pointer.active
      ? pointer.ny * 0.85
      : config.tilt3d && config.depth3d > 0.05 && animAmp > 0
      ? Math.cos(elapsed * animRate * 0.44) * 0.24 * animAmp
      : 0;
  const tiltLerp = 1 - Math.exp(-5.5 * safeDt);
  pointer.tiltX += (targetTiltX - pointer.tiltX) * tiltLerp;
  pointer.tiltY += (targetTiltY - pointer.tiltY) * tiltLerp;

  const waveAmpXY = animAmp * (0.002 + dispersal * 0.015);
  const waveAmpZ = config.depth3d > 0.05 ? animAmp * 0.08 * config.depth3d : 0;

  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    if (p.wait && p.wait > 0) {
      p.wait = Math.max(0, p.wait - safeDt);
      continue;
    }
    const prevShown = p.shown ?? 1;
    if (prevShown < 1) {
      p.shown = Math.min(1, prevShown + (1 - prevShown) * appearing);
    }
    const prevHeat = p.heat ?? 0;
    if (prevHeat > 0.002) {
      p.heat = prevHeat * cooling;
    } else if (prevHeat !== 0) {
      p.heat = 0;
    }

    const driftWaveX =
      animAmp > 0 && dispersal > 0.05
        ? Math.sin(elapsed * animRate * 1.1 + p.phase + p.baseY * 2.2) * waveAmpXY
        : 0;
    const driftWaveY =
      animAmp > 0 && dispersal > 0.05
        ? Math.cos(elapsed * animRate * 0.9 + p.phase * 1.3 + p.baseX * 1.8) * waveAmpXY
        : 0;
    const driftWaveZ =
      waveAmpZ > 0
        ? Math.sin(elapsed * animRate * 1.0 + p.phase + p.baseX * 2.0 + p.baseY * 1.6) * waveAmpZ
        : 0;

    const restX = p.poseX !== undefined ? p.poseX : p.baseX;
    const restY = p.poseY !== undefined ? p.poseY : p.baseY;
    const targetX = p.scatterX * dispersal + driftWaveX;
    const targetY = p.scatterY * dispersal + driftWaveY;
    const targetZ = (p.jitter - 0.5) * 0.55 * dispersal + driftWaveZ;

    const curX = restX + p.offsetX;
    const curY = restY + p.offsetY;

    const pullScale = 0.85 + p.jitter * 0.42;
    let ax = (targetX - p.offsetX) * stiffness * pullScale;
    let ay = (targetY - p.offsetY) * stiffness * pullScale;
    let az = (targetZ - p.offsetZ) * stiffness;

    if (pointer.active) {
      const dx = curX - pointer.nx;
      const dy = curY - pointer.ny;
      const distSq = dx * dx + dy * dy;
      if (distSq < radiusSq && distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        const falloff = 1 - dist / touchRadiusN;
        const falloffSq = falloff * falloff;
        const ux = dx / dist;
        const uy = dy / dist;

        const nextHeat = Math.min(1.4, falloff * 1.35);
        if (nextHeat > (p.heat ?? 0)) p.heat = nextHeat;

        if (config.touchMode === 'repel') {
          const force = falloffSq * strength * 4.4;
          ax += ux * force;
          ay += uy * force;
          az += falloffSq * strength * 2.2;
        } else if (config.touchMode === 'attract') {
          const force = falloffSq * strength * 3.1;
          ax -= ux * force;
          ay -= uy * force;
          az += falloffSq * strength * 2.8;
        } else {
          const swirl = (p.jitter - 0.5) * 2.6;
          const force = falloffSq * strength * 5.1;
          ax += (ux * 0.85 - uy * swirl * 0.45) * force + pointer.vx * falloff * 0.35;
          ay += (uy * 0.85 + ux * swirl * 0.45) * force + pointer.vy * falloff * 0.35;
          az += falloffSq * strength * 3.2 * (p.jitter > 0.35 ? 1 : -0.6);
        }
      }
    }

    if (hasWaves && waves) {
      for (let w = 0; w < waves.length; w++) {
        const wave = waves[w];
        if (wave.radius < 0) continue;
        const dx = curX - wave.x;
        const dy = curY - wave.y;
        const dist = Math.hypot(dx, dy);
        const delta = dist - wave.radius;
        const off = Math.abs(delta);
        if (off < waveBand && dist > 1e-4) {
          const env = (1 - off / waveBand) * wave.power;
          const ux = dx / dist;
          const uy = dy / dist;
          if (reaction === 'ripple') {
            const osc = Math.sin((delta / waveBand) * Math.PI * 2.5);
            ax += ux * osc * env * waveForce;
            ay += uy * osc * env * waveForce;
            az += osc * env * 4.8 * strength;
            const wHeat = env * 0.9;
            if (wHeat > (p.heat ?? 0)) p.heat = wHeat;
          } else if (reaction === 'pulse') {
            ax += ux * env * waveForce;
            ay += uy * env * waveForce;
            az += env * 7.0 * strength;
            const wHeat = env * 1.2;
            if (wHeat > (p.heat ?? 0)) p.heat = wHeat;
          } else if (reaction === 'scatter') {
            const spread = 0.55 + p.jitter * 0.9;
            const swirl = (p.jitter - 0.5) * 1.8;
            ax += (ux - uy * swirl * 0.35) * env * waveForce * spread;
            ay += (uy + ux * swirl * 0.35) * env * waveForce * spread;
            az += env * 4.6 * strength * (p.jitter > 0.4 ? 1 : -0.5);
            const wHeat = env * 1.0;
            if (wHeat > (p.heat ?? 0)) p.heat = wHeat;
          } else {
            // Default 'wave' — exact Braille clean radial shockwave + heat shift
            ax += ux * env * waveForce;
            ay += uy * env * waveForce;
            az += env * 4.2 * strength;
            const wHeat = env * 0.95;
            if (wHeat > (p.heat ?? 0)) p.heat = wHeat;
          }
        }
      }
    }

    if (hasBurst && (reaction === 'scatter' || reaction === 'pulse')) {
      const bx = curX - pointer.burstX;
      const by = curY - pointer.burstY;
      const bSq = bx * bx + by * by;
      if (bSq < burstRSq && bSq > 1e-6) {
        const bDist = Math.sqrt(bSq);
        const bFalloff = (1 - bDist / burstR) * pointer.burst;
        if (reaction === 'pulse') {
          const impulse = bFalloff * strength * 3.1;
          p.vx += (bx / bDist) * impulse * safeDt * 14;
          p.vy += (by / bDist) * impulse * safeDt * 14;
          p.vz += bFalloff * strength * 6.8 * safeDt * 16;
          if (bFalloff * 1.25 > (p.heat ?? 0)) p.heat = Math.min(1.4, bFalloff * 1.25);
        } else {
          const randSpread = 0.55 + p.jitter * 0.9;
          const impulse = bFalloff * strength * 6.8 * randSpread;
          p.vx += (bx / bDist) * impulse * safeDt * 18;
          p.vy += (by / bDist) * impulse * safeDt * 18;
          p.vz += bFalloff * strength * 5.2 * safeDt * 16;
          if (bFalloff * 1.1 > (p.heat ?? 0)) p.heat = Math.min(1.3, bFalloff * 1.1);
        }
      }
    }

    p.vx = (p.vx + ax * safeDt) * damping;
    p.vy = (p.vy + ay * safeDt) * damping;
    p.vz = (p.vz + az * safeDt) * damping;
    p.offsetX += p.vx * safeDt;
    p.offsetY += p.vy * safeDt;
    p.offsetZ += p.vz * safeDt;

    if (p.offsetX > 1.2) p.offsetX = 1.2;
    else if (p.offsetX < -1.2) p.offsetX = -1.2;
    if (p.offsetY > 1.2) p.offsetY = 1.2;
    else if (p.offsetY < -1.2) p.offsetY = -1.2;
    if (p.offsetZ > 1.2) p.offsetZ = 1.2;
    else if (p.offsetZ < -1.2) p.offsetZ = -1.2;
  }

  if (pointer.burst > 0) {
    pointer.burst = Math.max(0, pointer.burst - safeDt * 3.4);
  }
}

/** Hex color interpolation helper (#RRGGBB) */
export function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function mixHexRgb(hexA: string, hexB: string, t: number): [number, number, number] {
  const [r1, g1, b1] = parseHexRgb(hexA);
  const [r2, g2, b2] = parseHexRgb(hexB);
  const k = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return [
    Math.round(r1 + (r2 - r1) * k),
    Math.round(g1 + (g2 - g1) * k),
    Math.round(b1 + (b2 - b1) * k),
  ];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (v: number) =>
    Math.min(255, Math.max(0, Math.round(v)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

export interface EffectiveColors {
  background: string;
  dotPrimary: string;
  dotSecondary: string;
}

/**
 * Normalizes the UI contrast slider value (neutral default 1.08 -> 1.0).
 */
export function computeContrastNorm(contrast = 1.08): number {
  const safe = Number.isFinite(contrast) ? contrast : 1.08;
  return Math.max(0.45, Math.min(1.85, safe / 1.08));
}

/**
 * Centered photographic tonal contrast curve around midtone 0.5.
 * Never alters particle size/geometry; higher contrast deepens darks and lifts highlights.
 */
export function applyContrastTone(shade: number, contrast = 1.08): number {
  const c = computeContrastNorm(contrast);
  const clamped = Math.min(1, Math.max(0, shade));
  return Math.min(1, Math.max(0, (clamped - 0.5) * c + 0.5));
}

/**
 * Subtle relative exposure balance for particle scale (neutral default 0.78 -> 1.0).
 * Keeps tiny dots crisp and stops oversized dots from overwhelming tonal contrast,
 * while net optical area (scale^2 * factor) still increases monotonically with dotScale.
 */
export function computeScaleExposureFactor(dotScale = 0.78): number {
  const safe = Number.isFinite(dotScale) ? dotScale : 0.78;
  const rel = Math.max(0.4, Math.min(1.6, safe / 0.78));
  return Math.max(0.88, Math.min(1.08, 1.0 - (rel - 1.0) * 0.14));
}

/**
 * Computes exposure alpha multiplier for both normal and inverted polarities.
 * Lower contrast softens exposure; higher contrast delivers crisp full-exposure punch.
 */
export function computeExposureAlpha(baseAlpha: number, contrast = 1.08, dotScale = 0.78): number {
  const c = computeContrastNorm(contrast);
  const contrastGain = Math.min(1.42, Math.max(0.48, 1.0 + (c - 1.0) * 0.78));
  const scaleMod = computeScaleExposureFactor(dotScale);
  return Math.min(1, Math.max(0.14, baseAlpha * contrastGain * scaleMod));
}

function shiftRgbContrast(
  rgb: [number, number, number],
  targetRgb: [number, number, number],
  amount: number
): [number, number, number] {
  return [
    Math.min(255, Math.max(0, rgb[0] + (targetRgb[0] - rgb[0]) * amount)),
    Math.min(255, Math.max(0, rgb[1] + (targetRgb[1] - rgb[1]) * amount)),
    Math.min(255, Math.max(0, rgb[2] + (targetRgb[2] - rgb[2]) * amount)),
  ];
}

/**
 * Resolves palette colors with high-contrast universal Invert polarity AND
 * direct contrast/exposure response in both normal and inverted modes.
 */
export function resolveEffectiveColors(
  config: Pick<ArtConfig, 'background' | 'dotPrimary' | 'dotSecondary'> & {
    invert?: boolean;
    contrast?: number;
  }
): EffectiveColors {
  let bgRgb: [number, number, number];
  let pRgb: [number, number, number];
  let sRgb: [number, number, number];

  const [rBg, gBg, bBg] = parseHexRgb(config.background);
  const [rP, gP, bP] = parseHexRgb(config.dotPrimary);
  const [rS, gS, bS] = parseHexRgb(config.dotSecondary);

  if (!config.invert) {
    bgRgb = [rBg, gBg, bBg];
    pRgb = [rP, gP, bP];
    sRgb = [rS, gS, bS];
  } else {
    const bgLum = (0.2126 * rBg + 0.7152 * gBg + 0.0722 * bBg) / 255;
    if (bgLum >= 0.45) {
      bgRgb = [rP * 0.4 + 8, gP * 0.42 + 10, bP * 0.4 + 8];
      pRgb = [rBg * 0.96 + 8, gBg * 0.96 + 8, bBg * 0.96 + 8];
      sRgb = [rS * 0.56 + rBg * 0.44, gS * 0.56 + gBg * 0.44, bS * 0.56 + bBg * 0.44];
    } else {
      bgRgb = [rP * 0.96 + 10, gP * 0.96 + 10, bP * 0.96 + 10];
      pRgb = [rBg * 0.8 + 6, gBg * 0.8 + 6, bBg * 0.8 + 6];
      sRgb = [rS * 0.5 + rBg * 0.5, gS * 0.5 + gBg * 0.5, bS * 0.5 + bBg * 0.5];
    }
  }

  const cNorm = computeContrastNorm(config.contrast ?? 1.08);
  const delta = cNorm - 1.0;
  if (Math.abs(delta) > 0.01) {
    const effBgLum = (0.2126 * bgRgb[0] + 0.7152 * bgRgb[1] + 0.0722 * bgRgb[2]) / 255;
    const isLightBg = effBgLum >= 0.45;
    if (delta > 0) {
      // High contrast: push foreground & secondary exposure away from background & clarify ground
      const amt = Math.min(0.76, delta * 0.92);
      const bgPole: [number, number, number] = isLightBg ? [255, 255, 255] : [4, 6, 5];
      const inkPole: [number, number, number] = isLightBg ? [6, 8, 7] : [255, 255, 252];
      bgRgb = shiftRgbContrast(bgRgb, bgPole, amt * 0.48);
      pRgb = shiftRgbContrast(pRgb, inkPole, amt);
      sRgb = shiftRgbContrast(sRgb, inkPole, amt * 0.34);
    } else {
      // Low contrast: soften exposure by gently pulling ground toward mid-gray and ink toward ground
      const amt = Math.min(0.66, -delta * 1.18);
      const midGray: [number, number, number] = isLightBg ? [208, 210, 206] : [54, 58, 55];
      bgRgb = shiftRgbContrast(bgRgb, midGray, amt * 0.24);
      pRgb = shiftRgbContrast(pRgb, bgRgb, amt * 0.68);
      sRgb = shiftRgbContrast(sRgb, bgRgb, amt * 0.52);
    }
  }

  return {
    background: rgbToHex(bgRgb[0], bgRgb[1], bgRgb[2]),
    dotPrimary: rgbToHex(pRgb[0], pRgb[1], pRgb[2]),
    dotSecondary: rgbToHex(sRgb[0], sRgb[1], sRgb[2]),
  };
}

export interface MirrorLayout {
  drawX: number;
  drawY: number;
  drawW: number;
  drawH: number;
  mirrorX: number;
  mirrorY: number;
  mirrorW: number;
  mirrorH: number;
  seamAxis: 'none' | 'horizontal' | 'vertical';
  seamPos: number;
  mirrorScale: number;
}

/**
 * Computes aspect-preserving primary artwork bounds and reflection region for any mirror side.
 */
export function getMirrorLayout(
  width: number,
  height: number,
  mirrorSide: MirrorSide = 'off'
): MirrorLayout {
  switch (mirrorSide) {
    case 'bottom': {
      const seamPos = height * 0.62;
      const drawW = width * 0.62;
      const drawH = seamPos;
      return {
        drawX: (width - drawW) * 0.5,
        drawY: 0,
        drawW,
        drawH,
        mirrorX: 0,
        mirrorY: seamPos,
        mirrorW: width,
        mirrorH: height - seamPos,
        seamAxis: 'horizontal',
        seamPos,
        mirrorScale: 0.62,
      };
    }
    case 'top': {
      const seamPos = height * 0.38;
      const drawH = height - seamPos;
      const drawW = width * 0.62;
      return {
        drawX: (width - drawW) * 0.5,
        drawY: seamPos,
        drawW,
        drawH,
        mirrorX: 0,
        mirrorY: 0,
        mirrorW: width,
        mirrorH: seamPos,
        seamAxis: 'horizontal',
        seamPos,
        mirrorScale: 0.62,
      };
    }
    case 'right': {
      const seamPos = width * 0.56;
      const drawW = seamPos;
      const drawH = height * 0.56;
      return {
        drawX: 0,
        drawY: (height - drawH) * 0.5,
        drawW,
        drawH,
        mirrorX: seamPos,
        mirrorY: 0,
        mirrorW: width - seamPos,
        mirrorH: height,
        seamAxis: 'vertical',
        seamPos,
        mirrorScale: 0.78,
      };
    }
    case 'left': {
      const seamPos = width * 0.44;
      const drawW = width - seamPos;
      const drawH = height * 0.56;
      return {
        drawX: seamPos,
        drawY: (height - drawH) * 0.5,
        drawW,
        drawH,
        mirrorX: 0,
        mirrorY: 0,
        mirrorW: seamPos,
        mirrorH: height,
        seamAxis: 'vertical',
        seamPos,
        mirrorScale: 0.78,
      };
    }
    case 'off':
    default:
      return {
        drawX: 0,
        drawY: 0,
        drawW: width,
        drawH: height,
        mirrorX: 0,
        mirrorY: 0,
        mirrorW: 0,
        mirrorH: 0,
        seamAxis: 'none',
        seamPos: 0,
        mirrorScale: 0,
      };
  }
}

// Reusable zero-GC projection scratch buffers for 60fps Canvas rendering
const SHADE_BUCKETS = 12;
let scratchCap = 0;
let projCx = new Float32Array(0);
let projCy = new Float32Array(0);
let projRad = new Float32Array(0);
let projDepth = new Float32Array(0);
let projLight = new Float32Array(0);
let bucketLists: number[][] = Array.from({ length: SHADE_BUCKETS }, () => []);
let shadowIndices: number[] = [];

function ensureScratch(n: number): void {
  if (n <= scratchCap) return;
  scratchCap = Math.max(n, 4096);
  projCx = new Float32Array(scratchCap);
  projCy = new Float32Array(scratchCap);
  projRad = new Float32Array(scratchCap);
  projDepth = new Float32Array(scratchCap);
  projLight = new Float32Array(scratchCap);
}

function appendShapePath(
  ctx: CanvasRenderingContext2D,
  shape: ArtConfig['dotShape'],
  cx: number,
  cy: number,
  rad: number,
  p: Particle
): void {
  switch (shape) {
    case 'square': {
      const s = rad * 1.62;
      ctx.rect(cx - s * 0.5, cy - s * 0.5, s, s);
      break;
    }
    case 'diamond': {
      const d = rad * 1.18;
      ctx.moveTo(cx, cy - d);
      ctx.lineTo(cx + d, cy);
      ctx.lineTo(cx, cy + d);
      ctx.lineTo(cx - d, cy);
      ctx.closePath();
      break;
    }
    case 'triangle': {
      const r = rad * 1.24;
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r * 0.92, cy + r * 0.72);
      ctx.lineTo(cx - r * 0.92, cy + r * 0.72);
      ctx.closePath();
      break;
    }
    case 'star': {
      const outer = rad * 1.28;
      const inner = rad * 0.42;
      ctx.moveTo(cx, cy - outer);
      ctx.lineTo(cx + inner * 0.75, cy - inner * 0.75);
      ctx.lineTo(cx + outer, cy);
      ctx.lineTo(cx + inner * 0.75, cy + inner * 0.75);
      ctx.lineTo(cx, cy + outer);
      ctx.lineTo(cx - inner * 0.75, cy + inner * 0.75);
      ctx.lineTo(cx - outer, cy);
      ctx.lineTo(cx - inner * 0.75, cy - inner * 0.75);
      ctx.closePath();
      break;
    }
    case 'ring': {
      const r = Math.max(0.95, rad * 1.05);
      ctx.moveTo(cx + r, cy);
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      break;
    }
    case 'cross': {
      const arm = rad * 1.18;
      ctx.moveTo(cx - arm, cy);
      ctx.lineTo(cx + arm, cy);
      ctx.moveTo(cx, cy - arm);
      ctx.lineTo(cx, cy + arm);
      break;
    }
    case 'line': {
      // Tangent-aligned hatch stroke reacting subtly to surface contour normals
      const len = rad * 1.55;
      const ang = Math.atan2(p.normalX, -p.normalY) + p.jitter * 0.25;
      const dx = Math.cos(ang) * len;
      const dy = Math.sin(ang) * len;
      ctx.moveTo(cx - dx, cy - dy);
      ctx.lineTo(cx + dx, cy + dy);
      break;
    }
    case 'circle':
    default: {
      ctx.moveTo(cx + rad, cy);
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      break;
    }
  }
}

/**
 * Pure 3D-aware canvas rendering routine shared by Studio stage, Draw preview,
 * Gallery thumbnails, and Reference compare.
 * Supports 8 distinct particle shapes, perspective tilt, Lambertian relief lighting,
 * subtle cast shadow depth layer, and zero-GC 3-tier back-to-front depth bucketing.
 */
export function renderParticlesToCanvas(
  ctx: CanvasRenderingContext2D,
  particles: Particle[],
  config: ArtConfig,
  width: number,
  height: number,
  elapsed: number,
  tiltX = 0,
  tiltY = 0
): void {
  const colors = resolveEffectiveColors(config);
  ctx.fillStyle = colors.background;
  ctx.fillRect(0, 0, width, height);

  const count = particles.length;
  if (count === 0) return;

  ensureScratch(count);
  for (let b = 0; b < SHADE_BUCKETS; b++) bucketLists[b].length = 0;
  shadowIndices.length = 0;

  const mirrorSide = config.mirrorSide ?? 'off';
  const mirrorOpacity = Math.max(0.15, Math.min(1, config.mirrorOpacity ?? 0.55));
  const layout = getMirrorLayout(width, height, mirrorSide);
  const halfW = layout.drawW * 0.5;
  const halfH = layout.drawH * 0.5;
  const sizeRatio = mirrorSide === 'off' ? 1 : Math.min(layout.drawW / Math.max(1, width), layout.drawH / Math.max(1, height));

  const densityFactor = Math.max(0.25, Math.min(2.4, config.density ?? 1.0));
  const densityRadiusScale = 1 / Math.pow(Math.max(0.45, densityFactor), 0.28);
  const baseRadius = Math.max(0.55, config.spacing * 0.44 * config.dotScale * densityRadiusScale * (0.35 + 0.65 * sizeRatio));
  const dispersal = config.dispersal;
  const depth3d = Math.max(0, Math.min(1, config.depth3d ?? 0));
  const waveSpeed = Math.max(0, config.waveSpeed);
  const animAmp = Math.min(1, waveSpeed * 0.5);
  const animRate = animAmp > 0 ? 0.35 + animAmp * 1.15 : 0;

  const [r1, g1, b1] = parseHexRgb(colors.dotPrimary);
  const [r2, g2, b2] = parseHexRgb(colors.dotSecondary);
  const [rb, gb, bb] = parseHexRgb(colors.background);

  // 3D rotation angles (radians) driven by pointer parallax + depth slider
  const yaw = tiltX * 0.34 * depth3d;
  const pitch = -tiltY * 0.28 * depth3d;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  const fov = 3.15;
  const zScale = 0.56 * depth3d;

  // Upper-left key light direction (normalized)
  const lx = -0.52;
  const ly = -0.56;
  const lz = 0.64;

  const drawShadows =
    depth3d > 0.22 &&
    count <= 5200 &&
    (config.dotShape !== 'star' || count <= 3200);
  const shadowOffX = 2.2 + depth3d * 4.8 + tiltX * 2.0 * depth3d;
  const shadowOffY = 2.8 + depth3d * 5.8 + tiltY * 2.0 * depth3d;

  for (let i = 0; i < count; i++) {
    const p = particles[i];
    const shown = p.shown ?? 1;
    if (shown <= 0.04) continue;

    const restX = p.poseX !== undefined ? p.poseX : p.baseX;
    const restY = p.poseY !== undefined ? p.poseY : p.baseY;
    const px = restX + p.offsetX;
    const py = restY + p.offsetY;
    const pz = (p.baseZ + p.offsetZ) * zScale;

    let rx = px;
    let ry = py;
    let rz = pz;
    let persp = 1;
    let depthNorm = 0.5;
    let light = 1;

    if (depth3d > 0.01) {
      const x1 = px * cosY + pz * sinY;
      const z1 = -px * sinY + pz * cosY;
      const y2 = py * cosP - z1 * sinP;
      const z2 = py * sinP + z1 * cosP;
      rx = x1;
      ry = y2;
      rz = z2;
      const denom = Math.max(1.2, fov - rz);
      persp = fov / denom;
      depthNorm = Math.min(1, Math.max(0, (rz + 0.55) / 1.1));

      const nz = Math.sqrt(Math.max(0.05, 1 - Math.min(0.95, p.normalX * p.normalX + p.normalY * p.normalY)));
      const ndl = Math.max(0, p.normalX * lx + p.normalY * ly + nz * lz);
      light = 0.72 + ndl * 0.54;
    }

    const cx = layout.drawX + (rx * persp + 1) * halfW;
    const cy = layout.drawY + (ry * persp + 1) * halfH;
    if (cx < -10 || cx > width + 10 || cy < -10 || cy > height + 10) continue;

    const heat = p.heat ?? 0;
    const heatBoost = 1 + Math.min(0.38, heat * 0.28);
    const shimmer =
      animAmp > 0 ? 1 - 0.05 * animAmp + 0.05 * animAmp * Math.sin(elapsed * animRate * 1.8 + p.phase) : 1;
    const dispersalScale =
      dispersal > 0.65
        ? 0.64 + (p.grainScale - 0.58) * 0.72
        : 1 - dispersal * 0.22 + (p.grainScale - 1) * dispersal * 0.58;
    const depthRadBoost = depth3d > 0.01 ? 0.84 + depthNorm * 0.34 : 1;
    const rad = Math.max(
      0.5,
      baseRadius * (0.48 + p.density * 0.62) * shimmer * dispersalScale * persp * depthRadBoost * heatBoost * (0.35 + shown * 0.65)
    );

    projCx[i] = cx;
    projCy[i] = cy;
    projRad[i] = rad;
    projDepth[i] = depthNorm;
    projLight[i] = light;

    // Heat shifts dot shade smoothly between ink <-> accent (matching Kotlin DotArtView)
    const baseTone = p.tone ?? p.tintMix * 0.72;
    const warmth = Math.min(1, heat);
    const rawShade = baseTone + (1 - 2 * baseTone) * warmth;
    const shade = applyContrastTone(rawShade, config.contrast);
    const sIdx = Math.min(SHADE_BUCKETS - 1, Math.max(0, Math.round(shade * (SHADE_BUCKETS - 1))));
    bucketLists[sIdx].push(i);

    if (drawShadows && depthNorm > 0.48 && p.density > 0.38 && shown > 0.5) {
      shadowIndices.push(i);
    }
  }

  const shape = config.dotShape;
  const isStroked = shape === 'ring' || shape === 'cross' || shape === 'line';

  // Soft cast depth shadow layer beneath elevated foreground particles
  if (shadowIndices.length > 0) {
    ctx.fillStyle = `rgb(${Math.round(rb * 0.72)}, ${Math.round(gb * 0.74)}, ${Math.round(bb * 0.72)})`;
    ctx.strokeStyle = ctx.fillStyle;
    ctx.globalAlpha = Math.min(0.2, 0.06 + depth3d * 0.14);
    ctx.lineWidth = Math.max(0.85, baseRadius * 0.4);
    const shadowShape =
      shape === 'line' || shape === 'cross' || shape === 'ring' ? shape : shape === 'square' ? 'square' : 'circle';
    ctx.beginPath();
    for (let k = 0; k < shadowIndices.length; k++) {
      const i = shadowIndices[k];
      const lift = 0.42 + projDepth[i] * 0.78;
      appendShapePath(
        ctx,
        shadowShape,
        projCx[i] + shadowOffX * lift,
        projCy[i] + shadowOffY * lift,
        projRad[i] * 0.9,
        particles[i]
      );
    }
    if (isStroked) ctx.stroke();
    else ctx.fill();
  }

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 12-shade batched ink -> accent gradient LUT matching BrailleDotEngine
  for (let s = 0; s < SHADE_BUCKETS; s++) {
    const idxs = bucketLists[s];
    if (idxs.length === 0) continue;
    const t = s / (SHADE_BUCKETS - 1);
    const r = Math.round(r1 + (r2 - r1) * t);
    const g = Math.round(g1 + (g2 - g1) * t);
    const b = Math.round(b1 + (b2 - b1) * t);
    const colorStr = `rgb(${r}, ${g}, ${b})`;

    ctx.fillStyle = colorStr;
    ctx.strokeStyle = colorStr;
    const baseLayerAlpha = dispersal > 0.5 ? 0.82 : 0.94;
    const toneWeight = 1.0 - t * 0.14;
    ctx.globalAlpha = computeExposureAlpha(baseLayerAlpha * toneWeight, config.contrast, config.dotScale);
    ctx.lineWidth = Math.max(0.8, baseRadius * (shape === 'line' ? 0.46 : 0.36));

    ctx.beginPath();
    for (let k = 0; k < idxs.length; k++) {
      const i = idxs[k];
      appendShapePath(
        ctx,
        shape,
        projCx[i],
        projCy[i],
        projRad[i] * (0.9 + projLight[i] * 0.1),
        particles[i]
      );
    }
    if (isStroked) ctx.stroke();
    else ctx.fill();
  }

  // Optional directional Reflection / Mirror plane (Bottom, Top, Left, Right)
  if (mirrorSide !== 'off' && layout.seamAxis !== 'none') {
    ctx.save();
    ctx.beginPath();
    ctx.rect(layout.mirrorX, layout.mirrorY, layout.mirrorW, layout.mirrorH);
    ctx.clip();

    const seam = layout.seamPos;
    const mScale = layout.mirrorScale;

    for (let s = 0; s < SHADE_BUCKETS; s++) {
      const idxs = bucketLists[s];
      if (idxs.length === 0) continue;
      const t = s / (SHADE_BUCKETS - 1);
      const r = Math.round(r1 + (r2 - r1) * t);
      const g = Math.round(g1 + (g2 - g1) * t);
      const b = Math.round(b1 + (b2 - b1) * t);
      const colorStr = `rgb(${r}, ${g}, ${b})`;

      ctx.fillStyle = colorStr;
      ctx.strokeStyle = colorStr;
      ctx.globalAlpha = Math.min(0.95, computeExposureAlpha(mirrorOpacity * 0.86, config.contrast, config.dotScale));
      ctx.lineWidth = Math.max(0.75, baseRadius * (shape === 'line' ? 0.44 : 0.34));

      ctx.beginPath();
      for (let k = 0; k < idxs.length; k++) {
        const i = idxs[k];
        let mx = projCx[i];
        let my = projCy[i];
        if (mirrorSide === 'bottom') {
          const d = Math.max(0, seam - projCy[i]);
          const ripple = animAmp > 0 ? Math.sin(d * 0.14 - elapsed * animRate * 2.1) * (1.2 + d * 0.03) * animAmp : 0;
          mx = projCx[i] + ripple;
          my = seam + 4 + d * mScale;
        } else if (mirrorSide === 'top') {
          const d = Math.max(0, projCy[i] - seam);
          const ripple = animAmp > 0 ? Math.sin(d * 0.14 - elapsed * animRate * 2.1) * (1.2 + d * 0.03) * animAmp : 0;
          mx = projCx[i] + ripple;
          my = seam - 4 - d * mScale;
        } else if (mirrorSide === 'right') {
          const d = Math.max(0, seam - projCx[i]);
          const ripple = animAmp > 0 ? Math.sin(d * 0.14 - elapsed * animRate * 2.1) * (1.2 + d * 0.03) * animAmp : 0;
          mx = seam + 4 + d * mScale;
          my = projCy[i] + ripple;
        } else {
          const d = Math.max(0, projCx[i] - seam);
          const ripple = animAmp > 0 ? Math.sin(d * 0.14 - elapsed * animRate * 2.1) * (1.2 + d * 0.03) * animAmp : 0;
          mx = seam - 4 - d * mScale;
          my = projCy[i] + ripple;
        }
        appendShapePath(ctx, shape, mx, my, projRad[i] * 0.92, particles[i]);
      }
      if (isStroked) ctx.stroke();
      else ctx.fill();
    }

    // Smooth atmospheric fade dissolving reflection into the background
    let grad: CanvasGradient;
    if (mirrorSide === 'bottom') {
      grad = ctx.createLinearGradient(0, seam, 0, height);
    } else if (mirrorSide === 'top') {
      grad = ctx.createLinearGradient(0, seam, 0, 0);
    } else if (mirrorSide === 'right') {
      grad = ctx.createLinearGradient(seam, 0, width, 0);
    } else {
      grad = ctx.createLinearGradient(seam, 0, 0, 0);
    }
    const nearFade = Math.max(0.06, 0.42 - mirrorOpacity * 0.34);
    grad.addColorStop(0, `rgba(${rb}, ${gb}, ${bb}, ${nearFade.toFixed(3)})`);
    grad.addColorStop(0.7, `rgba(${rb}, ${gb}, ${bb}, ${(0.72 - mirrorOpacity * 0.22).toFixed(3)})`);
    grad.addColorStop(1, `rgba(${rb}, ${gb}, ${bb}, 0.98)`);
    ctx.globalAlpha = 1;
    ctx.fillStyle = grad;
    ctx.fillRect(layout.mirrorX, layout.mirrorY, layout.mirrorW, layout.mirrorH);
    ctx.restore();

    // Subtle mirror horizon hairline
    ctx.save();
    ctx.strokeStyle = colors.dotSecondary;
    ctx.globalAlpha = 0.18;
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (layout.seamAxis === 'horizontal') {
      ctx.moveTo(width * 0.08, seam + 0.5);
      ctx.lineTo(width * 0.92, seam + 0.5);
    } else {
      ctx.moveTo(seam + 0.5, height * 0.08);
      ctx.lineTo(seam + 0.5, height * 0.92);
    }
    ctx.stroke();
    ctx.restore();
  }

  ctx.globalAlpha = 1;
}

/**
 * High-detail client-side image -> halftone density converter (zero AI, zero uploads).
 * Features:
 * - High-resolution aspect-preserving centered square buffer (default 224x224)
 * - Perceptual luminance (Rec. 709) with alpha compositing
 * - Auto background polarity detection + optional invert toggle
 * - 2nd-98th percentile contrast normalization for crisp tonal range
 * - Sobel edge-preservation & micro-detail boost for razor-sharp features
 */
export function extractCustomFieldFromImage(
  img: HTMLImageElement,
  label: string,
  options: ImageProcessOptions = {}
): CustomFieldData {
  const maxDim = Math.max(64, Math.min(256, options.maxDim ?? 224));
  const edgeBoost = Math.max(0, Math.min(1, options.edgeBoost ?? 0.38));
  const autoContrast = options.autoContrast ?? true;

  const natW = Math.max(1, img.naturalWidth || img.width || maxDim);
  const natH = Math.max(1, img.naturalHeight || img.height || maxDim);
  const padFrac = 0.04;
  const inner = maxDim * (1 - padFrac * 2);
  const fitScale = Math.min(inner / natW, inner / natH);
  const drawW = Math.max(1, Math.round(natW * fitScale));
  const drawH = Math.max(1, Math.round(natH * fitScale));
  const offX = Math.floor((maxDim - drawW) * 0.5);
  const offY = Math.floor((maxDim - drawH) * 0.5);

  const canvas = document.createElement('canvas');
  canvas.width = maxDim;
  canvas.height = maxDim;
  const ctx = canvas.getContext('2d');
  const values = new Float32Array(maxDim * maxDim);

  if (!ctx) {
    return { width: maxDim, height: maxDim, values, label };
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, maxDim, maxDim);
  ctx.drawImage(img, offX, offY, drawW, drawH);

  const rawRgba = ctx.getImageData(0, 0, maxDim, maxDim).data;
  const lumArr = new Float32Array(maxDim * maxDim);
  const maskArr = new Uint8Array(maxDim * maxDim);

  // Detect border brightness to auto-handle light-on-dark images faithfully
  let borderLumSum = 0;
  let borderCount = 0;

  for (let y = 0; y < maxDim; y++) {
    for (let x = 0; x < maxDim; x++) {
      const idx = y * maxDim + x;
      const inBounds = x >= offX && x < offX + drawW && y >= offY && y < offY + drawH;
      if (!inBounds) {
        lumArr[idx] = 1;
        continue;
      }
      maskArr[idx] = 1;
      const r = rawRgba[idx * 4];
      const g = rawRgba[idx * 4 + 1];
      const b = rawRgba[idx * 4 + 2];
      const a = rawRgba[idx * 4 + 3] / 255;
      // Composite transparent pixels onto white paper
      const compR = r * a + 255 * (1 - a);
      const compG = g * a + 255 * (1 - a);
      const compB = b * a + 255 * (1 - a);
      const lum = (0.2126 * compR + 0.7152 * compG + 0.0722 * compB) / 255;
      lumArr[idx] = lum;

      if (x <= offX + 2 || x >= offX + drawW - 3 || y <= offY + 2 || y >= offY + drawH - 3) {
        borderLumSum += lum;
        borderCount++;
      }
    }
  }

  const avgBorderLum = borderCount > 0 ? borderLumSum / borderCount : 1;
  const autoDarkBg = avgBorderLum < 0.32;
  const invert = options.invert ? !autoDarkBg : autoDarkBg;

  // Build initial tonal darkness buffer (ink density 0..1)
  const tone = new Float32Array(maxDim * maxDim);
  const histogram = new Uint32Array(256);
  let activeCount = 0;

  for (let i = 0; i < maxDim * maxDim; i++) {
    if (!maskArr[i]) continue;
    const d = invert ? lumArr[i] : 1 - lumArr[i];
    tone[i] = d;
    const bin = Math.min(255, Math.max(0, Math.round(d * 255)));
    histogram[bin]++;
    activeCount++;
  }

  // Percentile auto-contrast stretch (2nd -> 98th percentile)
  let pLow = 0.02;
  let pHigh = 0.98;
  if (autoContrast && activeCount > 64) {
    const lowTarget = activeCount * 0.02;
    const highTarget = activeCount * 0.98;
    let cum = 0;
    for (let b = 0; b < 256; b++) {
      cum += histogram[b];
      if (cum >= lowTarget) {
        pLow = b / 255;
        break;
      }
    }
    cum = 0;
    for (let b = 0; b < 256; b++) {
      cum += histogram[b];
      if (cum >= highTarget) {
        pHigh = b / 255;
        break;
      }
    }
    if (pHigh - pLow < 0.16) {
      pLow = 0;
      pHigh = 1;
    }
  } else {
    pLow = 0;
    pHigh = 1;
  }

  const invRange = 1 / Math.max(0.05, pHigh - pLow);
  const stretched = new Float32Array(maxDim * maxDim);
  for (let i = 0; i < maxDim * maxDim; i++) {
    if (!maskArr[i]) continue;
    const norm = Math.max(0, Math.min(1, (tone[i] - pLow) * invRange));
    // Gentle S-curve preserves delicate skin midtones & shadow detail
    stretched[i] = norm < 0.03 ? 0 : norm * norm * (3 - 2 * norm) * 0.3 + norm * 0.7;
  }

  // Sobel edge enhancement + subtle unsharp detail sharpening
  for (let y = 1; y < maxDim - 1; y++) {
    for (let x = 1; x < maxDim - 1; x++) {
      const idx = y * maxDim + x;
      if (!maskArr[idx]) continue;

      const c = stretched[idx];
      if (edgeBoost <= 0.005) {
        values[idx] = c;
        continue;
      }

      const tl = stretched[(y - 1) * maxDim + (x - 1)];
      const tc = stretched[(y - 1) * maxDim + x];
      const tr = stretched[(y - 1) * maxDim + (x + 1)];
      const ml = stretched[y * maxDim + (x - 1)];
      const mr = stretched[y * maxDim + (x + 1)];
      const bl = stretched[(y + 1) * maxDim + (x - 1)];
      const bc = stretched[(y + 1) * maxDim + x];
      const br = stretched[(y + 1) * maxDim + (x + 1)];

      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      const edge = Math.min(1, Math.hypot(gx, gy) * 0.42);
      const blur = (tc + bc + ml + mr) * 0.25;
      const sharp = c + (c - blur) * (0.45 + edgeBoost * 0.75);

      const combined = sharp * (1 - edgeBoost * 0.16) + edge * edgeBoost * 0.55;
      values[idx] = combined < 0.04 ? 0 : Math.min(1, Math.max(0, combined));
    }
  }

  return { width: maxDim, height: maxDim, values, label };
}
