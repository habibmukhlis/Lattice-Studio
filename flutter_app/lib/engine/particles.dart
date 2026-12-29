import 'dart:math' as math;

import 'density_fields.dart';
import 'types.dart';

int _imul32(int a, int b) =>
    ((a & 0xFFFFFFFF) * (b & 0xFFFFFFFF)).toSigned(32);

double _hypot2(double x, double y) => math.sqrt(x * x + y * y);

double _hypot3(double x, double y, double z) =>
    math.sqrt(x * x + y * y + z * z);

/// Fast deterministic PRNG (Mulberry32) so seeds always reproduce exact art.
double Function() createRng(int seed) {
  var state = seed & 0xFFFFFFFF;
  return () {
    state = (state + 0x6D2B79F5) & 0xFFFFFFFF;
    var t = _imul32(state ^ (state >> 15), 1 | state);
    t = (t + _imul32(t ^ ((t & 0xFFFFFFFF) >> 7), 61 | t)) ^ t;
    final u = (t ^ ((t & 0xFFFFFFFF) >> 14)) & 0xFFFFFFFF;
    return u / 4294967296.0;
  };
}

/// Generates a deterministic array of halftone / stipple particles spanning
/// `[-1, 1]` with density-controlled sampling, surface elevation (`baseZ`),
/// local normals, and precomputed organic scatter targets.
List<Particle> buildParticles(
  ArtConfig config,
  double width,
  double height, {
  CustomFieldData? customField,
  int maxParticles = 18000,
}) {
  final safeW = math.max(120.0, width);
  final safeH = math.max(120.0, height);

  final densityFactor = config.density.clamp(0.25, 2.4).toDouble();
  var step = math.max(2.6, config.spacing / math.sqrt(densityFactor));
  var cols = (safeW / step).floor();
  var rows = (safeH / step).floor();

  if (cols * rows > maxParticles * 1.65) {
    final scale = math.sqrt((cols * rows) / (maxParticles * 1.65));
    step *= scale;
    cols = math.max(16, (safeW / step).floor());
    rows = math.max(16, (safeH / step).floor());
  }

  final rawThreshold = math.max(0.015, 0.055 - densityFactor * 0.02);

  var particles = <Particle>[];
  const maxPasses = 4;
  for (var pass = 0; pass < maxPasses; pass++) {
    final passRng = createRng(config.seed);
    final normEps = 2.0 / math.max(24, math.min(cols, rows));
    final current = <Particle>[];

    for (var row = 0; row < rows; row++) {
      final ny = ((row + 0.5) / rows) * 2 - 1;
      for (var col = 0; col < cols; col++) {
        final nx = ((col + 0.5) / cols) * 2 - 1;
        final raw =
            evaluateDensity(config.preset, nx, ny, config.seed, customField);
        if (raw <= rawThreshold) continue;

        final density = raw.clamp(0.001, 1.0).toDouble();
        final rCull = passRng();
        final cullThresh = math.max(0.08, 0.22 - densityFactor * 0.06);
        if (density < cullThresh &&
            rCull > density * (3.6 + densityFactor * 1.8)) {
          continue;
        }

        final dxR = evaluateDensity(
          config.preset,
          nx + normEps,
          ny,
          config.seed,
          customField,
        );
        final dxL = evaluateDensity(
          config.preset,
          nx - normEps,
          ny,
          config.seed,
          customField,
        );
        final dyD = evaluateDensity(
          config.preset,
          nx,
          ny + normEps,
          config.seed,
          customField,
        );
        final dyU = evaluateDensity(
          config.preset,
          nx,
          ny - normEps,
          config.seed,
          customField,
        );
        final gx = (dxL - dxR) * 2.2;
        final gy = (dyU - dyD) * 2.2;
        final gLen = _hypot3(gx, gy, 1.0);

        final radialLift = math.max(0.0, 1 - _hypot2(nx, ny) * 0.72) * 0.26;
        final baseZ =
            (density * 0.86 + radialLift - 0.14).clamp(-0.2, 1.0).toDouble();

        final angle = passRng() * math.pi * 2;
        final spreadMag = (0.04 + math.pow(passRng(), 0.72) * 0.24) *
            (1.18 - density * 0.45);
        final radialBoost = _hypot2(nx, ny) * 0.075;
        final scatterX =
            math.cos(angle) * spreadMag + nx * radialBoost * passRng();
        final scatterY = math.sin(angle) * spreadMag +
            ny * radialBoost * passRng() -
            passRng() * 0.035;

        final tintMix =
            (1 - density * 0.9 + (passRng() - 0.5) * 0.35).clamp(0.0, 1.0);
        final baseTone = tintMix * 0.72;
        current.add(
          Particle(
            baseX: nx,
            baseY: ny,
            scatterX: scatterX,
            scatterY: scatterY,
            density: density,
            phase: passRng() * math.pi * 2,
            jitter: passRng(),
            tintMix: tintMix,
            baseZ: baseZ,
            normalX: gx / gLen,
            normalY: gy / gLen,
            grainScale: 0.58 + passRng() * 0.65,
            poseX: nx,
            poseY: ny,
            poseAlpha: 1.0,
            tone: baseTone,
            baseTone: baseTone,
            heat: 0.0,
            wait: 0.0,
            shown: 1.0,
          ),
        );
      }
    }

    if (current.length <= maxParticles || pass == maxPasses - 1) {
      particles = current;
      break;
    }

    final scale = math.sqrt(current.length / maxParticles) * 1.04;
    step *= scale;
    cols = math.max(16, (safeW / step).floor());
    rows = math.max(16, (safeH / step).floor());
  }

  if (particles.length > maxParticles) {
    return List<Particle>.generate(
      maxParticles,
      (i) => particles[(i * particles.length / maxParticles).floor()],
    );
  }

  return particles;
}

double _pulseBump(double dist, double width) {
  final d = dist / width;
  return d.abs() > 3 ? 0 : math.exp(-d * d);
}

/// Returns concise choreography metadata for any Art Form preset or custom design.
({String animationName, String introName}) getParticleChoreographyMeta(
  PresetId preset, {
  bool hasCustomField = false,
}) {
  if (hasCustomField) {
    return (
      animationName: 'Relief breath · Light sweep',
      introName: 'Radial spiral assemble',
    );
  }
  switch (preset) {
    case PresetId.topographicRipple:
      return (
        animationName: 'Contour ridge sweep · Peak pulse',
        introName: 'Elevation strata rise',
      );
    case PresetId.orbitalLattice:
      return (
        animationName: 'Tilted disk orbit · Core wave',
        introName: 'Orbital swirl gather',
      );
    case PresetId.waveInterference:
      return (
        animationName: 'Standing wave breathe · Node glow',
        introName: 'Three-node convergence',
      );
    case PresetId.constellationFlow:
      return (
        animationName: 'Ribbon drift · Light stream',
        introName: 'Streams sweep from margins',
      );
    case PresetId.voronoiStipple:
      return (
        animationName: 'Facet breathe · Mineral pulse',
        introName: 'Cell facets burst & lock',
      );
  }
}

/// Signature scene-specific kinetic pose. When `t == 0`, every particle rests
/// strictly at its clean base coordinates.
void poseParticles(
  List<Particle> particles,
  PresetId preset,
  double t, {
  bool hasCustomField = false,
}) {
  final count = particles.length;
  final active = t != 0;

  if (hasCustomField) {
    final wavePos = active ? (t * 0.62) % 1.95 : -10.0;
    final breath = active ? 1 + math.sin(t * 1.15) * 0.022 : 1.0;
    for (var i = 0; i < count; i++) {
      final p = particles[i];
      final baseTone = p.baseTone ?? p.tintMix * 0.72;
      if (!active) {
        p.poseX = p.baseX;
        p.poseY = p.baseY;
        p.tone = baseTone;
        p.poseAlpha = 1;
        continue;
      }
      final dist = _hypot2(p.baseX, p.baseY);
      final lit = _pulseBump(dist - wavePos, 0.22);
      p.poseX = p.baseX * breath;
      p.poseY = p.baseY * breath + math.sin(t * 0.95 + p.baseX * 1.6) * 0.012;
      p.tone = math.max(baseTone, lit);
      p.poseAlpha = 0.84 + 0.16 * lit;
    }
    return;
  }

  switch (preset) {
    case PresetId.topographicRipple:
      final scanY = active ? 1.15 - ((t * 0.55) % 2.4) : -10.0;
      for (var i = 0; i < count; i++) {
        final p = particles[i];
        final baseTone = p.baseTone ?? p.tintMix * 0.72;
        if (!active) {
          p.poseX = p.baseX;
          p.poseY = p.baseY;
          p.tone = baseTone;
          p.poseAlpha = 1;
          continue;
        }
        final lift = math.sin(t * 1.2 - p.baseZ * 4.2) * 0.018 * p.density;
        final lit = _pulseBump(p.baseY - scanY + p.baseZ * 0.25, 0.2);
        p.poseX = p.baseX + math.sin(t * 0.75 + p.baseY * 2.2) * 0.008;
        p.poseY = p.baseY - lift;
        p.tone = math.max(baseTone * 0.75, lit);
        p.poseAlpha = 0.78 + 0.22 * lit;
      }
      break;

    case PresetId.orbitalLattice:
      const tilt = 0.48;
      final tc = math.cos(tilt);
      final ts = math.sin(tilt);
      final turn = active ? t * 0.16 : 0.0;
      final turnCos = math.cos(turn);
      final turnSin = math.sin(turn);
      final squash = 0.54 + (active ? 0.04 * math.sin(t * 0.35) : 0.0);
      final light = active ? (t * 0.48) % 1.4 : -10.0;
      for (var i = 0; i < count; i++) {
        final p = particles[i];
        final baseTone = p.baseTone ?? p.tintMix * 0.72;
        if (!active) {
          p.poseX = p.baseX;
          p.poseY = p.baseY;
          p.tone = baseTone;
          p.poseAlpha = 1;
          continue;
        }
        final fx = p.baseX * tc + p.baseY * ts;
        final fy = (p.baseY * tc - p.baseX * ts) / 0.54;
        final fromCore = _hypot2(fx, fy);
        final along = fx * turnCos - fy * turnSin;
        final across = (fx * turnSin + fy * turnCos) * squash;
        p.poseX = along * tc - across * ts;
        p.poseY = along * ts + across * tc;
        final lit = _pulseBump(fromCore - light, 0.16) * 0.75;
        final core = (1.05 - fromCore * 1.4).clamp(0.0, 1.0);
        final twinkle = i % 7 == 0 ? 0.22 * math.sin(t * 2.4 + i) : 0.0;
        p.tone = math.max(core * 0.85, lit);
        p.poseAlpha = (0.74 + core * 0.2 + lit * 0.22 + twinkle).clamp(0.28, 1.0);
      }
      break;

    case PresetId.waveInterference:
      final pulseR = active ? (t * 0.6) % 1.85 : -10.0;
      for (var i = 0; i < count; i++) {
        final p = particles[i];
        final baseTone = p.baseTone ?? p.tintMix * 0.72;
        if (!active) {
          p.poseX = p.baseX;
          p.poseY = p.baseY;
          p.tone = baseTone;
          p.poseAlpha = 1;
          continue;
        }
        final d1 = _hypot2(p.baseX + 0.38, p.baseY + 0.28);
        final d2 = _hypot2(p.baseX - 0.42, p.baseY + 0.16);
        final d3 = _hypot2(p.baseX - 0.02, p.baseY - 0.42);
        final harmonic = (math.sin(d1 * 18 - t * 2.1) +
                math.sin(d2 * 18 - t * 1.85) +
                math.sin(d3 * 16 - t * 1.95)) /
            3.0;
        final radial = harmonic * 0.018;
        final normD = math.max(0.05, _hypot2(p.baseX, p.baseY));
        p.poseX = p.baseX + (p.baseX / normD) * radial;
        p.poseY = p.baseY + (p.baseY / normD) * radial;
        final lit = math.max(
          _pulseBump(d1 - pulseR, 0.14),
          math.max(
            _pulseBump(d2 - pulseR * 0.9, 0.14),
            _pulseBump(d3 - pulseR * 1.05, 0.14),
          ),
        );
        p.tone = math.max(baseTone * 0.65, lit);
        p.poseAlpha = 0.72 + 0.28 * math.max(0.0, math.max(0.5 + 0.5 * harmonic, lit));
      }
      break;

    case PresetId.constellationFlow:
      final sweepX = active ? -1.2 + ((t * 0.85) % 2.4) : -10.0;
      for (var i = 0; i < count; i++) {
        final p = particles[i];
        final baseTone = p.baseTone ?? p.tintMix * 0.72;
        if (!active) {
          p.poseX = p.baseX;
          p.poseY = p.baseY;
          p.tone = baseTone;
          p.poseAlpha = 1;
          continue;
        }
        final wave = math.sin(t * 1.35 + p.baseX * 3.1 + p.baseY * 1.4) * 0.026;
        final flowX = math.cos(t * 0.9 + p.baseY * 2.5) * 0.012;
        final lit = _pulseBump(p.baseX - sweepX + p.baseY * 0.18, 0.22);
        p.poseX = p.baseX + flowX;
        p.poseY = p.baseY + wave;
        p.tone = math.max(baseTone * 0.7, lit);
        p.poseAlpha = 0.78 + 0.22 * lit;
      }
      break;

    case PresetId.voronoiStipple:
      final pulseR = active ? (t * 0.52) % 1.45 : -10.0;
      for (var i = 0; i < count; i++) {
        final p = particles[i];
        final baseTone = p.baseTone ?? p.tintMix * 0.72;
        if (!active) {
          p.poseX = p.baseX;
          p.poseY = p.baseY;
          p.tone = baseTone;
          p.poseAlpha = 1;
          continue;
        }
        final dist = _hypot2(p.baseX, p.baseY);
        final lit = _pulseBump(dist - pulseR, 0.18);
        final scale = 1 + math.sin(t * 1.15 - dist * 2.4) * 0.018;
        p.poseX = p.baseX * scale;
        p.poseY = p.baseY * scale;
        p.tone = math.max(baseTone * 0.72, lit);
        p.poseAlpha = 0.8 + 0.2 * lit;
      }
      break;
  }
}

/// Triggers a choreographed staggered entrance transition matching the Braille
/// Dot Collection.
void triggerParticleIntro(
  List<Particle> particles,
  PresetId preset, {
  bool hasCustomField = false,
}) {
  final count = particles.length;
  for (var i = 0; i < count; i++) {
    final p = particles[i];
    final x = p.baseX;
    final y = p.baseY;
    final q = p.jitter;
    var sx = x * 1.25 - y * 0.7;
    var sy = y * 1.25 + x * 0.7;
    var delay = _hypot2(x, y) * 0.38;

    if (!hasCustomField) {
      switch (preset) {
        case PresetId.topographicRipple:
          sx = x * 0.94;
          sy = 1.18;
          delay = (1 - p.baseZ) * 0.42 + q * 0.08;
          break;
        case PresetId.orbitalLattice:
          final ang = math.atan2(y, x) + 1.5;
          final r = _hypot2(x, y) * 1.38 + 0.18;
          sx = math.cos(ang) * r;
          sy = math.sin(ang) * r;
          delay = _hypot2(x, y) * 0.42;
          break;
        case PresetId.waveInterference:
          final d1 = _hypot2(x + 0.38, y + 0.28);
          final d2 = _hypot2(x - 0.42, y + 0.16);
          final d3 = _hypot2(x - 0.02, y - 0.42);
          final minD = math.min(d1, math.min(d2, d3));
          final cx = minD == d1 ? -0.38 : (minD == d2 ? 0.42 : 0.02);
          final cy = minD == d1 ? -0.28 : (minD == d2 ? -0.16 : 0.42);
          sx = cx + (x - cx) * 0.12;
          sy = cy + (y - cy) * 0.12;
          delay = minD * 0.55;
          break;
        case PresetId.constellationFlow:
          sx = x < 0 ? -1.25 : 1.25;
          sy = y * 0.86;
          delay = (1 - x.abs()) * 0.42 + q * 0.06;
          break;
        case PresetId.voronoiStipple:
          final dist = math.max(0.08, _hypot2(x, y));
          sx = x + (x / dist) * (0.28 + q * 0.42);
          sy = y + (y / dist) * (0.28 + q * 0.42);
          delay = q * 0.22;
          break;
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

/// Advances particle spring physics, 3D z-ripples, damped parallax tilt,
/// and touch interactions by [dt] seconds (in-place mutation).
void stepParticles(
  List<Particle> particles,
  PointerState pointer,
  ArtConfig config,
  double canvasWidth,
  double canvasHeight,
  double dt,
  double elapsed, {
  bool hasCustomField = false,
}) {
  final safeDt = dt.clamp(0.001, 0.05).toDouble();
  final minDim = math.max(100.0, math.min(canvasWidth, canvasHeight));
  final touchRadiusN = (config.touchRadius / minDim) * 2;
  final radiusSq = touchRadiusN * touchRadiusN;

  final stiffness = config.springStiffness * 68;
  final damping = math.exp(-5.6 * safeDt);
  final cooling = math.exp(-2.6 * safeDt);
  final appearing = math.min(1.0, safeDt * 5.2);
  final strength = config.touchStrength * 0.92;
  final hasBurst = pointer.burst > 0.01;
  final burstR = touchRadiusN * 1.45;
  final burstRSq = burstR * burstR;
  final dispersal = config.dispersal;
  final waveSpeed = math.max(0.0, config.waveSpeed);
  final animAmp = math.min(1.0, waveSpeed * 0.5);
  final animRate = animAmp > 0 ? 0.35 + animAmp * 1.15 : 0.0;

  poseParticles(
    particles,
    config.preset,
    animAmp > 0 ? elapsed * animRate : 0.0,
    hasCustomField: hasCustomField,
  );

  final waves = pointer.waves;
  if (waves.isNotEmpty) {
    for (var w = waves.length - 1; w >= 0; w--) {
      waves[w].radius += 2.65 * safeDt;
      if (waves[w].radius > 2.6) {
        waves.removeAt(w);
      }
    }
  }
  final hasWaves = waves.isNotEmpty;
  final reaction = config.touchReaction;
  final waveBand = switch (reaction) {
    TouchReaction.ripple => 0.34,
    TouchReaction.pulse => 0.38,
    TouchReaction.wave || TouchReaction.scatter => 0.2,
  };
  final waveForce = switch (reaction) {
        TouchReaction.pulse => 7.2,
        TouchReaction.ripple => 9.6,
        TouchReaction.scatter => 12.2,
        TouchReaction.wave => 11.5,
      } *
      strength;

  final targetTiltX = config.tilt3d && pointer.active
      ? pointer.nx * 0.95
      : (config.tilt3d && config.depth3d > 0.05 && animAmp > 0
          ? math.sin(elapsed * animRate * 0.55) * 0.34 * animAmp
          : 0.0);
  final targetTiltY = config.tilt3d && pointer.active
      ? pointer.ny * 0.85
      : (config.tilt3d && config.depth3d > 0.05 && animAmp > 0
          ? math.cos(elapsed * animRate * 0.44) * 0.24 * animAmp
          : 0.0);
  final tiltLerp = 1 - math.exp(-5.5 * safeDt);
  pointer.tiltX += (targetTiltX - pointer.tiltX) * tiltLerp;
  pointer.tiltY += (targetTiltY - pointer.tiltY) * tiltLerp;

  final waveAmpXY = animAmp * (0.002 + dispersal * 0.015);
  final waveAmpZ = config.depth3d > 0.05 ? animAmp * 0.08 * config.depth3d : 0.0;

  for (var i = 0; i < particles.length; i++) {
    final p = particles[i];
    final wait = p.wait ?? 0;
    if (wait > 0) {
      p.wait = math.max(0.0, wait - safeDt);
      continue;
    }
    final prevShown = p.shown ?? 1.0;
    if (prevShown < 1.0) {
      p.shown = math.min(1.0, prevShown + (1.0 - prevShown) * appearing);
    }
    final prevHeat = p.heat ?? 0.0;
    if (prevHeat > 0.002) {
      p.heat = prevHeat * cooling;
    } else if (prevHeat != 0.0) {
      p.heat = 0.0;
    }

    final driftWaveX = animAmp > 0 && dispersal > 0.05
        ? math.sin(elapsed * animRate * 1.1 + p.phase + p.baseY * 2.2) * waveAmpXY
        : 0.0;
    final driftWaveY = animAmp > 0 && dispersal > 0.05
        ? math.cos(elapsed * animRate * 0.9 + p.phase * 1.3 + p.baseX * 1.8) *
            waveAmpXY
        : 0.0;
    final driftWaveZ = waveAmpZ > 0
        ? math.sin(
                elapsed * animRate * 1.0 + p.phase + p.baseX * 2.0 + p.baseY * 1.6) *
            waveAmpZ
        : 0.0;

    final restX = p.poseX ?? p.baseX;
    final restY = p.poseY ?? p.baseY;
    final targetX = p.scatterX * dispersal + driftWaveX;
    final targetY = p.scatterY * dispersal + driftWaveY;
    final targetZ = (p.jitter - 0.5) * 0.55 * dispersal + driftWaveZ;

    final curX = restX + p.offsetX;
    final curY = restY + p.offsetY;

    final pullScale = 0.85 + p.jitter * 0.42;
    var ax = (targetX - p.offsetX) * stiffness * pullScale;
    var ay = (targetY - p.offsetY) * stiffness * pullScale;
    var az = (targetZ - p.offsetZ) * stiffness;

    if (pointer.active) {
      final dx = curX - pointer.nx;
      final dy = curY - pointer.ny;
      final distSq = dx * dx + dy * dy;
      if (distSq < radiusSq && distSq > 1e-6) {
        final dist = math.sqrt(distSq);
        final falloff = 1 - dist / touchRadiusN;
        final falloffSq = falloff * falloff;
        final ux = dx / dist;
        final uy = dy / dist;

        final nextHeat = math.min(1.4, falloff * 1.35);
        if (nextHeat > (p.heat ?? 0)) p.heat = nextHeat;

        if (config.touchMode == TouchMode.repel) {
          final force = falloffSq * strength * 4.4;
          ax += ux * force;
          ay += uy * force;
          az += falloffSq * strength * 2.2;
        } else if (config.touchMode == TouchMode.attract) {
          final force = falloffSq * strength * 3.1;
          ax -= ux * force;
          ay -= uy * force;
          az += falloffSq * strength * 2.8;
        } else {
          final swirl = (p.jitter - 0.5) * 2.6;
          final force = falloffSq * strength * 5.1;
          ax +=
              (ux * 0.85 - uy * swirl * 0.45) * force + pointer.vx * falloff * 0.35;
          ay +=
              (uy * 0.85 + ux * swirl * 0.45) * force + pointer.vy * falloff * 0.35;
          az += falloffSq * strength * 3.2 * (p.jitter > 0.35 ? 1 : -0.6);
        }
      }
    }

    if (hasWaves) {
      for (var w = 0; w < waves.length; w++) {
        final wave = waves[w];
        if (wave.radius < 0) continue;
        final dx = curX - wave.x;
        final dy = curY - wave.y;
        final dist = _hypot2(dx, dy);
        final delta = dist - wave.radius;
        final off = delta.abs();
        if (off < waveBand && dist > 1e-4) {
          final env = (1 - off / waveBand) * wave.power;
          final ux = dx / dist;
          final uy = dy / dist;
          if (reaction == TouchReaction.ripple) {
            final osc = math.sin((delta / waveBand) * math.pi * 2.5);
            ax += ux * osc * env * waveForce;
            ay += uy * osc * env * waveForce;
            az += osc * env * 4.8 * strength;
            final wHeat = env * 0.9;
            if (wHeat > (p.heat ?? 0)) p.heat = wHeat;
          } else if (reaction == TouchReaction.pulse) {
            ax += ux * env * waveForce;
            ay += uy * env * waveForce;
            az += env * 7.0 * strength;
            final wHeat = env * 1.2;
            if (wHeat > (p.heat ?? 0)) p.heat = wHeat;
          } else if (reaction == TouchReaction.scatter) {
            final spread = 0.55 + p.jitter * 0.9;
            final swirl = (p.jitter - 0.5) * 1.8;
            ax += (ux - uy * swirl * 0.35) * env * waveForce * spread;
            ay += (uy + ux * swirl * 0.35) * env * waveForce * spread;
            az += env * 4.6 * strength * (p.jitter > 0.4 ? 1 : -0.5);
            final wHeat = env * 1.0;
            if (wHeat > (p.heat ?? 0)) p.heat = wHeat;
          } else {
            ax += ux * env * waveForce;
            ay += uy * env * waveForce;
            az += env * 4.2 * strength;
            final wHeat = env * 0.95;
            if (wHeat > (p.heat ?? 0)) p.heat = wHeat;
          }
        }
      }
    }

    if (hasBurst &&
        (reaction == TouchReaction.scatter || reaction == TouchReaction.pulse)) {
      final bx = curX - pointer.burstX;
      final by = curY - pointer.burstY;
      final bSq = bx * bx + by * by;
      if (bSq < burstRSq && bSq > 1e-6) {
        final bDist = math.sqrt(bSq);
        final bFalloff = (1 - bDist / burstR) * pointer.burst;
        if (reaction == TouchReaction.pulse) {
          final impulse = bFalloff * strength * 3.1;
          p.vx += (bx / bDist) * impulse * safeDt * 14;
          p.vy += (by / bDist) * impulse * safeDt * 14;
          p.vz += bFalloff * strength * 6.8 * safeDt * 16;
          if (bFalloff * 1.25 > (p.heat ?? 0)) {
            p.heat = math.min(1.4, bFalloff * 1.25);
          }
        } else {
          final randSpread = 0.55 + p.jitter * 0.9;
          final impulse = bFalloff * strength * 6.8 * randSpread;
          p.vx += (bx / bDist) * impulse * safeDt * 18;
          p.vy += (by / bDist) * impulse * safeDt * 18;
          p.vz += bFalloff * strength * 5.2 * safeDt * 16;
          if (bFalloff * 1.1 > (p.heat ?? 0)) {
            p.heat = math.min(1.3, bFalloff * 1.1);
          }
        }
      }
    }

    p.vx = (p.vx + ax * safeDt) * damping;
    p.vy = (p.vy + ay * safeDt) * damping;
    p.vz = (p.vz + az * safeDt) * damping;
    p.offsetX = (p.offsetX + p.vx * safeDt).clamp(-1.2, 1.2).toDouble();
    p.offsetY = (p.offsetY + p.vy * safeDt).clamp(-1.2, 1.2).toDouble();
    p.offsetZ = (p.offsetZ + p.vz * safeDt).clamp(-1.2, 1.2).toDouble();
  }

  if (pointer.burst > 0) {
    pointer.burst = math.max(0.0, pointer.burst - safeDt * 3.4);
  }
}

/// Parses a `#RGB` or `#RRGGBB` hex color string into integer RGB channels.
({int r, int g, int b}) parseHexRgb(String hex) {
  final clean = hex.replaceAll('#', '');
  final full = clean.length == 3
      ? clean.split('').map((c) => '$c$c').join()
      : clean.padRight(6, '0').substring(0, 6);
  final num = int.tryParse(full, radix: 16) ?? 0;
  return (r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255);
}

/// Linearly mixes two hex colors by factor [t] clamped to `[0, 1]`.
({int r, int g, int b}) mixHexRgb(String hexA, String hexB, double t) {
  final a = parseHexRgb(hexA);
  final b = parseHexRgb(hexB);
  final k = t <= 0 ? 0.0 : (t >= 1 ? 1.0 : t);
  return (
    r: (a.r + (b.r - a.r) * k).round(),
    g: (a.g + (b.g - a.g) * k).round(),
    b: (a.b + (b.b - a.b) * k).round(),
  );
}

/// Converts numeric RGB channels (0..255) into uppercase `#RRGGBB`.
String rgbToHex(num r, num g, num b) {
  String toHex(num v) =>
      v.round().clamp(0, 255).toRadixString(16).padLeft(2, '0');
  return '#${toHex(r)}${toHex(g)}${toHex(b)}'.toUpperCase();
}

class EffectiveColors {
  const EffectiveColors({
    required this.background,
    required this.dotPrimary,
    required this.dotSecondary,
  });

  final String background;
  final String dotPrimary;
  final String dotSecondary;
}

/// Normalizes the UI contrast slider value (neutral default 1.08 -> 1.0).
double computeContrastNorm([double contrast = 1.08]) {
  final safe = contrast.isFinite ? contrast : 1.08;
  return (safe / 1.08).clamp(0.45, 1.85).toDouble();
}

/// Centered photographic tonal contrast curve around midtone 0.5.
/// Never alters particle size/geometry; higher contrast deepens darks and lifts
/// highlights.
double applyContrastTone(double shade, [double contrast = 1.08]) {
  final c = computeContrastNorm(contrast);
  final clamped = shade.clamp(0.0, 1.0).toDouble();
  return ((clamped - 0.5) * c + 0.5).clamp(0.0, 1.0).toDouble();
}

/// Subtle relative exposure balance for particle scale (neutral default
/// 0.78 -> 1.0).
double computeScaleExposureFactor([double dotScale = 0.78]) {
  final safe = dotScale.isFinite ? dotScale : 0.78;
  final rel = (safe / 0.78).clamp(0.4, 1.6).toDouble();
  return (1.0 - (rel - 1.0) * 0.14).clamp(0.88, 1.08).toDouble();
}

/// Computes exposure alpha multiplier for both normal and inverted polarities.
double computeExposureAlpha(
  double baseAlpha, [
  double contrast = 1.08,
  double dotScale = 0.78,
]) {
  final c = computeContrastNorm(contrast);
  final contrastGain = (1.0 + (c - 1.0) * 0.78).clamp(0.48, 1.42).toDouble();
  final scaleMod = computeScaleExposureFactor(dotScale);
  return (baseAlpha * contrastGain * scaleMod).clamp(0.14, 1.0).toDouble();
}

List<double> _shiftRgbContrast(
  List<double> rgb,
  List<double> targetRgb,
  double amount,
) {
  return [
    (rgb[0] + (targetRgb[0] - rgb[0]) * amount).clamp(0.0, 255.0).toDouble(),
    (rgb[1] + (targetRgb[1] - rgb[1]) * amount).clamp(0.0, 255.0).toDouble(),
    (rgb[2] + (targetRgb[2] - rgb[2]) * amount).clamp(0.0, 255.0).toDouble(),
  ];
}

/// Resolves palette colors with high-contrast universal Invert polarity AND
/// direct contrast/exposure response in both normal and inverted modes.
EffectiveColors resolveEffectiveColors({
  required String background,
  required String dotPrimary,
  required String dotSecondary,
  bool invert = false,
  double contrast = 1.08,
}) {
  final bg = parseHexRgb(background);
  final p = parseHexRgb(dotPrimary);
  final s = parseHexRgb(dotSecondary);

  List<double> bgRgb;
  List<double> pRgb;
  List<double> sRgb;

  if (!invert) {
    bgRgb = [bg.r.toDouble(), bg.g.toDouble(), bg.b.toDouble()];
    pRgb = [p.r.toDouble(), p.g.toDouble(), p.b.toDouble()];
    sRgb = [s.r.toDouble(), s.g.toDouble(), s.b.toDouble()];
  } else {
    final bgLum = (0.2126 * bg.r + 0.7152 * bg.g + 0.0722 * bg.b) / 255.0;
    if (bgLum >= 0.45) {
      bgRgb = [p.r * 0.4 + 8, p.g * 0.42 + 10, p.b * 0.4 + 8];
      pRgb = [bg.r * 0.96 + 8, bg.g * 0.96 + 8, bg.b * 0.96 + 8];
      sRgb = [
        s.r * 0.56 + bg.r * 0.44,
        s.g * 0.56 + bg.g * 0.44,
        s.b * 0.56 + bg.b * 0.44,
      ];
    } else {
      bgRgb = [p.r * 0.96 + 10, p.g * 0.96 + 10, p.b * 0.96 + 10];
      pRgb = [bg.r * 0.8 + 6, bg.g * 0.8 + 6, bg.b * 0.8 + 6];
      sRgb = [
        s.r * 0.5 + bg.r * 0.5,
        s.g * 0.5 + bg.g * 0.5,
        s.b * 0.5 + bg.b * 0.5,
      ];
    }
  }

  final cNorm = computeContrastNorm(contrast);
  final delta = cNorm - 1.0;
  if (delta.abs() > 0.01) {
    final effBgLum =
        (0.2126 * bgRgb[0] + 0.7152 * bgRgb[1] + 0.0722 * bgRgb[2]) / 255.0;
    final isLightBg = effBgLum >= 0.45;
    if (delta > 0) {
      final amt = math.min(0.76, delta * 0.92);
      final bgPole = isLightBg
          ? const [255.0, 255.0, 255.0]
          : const [4.0, 6.0, 5.0];
      final inkPole = isLightBg
          ? const [6.0, 8.0, 7.0]
          : const [255.0, 255.0, 252.0];
      bgRgb = _shiftRgbContrast(bgRgb, bgPole, amt * 0.48);
      pRgb = _shiftRgbContrast(pRgb, inkPole, amt);
      sRgb = _shiftRgbContrast(sRgb, inkPole, amt * 0.34);
    } else {
      final amt = math.min(0.66, -delta * 1.18);
      final midGray = isLightBg
          ? const [208.0, 210.0, 206.0]
          : const [54.0, 58.0, 55.0];
      bgRgb = _shiftRgbContrast(bgRgb, midGray, amt * 0.24);
      pRgb = _shiftRgbContrast(pRgb, bgRgb, amt * 0.68);
      sRgb = _shiftRgbContrast(sRgb, bgRgb, amt * 0.52);
    }
  }

  return EffectiveColors(
    background: rgbToHex(bgRgb[0], bgRgb[1], bgRgb[2]),
    dotPrimary: rgbToHex(pRgb[0], pRgb[1], pRgb[2]),
    dotSecondary: rgbToHex(sRgb[0], sRgb[1], sRgb[2]),
  );
}

/// Convenience wrapper resolving colors directly from an [ArtConfig].
EffectiveColors resolveEffectiveColorsFromConfig(ArtConfig config) {
  return resolveEffectiveColors(
    background: config.background,
    dotPrimary: config.dotPrimary,
    dotSecondary: config.dotSecondary,
    invert: config.invert,
    contrast: config.contrast,
  );
}

enum SeamAxis { none, horizontal, vertical }

class MirrorLayout {
  const MirrorLayout({
    required this.drawX,
    required this.drawY,
    required this.drawW,
    required this.drawH,
    required this.mirrorX,
    required this.mirrorY,
    required this.mirrorW,
    required this.mirrorH,
    required this.seamAxis,
    required this.seamPos,
    required this.mirrorScale,
  });

  final double drawX;
  final double drawY;
  final double drawW;
  final double drawH;
  final double mirrorX;
  final double mirrorY;
  final double mirrorW;
  final double mirrorH;
  final SeamAxis seamAxis;
  final double seamPos;
  final double mirrorScale;
}

/// Computes aspect-preserving primary artwork bounds and reflection region for
/// any [MirrorSide].
MirrorLayout getMirrorLayout(
  double width,
  double height, [
  MirrorSide mirrorSide = MirrorSide.off,
]) {
  switch (mirrorSide) {
    case MirrorSide.bottom:
      final seamPos = height * 0.62;
      final drawW = width * 0.62;
      final drawH = seamPos;
      return MirrorLayout(
        drawX: (width - drawW) * 0.5,
        drawY: 0,
        drawW: drawW,
        drawH: drawH,
        mirrorX: 0,
        mirrorY: seamPos,
        mirrorW: width,
        mirrorH: height - seamPos,
        seamAxis: SeamAxis.horizontal,
        seamPos: seamPos,
        mirrorScale: 0.62,
      );
    case MirrorSide.top:
      final seamPos = height * 0.38;
      final drawH = height - seamPos;
      final drawW = width * 0.62;
      return MirrorLayout(
        drawX: (width - drawW) * 0.5,
        drawY: seamPos,
        drawW: drawW,
        drawH: drawH,
        mirrorX: 0,
        mirrorY: 0,
        mirrorW: width,
        mirrorH: seamPos,
        seamAxis: SeamAxis.horizontal,
        seamPos: seamPos,
        mirrorScale: 0.62,
      );
    case MirrorSide.right:
      final seamPos = width * 0.56;
      final drawW = seamPos;
      final drawH = height * 0.56;
      return MirrorLayout(
        drawX: 0,
        drawY: (height - drawH) * 0.5,
        drawW: drawW,
        drawH: drawH,
        mirrorX: seamPos,
        mirrorY: 0,
        mirrorW: width - seamPos,
        mirrorH: height,
        seamAxis: SeamAxis.vertical,
        seamPos: seamPos,
        mirrorScale: 0.78,
      );
    case MirrorSide.left:
      final seamPos = width * 0.44;
      final drawW = width - seamPos;
      final drawH = height * 0.56;
      return MirrorLayout(
        drawX: seamPos,
        drawY: (height - drawH) * 0.5,
        drawW: drawW,
        drawH: drawH,
        mirrorX: 0,
        mirrorY: 0,
        mirrorW: seamPos,
        mirrorH: height,
        seamAxis: SeamAxis.vertical,
        seamPos: seamPos,
        mirrorScale: 0.78,
      );
    case MirrorSide.off:
      return MirrorLayout(
        drawX: 0,
        drawY: 0,
        drawW: width,
        drawH: height,
        mirrorX: 0,
        mirrorY: 0,
        mirrorW: 0,
        mirrorH: 0,
        seamAxis: SeamAxis.none,
        seamPos: 0,
        mirrorScale: 0,
      );
  }
}
