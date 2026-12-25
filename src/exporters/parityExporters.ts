import { resolveEffectiveColors } from '../engine/particles';
import { ArtConfig, CustomFieldData, ExportFile, PresetId } from '../engine/types';
import {
  dartColorContrastHelpers,
  dartCustomDensityFn,
  dartPoseFn,
  encodeCustomFieldGrid,
  getExportMaxParticles,
  jsColorContrastHelpers,
  jsCustomDensityFn,
  jsPoseFn,
  kotlinColorContrastHelpers,
  kotlinCustomDensityFn,
  kotlinPoseFn,
  toExportPascal,
} from './exportHelpers';

function hexToKotlinColor(hex: string): string {
  const clean = hex.replace('#', '').toUpperCase().padStart(6, '0').slice(0, 6);
  return `Color(0xFF${clean})`;
}

function hexToXmlColor(hex: string): string {
  const clean = hex.replace('#', '').toUpperCase().padStart(6, '0').slice(0, 6);
  return `#FF${clean}`;
}

function kotlinPresetDensity(preset: PresetId): string {
  switch (preset) {
    case 'orbital-lattice':
      return `private fun evaluateDensity(nx: Float, ny: Float, seed: Int): Float {
    val angleOffset = (seed % 360) * PI.toFloat() / 180f
    val cosT = cos(0.42f); val sinT = sin(0.42f)
    val x = nx * cosT + ny * sinT
    val y = (ny * cosT - nx * sinT) / 0.54f
    val r = hypot(x, y)
    if (r > 1.32f) return 0f
    val theta = atan2(y, x) + angleOffset
    val arm = max(0f, cos(theta * 2f - r * 7.6f) * 0.5f + 0.5f).pow(2.1f)
    val core = exp(-r * r * 18f)
    val halo = exp(-r * r * 1.9f) * (0.35f + 0.65f * arm)
    val ring = exp(-((r - 0.72f) / 0.14f).pow(2)) * (0.4f + 0.6f * arm)
    return min(1f, max(core, halo * 0.85f + ring * 0.55f))
}`;
    case 'wave-interference':
      return `private fun evaluateDensity(nx: Float, ny: Float, seed: Int): Float {
    val phase = (seed % 100) * 0.0628f
    val d1 = hypot(nx + 0.38f, ny + 0.28f)
    val d2 = hypot(nx - 0.42f, ny + 0.16f)
    val d3 = hypot(nx - 0.02f, ny - 0.42f)
    val sum = (sin(d1 * 21f + phase) + sin(d2 * 19f - phase * 0.6f) + sin(d3 * 17f + phase * 0.3f)) / 3f
    return min(1f, max(0f, sum).pow(1.65f) * exp(-(nx * nx + ny * ny) * 1.45f) * 1.25f)
}`;
    case 'constellation-flow':
      return `private fun evaluateDensity(nx: Float, ny: Float, seed: Int): Float {
    val shift = (seed % 50) * 0.04f
    var best = 0f
    for (k in -3..3) {
        val cy = k * 0.21f + sin(nx * 2.6f + shift + k * 0.7f) * 0.16f + cos(nx * 1.4f - k) * 0.08f
        val dist = abs(ny - cy)
        best = max(best, exp(-(dist * dist) / (0.0014f + 0.0012f * (abs(k) / 3f))))
    }
    return min(1f, best * exp(-(nx * nx * 0.9f + ny * ny * 1.35f)))
}`;
    case 'voronoi-stipple':
      return `private fun evaluateDensity(nx: Float, ny: Float, seed: Int): Float {
    var minD = 9f; var secD = 9f
    for (i in 0 until 14) {
        val s = seed + i * 7919
        val d = hypot(nx - sin(s * 0.173f) * 0.76f, ny - cos(s * 0.241f) * 0.76f)
        if (d < minD) { secD = minD; minD = d } else if (d < secD) { secD = d }
    }
    val edge = exp(-((secD - minD) / 0.075f).pow(2))
    val core = exp(-(minD / 0.08f).pow(2)) * 0.85f
    return min(1f, max(edge, core) * exp(-(nx * nx + ny * ny) * 1.05f))
}`;
    case 'topographic-ripple':
    default:
      return `private fun evaluateDensity(nx: Float, ny: Float, seed: Int): Float {
    val phase = (seed % 360) * 0.01745f
    val d1 = hypot(nx + 0.12f, ny + 0.06f)
    val d2 = hypot(nx - 0.34f, ny - 0.22f)
    val d3 = hypot(nx + 0.28f, ny - 0.32f)
    val elev = exp(-d1 * d1 * 2.4f) * 1.15f + exp(-d2 * d2 * 3.6f) * 0.72f + exp(-d3 * d3 * 4.2f) * 0.56f
    return min(1f, (cos(elev * 24f + phase) * 0.5f + 0.5f).pow(3.6f) * exp(-(nx * nx + ny * ny) * 1.35f) * 1.25f)
}`;
  }
}

function jsPresetDensity(preset: PresetId, typed: boolean): string {
  const sig = typed
    ? 'function evaluateDensity(nx: number, ny: number, seed: number): number'
    : 'function evaluateDensity(nx, ny, seed)';
  switch (preset) {
    case 'orbital-lattice':
      return `${sig} {
  const a = (seed % 360) * Math.PI / 180;
  const ct = Math.cos(0.42), st = Math.sin(0.42);
  const x = nx * ct + ny * st, y = (ny * ct - nx * st) / 0.54;
  const r = Math.hypot(x, y);
  if (r > 1.32) return 0;
  const arm = Math.pow(Math.max(0, Math.cos((Math.atan2(y, x) + a) * 2 - r * 7.6) * 0.5 + 0.5), 2.1);
  return Math.min(1, Math.max(Math.exp(-r * r * 18), Math.exp(-r * r * 1.9) * (0.35 + 0.65 * arm) * 0.85 + Math.exp(-(((r - 0.72) / 0.14) ** 2)) * (0.4 + 0.6 * arm) * 0.55));
}`;
    case 'wave-interference':
      return `${sig} {
  const ph = (seed % 100) * 0.0628;
  const sum = (Math.sin(Math.hypot(nx + 0.38, ny + 0.28) * 21 + ph) + Math.sin(Math.hypot(nx - 0.42, ny + 0.16) * 19 - ph * 0.6) + Math.sin(Math.hypot(nx - 0.02, ny - 0.42) * 17 + ph * 0.3)) / 3;
  return Math.min(1, Math.pow(Math.max(0, sum), 1.65) * Math.exp(-(nx * nx + ny * ny) * 1.45) * 1.25);
}`;
    case 'constellation-flow':
      return `${sig} {
  const shift = (seed % 50) * 0.04;
  let best = 0;
  for (let k = -3; k <= 3; k++) {
    const cy = k * 0.21 + Math.sin(nx * 2.6 + shift + k * 0.7) * 0.16 + Math.cos(nx * 1.4 - k) * 0.08;
    best = Math.max(best, Math.exp(-((ny - cy) ** 2) / (0.0014 + 0.0012 * (Math.abs(k) / 3))));
  }
  return Math.min(1, best * Math.exp(-(nx * nx * 0.9 + ny * ny * 1.35)));
}`;
    case 'voronoi-stipple':
      return `${sig} {
  let minD = 9, secD = 9;
  for (let i = 0; i < 14; i++) {
    const s = seed + i * 7919;
    const d = Math.hypot(nx - Math.sin(s * 0.173) * 0.76, ny - Math.cos(s * 0.241) * 0.76);
    if (d < minD) { secD = minD; minD = d; } else if (d < secD) { secD = d; }
  }
  return Math.min(1, Math.max(Math.exp(-(((secD - minD) / 0.075) ** 2)), Math.exp(-((minD / 0.08) ** 2)) * 0.85) * Math.exp(-(nx * nx + ny * ny) * 1.05));
}`;
    case 'topographic-ripple':
    default:
      return `${sig} {
  const ph = (seed % 360) * 0.01745;
  const elev = Math.exp(-((nx + 0.12) ** 2 + (ny + 0.06) ** 2) * 2.4) * 1.15 + Math.exp(-((nx - 0.34) ** 2 + (ny - 0.22) ** 2) * 3.6) * 0.72 + Math.exp(-((nx + 0.28) ** 2 + (ny - 0.32) ** 2) * 4.2) * 0.56;
  return Math.min(1, Math.pow(Math.cos(elev * 24 + ph) * 0.5 + 0.5, 3.6) * Math.exp(-(nx * nx + ny * ny) * 1.35) * 1.25);
}`;
  }
}

export function generateParityComposeFiles(
  config: ArtConfig,
  customField?: CustomFieldData | null
): ExportFile[] {
  const customGrid = customField ? encodeCustomFieldGrid(customField, 48) : null;
  const name = customGrid ? customGrid.classStem : toExportPascal(config.preset);
  const maxParticles = getExportMaxParticles(config);
  const densityFn = customGrid ? kotlinCustomDensityFn(customGrid) : kotlinPresetDensity(config.preset);
  const poseFn = kotlinPoseFn(config.preset, Boolean(customGrid));

  const code = `package com.latticestudio.art

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.IntSize
import kotlin.math.*
import kotlin.random.Random

/**
 * Interactive ${customGrid ? `"${customGrid.label}"` : name} generative artwork for Jetpack Compose.
 * Full parity export: density, contrast, invert, mirror reflection, 3D tilt, shapes,
 * touch modes, maxParticles cap, choreographed pose, and staggered intro reveal.
 */
@Composable
fun ${name}Canvas(
    modifier: Modifier = Modifier,
    dispersal: Float = ${config.dispersal.toFixed(2)}f,
    spacingDp: Float = ${config.spacing.toFixed(1)}f,
    densityScale: Float = ${config.density.toFixed(2)}f,
    contrast: Float = ${config.contrast.toFixed(2)}f,
    invert: Boolean = ${config.invert},
    mirrorSide: String = "${config.mirrorSide}",
    mirrorOpacity: Float = ${config.mirrorOpacity.toFixed(2)}f,
    depth3d: Float = ${config.depth3d.toFixed(2)}f,
    tilt3d: Boolean = ${config.tilt3d},
    dotShape: String = "${config.dotShape}",
    dotScale: Float = ${config.dotScale.toFixed(2)}f,
    touchRadiusDp: Float = ${config.touchRadius.toFixed(0)}f,
    touchStrength: Float = ${config.touchStrength.toFixed(2)}f,
    touchMode: String = "${config.touchMode}",
    touchReaction: String = "${config.touchReaction}",
    springStiffness: Float = ${config.springStiffness.toFixed(3)}f,
    waveSpeed: Float = ${config.waveSpeed.toFixed(2)}f,
    maxParticles: Int = ${maxParticles},
    seed: Int = ${config.seed},
    backgroundColor: Color = ${hexToKotlinColor(config.background)},
    dotPrimary: Color = ${hexToKotlinColor(config.dotPrimary)},
    dotSecondary: Color = ${hexToKotlinColor(config.dotSecondary)},
    playing: Boolean = ${config.playing}
) {
    val (effBg, effPrimary, effSecondary) = remember(backgroundColor, dotPrimary, dotSecondary, invert, contrast) {
        resolveEffectiveColors(backgroundColor, dotPrimary, dotSecondary, invert, contrast)
    }
    var frameTick by remember { mutableLongStateOf(0L) }
    var elapsedSec by remember { mutableFloatStateOf(0f) }
    var canvasSize by remember { mutableStateOf(IntSize.Zero) }
    var pointerPos by remember { mutableStateOf<Offset?>(null) }
    var tiltX by remember { mutableFloatStateOf(0f) }
    var tiltY by remember { mutableFloatStateOf(0f) }
    val waves = remember { mutableStateListOf<TapWave>() }

    val field = remember(canvasSize, spacingDp, densityScale, maxParticles, seed) {
        if (canvasSize.width == 0 || canvasSize.height == 0) null
        else buildDotField(canvasSize.width, canvasSize.height, spacingDp, densityScale, maxParticles, seed)
    }

    LaunchedEffect(field, playing, dispersal, touchMode, touchReaction, touchStrength, springStiffness, waveSpeed, tilt3d) {
        val state = field ?: return@LaunchedEffect
        var lastNanos = 0L
        while (true) {
            withFrameNanos { nanos ->
                if (lastNanos == 0L) lastNanos = nanos
                val dt = ((nanos - lastNanos) / 1_000_000_000f).coerceIn(0.001f, 0.05f)
                lastNanos = nanos
                val animAmp = (waveSpeed * 0.5f).coerceIn(0f, 1f)
                if (playing && animAmp > 0f) elapsedSec += dt

                waves.indices.reversed().forEach { w ->
                    waves[w].radius += 2.65f * dt
                    if (waves[w].radius > 2.6f) waves.removeAt(w)
                }

                val p = pointerPos
                val targetTiltX = if (tilt3d && p != null) p.x * 0.85f else 0f
                val targetTiltY = if (tilt3d && p != null) p.y * 0.75f else 0f
                val tiltLerp = 1f - exp(-5.5f * dt)
                tiltX += (targetTiltX - tiltX) * tiltLerp
                tiltY += (targetTiltY - tiltY) * tiltLerp

                val minDim = max(100f, min(canvasSize.width, canvasSize.height).toFloat())
                val touchR = (touchRadiusDp / minDim) * 2f
                val stiffness = springStiffness * 68f
                val damping = exp(-5.6f * dt)
                val cooling = exp(-2.6f * dt)
                val reveal = (dt * 5.2f).coerceAtMost(1f)

                for (i in 0 until state.count) {
                    if (state.wait[i] > 0f) {
                        state.wait[i] = max(0f, state.wait[i] - dt)
                        continue
                    }
                    if (state.shown[i] < 1f) {
                        state.shown[i] = min(1f, state.shown[i] + (1f - state.shown[i]) * reveal)
                    }
                    state.heat[i] *= cooling
                    val tx = state.scatterX[i] * dispersal
                    val ty = state.scatterY[i] * dispersal
                    var ax = (tx - state.offX[i]) * stiffness
                    var ay = (ty - state.offY[i]) * stiffness
                    val pose = poseOffset(state.baseX[i], state.baseY[i], if (animAmp > 0f) elapsedSec * (0.35f + animAmp * 1.15f) else 0f)
                    val cx = state.baseX[i] + pose.x + state.offX[i]
                    val cy = state.baseY[i] + pose.y + state.offY[i]

                    if (p != null) {
                        val dx = cx - p.x; val dy = cy - p.y
                        val dist = hypot(dx, dy)
                        if (dist < touchR && dist > 1e-4f) {
                            val falloff = 1f - dist / touchR
                            val ux = dx / dist; val uy = dy / dist
                            val force = falloff * falloff * touchStrength * 4.4f
                            when (touchMode) {
                                "attract" -> { ax -= ux * force * 0.7f; ay -= uy * force * 0.7f }
                                "scatter" -> {
                                    val swirl = (state.jitter[i] - 0.5f) * 2.6f
                                    ax += (ux * 0.85f - uy * swirl * 0.45f) * force * 1.15f
                                    ay += (uy * 0.85f + ux * swirl * 0.45f) * force * 1.15f
                                }
                                else -> { ax += ux * force; ay += uy * force }
                            }
                            state.heat[i] = max(state.heat[i], falloff * 1.25f)
                        }
                    }
                    val wBand = if (touchReaction == "ripple") 0.34f else if (touchReaction == "pulse") 0.38f else 0.2f
                    val wForce = if (touchReaction == "pulse") 7.2f else if (touchReaction == "ripple") 9.6f else if (touchReaction == "scatter") 12.2f else 11.5f
                    for (w in waves) {
                        if (w.radius < 0f) continue
                        val dx = cx - w.x; val dy = cy - w.y
                        val dist = hypot(dx, dy)
                        val delta = dist - w.radius
                        val off = abs(delta)
                        if (off < wBand && dist > 1e-4f) {
                            val near = (1f - off / wBand)
                            val mod = when (touchReaction) {
                                "ripple" -> sin((delta / wBand) * PI.toFloat() * 2.5f)
                                "scatter" -> 0.55f + state.jitter[i] * 0.9f
                                else -> 1f
                            }
                            val swirl = if (touchReaction == "scatter") (state.jitter[i] - 0.5f) * 1.8f else 0f
                            val ux = dx / dist; val uy = dy / dist
                            ax += (ux - uy * swirl * 0.35f) * near * mod * wForce * touchStrength
                            ay += (uy + ux * swirl * 0.35f) * near * mod * wForce * touchStrength
                            state.heat[i] = max(state.heat[i], near * if (touchReaction == "pulse") 1.2f else 0.95f)
                        }
                    }
                    state.vx[i] = (state.vx[i] + ax * dt) * damping
                    state.vy[i] = (state.vy[i] + ay * dt) * damping
                    state.offX[i] = (state.offX[i] + state.vx[i] * dt).coerceIn(-1.2f, 1.2f)
                    state.offY[i] = (state.offY[i] + state.vy[i] * dt).coerceIn(-1.2f, 1.2f)
                }
                frameTick++
            }
        }
    }

    Canvas(
        modifier = modifier
            .fillMaxSize()
            .background(effBg)
            .pointerInput(mirrorSide) {
                detectTapGestures { offset ->
                    val rect = primaryRect(size.width.toFloat(), size.height.toFloat(), mirrorSide)
                    val nx = ((offset.x - rect.left) / max(1f, rect.width)) * 2f - 1f
                    val ny = ((offset.y - rect.top) / max(1f, rect.height)) * 2f - 1f
                    if (touchReaction == "ripple") {
                        while (waves.size > 2) waves.removeAt(0)
                        waves.add(TapWave(nx, ny, 0f))
                        waves.add(TapWave(nx, ny, -0.45f))
                    } else {
                        if (waves.size >= 4) waves.removeAt(0)
                        waves.add(TapWave(nx, ny))
                    }
                }
            }
            .pointerInput(mirrorSide) {
                detectDragGestures(
                    onDragStart = { offset ->
                        val rect = primaryRect(size.width.toFloat(), size.height.toFloat(), mirrorSide)
                        pointerPos = Offset(
                            ((offset.x - rect.left) / max(1f, rect.width)) * 2f - 1f,
                            ((offset.y - rect.top) / max(1f, rect.height)) * 2f - 1f
                        )
                    },
                    onDrag = { change, _ ->
                        change.consume()
                        val rect = primaryRect(size.width.toFloat(), size.height.toFloat(), mirrorSide)
                        pointerPos = Offset(
                            ((change.position.x - rect.left) / max(1f, rect.width)) * 2f - 1f,
                            ((change.position.y - rect.top) / max(1f, rect.height)) * 2f - 1f
                        )
                    },
                    onDragEnd = { pointerPos = null },
                    onDragCancel = { pointerPos = null }
                )
            }
    ) {
        val _tick = frameTick
        val w = size.width; val h = size.height
        canvasSize = IntSize(w.toInt(), h.toInt())
        val state = field ?: return@Canvas
        val rect = primaryRect(w, h, mirrorSide)
        val sizeRatio = if (mirrorSide == "off") 1f else min(rect.width / max(1f, w), rect.height / max(1f, h))
        val densityRad = 1f / max(0.45f, densityScale).pow(0.28f)
        val baseR = max(0.55f, spacingDp * 0.44f * dotScale * densityRad * (0.35f + 0.65f * sizeRatio))
        val animAmp = (waveSpeed * 0.5f).coerceIn(0f, 1f)
        val rate = if (animAmp > 0f) 0.35f + animAmp * 1.15f else 0f
        val yaw = tiltX * 0.32f * depth3d
        val pitch = -tiltY * 0.26f * depth3d
        val baseLayerAlpha = if (dispersal > 0.5f) 0.82f else 0.94f

        for (i in 0 until state.count) {
            val shown = state.shown[i]
            if (shown <= 0.04f) continue
            val pose = poseOffset(state.baseX[i], state.baseY[i], if (animAmp > 0f) elapsedSec * rate else 0f)
            val px = state.baseX[i] + pose.x + state.offX[i]
            val py = state.baseY[i] + pose.y + state.offY[i]
            val pz = state.density[i] * 0.45f * depth3d
            val rx = px * cos(yaw) + pz * sin(yaw)
            val ry = py * cos(pitch) - (-px * sin(yaw) + pz * cos(yaw)) * sin(pitch)
            val cx = rect.left + (rx + 1f) * 0.5f * rect.width
            val cy = rect.top + (ry + 1f) * 0.5f * rect.height
            val r = max(0.5f, baseR * (0.48f + state.density[i] * 0.62f) * (0.35f + shown * 0.65f) * (1f + state.heat[i] * 0.26f))
            val baseTone = state.tintMix[i] * 0.72f
            val warmth = state.heat[i].coerceIn(0f, 1f)
            val rawShade = baseTone + (1f - 2f * baseTone) * warmth
            val shade = applyContrastTone(rawShade, contrast)
            val tint = lerp(effPrimary, effSecondary, shade)
            val dotAlpha = computeExposureAlpha(baseLayerAlpha * (1f - shade * 0.14f), contrast, dotScale)
            drawLatticeShape(dotShape, cx, cy, r, tint, dotAlpha)

            if (mirrorSide != "off") {
                var mx = cx; var my = cy; var fade = 1f
                when (mirrorSide) {
                    "bottom" -> { val seam = h * 0.62f; val d = max(0f, seam - cy); my = seam + 4f + d * 0.62f; fade = (1f - d / max(1f, rect.height * 0.92f)).coerceIn(0f, 1f) }
                    "top" -> { val seam = h * 0.38f; val d = max(0f, cy - seam); my = seam - 4f - d * 0.62f; fade = (1f - d / max(1f, rect.height * 0.92f)).coerceIn(0f, 1f) }
                    "right" -> { val seam = w * 0.56f; val d = max(0f, seam - cx); mx = seam + 4f + d * 0.78f; fade = (1f - d / max(1f, rect.width * 0.92f)).coerceIn(0f, 1f) }
                    else -> { val seam = w * 0.44f; val d = max(0f, cx - seam); mx = seam - 4f - d * 0.78f; fade = (1f - d / max(1f, rect.width * 0.92f)).coerceIn(0f, 1f) }
                }
                val ma = min(0.95f, computeExposureAlpha(mirrorOpacity * fade * 0.86f, contrast, dotScale))
                if (ma > 0.04f) drawLatticeShape(dotShape, mx, my, r * 0.92f, tint, ma)
            }
        }
    }
}

private class TapWave(val x: Float, val y: Float, var radius: Float = 0f)

private class DotField(
    val count: Int,
    val baseX: FloatArray, val baseY: FloatArray,
    val scatterX: FloatArray, val scatterY: FloatArray,
    val offX: FloatArray, val offY: FloatArray,
    val vx: FloatArray, val vy: FloatArray,
    val density: FloatArray, val tintMix: FloatArray,
    val jitter: FloatArray, val heat: FloatArray, val wait: FloatArray, val shown: FloatArray
)

${kotlinColorContrastHelpers(true)}

private fun primaryRect(w: Float, h: Float, mirrorSide: String): Rect = when (mirrorSide) {
    "bottom" -> Rect((w - w * 0.62f) * 0.5f, 0f, (w + w * 0.62f) * 0.5f, h * 0.62f)
    "top" -> Rect((w - w * 0.62f) * 0.5f, h * 0.38f, (w + w * 0.62f) * 0.5f, h)
    "right" -> Rect(0f, (h - h * 0.56f) * 0.5f, w * 0.56f, (h + h * 0.56f) * 0.5f)
    "left" -> Rect(w * 0.44f, (h - h * 0.56f) * 0.5f, w, (h + h * 0.56f) * 0.5f)
    else -> Rect(0f, 0f, w, h)
}

private fun DrawScope.drawLatticeShape(shape: String, cx: Float, cy: Float, rad: Float, tint: Color, alpha: Float) {
    when (shape) {
        "square" -> { val s = rad * 1.62f; drawRect(tint, Offset(cx - s * 0.5f, cy - s * 0.5f), Size(s, s), alpha = alpha) }
        "diamond" -> { val d = rad * 1.18f; drawPath(Path().apply { moveTo(cx, cy - d); lineTo(cx + d, cy); lineTo(cx, cy + d); lineTo(cx - d, cy); close() }, tint, alpha = alpha) }
        "triangle" -> { val d = rad * 1.24f; drawPath(Path().apply { moveTo(cx, cy - d); lineTo(cx + d * 0.92f, cy + d * 0.72f); lineTo(cx - d * 0.92f, cy + d * 0.72f); close() }, tint, alpha = alpha) }
        "ring" -> drawCircle(tint, max(1f, rad * 1.05f), Offset(cx, cy), alpha = alpha, style = Stroke(max(0.8f, rad * 0.36f)))
        "cross" -> { val a = rad * 1.18f; val sw = max(0.8f, rad * 0.36f); drawLine(tint, Offset(cx - a, cy), Offset(cx + a, cy), sw, StrokeCap.Round, alpha = alpha); drawLine(tint, Offset(cx, cy - a), Offset(cx, cy + a), sw, StrokeCap.Round, alpha = alpha) }
        "line" -> { val l = rad * 1.45f; drawLine(tint, Offset(cx - l * 0.7f, cy + l * 0.7f), Offset(cx + l * 0.7f, cy - l * 0.7f), max(0.9f, rad * 0.44f), StrokeCap.Round, alpha = alpha) }
        "star" -> { val o = rad * 1.28f; val inn = rad * 0.42f; drawPath(Path().apply { moveTo(cx, cy - o); lineTo(cx + inn * 0.75f, cy - inn * 0.75f); lineTo(cx + o, cy); lineTo(cx + inn * 0.75f, cy + inn * 0.75f); lineTo(cx, cy + o); lineTo(cx - inn * 0.75f, cy + inn * 0.75f); lineTo(cx - o, cy); lineTo(cx - inn * 0.75f, cy - inn * 0.75f); close() }, tint, alpha = alpha) }
        else -> drawCircle(tint, rad, Offset(cx, cy), alpha = alpha)
    }
}

${densityFn}

${poseFn}

private fun buildDotField(w: Int, h: Int, spacing: Float, densityScale: Float, maxParticles: Int, seed: Int): DotField {
    val dFactor = densityScale.coerceIn(0.25f, 2.4f)
    val step = max(2.6f, spacing / sqrt(dFactor))
    var cols = max(16, (w / step).toInt()); var rows = max(16, (h / step).toInt())
    if (cols * rows > maxParticles * 1.65f) {
        val sc = sqrt((cols * rows) / (maxParticles * 1.65f))
        cols = max(16, (cols / sc).toInt()); rows = max(16, (rows / sc).toInt())
    }
    val rng = Random(seed)
    val rawThresh = max(0.015f, 0.055f - dFactor * 0.02f)
    val bx = ArrayList<Float>(); val by = ArrayList<Float>()
    val sx = ArrayList<Float>(); val sy = ArrayList<Float>()
    val dn = ArrayList<Float>(); val tm = ArrayList<Float>()
    val jt = ArrayList<Float>(); val wt = ArrayList<Float>()
    for (r in 0 until rows) {
        val ny = ((r + 0.5f) / rows) * 2f - 1f
        for (c in 0 until cols) {
            val nx = ((c + 0.5f) / cols) * 2f - 1f
            val raw = evaluateDensity(nx, ny, seed)
            if (raw <= rawThresh) continue
            val d = raw.coerceIn(0.001f, 1f)
            val ang = rng.nextFloat() * PI.toFloat() * 2f
            val sp = (0.04f + rng.nextFloat().pow(0.72f) * 0.24f) * (1.18f - d * 0.45f)
            bx.add(nx); by.add(ny); sx.add(cos(ang) * sp); sy.add(sin(ang) * sp)
            dn.add(d); tm.add((1f - d * 0.9f + (rng.nextFloat() - 0.5f) * 0.35f).coerceIn(0f, 1f))
            jt.add(rng.nextFloat())
            wt.add(hypot(nx, ny) * 0.36f + rng.nextFloat() * 0.08f)
        }
    }
    val total = bx.size
    val n = min(total, maxParticles)
    val idxAt: (Int) -> Int = { i -> if (total > maxParticles) (i.toLong() * total / maxParticles).toInt() else i }
    return DotField(
        n,
        FloatArray(n) { bx[idxAt(it)] }, FloatArray(n) { by[idxAt(it)] },
        FloatArray(n) { sx[idxAt(it)] }, FloatArray(n) { sy[idxAt(it)] },
        FloatArray(n) { sx[idxAt(it)] * 0.65f }, FloatArray(n) { sy[idxAt(it)] * 0.65f },
        FloatArray(n), FloatArray(n),
        FloatArray(n) { dn[idxAt(it)] }, FloatArray(n) { tm[idxAt(it)] },
        FloatArray(n) { jt[idxAt(it)] }, FloatArray(n), FloatArray(n) { wt[idxAt(it)] }, FloatArray(n) { 0f }
    )
}
`;

  return [{ filename: `${name}Canvas.kt`, language: 'kotlin', label: `${name}Canvas.kt`, code }];
}

export function generateParityXmlFiles(
  config: ArtConfig,
  customField?: CustomFieldData | null
): ExportFile[] {
  const customGrid = customField ? encodeCustomFieldGrid(customField, 48) : null;
  const name = customGrid ? customGrid.classStem : toExportPascal(config.preset);
  const slug = (customGrid ? customGrid.classStem : config.preset).replace(/[-A-Z]/g, (m) => (m === '-' ? '_' : `_${m.toLowerCase()}`)).replace(/^_/, '').toLowerCase();
  const colors = resolveEffectiveColors(config);
  const maxParticles = getExportMaxParticles(config);
  const densityFn = customGrid ? kotlinCustomDensityFn(customGrid) : kotlinPresetDensity(config.preset);
  const poseFn = kotlinPoseFn(config.preset, Boolean(customGrid));

  const layoutXml = `<?xml version="1.0" encoding="utf-8"?>
<FrameLayout xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:app="http://schemas.android.com/apk/res-auto"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="@drawable/bg_${slug}">

    <com.latticestudio.art.${name}View
        android:id="@+id/generative_canvas"
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        app:backgroundColor="${hexToXmlColor(config.background)}"
        app:dotPrimaryColor="${hexToXmlColor(config.dotPrimary)}"
        app:dotSecondaryColor="${hexToXmlColor(config.dotSecondary)}"
        app:dotShape="${config.dotShape}"
        app:dotSpacing="${config.spacing}dp"
        app:dotDensity="${config.density.toFixed(2)}"
        app:contrast="${config.contrast.toFixed(2)}"
        app:invert="${config.invert}"
        app:mirrorSide="${config.mirrorSide}"
        app:mirrorOpacity="${config.mirrorOpacity.toFixed(2)}"
        app:depth3d="${config.depth3d.toFixed(2)}"
        app:tilt3d="${config.tilt3d}"
        app:dotScale="${config.dotScale.toFixed(2)}"
        app:dispersal="${config.dispersal.toFixed(2)}"
        app:touchRadius="${config.touchRadius}dp"
        app:touchStrength="${config.touchStrength.toFixed(2)}"
        app:touchMode="${config.touchMode}"
        app:touchReaction="${config.touchReaction}"
        app:springStiffness="${config.springStiffness.toFixed(3)}"
        app:waveSpeed="${config.waveSpeed.toFixed(2)}"
        app:maxParticles="${maxParticles}"
        app:artSeed="${config.seed}" />
</FrameLayout>
`;

  const attrsXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <declare-styleable name="${name}View">
        <attr name="backgroundColor" format="color" />
        <attr name="dotPrimaryColor" format="color" />
        <attr name="dotSecondaryColor" format="color" />
        <attr name="dotShape" format="enum">
            <enum name="circle" value="0" />
            <enum name="square" value="1" />
            <enum name="diamond" value="2" />
            <enum name="ring" value="3" />
            <enum name="cross" value="4" />
            <enum name="triangle" value="5" />
            <enum name="line" value="6" />
            <enum name="star" value="7" />
        </attr>
        <attr name="dotSpacing" format="dimension" />
        <attr name="dotDensity" format="float" />
        <attr name="contrast" format="float" />
        <attr name="invert" format="boolean" />
        <attr name="mirrorSide" format="string" />
        <attr name="mirrorOpacity" format="float" />
        <attr name="depth3d" format="float" />
        <attr name="tilt3d" format="boolean" />
        <attr name="dotScale" format="float" />
        <attr name="dispersal" format="float" />
        <attr name="touchRadius" format="dimension" />
        <attr name="touchStrength" format="float" />
        <attr name="touchMode" format="enum">
            <enum name="repel" value="0" />
            <enum name="attract" value="1" />
            <enum name="scatter" value="2" />
        </attr>
        <attr name="touchReaction" format="enum">
            <enum name="wave" value="0" />
            <enum name="ripple" value="1" />
            <enum name="pulse" value="2" />
            <enum name="scatter" value="3" />
        </attr>
        <attr name="springStiffness" format="float" />
        <attr name="waveSpeed" format="float" />
        <attr name="maxParticles" format="integer" />
        <attr name="artSeed" format="integer" />
    </declare-styleable>
</resources>
`;

  const bgXml = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="${hexToXmlColor(colors.background)}" />
    <corners android:radius="20dp" />
</shape>
`;

  const viewKt = `package com.latticestudio.art

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.util.AttributeSet
import android.view.MotionEvent
import android.view.View
import kotlin.math.*
import kotlin.random.Random

/**
 * Custom Android View powering res/layout/view_${slug}.xml.
 * Full parity: contrast, invert, mirrorSide, mirrorOpacity, depth3d, tilt3d,
 * maxParticles (${maxParticles}), choreographed pose animation, and staggered intro reveal.
 */
class ${name}View @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null
) : View(context, attrs) {

    private class TapWave(val x: Float, val y: Float, var radius: Float = 0f)
    private data class Offset(val x: Float, val y: Float) { companion object { val Zero = Offset(0f, 0f) } }

    var dotShape: String = "${config.dotShape}"
    var spacingDp: Float = ${config.spacing.toFixed(1)}f
    var densityScale: Float = ${config.density.toFixed(2)}f
    var contrast: Float = ${config.contrast.toFixed(2)}f
    var invert: Boolean = ${config.invert}
    var mirrorSide: String = "${config.mirrorSide}"
    var mirrorOpacity: Float = ${config.mirrorOpacity.toFixed(2)}f
    var depth3d: Float = ${config.depth3d.toFixed(2)}f
    var tilt3d: Boolean = ${config.tilt3d}
    var dotScale: Float = ${config.dotScale.toFixed(2)}f
    var dispersal: Float = ${config.dispersal.toFixed(2)}f
    var touchRadiusDp: Float = ${config.touchRadius.toFixed(0)}f
    var touchStrength: Float = ${config.touchStrength.toFixed(2)}f
    var touchMode: String = "${config.touchMode}"
    var touchReaction: String = "${config.touchReaction}"
    var springStiffness: Float = ${config.springStiffness.toFixed(3)}f
    var waveSpeed: Float = ${config.waveSpeed.toFixed(2)}f
    var maxParticles: Int = ${maxParticles}
    var artSeed: Int = ${config.seed}

    var backgroundColorHex: Int = Color.parseColor("${hexToXmlColor(config.background)}")
    var primaryColor: Int = Color.parseColor("${hexToXmlColor(config.dotPrimary)}")
    var secondaryColor: Int = Color.parseColor("${hexToXmlColor(config.dotSecondary)}")
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val path = Path()
    private val waves = ArrayList<TapWave>()

    private var count = 0
    private var bx = FloatArray(0); private var by = FloatArray(0)
    private var sx = FloatArray(0); private var sy = FloatArray(0)
    private var ox = FloatArray(0); private var oy = FloatArray(0)
    private var vx = FloatArray(0); private var vy = FloatArray(0)
    private var dn = FloatArray(0); private var tm = FloatArray(0); private var jt = FloatArray(0)
    private var heat = FloatArray(0); private var wait = FloatArray(0); private var shown = FloatArray(0)
    private var elapsed = 0f; private var lastNs = 0L
    private var touching = false; private var px = 0f; private var py = 0f
    private var tiltX = 0f; private var tiltY = 0f

    ${kotlinColorContrastHelpers(false)}

    ${densityFn}

    ${poseFn}

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        rebuild(w, h)
    }

    private fun primaryRect(w: Float, h: Float): RectF = when (mirrorSide) {
        "bottom" -> RectF((w - w * 0.62f) * 0.5f, 0f, (w + w * 0.62f) * 0.5f, h * 0.62f)
        "top" -> RectF((w - w * 0.62f) * 0.5f, h * 0.38f, (w + w * 0.62f) * 0.5f, h)
        "right" -> RectF(0f, (h - h * 0.56f) * 0.5f, w * 0.56f, (h + h * 0.56f) * 0.5f)
        "left" -> RectF(w * 0.44f, (h - h * 0.56f) * 0.5f, w, (h + h * 0.56f) * 0.5f)
        else -> RectF(0f, 0f, w, h)
    }

    private fun rebuild(w: Int, h: Int) {
        if (w <= 0 || h <= 0) return
        val dFactor = densityScale.coerceIn(0.25f, 2.4f)
        val step = max(2.6f, spacingDp / sqrt(dFactor))
        var cols = max(16, (w / step).toInt()); var rows = max(16, (h / step).toInt())
        if (cols * rows > maxParticles * 1.65f) {
            val sc = sqrt((cols * rows) / (maxParticles * 1.65f))
            cols = max(16, (cols / sc).toInt()); rows = max(16, (rows / sc).toInt())
        }
        val rng = Random(artSeed)
        val rawThresh = max(0.015f, 0.055f - dFactor * 0.02f)
        val bxL = ArrayList<Float>(); val byL = ArrayList<Float>()
        val sxL = ArrayList<Float>(); val syL = ArrayList<Float>()
        val dnL = ArrayList<Float>(); val tmL = ArrayList<Float>(); val jtL = ArrayList<Float>(); val wtL = ArrayList<Float>()
        for (r in 0 until rows) {
            val ny = ((r + 0.5f) / rows) * 2f - 1f
            for (c in 0 until cols) {
                val nx = ((c + 0.5f) / cols) * 2f - 1f
                val raw = evaluateDensity(nx, ny, artSeed)
                if (raw <= rawThresh) continue
                val d = raw.coerceIn(0.001f, 1f)
                val ang = rng.nextFloat() * PI.toFloat() * 2f
                val sp = (0.04f + rng.nextFloat().pow(0.72f) * 0.24f) * (1.18f - d * 0.45f)
                bxL.add(nx); byL.add(ny); sxL.add(cos(ang) * sp); syL.add(sin(ang) * sp)
                dnL.add(d); tmL.add((1f - d * 0.9f + (rng.nextFloat() - 0.5f) * 0.35f).coerceIn(0f, 1f))
                jtL.add(rng.nextFloat())
                wtL.add(hypot(nx, ny) * 0.36f + rng.nextFloat() * 0.08f)
            }
        }
        val total = bxL.size
        count = min(total, maxParticles)
        val idxAt: (Int) -> Int = { i -> if (total > maxParticles) (i.toLong() * total / maxParticles).toInt() else i }
        bx = FloatArray(count) { bxL[idxAt(it)] }; by = FloatArray(count) { byL[idxAt(it)] }
        sx = FloatArray(count) { sxL[idxAt(it)] }; sy = FloatArray(count) { syL[idxAt(it)] }
        ox = FloatArray(count) { sx[it] * 0.65f }; oy = FloatArray(count) { sy[it] * 0.65f }
        vx = FloatArray(count); vy = FloatArray(count)
        dn = FloatArray(count) { dnL[idxAt(it)] }; tm = FloatArray(count) { tmL[idxAt(it)] }
        jt = FloatArray(count) { jtL[idxAt(it)] }
        heat = FloatArray(count); wait = FloatArray(count) { wtL[idxAt(it)] }; shown = FloatArray(count)
        invalidate()
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        val rect = primaryRect(width.toFloat(), height.toFloat())
        val nx = ((event.x - rect.left) / max(1f, rect.width())) * 2f - 1f
        val ny = ((event.y - rect.top) / max(1f, rect.height())) * 2f - 1f
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                touching = true; px = nx; py = ny
                if (touchReaction == "ripple") { while (waves.size > 2) waves.removeAt(0); waves.add(TapWave(nx, ny, 0f)); waves.add(TapWave(nx, ny, -0.45f)) }
                else { if (waves.size >= 4) waves.removeAt(0); waves.add(TapWave(nx, ny)) }
                invalidate()
            }
            MotionEvent.ACTION_MOVE -> { touching = true; px = nx; py = ny; invalidate() }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> { touching = false; invalidate() }
        }
        return true
    }

    override fun onDraw(canvas: Canvas) {
        val eff = resolveEffectiveColors(backgroundColorHex, primaryColor, secondaryColor, invert, contrast)
        canvas.drawColor(eff[0])

        val now = System.nanoTime()
        val dt = if (lastNs == 0L) 0.016f else ((now - lastNs) / 1e9f).coerceIn(0.001f, 0.05f)
        lastNs = now
        val animAmp = (waveSpeed * 0.5f).coerceIn(0f, 1f)
        if (animAmp > 0f) elapsed += dt

        for (i in waves.indices.reversed()) {
            waves[i].radius += 2.65f * dt
            if (waves[i].radius > 2.6f) waves.removeAt(i)
        }
        val tLerp = 1f - exp(-5.5f * dt)
        tiltX += ((if (tilt3d && touching) px * 0.85f else 0f) - tiltX) * tLerp
        tiltY += ((if (tilt3d && touching) py * 0.75f else 0f) - tiltY) * tLerp

        val minDim = max(100f, min(width, height).toFloat())
        val touchR = (touchRadiusDp / minDim) * 2f
        val stiffness = springStiffness * 68f
        val damp = exp(-5.6f * dt); val cool = exp(-2.6f * dt)
        val rect = primaryRect(width.toFloat(), height.toFloat())
        val sizeRatio = if (mirrorSide == "off") 1f else min(rect.width() / max(1f, width.toFloat()), rect.height() / max(1f, height.toFloat()))
        val baseR = max(0.55f, spacingDp * 0.44f * dotScale / max(0.45f, densityScale).pow(0.28f) * (0.35f + 0.65f * sizeRatio))
        val rate = if (animAmp > 0f) 0.35f + animAmp * 1.15f else 0f
        val baseLayerAlpha = if (dispersal > 0.5f) 0.82f else 0.94f
        var active = animAmp > 0f || touching || waves.isNotEmpty()

        for (i in 0 until count) {
            if (wait[i] > 0f) { wait[i] = max(0f, wait[i] - dt); active = true; continue }
            if (shown[i] < 1f) { shown[i] = min(1f, shown[i] + (1f - shown[i]) * min(1f, dt * 5.2f)); active = true }
            heat[i] *= cool
            var ax = (sx[i] * dispersal - ox[i]) * stiffness
            var ay = (sy[i] * dispersal - oy[i]) * stiffness
            val pose = poseOffset(bx[i], by[i], if (animAmp > 0f) elapsed * rate else 0f)
            val cxN = bx[i] + pose.x + ox[i]; val cyN = by[i] + pose.y + oy[i]
            if (touching) {
                val dx = cxN - px; val dy = cyN - py; val d = hypot(dx, dy)
                if (d < touchR && d > 1e-4f) {
                    val f = 1f - d / touchR; val ux = dx / d; val uy = dy / d
                    val force = f * f * touchStrength * 4.4f
                    when (touchMode) {
                        "attract" -> { ax -= ux * force * 0.7f; ay -= uy * force * 0.7f }
                        "scatter" -> {
                            val swirl = (jt[i] - 0.5f) * 2.6f
                            ax += (ux * 0.85f - uy * swirl * 0.45f) * force * 1.15f
                            ay += (uy * 0.85f + ux * swirl * 0.45f) * force * 1.15f
                        }
                        else -> { ax += ux * force; ay += uy * force }
                    }
                    heat[i] = max(heat[i], f * 1.25f)
                }
            }
            val wBand = if (touchReaction == "ripple") 0.34f else if (touchReaction == "pulse") 0.38f else 0.2f
            val wForce = if (touchReaction == "pulse") 7.2f else if (touchReaction == "ripple") 9.6f else if (touchReaction == "scatter") 12.2f else 11.5f
            for (w in waves) {
                if (w.radius < 0f) continue
                val dx = cxN - w.x; val dy = cyN - w.y; val d = hypot(dx, dy); val delta = d - w.radius; val off = abs(delta)
                if (off < wBand && d > 1e-4f) {
                    val near = 1f - off / wBand
                    val mod = when (touchReaction) { "ripple" -> sin((delta / wBand) * PI.toFloat() * 2.5f); "scatter" -> 0.55f + jt[i] * 0.9f; else -> 1f }
                    val swirl = if (touchReaction == "scatter") (jt[i] - 0.5f) * 1.8f else 0f
                    val ux = dx / d; val uy = dy / d
                    ax += (ux - uy * swirl * 0.35f) * near * mod * wForce * touchStrength
                    ay += (uy + ux * swirl * 0.35f) * near * mod * wForce * touchStrength
                    heat[i] = max(heat[i], near * if (touchReaction == "pulse") 1.2f else 0.95f)
                }
            }
            vx[i] = (vx[i] + ax * dt) * damp; vy[i] = (vy[i] + ay * dt) * damp
            ox[i] = (ox[i] + vx[i] * dt).coerceIn(-1.2f, 1.2f); oy[i] = (oy[i] + vy[i] * dt).coerceIn(-1.2f, 1.2f)
            if (abs(vx[i]) > 0.004f || abs(vy[i]) > 0.004f) active = true

            val rx = bx[i] + pose.x + ox[i] + tiltX * 0.14f * depth3d * dn[i]
            val ry = by[i] + pose.y + oy[i] + tiltY * 0.14f * depth3d * dn[i]
            val cx = rect.left + (rx + 1f) * 0.5f * rect.width()
            val cy = rect.top + (ry + 1f) * 0.5f * rect.height()
            val r = max(0.5f, baseR * (0.48f + dn[i] * 0.62f) * (0.35f + shown[i] * 0.65f))
            val baseTone = tm[i] * 0.72f
            val warmth = heat[i].coerceIn(0f, 1f)
            val shade = applyContrastTone(baseTone + (1f - 2f * baseTone) * warmth, contrast)
            paint.color = mixArgb(eff[1], eff[2], shade)
            val dotAlpha = computeExposureAlpha(baseLayerAlpha * (1f - shade * 0.14f), contrast, dotScale)
            paint.alpha = (dotAlpha * 255f).toInt().coerceIn(0, 255)
            drawShape(canvas, cx, cy, r)
            if (mirrorSide != "off") {
                var mx = cx; var my = cy; var fade = 1f
                when (mirrorSide) {
                    "bottom" -> { val seam = height * 0.62f; val dist = max(0f, seam - cy); my = seam + 4f + dist * 0.62f; fade = (1f - dist / max(1f, rect.height())).coerceIn(0f, 1f) }
                    "top" -> { val seam = height * 0.38f; val dist = max(0f, cy - seam); my = seam - 4f - dist * 0.62f; fade = (1f - dist / max(1f, rect.height())).coerceIn(0f, 1f) }
                    "right" -> { val seam = width * 0.56f; val dist = max(0f, seam - cx); mx = seam + 4f + dist * 0.78f; fade = (1f - dist / max(1f, rect.width())).coerceIn(0f, 1f) }
                    else -> { val seam = width * 0.44f; val dist = max(0f, cx - seam); mx = seam - 4f - dist * 0.78f; fade = (1f - dist / max(1f, rect.width())).coerceIn(0f, 1f) }
                }
                val ma = (min(0.95f, computeExposureAlpha(mirrorOpacity * fade * 0.86f, contrast, dotScale)) * 255f).toInt()
                if (ma > 10) { paint.alpha = ma; drawShape(canvas, mx, my, r * 0.92f) }
            }
        }
        if (active) postInvalidateOnAnimation()
    }

    private fun drawShape(canvas: Canvas, cx: Float, cy: Float, r: Float) {
        paint.style = if (dotShape == "ring" || dotShape == "cross" || dotShape == "line") Paint.Style.STROKE else Paint.Style.FILL
        paint.strokeWidth = max(0.8f, r * 0.38f)
        when (dotShape) {
            "square" -> { val s = r * 0.81f; canvas.drawRect(cx - s, cy - s, cx + s, cy + s, paint) }
            "diamond" -> { val d = r * 1.18f; path.reset(); path.moveTo(cx, cy - d); path.lineTo(cx + d, cy); path.lineTo(cx, cy + d); path.lineTo(cx - d, cy); path.close(); canvas.drawPath(path, paint) }
            "triangle" -> { val d = r * 1.24f; path.reset(); path.moveTo(cx, cy - d); path.lineTo(cx + d * 0.92f, cy + d * 0.72f); path.lineTo(cx - d * 0.92f, cy + d * 0.72f); path.close(); canvas.drawPath(path, paint) }
            "cross" -> { val a = r * 1.18f; canvas.drawLine(cx - a, cy, cx + a, cy, paint); canvas.drawLine(cx, cy - a, cx, cy + a, paint) }
            "line" -> { val l = r * 1.45f; canvas.drawLine(cx - l * 0.7f, cy + l * 0.7f, cx + l * 0.7f, cy - l * 0.7f, paint) }
            "star" -> { val o = r * 1.28f; val inn = r * 0.42f; path.reset(); path.moveTo(cx, cy - o); path.lineTo(cx + inn * 0.75f, cy - inn * 0.75f); path.lineTo(cx + o, cy); path.lineTo(cx + inn * 0.75f, cy + inn * 0.75f); path.lineTo(cx, cy + o); path.lineTo(cx - inn * 0.75f, cy + inn * 0.75f); path.lineTo(cx - o, cy); path.lineTo(cx - inn * 0.75f, cy - inn * 0.75f); path.close(); canvas.drawPath(path, paint) }
            else -> canvas.drawCircle(cx, cy, r, paint)
        }
    }
}
`;

  return [
    { filename: `view_${slug}.xml`, language: 'xml', label: `view_${slug}.xml`, code: layoutXml },
    { filename: `attrs_${slug}.xml`, language: 'xml', label: `attrs_${slug}.xml`, code: attrsXml },
    { filename: `bg_${slug}.xml`, language: 'xml', label: `bg_${slug}.xml`, code: bgXml },
    { filename: `${name}View.kt`, language: 'kotlin', label: `${name}View.kt`, code: viewKt },
  ];
}

export function generateParityHtmlFiles(
  config: ArtConfig,
  customField?: CustomFieldData | null
): ExportFile[] {
  const customGrid = customField ? encodeCustomFieldGrid(customField, 48) : null;
  const name = customGrid ? customGrid.classStem : toExportPascal(config.preset);
  const colors = resolveEffectiveColors(config);
  const maxParticles = getExportMaxParticles(config);
  const densityFn = customGrid ? jsCustomDensityFn(customGrid, false) : jsPresetDensity(config.preset, false);
  const poseFn = jsPoseFn(config.preset, Boolean(customGrid), false);

  const cfgObj = {
    background: config.background,
    dotPrimary: config.dotPrimary,
    dotSecondary: config.dotSecondary,
    dotShape: config.dotShape,
    spacing: config.spacing,
    density: config.density,
    contrast: config.contrast,
    invert: config.invert,
    mirrorSide: config.mirrorSide,
    mirrorOpacity: config.mirrorOpacity,
    depth3d: config.depth3d,
    tilt3d: config.tilt3d,
    dotScale: config.dotScale,
    dispersal: config.dispersal,
    touchRadius: config.touchRadius,
    touchStrength: config.touchStrength,
    touchMode: config.touchMode,
    touchReaction: config.touchReaction,
    springStiffness: config.springStiffness,
    waveSpeed: config.waveSpeed,
    maxParticles,
    seed: config.seed,
    playing: config.playing,
  };

  const code = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${customGrid ? customGrid.label : name} — Lattice Studio</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 100%; height: 100%; overflow: hidden; background: ${colors.background}; font-family: system-ui, sans-serif; }
    canvas { display: block; width: 100%; height: 100%; touch-action: none; cursor: crosshair; }
  </style>
</head>
<body>
  <canvas id="art"></canvas>
  <script>
    const CFG = ${JSON.stringify(cfgObj, null, 2)};
    const canvas = document.getElementById('art');
    const ctx = canvas.getContext('2d');
    const mulberry32 = (s) => { let st = s >>> 0; return () => { st = (st + 0x6D2B79F5) | 0; let t = Math.imul(st ^ (st >>> 15), 1 | st); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
    ${jsColorContrastHelpers(false)}
    const effColors = resolveEffectiveColors(CFG.background, CFG.dotPrimary, CFG.dotSecondary, CFG.invert, CFG.contrast);
    const [r1, g1, b1] = effColors.p;
    const [r2, g2, b2] = effColors.s;
    document.body.style.background = effColors.bg;

    ${densityFn}
    ${poseFn}

    let w = 1, h = 1, pts = [], waves = [], ptr = { active: false, nx: 0, ny: 0 }, tiltX = 0, tiltY = 0, elapsed = 0, last = performance.now();

    function primaryRect() {
      switch (CFG.mirrorSide) {
        case 'bottom': return { x: w * 0.19, y: 0, w: w * 0.62, h: h * 0.62 };
        case 'top': return { x: w * 0.19, y: h * 0.38, w: w * 0.62, h: h * 0.62 };
        case 'right': return { x: 0, y: h * 0.22, w: w * 0.56, h: h * 0.56 };
        case 'left': return { x: w * 0.44, y: h * 0.22, w: w * 0.56, h: h * 0.56 };
        default: return { x: 0, y: 0, w, h };
      }
    }

    function build() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = Math.max(120, window.innerWidth); h = Math.max(120, window.innerHeight);
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const dFactor = Math.max(0.25, Math.min(2.4, CFG.density));
      const step = Math.max(2.6, CFG.spacing / Math.sqrt(dFactor));
      let cols = Math.max(16, Math.floor(w / step)), rows = Math.max(16, Math.floor(h / step));
      if (cols * rows > CFG.maxParticles * 1.65) {
        const sc = Math.sqrt((cols * rows) / (CFG.maxParticles * 1.65));
        cols = Math.max(16, Math.floor(cols / sc)); rows = Math.max(16, Math.floor(rows / sc));
      }
      const rng = mulberry32(CFG.seed), rawThresh = Math.max(0.015, 0.055 - dFactor * 0.02);
      pts = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const nx = ((c + 0.5) / cols) * 2 - 1, ny = ((r + 0.5) / rows) * 2 - 1;
        const raw = evaluateDensity(nx, ny, CFG.seed);
        if (raw <= rawThresh) continue;
        const d = Math.min(1, Math.max(0.001, raw)), ang = rng() * Math.PI * 2;
        const sp = (0.04 + Math.pow(rng(), 0.72) * 0.24) * (1.18 - d * 0.45);
        const sx = Math.cos(ang) * sp, sy = Math.sin(ang) * sp;
        const radialLift = Math.max(0, 1 - Math.hypot(nx, ny) * 0.72) * 0.26;
        const baseZ = Math.min(1, Math.max(-0.2, d * 0.86 + radialLift - 0.14));
        pts.push({ bx: nx, by: ny, bz: baseZ, sx, sy, ox: sx * 0.65, oy: sy * 0.65, vx: 0, vy: 0, d, tm: Math.max(0, Math.min(1, 1 - d * 0.9 + (rng() - 0.5) * 0.35)), j: rng(), heat: 0, wait: Math.hypot(nx, ny) * 0.36 + rng() * 0.08, shown: 0 });
      }
      if (pts.length > CFG.maxParticles) {
        const out = [];
        for (let i = 0; i < CFG.maxParticles; i++) out.push(pts[Math.floor((i * pts.length) / CFG.maxParticles)]);
        pts = out;
      }
    }

    function drawShape(cx, cy, r) {
      ctx.beginPath();
      switch (CFG.dotShape) {
        case 'square': { const s = r * 1.62; ctx.rect(cx - s * 0.5, cy - s * 0.5, s, s); ctx.fill(); break; }
        case 'diamond': { const d = r * 1.18; ctx.moveTo(cx, cy - d); ctx.lineTo(cx + d, cy); ctx.lineTo(cx, cy + d); ctx.lineTo(cx - d, cy); ctx.closePath(); ctx.fill(); break; }
        case 'triangle': { const d = r * 1.24; ctx.moveTo(cx, cy - d); ctx.lineTo(cx + d * 0.92, cy + d * 0.72); ctx.lineTo(cx - d * 0.92, cy + d * 0.72); ctx.closePath(); ctx.fill(); break; }
        case 'ring': { ctx.lineWidth = Math.max(0.8, r * 0.36); ctx.arc(cx, cy, Math.max(0.95, r * 1.05), 0, Math.PI * 2); ctx.stroke(); break; }
        case 'cross': { const a = r * 1.18; ctx.lineWidth = Math.max(0.8, r * 0.36); ctx.moveTo(cx - a, cy); ctx.lineTo(cx + a, cy); ctx.moveTo(cx, cy - a); ctx.lineTo(cx, cy + a); ctx.stroke(); break; }
        case 'line': { const l = r * 1.45; ctx.lineWidth = Math.max(0.9, r * 0.44); ctx.moveTo(cx - l * 0.7, cy + l * 0.7); ctx.lineTo(cx + l * 0.7, cy - l * 0.7); ctx.stroke(); break; }
        case 'star': { const o = r * 1.28, n = r * 0.42; ctx.moveTo(cx, cy - o); ctx.lineTo(cx + n * 0.75, cy - n * 0.75); ctx.lineTo(cx + o, cy); ctx.lineTo(cx + n * 0.75, cy + n * 0.75); ctx.lineTo(cx, cy + o); ctx.lineTo(cx - n * 0.75, cy + n * 0.75); ctx.lineTo(cx - o, cy); ctx.lineTo(cx - n * 0.75, cy - n * 0.75); ctx.closePath(); ctx.fill(); break; }
        default: ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      }
    }

    function tick(now) {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000)); last = now;
      const animAmp = CFG.playing ? Math.min(1, Math.max(0, CFG.waveSpeed * 0.5)) : 0;
      const rate = animAmp > 0 ? 0.35 + animAmp * 1.15 : 0;
      if (animAmp > 0) elapsed += dt;
      for (let i = waves.length - 1; i >= 0; i--) { waves[i].r += 2.65 * dt; if (waves[i].r > 2.6) waves.splice(i, 1); }
      const tl = 1 - Math.exp(-5.5 * dt);
      tiltX += ((CFG.tilt3d && ptr.active ? ptr.nx * 0.85 : 0) - tiltX) * tl;
      tiltY += ((CFG.tilt3d && ptr.active ? ptr.ny * 0.75 : 0) - tiltY) * tl;

      ctx.fillStyle = effColors.bg; ctx.fillRect(0, 0, w, h);
      const rect = primaryRect(), minDim = Math.max(100, Math.min(w, h)), touchR = (CFG.touchRadius / minDim) * 2;
      const sizeRatio = CFG.mirrorSide === 'off' ? 1 : Math.min(rect.w / Math.max(1, w), rect.h / Math.max(1, h));
      const stiff = CFG.springStiffness * 68, damp = Math.exp(-5.6 * dt), cool = Math.exp(-2.6 * dt);
      const baseR = Math.max(0.55, CFG.spacing * 0.44 * CFG.dotScale / Math.pow(Math.max(0.45, CFG.density), 0.28) * (0.35 + 0.65 * sizeRatio));
      const baseLayerAlpha = CFG.dispersal > 0.5 ? 0.82 : 0.94;
      const d3 = Math.max(0, Math.min(1, CFG.depth3d || 0));
      const yaw = tiltX * 0.34 * d3, pitch = -tiltY * 0.28 * d3;
      const cosY = Math.cos(yaw), sinY = Math.sin(yaw), cosP = Math.cos(pitch), sinP = Math.sin(pitch);
      const fov = 3.15, zScale = 0.52 * d3;
      const shOffX = (1.2 + d3 * 2.8 + tiltX * 1.4 * d3), shOffY = (1.4 + d3 * 3.4 + tiltY * 1.4 * d3);
      const shCol = 'rgb(' + r2 + ',' + g2 + ',' + b2 + ')';

      for (const p of pts) {
        if (p.wait > 0) { p.wait = Math.max(0, p.wait - dt); continue; }
        if (p.shown < 1) p.shown = Math.min(1, p.shown + (1 - p.shown) * Math.min(1, dt * 5.2));
        p.heat *= cool;
        let ax = (p.sx * CFG.dispersal - p.ox) * stiff, ay = (p.sy * CFG.dispersal - p.oy) * stiff;
        const [pxOff, pyOff] = poseOffset(p.bx, p.by, animAmp > 0 ? elapsed * rate : 0);
        const cxN = p.bx + pxOff + p.ox, cyN = p.by + pyOff + p.oy;
        if (ptr.active) {
          const dx = cxN - ptr.nx, dy = cyN - ptr.ny, d = Math.hypot(dx, dy);
          if (d < touchR && d > 1e-4) {
            const f = 1 - d / touchR, ux = dx / d, uy = dy / d, force = f * f * CFG.touchStrength * 4.4;
            if (CFG.touchMode === 'attract') { ax -= ux * force * 0.7; ay -= uy * force * 0.7; }
            else if (CFG.touchMode === 'scatter') {
              const swirl = (p.j - 0.5) * 2.6;
              ax += (ux * 0.85 - uy * swirl * 0.45) * force * 1.15;
              ay += (uy * 0.85 + ux * swirl * 0.45) * force * 1.15;
            } else { ax += ux * force; ay += uy * force; }
            if (f * 1.25 > p.heat) p.heat = Math.min(1, f * 1.25);
          }
        }
        const wBand = CFG.touchReaction === 'ripple' ? 0.34 : CFG.touchReaction === 'pulse' ? 0.38 : 0.2;
        const wForce = CFG.touchReaction === 'pulse' ? 7.2 : CFG.touchReaction === 'ripple' ? 9.6 : CFG.touchReaction === 'scatter' ? 12.2 : 11.5;
        for (const wv of waves) {
          if (wv.r < 0) continue;
          const dx = cxN - wv.x, dy = cyN - wv.y, d = Math.hypot(dx, dy), delta = d - wv.r, off = Math.abs(delta);
          if (off < wBand && d > 1e-4) {
            const n = 1 - off / wBand, ux = dx / d, uy = dy / d;
            const mod = CFG.touchReaction === 'ripple' ? Math.sin((delta / wBand) * Math.PI * 2.5) : CFG.touchReaction === 'scatter' ? 0.55 + p.j * 0.9 : 1;
            const swirl = CFG.touchReaction === 'scatter' ? (p.j - 0.5) * 1.8 : 0;
            ax += (ux - uy * swirl * 0.35) * n * mod * wForce * CFG.touchStrength;
            ay += (uy + ux * swirl * 0.35) * n * mod * wForce * CFG.touchStrength;
            const wh = n * (CFG.touchReaction === 'pulse' ? 1.2 : 0.95);
            if (wh > p.heat) p.heat = wh;
          }
        }
        p.vx = (p.vx + ax * dt) * damp; p.vy = (p.vy + ay * dt) * damp;
        p.ox = Math.max(-1.2, Math.min(1.2, p.ox + p.vx * dt));
        p.oy = Math.max(-1.2, Math.min(1.2, p.oy + p.vy * dt));

        let nx = p.bx + pxOff + p.ox, ny = p.by + pyOff + p.oy, persp = 1, depthSize = 1, depthNorm = 0.5;
        if (d3 > 0.01) {
          const pz = p.bz * zScale;
          const x1 = nx * cosY + pz * sinY, z1 = -nx * sinY + pz * cosY;
          const y2 = ny * cosP - z1 * sinP, z2 = ny * sinP + z1 * cosP;
          persp = fov / Math.max(1.2, fov - z2);
          depthNorm = Math.min(1, Math.max(0, (z2 + 0.55) / 1.1));
          depthSize = 0.84 + depthNorm * 0.34;
          nx = x1 * persp; ny = y2 * persp;
        }
        const cx = rect.x + (nx + 1) * 0.5 * rect.w;
        const cy = rect.y + (ny + 1) * 0.5 * rect.h;
        const r = Math.max(0.5, baseR * (0.48 + p.d * 0.62) * (0.35 + p.shown * 0.65) * persp * depthSize);
        if (d3 > 0.15 && depthNorm > 0.52 && p.d > 0.4 && p.shown > 0.5) {
          ctx.fillStyle = shCol; ctx.strokeStyle = shCol;
          ctx.globalAlpha = Math.min(0.18, d3 * 0.14);
          drawShape(cx + shOffX, cy + shOffY, r * 0.92);
        }
        const baseTone = p.tm * 0.72, warm = Math.min(1, p.heat);
        const sh = applyContrastTone(baseTone + (1 - 2 * baseTone) * warm, CFG.contrast);
        const col = 'rgb(' + Math.round(r1 + (r2 - r1) * sh) + ',' + Math.round(g1 + (g2 - g1) * sh) + ',' + Math.round(b1 + (b2 - b1) * sh) + ')';
        ctx.fillStyle = col; ctx.strokeStyle = col;
        ctx.globalAlpha = computeExposureAlpha(baseLayerAlpha * (1 - sh * 0.14), CFG.contrast, CFG.dotScale);
        drawShape(cx, cy, r);
        if (CFG.mirrorSide !== 'off') {
          let mx = cx, my = cy, fade = 1;
          if (CFG.mirrorSide === 'bottom') { const s = h * 0.62, d = Math.max(0, s - cy); my = s + 4 + d * 0.62; fade = Math.max(0, 1 - d / Math.max(1, rect.h)); }
          else if (CFG.mirrorSide === 'top') { const s = h * 0.38, d = Math.max(0, cy - s); my = s - 4 - d * 0.62; fade = Math.max(0, 1 - d / Math.max(1, rect.h)); }
          else if (CFG.mirrorSide === 'right') { const s = w * 0.56, d = Math.max(0, s - cx); mx = s + 4 + d * 0.78; fade = Math.max(0, 1 - d / Math.max(1, rect.w)); }
          else { const s = w * 0.44, d = Math.max(0, cx - s); mx = s - 4 - d * 0.78; fade = Math.max(0, 1 - d / Math.max(1, rect.w)); }
          const ma = Math.min(0.95, computeExposureAlpha(CFG.mirrorOpacity * fade * 0.86, CFG.contrast, CFG.dotScale));
          if (ma > 0.04) { ctx.globalAlpha = ma; drawShape(mx, my, r * 0.92); }
        }
      }
      ctx.globalAlpha = 1;
      requestAnimationFrame(tick);
    }

    const toNorm = (e) => { const r = primaryRect(); return { nx: ((e.clientX - r.x) / Math.max(1, r.w)) * 2 - 1, ny: ((e.clientY - r.y) / Math.max(1, r.h)) * 2 - 1 }; };
    canvas.addEventListener('pointerdown', (e) => { const pt = toNorm(e); ptr = { active: true, ...pt }; if (CFG.touchReaction === 'ripple') { while (waves.length > 2) waves.shift(); waves.push({ x: pt.nx, y: pt.ny, r: 0 }, { x: pt.nx, y: pt.ny, r: -0.45 }); } else { if (waves.length >= 4) waves.shift(); waves.push({ x: pt.nx, y: pt.ny, r: 0 }); } });
    canvas.addEventListener('pointermove', (e) => { const pt = toNorm(e); ptr = { active: true, ...pt }; });
    canvas.addEventListener('pointerleave', () => { ptr.active = false; });
    canvas.addEventListener('pointerup', () => { ptr.active = false; });
    window.addEventListener('resize', build);
    build();
    requestAnimationFrame(tick);
  </script>
</body>
</html>`;

  return [{ filename: `${name}.html`, language: 'html', label: `${name}.html`, code }];
}

export function generateParityReactFiles(
  config: ArtConfig,
  customField?: CustomFieldData | null
): ExportFile[] {
  const customGrid = customField ? encodeCustomFieldGrid(customField, 48) : null;
  const name = customGrid ? customGrid.classStem : toExportPascal(config.preset);
  const maxParticles = getExportMaxParticles(config);
  const densityFn = customGrid ? jsCustomDensityFn(customGrid, true) : jsPresetDensity(config.preset, true);
  const poseFn = jsPoseFn(config.preset, Boolean(customGrid), true);

  const code = `import { useEffect, useRef } from 'react';

export interface ${name}Props {
  background?: string;
  dotPrimary?: string;
  dotSecondary?: string;
  dotShape?: 'circle' | 'square' | 'diamond' | 'ring' | 'cross' | 'triangle' | 'line' | 'star';
  spacing?: number;
  density?: number;
  contrast?: number;
  invert?: boolean;
  mirrorSide?: 'off' | 'bottom' | 'top' | 'left' | 'right';
  mirrorOpacity?: number;
  depth3d?: number;
  tilt3d?: boolean;
  dotScale?: number;
  dispersal?: number;
  touchRadius?: number;
  touchStrength?: number;
  touchMode?: 'repel' | 'attract' | 'scatter';
  touchReaction?: 'wave' | 'ripple' | 'pulse' | 'scatter';
  springStiffness?: number;
  waveSpeed?: number;
  maxParticles?: number;
  seed?: number;
  playing?: boolean;
  className?: string;
}

${jsColorContrastHelpers(true)}
${densityFn}
${poseFn}

export function ${name}({
  background = '${config.background}',
  dotPrimary = '${config.dotPrimary}',
  dotSecondary = '${config.dotSecondary}',
  dotShape = '${config.dotShape}',
  spacing = ${config.spacing},
  density = ${config.density.toFixed(2)},
  contrast = ${config.contrast.toFixed(2)},
  invert = ${config.invert},
  mirrorSide = '${config.mirrorSide}',
  mirrorOpacity = ${config.mirrorOpacity.toFixed(2)},
  depth3d = ${config.depth3d.toFixed(2)},
  tilt3d = ${config.tilt3d},
  dotScale = ${config.dotScale.toFixed(2)},
  dispersal = ${config.dispersal.toFixed(2)},
  touchRadius = ${config.touchRadius},
  touchStrength = ${config.touchStrength.toFixed(2)},
  touchMode = '${config.touchMode}',
  touchReaction = '${config.touchReaction}',
  springStiffness = ${config.springStiffness.toFixed(3)},
  waveSpeed = ${config.waveSpeed.toFixed(2)},
  maxParticles = ${maxParticles},
  seed = ${config.seed},
  playing = ${config.playing},
  className = 'w-full h-full block',
}: ${name}Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const effColors = resolveEffectiveColors(background, dotPrimary, dotSecondary, invert, contrast);
    const [r1, g1, b1] = effColors.p;
    const [r2, g2, b2] = effColors.s;
    const mulberry32 = (s: number) => {
      let st = s >>> 0;
      return () => { st = (st + 0x6D2B79F5) | 0; let t = Math.imul(st ^ (st >>> 15), 1 | st); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    };

    type Pt = { bx: number; by: number; sx: number; sy: number; ox: number; oy: number; vx: number; vy: number; d: number; tm: number; j: number; heat: number; wait: number; shown: number };
    let w = 1, h = 1, pts: Pt[] = [], raf = 0, elapsed = 0, last = performance.now(), tiltX = 0, tiltY = 0;
    const ptr = { active: false, nx: 0, ny: 0 };
    const waves: Array<{ x: number; y: number; r: number }> = [];

    const primaryRect = () => {
      switch (mirrorSide) {
        case 'bottom': return { x: w * 0.19, y: 0, w: w * 0.62, h: h * 0.62 };
        case 'top': return { x: w * 0.19, y: h * 0.38, w: w * 0.62, h: h * 0.62 };
        case 'right': return { x: 0, y: h * 0.22, w: w * 0.56, h: h * 0.56 };
        case 'left': return { x: w * 0.44, y: h * 0.22, w: w * 0.56, h: h * 0.56 };
        default: return { x: 0, y: 0, w, h };
      }
    };

    const build = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = Math.max(120, rect.width); h = Math.max(120, rect.height);
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const dFactor = Math.max(0.25, Math.min(2.4, density));
      const step = Math.max(2.6, spacing / Math.sqrt(dFactor));
      let cols = Math.max(16, Math.floor(w / step)), rows = Math.max(16, Math.floor(h / step));
      if (cols * rows > maxParticles * 1.65) {
        const sc = Math.sqrt((cols * rows) / (maxParticles * 1.65));
        cols = Math.max(16, Math.floor(cols / sc)); rows = Math.max(16, Math.floor(rows / sc));
      }
      const rng = mulberry32(seed), rawThresh = Math.max(0.015, 0.055 - dFactor * 0.02);
      pts = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const nx = ((c + 0.5) / cols) * 2 - 1, ny = ((r + 0.5) / rows) * 2 - 1;
        const raw = evaluateDensity(nx, ny, seed);
        if (raw <= rawThresh) continue;
        const d = Math.min(1, Math.max(0.001, raw)), ang = rng() * Math.PI * 2;
        const sp = (0.04 + Math.pow(rng(), 0.72) * 0.24) * (1.18 - d * 0.45);
        const sx = Math.cos(ang) * sp, sy = Math.sin(ang) * sp;
        pts.push({ bx: nx, by: ny, sx, sy, ox: sx * 0.65, oy: sy * 0.65, vx: 0, vy: 0, d, tm: Math.max(0, Math.min(1, 1 - d * 0.9 + (rng() - 0.5) * 0.35)), j: rng(), heat: 0, wait: Math.hypot(nx, ny) * 0.36 + rng() * 0.08, shown: 0 });
      }
      if (pts.length > maxParticles) {
        const out: Pt[] = [];
        for (let i = 0; i < maxParticles; i++) out.push(pts[Math.floor((i * pts.length) / maxParticles)]);
        pts = out;
      }
    };

    const drawShape = (cx: number, cy: number, r: number) => {
      ctx.beginPath();
      switch (dotShape) {
        case 'square': { const s = r * 1.62; ctx.rect(cx - s * 0.5, cy - s * 0.5, s, s); ctx.fill(); break; }
        case 'diamond': { const d = r * 1.18; ctx.moveTo(cx, cy - d); ctx.lineTo(cx + d, cy); ctx.lineTo(cx, cy + d); ctx.lineTo(cx - d, cy); ctx.closePath(); ctx.fill(); break; }
        case 'triangle': { const d = r * 1.24; ctx.moveTo(cx, cy - d); ctx.lineTo(cx + d * 0.92, cy + d * 0.72); ctx.lineTo(cx - d * 0.92, cy + d * 0.72); ctx.closePath(); ctx.fill(); break; }
        case 'ring': { ctx.lineWidth = Math.max(0.8, r * 0.36); ctx.arc(cx, cy, Math.max(0.95, r * 1.05), 0, Math.PI * 2); ctx.stroke(); break; }
        case 'cross': { const a = r * 1.18; ctx.lineWidth = Math.max(0.8, r * 0.36); ctx.moveTo(cx - a, cy); ctx.lineTo(cx + a, cy); ctx.moveTo(cx, cy - a); ctx.lineTo(cx, cy + a); ctx.stroke(); break; }
        case 'line': { const l = r * 1.45; ctx.lineWidth = Math.max(0.9, r * 0.44); ctx.moveTo(cx - l * 0.7, cy + l * 0.7); ctx.lineTo(cx + l * 0.7, cy - l * 0.7); ctx.stroke(); break; }
        case 'star': { const o = r * 1.28, n = r * 0.42; ctx.moveTo(cx, cy - o); ctx.lineTo(cx + n * 0.75, cy - n * 0.75); ctx.lineTo(cx + o, cy); ctx.lineTo(cx + n * 0.75, cy + n * 0.75); ctx.lineTo(cx, cy + o); ctx.lineTo(cx - n * 0.75, cy + n * 0.75); ctx.lineTo(cx - o, cy); ctx.lineTo(cx - n * 0.75, cy - n * 0.75); ctx.closePath(); ctx.fill(); break; }
        default: ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      }
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000)); last = now;
      const animAmp = playing ? Math.min(1, Math.max(0, waveSpeed * 0.5)) : 0;
      const rate = animAmp > 0 ? 0.35 + animAmp * 1.15 : 0;
      if (animAmp > 0) elapsed += dt;
      for (let i = waves.length - 1; i >= 0; i--) { waves[i].r += 2.65 * dt; if (waves[i].r > 2.6) waves.splice(i, 1); }
      const tl = 1 - Math.exp(-5.5 * dt);
      tiltX += ((tilt3d && ptr.active ? ptr.nx * 0.85 : 0) - tiltX) * tl;
      tiltY += ((tilt3d && ptr.active ? ptr.ny * 0.75 : 0) - tiltY) * tl;

      ctx.fillStyle = effColors.bg; ctx.fillRect(0, 0, w, h);
      const rect = primaryRect(), touchR = (touchRadius / Math.max(100, Math.min(w, h))) * 2;
      const sizeRatio = mirrorSide === 'off' ? 1 : Math.min(rect.w / Math.max(1, w), rect.h / Math.max(1, h));
      const stiff = springStiffness * 68, damp = Math.exp(-5.6 * dt), cool = Math.exp(-2.6 * dt);
      const baseR = Math.max(0.55, spacing * 0.44 * dotScale / Math.pow(Math.max(0.45, density), 0.28) * (0.35 + 0.65 * sizeRatio));
      const baseLayerAlpha = dispersal > 0.5 ? 0.82 : 0.94;

      for (const p of pts) {
        if (p.wait > 0) { p.wait = Math.max(0, p.wait - dt); continue; }
        if (p.shown < 1) p.shown = Math.min(1, p.shown + (1 - p.shown) * Math.min(1, dt * 5.2));
        p.heat *= cool;
        let ax = (p.sx * dispersal - p.ox) * stiff, ay = (p.sy * dispersal - p.oy) * stiff;
        const [pxOff, pyOff] = poseOffset(p.bx, p.by, animAmp > 0 ? elapsed * rate : 0);
        const cxN = p.bx + pxOff + p.ox, cyN = p.by + pyOff + p.oy;
        if (ptr.active) {
          const dx = cxN - ptr.nx, dy = cyN - ptr.ny, d = Math.hypot(dx, dy);
          if (d < touchR && d > 1e-4) {
            const f = 1 - d / touchR, ux = dx / d, uy = dy / d, force = f * f * touchStrength * 4.4;
            if (touchMode === 'attract') { ax -= ux * force * 0.7; ay -= uy * force * 0.7; }
            else if (touchMode === 'scatter') {
              const swirl = (p.j - 0.5) * 2.6;
              ax += (ux * 0.85 - uy * swirl * 0.45) * force * 1.15;
              ay += (uy * 0.85 + ux * swirl * 0.45) * force * 1.15;
            } else { ax += ux * force; ay += uy * force; }
            if (f * 1.25 > p.heat) p.heat = Math.min(1, f * 1.25);
          }
        }
        const wBand = touchReaction === 'ripple' ? 0.34 : touchReaction === 'pulse' ? 0.38 : 0.2;
        const wForce = touchReaction === 'pulse' ? 7.2 : touchReaction === 'ripple' ? 9.6 : touchReaction === 'scatter' ? 12.2 : 11.5;
        for (const wv of waves) {
          if (wv.r < 0) continue;
          const dx = cxN - wv.x, dy = cyN - wv.y, d = Math.hypot(dx, dy), delta = d - wv.r, off = Math.abs(delta);
          if (off < wBand && d > 1e-4) {
            const n = 1 - off / wBand, ux = dx / d, uy = dy / d;
            const mod = touchReaction === 'ripple' ? Math.sin((delta / wBand) * Math.PI * 2.5) : touchReaction === 'scatter' ? 0.55 + p.j * 0.9 : 1;
            const swirl = touchReaction === 'scatter' ? (p.j - 0.5) * 1.8 : 0;
            ax += (ux - uy * swirl * 0.35) * n * mod * wForce * touchStrength;
            ay += (uy + ux * swirl * 0.35) * n * mod * wForce * touchStrength;
            const wh = n * (touchReaction === 'pulse' ? 1.2 : 0.95);
            if (wh > p.heat) p.heat = wh;
          }
        }
        p.vx = (p.vx + ax * dt) * damp; p.vy = (p.vy + ay * dt) * damp;
        p.ox = Math.max(-1.2, Math.min(1.2, p.ox + p.vx * dt));
        p.oy = Math.max(-1.2, Math.min(1.2, p.oy + p.vy * dt));
        const cx = rect.x + (p.bx + pxOff + p.ox + tiltX * 0.14 * depth3d * p.d + 1) * 0.5 * rect.w;
        const cy = rect.y + (p.by + pyOff + p.oy + tiltY * 0.14 * depth3d * p.d + 1) * 0.5 * rect.h;
        const r = Math.max(0.5, baseR * (0.48 + p.d * 0.62) * (0.35 + p.shown * 0.65));
        const baseTone = p.tm * 0.72, warm = Math.min(1, p.heat);
        const sh = applyContrastTone(baseTone + (1 - 2 * baseTone) * warm, contrast);
        const col = \`rgb(\${Math.round(r1 + (r2 - r1) * sh)},\${Math.round(g1 + (g2 - g1) * sh)},\${Math.round(b1 + (b2 - b1) * sh)})\`;
        ctx.fillStyle = col; ctx.strokeStyle = col;
        ctx.globalAlpha = computeExposureAlpha(baseLayerAlpha * (1 - sh * 0.14), contrast, dotScale);
        drawShape(cx, cy, r);
        if (mirrorSide !== 'off') {
          let mx = cx, my = cy, fade = 1;
          if (mirrorSide === 'bottom') { const s = h * 0.62, d = Math.max(0, s - cy); my = s + 4 + d * 0.62; fade = Math.max(0, 1 - d / Math.max(1, rect.h)); }
          else if (mirrorSide === 'top') { const s = h * 0.38, d = Math.max(0, cy - s); my = s - 4 - d * 0.62; fade = Math.max(0, 1 - d / Math.max(1, rect.h)); }
          else if (mirrorSide === 'right') { const s = w * 0.56, d = Math.max(0, s - cx); mx = s + 4 + d * 0.78; fade = Math.max(0, 1 - d / Math.max(1, rect.w)); }
          else { const s = w * 0.44, d = Math.max(0, cx - s); mx = s - 4 - d * 0.78; fade = Math.max(0, 1 - d / Math.max(1, rect.w)); }
          const ma = Math.min(0.95, computeExposureAlpha(mirrorOpacity * fade * 0.86, contrast, dotScale));
          if (ma > 0.04) { ctx.globalAlpha = ma; drawShape(mx, my, r * 0.92); }
        }
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(tick);
    };

    const toNorm = (e: PointerEvent) => {
      const b = canvas.getBoundingClientRect(), r = primaryRect();
      return { nx: ((e.clientX - b.left - r.x) / Math.max(1, r.w)) * 2 - 1, ny: ((e.clientY - b.top - r.y) / Math.max(1, r.h)) * 2 - 1 };
    };
    const onDown = (e: PointerEvent) => { const pt = toNorm(e); ptr.active = true; ptr.nx = pt.nx; ptr.ny = pt.ny; if (touchReaction === 'ripple') { while (waves.length > 2) waves.shift(); waves.push({ x: pt.nx, y: pt.ny, r: 0 }, { x: pt.nx, y: pt.ny, r: -0.45 }); } else { if (waves.length >= 4) waves.shift(); waves.push({ x: pt.nx, y: pt.ny, r: 0 }); } };
    const onMove = (e: PointerEvent) => { const pt = toNorm(e); ptr.active = true; ptr.nx = pt.nx; ptr.ny = pt.ny; };
    const onLeave = () => { ptr.active = false; };
    const ro = new ResizeObserver(build);
    ro.observe(canvas);
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerleave', onLeave);
    canvas.addEventListener('pointerup', onLeave);
    build();
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('pointerup', onLeave);
    };
  }, [background, dotPrimary, dotSecondary, dotShape, spacing, density, contrast, invert, mirrorSide, mirrorOpacity, depth3d, tilt3d, dotScale, dispersal, touchRadius, touchStrength, touchMode, touchReaction, springStiffness, waveSpeed, maxParticles, seed, playing]);

  return <canvas ref={canvasRef} className={className} style={{ background: resolveEffectiveColors(background, dotPrimary, dotSecondary, invert, contrast).bg }} />;
}
`;

  return [{ filename: `${name}.tsx`, language: 'tsx', label: `${name}.tsx`, code }];
}

export function generateParityDartFiles(
  config: ArtConfig,
  customField?: CustomFieldData | null
): ExportFile[] {
  const customGrid = customField ? encodeCustomFieldGrid(customField, 48) : null;
  const name = `${customGrid ? customGrid.classStem : toExportPascal(config.preset)}Canvas`;
  const maxParticles = getExportMaxParticles(config);
  const hex = (h: string) => `Color(0xFF${h.replace('#', '').toUpperCase().padStart(6, '0').slice(0, 6)})`;
  const densityFn = customGrid
    ? dartCustomDensityFn(customGrid)
    : `double _evaluateDensity(double nx, double ny, int seed) {
${
  config.preset === 'orbital-lattice'
    ? `  final a = (seed % 360) * math.pi / 180.0; final ct = math.cos(0.42); final st = math.sin(0.42);
  final x = nx * ct + ny * st; final y = (ny * ct - nx * st) / 0.54; final r = math.sqrt(x * x + y * y);
  if (r > 1.32) return 0.0;
  final arm = math.pow(math.max(0.0, math.cos((math.atan2(y, x) + a) * 2.0 - r * 7.6) * 0.5 + 0.5), 2.1).toDouble();
  return math.min(1.0, math.max(math.exp(-r * r * 18.0), math.exp(-r * r * 1.9) * (0.35 + 0.65 * arm) * 0.85 + math.exp(-math.pow((r - 0.72) / 0.14, 2)) * (0.4 + 0.6 * arm) * 0.55));`
    : config.preset === 'wave-interference'
    ? `  final ph = (seed % 100) * 0.0628;
  final d1 = math.sqrt((nx + 0.38) * (nx + 0.38) + (ny + 0.28) * (ny + 0.28));
  final d2 = math.sqrt((nx - 0.42) * (nx - 0.42) + (ny + 0.16) * (ny + 0.16));
  final d3 = math.sqrt((nx - 0.02) * (nx - 0.02) + (ny - 0.42) * (ny - 0.42));
  final s = (math.sin(d1 * 21.0 + ph) + math.sin(d2 * 19.0 - ph * 0.6) + math.sin(d3 * 17.0 + ph * 0.3)) / 3.0;
  return math.min(1.0, math.pow(math.max(0.0, s), 1.65).toDouble() * math.exp(-(nx * nx + ny * ny) * 1.45) * 1.25);`
    : config.preset === 'constellation-flow'
    ? `  final sh = (seed % 50) * 0.04; var best = 0.0;
  for (var k = -3; k <= 3; k++) {
    final cy = k * 0.21 + math.sin(nx * 2.6 + sh + k * 0.7) * 0.16 + math.cos(nx * 1.4 - k) * 0.08;
    final b = math.exp(-math.pow(ny - cy, 2) / (0.0014 + 0.0012 * (k.abs() / 3.0)));
    if (b > best) best = b;
  }
  return math.min(1.0, best * math.exp(-(nx * nx * 0.9 + ny * ny * 1.35)));`
    : config.preset === 'voronoi-stipple'
    ? `  var minD = 9.0; var secD = 9.0;
  for (var i = 0; i < 14; i++) {
    final s = seed + i * 7919;
    final d = math.sqrt(math.pow(nx - math.sin(s * 0.173) * 0.76, 2) + math.pow(ny - math.cos(s * 0.241) * 0.76, 2));
    if (d < minD) { secD = minD; minD = d; } else if (d < secD) { secD = d; }
  }
  return math.min(1.0, math.max(math.exp(-math.pow((secD - minD) / 0.075, 2)), math.exp(-math.pow(minD / 0.08, 2)) * 0.85) * math.exp(-(nx * nx + ny * ny) * 1.05));`
    : `  final ph = (seed % 360) * 0.01745;
  final e = math.exp(-((nx + 0.12) * (nx + 0.12) + (ny + 0.06) * (ny + 0.06)) * 2.4) * 1.15 + math.exp(-((nx - 0.34) * (nx - 0.34) + (ny - 0.22) * (ny - 0.22)) * 3.6) * 0.72 + math.exp(-((nx + 0.28) * (nx + 0.28) + (ny - 0.32) * (ny - 0.32)) * 4.2) * 0.56;
  return math.min(1.0, math.pow(math.cos(e * 24.0 + ph) * 0.5 + 0.5, 3.6).toDouble() * math.exp(-(nx * nx + ny * ny) * 1.35) * 1.25);`
}
}`;
  const poseFn = dartPoseFn(config.preset, Boolean(customGrid));

  const code = `import 'dart:math' as math;
import 'package:flutter/material.dart';

/// Interactive ${customGrid ? `"${customGrid.label}"` : name} artwork for Flutter CustomPainter.
/// Full parity export: density, contrast, invert, mirror reflection, 3D tilt, shapes,
/// touch modes, maxParticles cap, choreographed pose, and staggered intro reveal.
class ${name} extends StatefulWidget {
  const ${name}({
    super.key,
    this.dispersal = ${config.dispersal.toFixed(2)},
    this.spacing = ${config.spacing.toFixed(1)},
    this.density = ${config.density.toFixed(2)},
    this.contrast = ${config.contrast.toFixed(2)},
    this.invert = ${config.invert ? 'true' : 'false'},
    this.mirrorSide = '${config.mirrorSide}',
    this.mirrorOpacity = ${config.mirrorOpacity.toFixed(2)},
    this.depth3d = ${config.depth3d.toFixed(2)},
    this.tilt3d = ${config.tilt3d ? 'true' : 'false'},
    this.dotShape = '${config.dotShape}',
    this.dotScale = ${config.dotScale.toFixed(2)},
    this.touchRadius = ${config.touchRadius.toFixed(1)},
    this.touchStrength = ${config.touchStrength.toFixed(2)},
    this.touchMode = '${config.touchMode}',
    this.touchReaction = '${config.touchReaction}',
    this.springStiffness = ${config.springStiffness.toFixed(3)},
    this.waveSpeed = ${config.waveSpeed.toFixed(2)},
    this.maxParticles = ${maxParticles},
    this.seed = ${config.seed},
    this.backgroundColor = const ${hex(config.background)},
    this.dotPrimary = const ${hex(config.dotPrimary)},
    this.dotSecondary = const ${hex(config.dotSecondary)},
  });

  final double dispersal;
  final double spacing;
  final double density;
  final double contrast;
  final bool invert;
  final String mirrorSide;
  final double mirrorOpacity;
  final double depth3d;
  final bool tilt3d;
  final String dotShape;
  final double dotScale;
  final double touchRadius;
  final double touchStrength;
  final String touchMode;
  final String touchReaction;
  final double springStiffness;
  final double waveSpeed;
  final int maxParticles;
  final int seed;
  final Color backgroundColor;
  final Color dotPrimary;
  final Color dotSecondary;

  @override
  State<${name}> createState() => _${name}State();
}

class _Pt {
  _Pt(this.bx, this.by, this.sx, this.sy, this.d, this.tm, this.j, this.wait)
      : ox = sx * 0.65,
        oy = sy * 0.65;
  final double bx, by, sx, sy, d, tm, j;
  double ox, oy, vx = 0, vy = 0, heat = 0, wait, shown = 0;
}

class _TapWave {
  _TapWave(this.x, this.y, {this.r = 0});
  final double x, y;
  double r;
}

class _SeededRng {
  _SeededRng(int seed) : _st = seed & 0xFFFFFFFF;
  int _st;
  double next() {
    _st = (_st + 0x6D2B79F5) & 0xFFFFFFFF;
    var t = _st;
    t = ((t ^ (t >> 15)) * (t | 1)) & 0xFFFFFFFF;
    t = (t ^ (t + (((t ^ (t >> 7)) * (t | 61)) & 0xFFFFFFFF))) & 0xFFFFFFFF;
    return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296.0;
  }
}

${dartColorContrastHelpers()}

${densityFn}

${poseFn}

class _${name}State extends State<${name}> with SingleTickerProviderStateMixin {
  late final AnimationController _ticker;
  final List<_Pt> _pts = [];
  final List<_TapWave> _waves = [];
  Size _lastSize = Size.zero;
  double _elapsed = 0, _lastUs = 0, _px = 0, _py = 0, _tiltX = 0, _tiltY = 0;
  bool _active = false;

  @override
  void initState() {
    super.initState();
    _ticker = AnimationController(vsync: this, duration: const Duration(seconds: 60))..addListener(_step)..repeat();
  }

  @override
  void dispose() { _ticker.dispose(); super.dispose(); }

  Rect _primaryRect(Size size) {
    switch (widget.mirrorSide) {
      case 'bottom': return Rect.fromLTWH(size.width * 0.19, 0, size.width * 0.62, size.height * 0.62);
      case 'top': return Rect.fromLTWH(size.width * 0.19, size.height * 0.38, size.width * 0.62, size.height * 0.62);
      case 'right': return Rect.fromLTWH(0, size.height * 0.22, size.width * 0.56, size.height * 0.56);
      case 'left': return Rect.fromLTWH(size.width * 0.44, size.height * 0.22, size.width * 0.56, size.height * 0.56);
      default: return Offset.zero & size;
    }
  }

  void _ensure(Size size) {
    if (size == _lastSize && _pts.isNotEmpty) return;
    _lastSize = size; _pts.clear();
    final dFactor = widget.density.clamp(0.25, 2.4);
    final step = math.max(2.6, widget.spacing / math.sqrt(dFactor));
    var cols = (size.width / step).floor().clamp(16, 220);
    var rows = (size.height / step).floor().clamp(16, 220);
    if (cols * rows > widget.maxParticles * 1.65) {
      final sc = math.sqrt((cols * rows) / (widget.maxParticles * 1.65));
      cols = math.max(16, (cols / sc).floor()); rows = math.max(16, (rows / sc).floor());
    }
    final rng = _SeededRng(widget.seed);
    final rawThresh = math.max(0.015, 0.055 - dFactor * 0.02);
    final all = <_Pt>[];
    for (var r = 0; r < rows; r++) {
      final ny = ((r + 0.5) / rows) * 2.0 - 1.0;
      for (var c = 0; c < cols; c++) {
        final nx = ((c + 0.5) / cols) * 2.0 - 1.0;
        final raw = _evaluateDensity(nx, ny, widget.seed);
        if (raw <= rawThresh) continue;
        final d = raw.clamp(0.001, 1.0);
        final ang = rng.next() * math.pi * 2.0;
        final sp = (0.04 + math.pow(rng.next(), 0.72).toDouble() * 0.24) * (1.18 - d * 0.45);
        final j = rng.next();
        all.add(_Pt(nx, ny, math.cos(ang) * sp, math.sin(ang) * sp, d, (1.0 - d * 0.9 + (rng.next() - 0.5) * 0.35).clamp(0.0, 1.0), j, math.sqrt(nx * nx + ny * ny) * 0.36 + rng.next() * 0.08));
      }
    }
    if (all.length > widget.maxParticles) {
      final total = all.length;
      for (var i = 0; i < widget.maxParticles; i++) {
        _pts.add(all[(i * total) ~/ widget.maxParticles]);
      }
    } else {
      _pts.addAll(all);
    }
  }

  void _step() {
    final now = (_ticker.lastElapsedDuration?.inMicroseconds ?? 0).toDouble();
    final dt = _lastUs == 0 ? 0.016 : ((now - _lastUs) / 1e6).clamp(0.001, 0.05);
    _lastUs = now;
    final animAmp = (widget.waveSpeed * 0.5).clamp(0.0, 1.0);
    if (animAmp > 0) _elapsed += dt;
    for (var i = _waves.length - 1; i >= 0; i--) { _waves[i].r += 2.65 * dt; if (_waves[i].r > 2.6) _waves.removeAt(i); }
    final tl = 1.0 - math.exp(-5.5 * dt);
    _tiltX += ((widget.tilt3d && _active ? _px * 0.85 : 0.0) - _tiltX) * tl;
    _tiltY += ((widget.tilt3d && _active ? _py * 0.75 : 0.0) - _tiltY) * tl;
    final minDim = math.max(100.0, math.min(_lastSize.width, _lastSize.height));
    final touchR = (widget.touchRadius / minDim) * 2.0;
    final stiff = widget.springStiffness * 68.0;
    final damp = math.exp(-5.6 * dt), cool = math.exp(-2.6 * dt);
    for (final p in _pts) {
      if (p.wait > 0) { p.wait = math.max(0.0, p.wait - dt); continue; }
      if (p.shown < 1) p.shown = math.min(1.0, p.shown + (1.0 - p.shown) * math.min(1.0, dt * 5.2));
      p.heat *= cool;
      var ax = (p.sx * widget.dispersal - p.ox) * stiff, ay = (p.sy * widget.dispersal - p.oy) * stiff;
      final pose = _poseOffset(p.bx, p.by, animAmp > 0 ? _elapsed * (0.35 + animAmp * 1.15) : 0.0);
      final cx = p.bx + pose.dx + p.ox, cy = p.by + pose.dy + p.oy;
      if (_active) {
        final dx = cx - _px, dy = cy - _py, d = math.sqrt(dx * dx + dy * dy);
        if (d < touchR && d > 1e-4) {
          final f = 1.0 - d / touchR, ux = dx / d, uy = dy / d, force = f * f * widget.touchStrength * 4.4;
          if (widget.touchMode == 'attract') { ax -= ux * force * 0.7; ay -= uy * force * 0.7; }
          else if (widget.touchMode == 'scatter') {
            final swirl = (p.j - 0.5) * 2.6;
            ax += (ux * 0.85 - uy * swirl * 0.45) * force * 1.15;
            ay += (uy * 0.85 + ux * swirl * 0.45) * force * 1.15;
          } else { ax += ux * force; ay += uy * force; }
          if (f * 1.25 > p.heat) p.heat = (f * 1.25).clamp(0.0, 1.0);
        }
      }
      final wBand = widget.touchReaction == 'ripple' ? 0.34 : widget.touchReaction == 'pulse' ? 0.38 : 0.2;
      final wForce = widget.touchReaction == 'pulse' ? 7.2 : widget.touchReaction == 'ripple' ? 9.6 : widget.touchReaction == 'scatter' ? 12.2 : 11.5;
      for (final w in _waves) {
        if (w.r < 0) continue;
        final dx = cx - w.x, dy = cy - w.y, d = math.sqrt(dx * dx + dy * dy), delta = d - w.r, off = delta.abs();
        if (off < wBand && d > 1e-4) {
          final n = 1.0 - off / wBand, ux = dx / d, uy = dy / d;
          final mod = widget.touchReaction == 'ripple' ? math.sin((delta / wBand) * math.pi * 2.5) : widget.touchReaction == 'scatter' ? 0.55 + p.j * 0.9 : 1.0;
          final swirl = widget.touchReaction == 'scatter' ? (p.j - 0.5) * 1.8 : 0.0;
          ax += (ux - uy * swirl * 0.35) * n * mod * wForce * widget.touchStrength;
          ay += (uy + ux * swirl * 0.35) * n * mod * wForce * widget.touchStrength;
          final wh = n * (widget.touchReaction == 'pulse' ? 1.2 : 0.95);
          if (wh > p.heat) p.heat = wh;
        }
      }
      p.vx = (p.vx + ax * dt) * damp; p.vy = (p.vy + ay * dt) * damp;
      p.ox = (p.ox + p.vx * dt).clamp(-1.2, 1.2); p.oy = (p.oy + p.vy * dt).clamp(-1.2, 1.2);
    }
    setState(() {});
  }

  void _ptr(Offset local, Size size, {bool wave = false}) {
    final r = _primaryRect(size);
    _px = ((local.dx - r.left) / math.max(1.0, r.width)) * 2.0 - 1.0;
    _py = ((local.dy - r.top) / math.max(1.0, r.height)) * 2.0 - 1.0;
    _active = true;
    if (wave) { if (widget.touchReaction == 'ripple') { while (_waves.length > 2) _waves.removeAt(0); _waves.add(_TapWave(_px, _py, r: 0)); _waves.add(_TapWave(_px, _py, r: -0.45)); } else { if (_waves.length >= 4) _waves.removeAt(0); _waves.add(_TapWave(_px, _py)); } }
  }

  @override
  Widget build(BuildContext context) => LayoutBuilder(builder: (context, constraints) {
    final size = Size(constraints.maxWidth, constraints.maxHeight);
    _ensure(size);
    return GestureDetector(
      onPanDown: (d) => _ptr(d.localPosition, size, wave: true),
      onPanUpdate: (d) => _ptr(d.localPosition, size),
      onPanEnd: (_) => _active = false,
      onPanCancel: () => _active = false,
      child: CustomPaint(size: size, painter: _${name}Painter(_pts, _elapsed, widget, _primaryRect(size), _tiltX, _tiltY)),
    );
  });
}

class _${name}Painter extends CustomPainter {
  _${name}Painter(this.pts, this.elapsed, this.w, this.rect, this.tiltX, this.tiltY);
  final List<_Pt> pts;
  final double elapsed, tiltX, tiltY;
  final ${name} w;
  final Rect rect;

  void _draw(Canvas c, Offset o, double r, Paint p) {
    switch (w.dotShape) {
      case 'square': final s = r * 1.62; c.drawRect(Rect.fromCenter(center: o, width: s, height: s), p); break;
      case 'diamond': final d = r * 1.18; c.drawPath(Path()..moveTo(o.dx, o.dy - d)..lineTo(o.dx + d, o.dy)..lineTo(o.dx, o.dy + d)..lineTo(o.dx - d, o.dy)..close(), p); break;
      case 'triangle': final t = r * 1.24; c.drawPath(Path()..moveTo(o.dx, o.dy - t)..lineTo(o.dx + t * 0.92, o.dy + t * 0.72)..lineTo(o.dx - t * 0.92, o.dy + t * 0.72)..close(), p); break;
      case 'ring': c.drawCircle(o, math.max(0.95, r * 1.05), Paint()..color = p.color..style = PaintingStyle.stroke..strokeWidth = math.max(0.8, r * 0.36)); break;
      case 'cross': final a = r * 1.18; final st = Paint()..color = p.color..strokeWidth = math.max(0.8, r * 0.36)..strokeCap = StrokeCap.round; c.drawLine(Offset(o.dx - a, o.dy), Offset(o.dx + a, o.dy), st); c.drawLine(Offset(o.dx, o.dy - a), Offset(o.dx, o.dy + a), st); break;
      case 'line': final l = r * 1.45; final st = Paint()..color = p.color..strokeWidth = math.max(0.9, r * 0.44)..strokeCap = StrokeCap.round; c.drawLine(Offset(o.dx - l * 0.7, o.dy + l * 0.7), Offset(o.dx + l * 0.7, o.dy - l * 0.7), st); break;
      case 'star': final u = r * 1.28, n = r * 0.42; c.drawPath(Path()..moveTo(o.dx, o.dy - u)..lineTo(o.dx + n * 0.75, o.dy - n * 0.75)..lineTo(o.dx + u, o.dy)..lineTo(o.dx + n * 0.75, o.dy + n * 0.75)..lineTo(o.dx, o.dy + u)..lineTo(o.dx - n * 0.75, o.dy + n * 0.75)..lineTo(o.dx - u, o.dy)..lineTo(o.dx - n * 0.75, o.dy - n * 0.75)..close(), p); break;
      default: c.drawCircle(o, r, p);
    }
  }

  @override
  void paint(Canvas canvas, Size size) {
    final eff = _resolveEffectiveColors(w.backgroundColor, w.dotPrimary, w.dotSecondary, w.invert, w.contrast);
    final effBg = eff[0], effPrimary = eff[1], effSecondary = eff[2];
    canvas.drawRect(Offset.zero & size, Paint()..color = effBg);
    final sizeRatio = w.mirrorSide == 'off' ? 1.0 : math.min(rect.width / math.max(1.0, size.width), rect.height / math.max(1.0, size.height));
    final baseR = math.max(0.55, w.spacing * 0.44 * w.dotScale / math.pow(math.max(0.45, w.density), 0.28) * (0.35 + 0.65 * sizeRatio));
    final baseLayerAlpha = w.dispersal > 0.5 ? 0.82 : 0.94;
    final animAmp = (w.waveSpeed * 0.5).clamp(0.0, 1.0);
    final rate = animAmp > 0 ? 0.35 + animAmp * 1.15 : 0.0;
    final paint = Paint()..isAntiAlias = true;
    for (final p in pts) {
      if (p.shown <= 0.04) continue;
      final pose = _poseOffset(p.bx, p.by, animAmp > 0 ? elapsed * rate : 0.0);
      final cx = rect.left + (p.bx + pose.dx + p.ox + tiltX * 0.14 * w.depth3d * p.d + 1.0) * 0.5 * rect.width;
      final cy = rect.top + (p.by + pose.dy + p.oy + tiltY * 0.14 * w.depth3d * p.d + 1.0) * 0.5 * rect.height;
      final r = math.max(0.5, baseR * (0.48 + p.d * 0.62) * (0.35 + p.shown * 0.65));
      final baseTone = p.tm * 0.72, warm = math.min(1.0, p.heat);
      final sh = _applyContrastTone(baseTone + (1.0 - 2.0 * baseTone) * warm, w.contrast);
      final mainA = _computeExposureAlpha(baseLayerAlpha * (1.0 - sh * 0.14), w.contrast, w.dotScale);
      paint.color = Color.lerp(effPrimary, effSecondary, sh)!.withValues(alpha: mainA);
      _draw(canvas, Offset(cx, cy), r, paint);
      if (w.mirrorSide != 'off') {
        var mx = cx, my = cy, fade = 1.0;
        if (w.mirrorSide == 'bottom') { final s = size.height * 0.62, d = math.max(0.0, s - cy); my = s + 4.0 + d * 0.62; fade = (1.0 - d / math.max(1.0, rect.height)).clamp(0.0, 1.0); }
        else if (w.mirrorSide == 'top') { final s = size.height * 0.38, d = math.max(0.0, cy - s); my = s - 4.0 - d * 0.62; fade = (1.0 - d / math.max(1.0, rect.height)).clamp(0.0, 1.0); }
        else if (w.mirrorSide == 'right') { final s = size.width * 0.56, d = math.max(0.0, s - cx); mx = s + 4.0 + d * 0.78; fade = (1.0 - d / math.max(1.0, rect.width)).clamp(0.0, 1.0); }
        else { final s = size.width * 0.44, d = math.max(0.0, cx - s); mx = s - 4.0 - d * 0.78; fade = (1.0 - d / math.max(1.0, rect.width)).clamp(0.0, 1.0); }
        final ma = math.min(0.95, _computeExposureAlpha(w.mirrorOpacity * fade * 0.86, w.contrast, w.dotScale));
        if (ma > 0.04) { paint.color = paint.color.withValues(alpha: ma); _draw(canvas, Offset(mx, my), r * 0.92, paint); }
      }
    }
  }

  @override
  bool shouldRepaint(covariant _${name}Painter oldDelegate) => true;
}
`;

  return [{ filename: `${name}.dart`, language: 'dart', label: `${name}.dart`, code }];
}
