import { configToBrailleTxt, fieldToBrailleTxt } from '../engine/brailleLibrary';
import { buildParticles, getMirrorLayout, resolveEffectiveColors } from '../engine/particles';
import { ArtConfig, CustomFieldData, ExportFile, ExportFormat, PresetId } from '../engine/types';
import {
  generateBrailleComposeFiles,
  generateBrailleHtmlFiles,
  generateBrailleReactFiles,
  generateBrailleSvgFiles,
  generateBrailleXmlFiles,
} from './brailleExporters';
import { generateBrailleDartFiles } from './dartExporters';
import {
  generateParityComposeFiles,
  generateParityDartFiles,
  generateParityHtmlFiles,
  generateParityReactFiles,
  generateParityXmlFiles,
} from './parityExporters';

function hexToKotlinColor(hex: string): string {
  const clean = hex.replace('#', '').toUpperCase().padEnd(6, '0').slice(0, 6);
  return `Color(0xFF${clean})`;
}

function hexToXmlColor(hex: string): string {
  const clean = hex.replace('#', '').toUpperCase().padEnd(6, '0').slice(0, 6);
  return `#FF${clean}`;
}

function toPascalName(preset: PresetId): string {
  return preset
    .split('-')
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join('');
}

function kotlinDensityFunction(preset: PresetId): string {
  switch (preset) {
    case 'topographic-ripple':
      return `private fun densityField(nx: Float, ny: Float, seed: Int): Float {
    val peakA = exp(-(hypot(nx + 0.22f, ny + 0.16f) / 0.56f).pow(2f)) * 0.58f
    val peakB = exp(-(hypot(nx - 0.34f, ny - 0.24f) / 0.44f).pow(2f)) * 0.42f
    val elev = fbm(nx * 1.65f + 0.4f, ny * 1.65f - 0.25f, seed) * 0.44f +
        fbm(nx * 2.85f - 1.1f, ny * 2.85f + 0.7f, seed + 41) * 0.16f + peakA + peakB
    val phase = elev * 13.5f
    val frac = phase - floor(phase)
    val line = 1f - smoothstep(0.095f, 0.195f, min(frac, 1f - frac))
    val isIndex = if (floor(phase).toInt() % 3 == 0) 1f else 0.8f
    val summit = smoothstep(0.68f, 1.02f, elev) * 0.4f
    val vignette = 1f - smoothstep(0.76f, 1.01f, hypot(nx * 0.98f, ny * 0.96f))
    val res = max(line * isIndex, summit) * vignette
    return if (res < 0.08f) 0f else res.coerceIn(0f, 1f)
}`;
    case 'orbital-lattice':
      return `private fun densityField(nx: Float, ny: Float, seed: Int): Float {
    val tc = cos(0.48f); val ts = sin(0.48f)
    val rx = nx * tc + ny * ts
    val ry = (ny * tc - nx * ts) / 0.54f
    val r = hypot(rx, ry)
    val a = atan2(ry, rx) + (seed % 11) * 0.37f
    val logR = ln(r + 0.12f)
    val arms = max(0f, 0.5f + 0.5f * cos(a * 2f - logR * 5.2f)).pow(4.6f) * 0.92f
    val subArms = max(0f, 0.5f + 0.5f * cos(a * 4f - logR * 7.8f + 1.1f)).pow(6.2f) * 0.65f
    val ring = (1f - smoothstep(0f, 0.11f, abs(sin(r * 16.5f)))) * smoothstep(0.18f, 0.35f, r) * 0.42f
    val core = exp(-(r / 0.24f).pow(2f)) * 0.96f
    val mask = 1f - smoothstep(0.72f, 1.05f, r)
    val res = max(core, arms + subArms + ring) * mask
    return if (res < 0.08f) 0f else res.coerceIn(0f, 1f)
}`;
    case 'wave-interference':
      return `private fun densityField(nx: Float, ny: Float, seed: Int): Float {
    val p = (seed % 100) * 0.06f
    val d1 = hypot(nx + 0.38f, ny + 0.28f)
    val d2 = hypot(nx - 0.42f, ny + 0.16f)
    val d3 = hypot(nx - 0.02f, ny - 0.42f)
    val w = (sin(d1 * 21f + p) + sin(d2 * 21f - p * 0.6f) + sin(d3 * 19.5f + 0.7f)) / 3f
    val crest = max(0f, 1f - abs(w) * 2.4f).pow(1.9f) * 0.92f
    val peak = max(0f, (abs(w) - 0.48f) / 0.52f).pow(2.2f) * 0.75f
    val mask = 1f - smoothstep(0.74f, 1f, hypot(nx * 0.96f, ny * 0.94f))
    val res = max(crest, peak) * mask
    return if (res < 0.09f) 0f else res.coerceIn(0f, 1f)
}`;
    case 'constellation-flow':
      return `private fun densityField(nx: Float, ny: Float, seed: Int): Float {
    val off = (seed % 13) * 0.27f
    var v = 0f
    for (i in 0 until 7) {
        val t = i / 6f - 0.5f
        val wave = sin(nx * 2.4f + off + i * 0.42f) * (0.24f - abs(t) * 0.14f) + cos(nx * 4.1f - i * 0.65f) * 0.065f
        v = max(v, (1f - smoothstep(0.012f, 0.048f, abs(ny - (t * 1.18f + wave)))) * (0.62f + 0.38f * (1f - abs(t) * 1.3f)))
    }
    val mask = (1f - smoothstep(0.84f, 1.02f, abs(nx))) * (1f - smoothstep(0.82f, 1.02f, abs(ny)))
    val res = v * mask
    return if (res < 0.09f) 0f else res.coerceIn(0f, 1f)
}`;
    case 'voronoi-stipple':
      return `private fun densityField(nx: Float, ny: Float, seed: Int): Float {
    val sx = (nx + 1f) * 3.2f
    val sy = (ny + 1f) * 3.2f
    val ix = floor(sx).toInt()
    val iy = floor(sy).toInt()
    var f1 = 99f
    var f2 = 99f
    for (dy in -1..1) {
        for (dx in -1..1) {
            val px = (ix + dx) + hash2D(ix + dx, iy + dy, seed) * 0.78f + 0.11f
            val py = (iy + dy) + hash2D(ix + dx, iy + dy, seed + 73) * 0.78f + 0.11f
            val dist = hypot(sx - px, sy - py)
            if (dist < f1) { f2 = f1; f1 = dist } else if (dist < f2) { f2 = dist }
        }
    }
    val diff = f2 - f1
    val membrane = 1f - smoothstep(0f, 0.155f, diff)
    val echo = (1f - smoothstep(0f, 0.068f, abs(diff - 0.3f))) * 0.56f
    val dot = (1f - smoothstep(0.05f, 0.15f, f1)) * 0.9f
    val mask = 1f - smoothstep(0.76f, 1.01f, hypot(nx * 0.96f, ny * 0.95f))
    val res = max(max(membrane, echo), dot) * mask
    return if (res < 0.09f) 0f else res.coerceIn(0f, 1f)
}`;
  }
}

export function generateComposeFiles(config: ArtConfig): ExportFile[] {
  const name = toPascalName(config.preset);
  const colors = resolveEffectiveColors(config);
  const bg = hexToKotlinColor(colors.background);
  const primary = hexToKotlinColor(colors.dotPrimary);
  const secondary = hexToKotlinColor(colors.dotSecondary);
  const shapeBranch =
    config.dotShape === 'square'
      ? `val s = rad * 1.62f
            drawRect(color = tint, topLeft = Offset(cx - s * 0.5f, cy - s * 0.5f), size = Size(s, s), alpha = alpha)`
      : config.dotShape === 'diamond'
      ? `val d = rad * 1.18f
            val path = Path().apply { moveTo(cx, cy - d); lineTo(cx + d, cy); lineTo(cx, cy + d); lineTo(cx - d, cy); close() }
            drawPath(path, color = tint, alpha = alpha)`
      : config.dotShape === 'triangle'
      ? `val d = rad * 1.24f
            val path = Path().apply { moveTo(cx, cy - d); lineTo(cx + d * 0.92f, cy + d * 0.72f); lineTo(cx - d * 0.92f, cy + d * 0.72f); close() }
            drawPath(path, color = tint, alpha = alpha)`
      : config.dotShape === 'ring'
      ? `drawCircle(color = tint, radius = max(1f, rad * 1.05f), center = Offset(cx, cy), alpha = alpha, style = androidx.compose.ui.graphics.drawscope.Stroke(width = max(0.8f, rad * 0.36f)))`
      : config.dotShape === 'cross'
      ? `val a = rad * 1.18f
            val sw = max(0.8f, rad * 0.38f)
            drawLine(color = tint, start = Offset(cx - a, cy), end = Offset(cx + a, cy), strokeWidth = sw, alpha = alpha)
            drawLine(color = tint, start = Offset(cx, cy - a), end = Offset(cx, cy + a), strokeWidth = sw, alpha = alpha)`
      : config.dotShape === 'line'
      ? `val l = rad * 1.45f
            drawLine(color = tint, start = Offset(cx - l * 0.7f, cy + l * 0.7f), end = Offset(cx + l * 0.7f, cy - l * 0.7f), strokeWidth = max(0.9f, rad * 0.44f), alpha = alpha)`
      : config.dotShape === 'star'
      ? `val o = rad * 1.28f; val inn = rad * 0.42f
            val path = Path().apply {
                moveTo(cx, cy - o); lineTo(cx + inn * 0.75f, cy - inn * 0.75f); lineTo(cx + o, cy)
                lineTo(cx + inn * 0.75f, cy + inn * 0.75f); lineTo(cx, cy + o); lineTo(cx - inn * 0.75f, cy + inn * 0.75f)
                lineTo(cx - o, cy); lineTo(cx - inn * 0.75f, cy - inn * 0.75f); close()
            }
            drawPath(path, color = tint, alpha = alpha)`
      : `drawCircle(color = tint, radius = rad, center = Offset(cx, cy), alpha = alpha)`;

  const code = `package com.latticestudio.art

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.IntSize
import kotlin.math.*
import kotlin.random.Random

/**
 * Interactive ${name} generative artwork for Jetpack Compose.
 * Pure deterministic math (no AI, zero allocations inside DrawScope).
 */
@Composable
fun ${name}Canvas(
    modifier: Modifier = Modifier,
    dispersal: Float = ${config.dispersal.toFixed(2)}f,
    spacingDp: Float = ${config.spacing.toFixed(1)}f,
    densityScale: Float = ${config.density.toFixed(2)}f,
    depth3d: Float = ${config.depth3d.toFixed(2)}f,
    dotShape: String = "${config.dotShape}",
    dotScale: Float = ${config.dotScale.toFixed(2)}f,
    touchRadiusDp: Float = ${config.touchRadius.toFixed(0)}f,
    touchStrength: Float = ${config.touchStrength.toFixed(2)}f,
    touchMode: String = "${config.touchMode}",
    springStiffness: Float = ${config.springStiffness.toFixed(3)}f,
    waveSpeed: Float = ${config.waveSpeed.toFixed(2)}f,
    seed: Int = ${config.seed},
    backgroundColor: Color = ${bg},
    dotPrimary: Color = ${primary},
    dotSecondary: Color = ${secondary},
    playing: Boolean = ${config.playing}
) {
    var frameTick by remember { mutableLongStateOf(0L) }
    var elapsedSec by remember { mutableFloatStateOf(0f) }
    var canvasSize by remember { mutableStateOf(IntSize.Zero) }
    var pointerPos by remember { mutableStateOf<Offset?>(null) }
    var burstPos by remember { mutableStateOf(Offset.Zero) }
    var burstEnergy by remember { mutableFloatStateOf(0f) }

    val field = remember(canvasSize, spacingDp, seed) {
        if (canvasSize.width == 0 || canvasSize.height == 0) null
        else buildDotField(canvasSize.width, canvasSize.height, spacingDp, ${config.contrast.toFixed(2)}f, seed)
    }

    LaunchedEffect(field, playing, dispersal, touchMode, touchStrength, springStiffness, waveSpeed) {
        val state = field ?: return@LaunchedEffect
        var lastNanos = 0L
        while (true) {
            withFrameNanos { nanos ->
                if (lastNanos == 0L) lastNanos = nanos
                val dt = ((nanos - lastNanos) / 1_000_000_000f).coerceIn(0.001f, 0.05f)
                lastNanos = nanos
                if (playing) elapsedSec += dt

                val minDim = max(100f, min(canvasSize.width, canvasSize.height).toFloat())
                val touchR = (touchRadiusDp / minDim) * 2f
                val stiffness = springStiffness * 68f
                val damping = exp(-5.4f * dt)
                val p = pointerPos

                val animAmp = (waveSpeed * 0.5f).coerceIn(0f, 1f)
                val animRate = if (animAmp > 0f) 0.35f + animAmp * 1.15f else 0f
                val waveXY = animAmp * (0.005f + dispersal * 0.015f)
                for (i in 0 until state.count) {
                    val tx = state.scatterX[i] * dispersal +
                        if (animAmp > 0f) sin(elapsedSec * animRate * 1.15f + state.phase[i]) * waveXY else 0f
                    val ty = state.scatterY[i] * dispersal +
                        if (animAmp > 0f) cos(elapsedSec * animRate * 0.92f + state.phase[i]) * waveXY else 0f
                    var ax = (tx - state.offX[i]) * stiffness
                    var ay = (ty - state.offY[i]) * stiffness

                    val cx = state.baseX[i] + state.offX[i]
                    val cy = state.baseY[i] + state.offY[i]
                    if (p != null) {
                        val dx = cx - p.x
                        val dy = cy - p.y
                        val distSq = dx * dx + dy * dy
                        if (distSq < touchR * touchR && distSq > 1e-6f) {
                            val dist = sqrt(distSq)
                            val f = (1f - dist / touchR).pow(2f) * touchStrength * 4.5f
                            when (touchMode) {
                                "attract" -> { ax -= (dx / dist) * f * 0.7f; ay -= (dy / dist) * f * 0.7f }
                                "repel" -> { ax += (dx / dist) * f; ay += (dy / dist) * f }
                                else -> {
                                    val swirl = (state.jitter[i] - 0.5f) * 2.4f
                                    ax += (dx / dist - (dy / dist) * swirl * 0.45f) * f
                                    ay += (dy / dist + (dx / dist) * swirl * 0.45f) * f
                                }
                            }
                        }
                    }
                    if (burstEnergy > 0.01f) {
                        val bx = cx - burstPos.x
                        val by = cy - burstPos.y
                        val bDist = hypot(bx, by)
                        if (bDist < touchR * 1.45f && bDist > 1e-4f) {
                            val bf = (1f - bDist / (touchR * 1.45f)) * burstEnergy * touchStrength * 12f
                            state.vx[i] += (bx / bDist) * bf * dt * 14f
                            state.vy[i] += (by / bDist) * bf * dt * 14f
                        }
                    }

                    state.vx[i] = (state.vx[i] + ax * dt) * damping
                    state.vy[i] = (state.vy[i] + ay * dt) * damping
                    state.offX[i] = (state.offX[i] + state.vx[i] * dt).coerceIn(-1.2f, 1.2f)
                    state.offY[i] = (state.offY[i] + state.vy[i] * dt).coerceIn(-1.2f, 1.2f)
                }
                if (burstEnergy > 0f) burstEnergy = max(0f, burstEnergy - dt * 3.4f)
                frameTick++
            }
        }
    }

    Canvas(
        modifier = modifier
            .fillMaxSize()
            .background(backgroundColor)
            .pointerInput(Unit) {
                detectTapGestures { pos ->
                    burstPos = Offset(pos.x / size.width * 2f - 1f, pos.y / size.height * 2f - 1f)
                    burstEnergy = 1f
                }
            }
            .pointerInput(Unit) {
                detectDragGestures(
                    onDragStart = { pos ->
                        pointerPos = Offset(pos.x / size.width * 2f - 1f, pos.y / size.height * 2f - 1f)
                    },
                    onDrag = { change, _ ->
                        change.consume()
                        pointerPos = Offset(
                            change.position.x / size.width * 2f - 1f,
                            change.position.y / size.height * 2f - 1f
                        )
                    },
                    onDragEnd = { pointerPos = null },
                    onDragCancel = { pointerPos = null }
                )
            }
    ) {
        if (canvasSize.width != size.width.toInt() || canvasSize.height != size.height.toInt()) {
            canvasSize = IntSize(size.width.toInt(), size.height.toInt())
        }
        val state = field ?: return@Canvas
        // Read frameTick to subscribe DrawScope strictly to animation frames
        val _tick = frameTick
        val halfW = size.width * 0.5f
        val halfH = size.height * 0.5f
        val baseRad = max(1f, spacingDp * density * 0.44f * dotScale)

        for (i in 0 until state.count) {
            val cx = (state.baseX[i] + state.offX[i] + 1f) * halfW
            val cy = (state.baseY[i] + state.offY[i] + 1f) * halfH
            val d = state.density[i]
            val motion = min(1f, hypot(state.offX[i], state.offY[i]) * 3.5f)
            val rad = max(0.8f, baseRad * (0.42f + d * 0.78f))
            val alpha = (0.34f + d * 0.66f).coerceIn(0.18f, 1f)
            val tint = lerp(dotPrimary, dotSecondary, (1f - d * 0.9f).coerceIn(0f, 1f))
            ${shapeBranch}
        }
    }
}

private class DotField(
    val count: Int,
    val baseX: FloatArray,
    val baseY: FloatArray,
    val scatterX: FloatArray,
    val scatterY: FloatArray,
    val offX: FloatArray,
    val offY: FloatArray,
    val vx: FloatArray,
    val vy: FloatArray,
    val density: FloatArray,
    val phase: FloatArray,
    val jitter: FloatArray
)

private fun buildDotField(w: Int, h: Int, spacing: Float, contrast: Float, seed: Int): DotField {
    val rng = Random(seed)
    val cols = max(16, (w / spacing.coerceAtLeast(4f)).toInt())
    val rows = max(16, (h / spacing.coerceAtLeast(4f)).toInt())
    val bx = ArrayList<Float>()
    val by = ArrayList<Float>()
    val sx = ArrayList<Float>()
    val sy = ArrayList<Float>()
    val den = ArrayList<Float>()
    val ph = ArrayList<Float>()
    val jit = ArrayList<Float>()
    val powExp = 1f / contrast.coerceAtLeast(0.4f)

    for (r in 0 until rows) {
        val ny = ((r + 0.5f) / rows) * 2f - 1f
        for (c in 0 until cols) {
            val nx = ((c + 0.5f) / cols) * 2f - 1f
            val raw = densityField(nx, ny, seed)
            if (raw <= 0.04f) continue
            val d = raw.pow(powExp)
            if (d < 0.16f && rng.nextFloat() > d * 4.5f) continue
            val angle = rng.nextFloat() * PI.toFloat() * 2f
            val mag = (0.04f + rng.nextFloat().pow(0.72f) * 0.24f) * (1.18f - d * 0.45f)
            bx.add(nx); by.add(ny)
            sx.add(cos(angle) * mag); sy.add(sin(angle) * mag - rng.nextFloat() * 0.035f)
            den.add(d); ph.add(rng.nextFloat() * PI.toFloat() * 2f); jit.add(rng.nextFloat())
        }
    }
    val n = bx.size
    return DotField(
        n, bx.toFloatArray(), by.toFloatArray(), sx.toFloatArray(), sy.toFloatArray(),
        FloatArray(n), FloatArray(n), FloatArray(n), FloatArray(n),
        den.toFloatArray(), ph.toFloatArray(), jit.toFloatArray()
    )
}

${kotlinDensityFunction(config.preset)}

private fun smoothstep(e0: Float, e1: Float, x: Float): Float {
    val t = ((x - e0) / (e1 - e0)).coerceIn(0f, 1f)
    return t * t * (3f - 2f * t)
}

private fun sdSegment(px: Float, py: Float, ax: Float, ay: Float, bx: Float, by: Float): Float {
    val pax = px - ax; val pay = py - ay
    val bax = bx - ax; val bay = by - ay
    val h = ((pax * bax + pay * bay) / max(1e-6f, bax * bax + bay * bay)).coerceIn(0f, 1f)
    return hypot(pax - bax * h, pay - bay * h)
}

private fun softEllipse(px: Float, py: Float, cx: Float, cy: Float, rx: Float, ry: Float, ang: Float): Float {
    val c = cos(ang); val s = sin(ang)
    val dx = px - cx; val dy = py - cy
    return hypot((dx * c + dy * s) / rx, (-dx * s + dy * c) / ry)
}

private fun hash2D(ix: Int, iy: Int, seed: Int): Float {
    var n = ix * 374761393 + iy * 668265263 + seed * 1442695041
    n = n xor (n ushr 13)
    n *= 1274126177
    return ((n xor (n ushr 16)).toUInt().toFloat()) / 4294967295f
}

private fun valueNoise(x: Float, y: Float, seed: Int): Float {
    val ix = floor(x).toInt(); val iy = floor(y).toInt()
    val fx = x - ix; val fy = y - iy
    val ux = fx * fx * (3f - 2f * fx); val uy = fy * fy * (3f - 2f * fy)
    val a = hash2D(ix, iy, seed); val b = hash2D(ix + 1, iy, seed)
    val c = hash2D(ix, iy + 1, seed); val d = hash2D(ix + 1, iy + 1, seed)
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
}

private fun fbm(x: Float, y: Float, seed: Int): Float {
    var sum = 0f; var amp = 0.5f; var freq = 1f
    repeat(4) { i -> sum += amp * valueNoise(x * freq, y * freq, seed + i * 31); freq *= 2.02f; amp *= 0.5f }
    return sum
}
`;

  return [
    {
      filename: `${name}Canvas.kt`,
      language: 'kotlin',
      label: `${name}Canvas.kt`,
      code,
    },
  ];
}

export function generateXmlFiles(config: ArtConfig): ExportFile[] {
  const name = toPascalName(config.preset);
  const colors = resolveEffectiveColors(config);
  const bg = hexToXmlColor(colors.background);
  const primary = hexToXmlColor(colors.dotPrimary);
  const secondary = hexToXmlColor(colors.dotSecondary);

  const layoutXml = `<?xml version="1.0" encoding="utf-8"?>
<FrameLayout xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:app="http://schemas.android.com/apk/res-auto"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="@drawable/bg_${config.preset.replace(/-/g, '_')}">

    <com.latticestudio.art.${name}View
        android:id="@+id/generative_canvas"
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        app:dotPrimaryColor="${primary}"
        app:dotSecondaryColor="${secondary}"
        app:dotShape="${config.dotShape}"
        app:dotSpacing="${config.spacing}dp"
        app:dotDensity="${config.density.toFixed(2)}"
        app:depth3d="${config.depth3d.toFixed(2)}"
        app:dotScale="${config.dotScale.toFixed(2)}"
        app:dispersal="${config.dispersal.toFixed(2)}"
        app:touchRadius="${config.touchRadius}dp"
        app:touchStrength="${config.touchStrength.toFixed(2)}"
        app:touchMode="${config.touchMode}"
        app:waveSpeed="${config.waveSpeed.toFixed(2)}"
        app:artSeed="${config.seed}" />
</FrameLayout>
`;

  const attrsXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <declare-styleable name="${name}View">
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
        <attr name="depth3d" format="float" />
        <attr name="dotScale" format="float" />
        <attr name="dispersal" format="float" />
        <attr name="touchRadius" format="dimension" />
        <attr name="touchStrength" format="float" />
        <attr name="touchMode" format="enum">
            <enum name="repel" value="0" />
            <enum name="attract" value="1" />
            <enum name="scatter" value="2" />
        </attr>
        <attr name="waveSpeed" format="float" />
        <attr name="artSeed" format="integer" />
    </declare-styleable>
</resources>
`;

  const bgXml = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android"
    android:shape="rectangle">
    <solid android:color="${bg}" />
    <corners android:radius="20dp" />
</shape>
`;

  const viewKt = `package com.latticestudio.art

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.util.AttributeSet
import android.view.MotionEvent
import android.view.View
import android.view.animation.LinearInterpolator
import kotlin.math.*
import kotlin.random.Random

/**
 * Custom Android View powering res/layout/view_${config.preset.replace(/-/g, '_')}.xml.
 * Uses hardware-accelerated Canvas + ValueAnimator + touch physics.
 */
class ${name}View @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
    defStyleAttr: Int = 0
) : View(context, attrs, defStyleAttr) {

    var primaryColor: Int = Color.parseColor("${primary}")
    var secondaryColor: Int = Color.parseColor("${secondary}")
    var dotSpacingPx: Float = ${config.spacing}f * resources.displayMetrics.density
    var dotScale: Float = ${config.dotScale.toFixed(2)}f
    var dispersal: Float = ${config.dispersal.toFixed(2)}f
    var touchRadiusPx: Float = ${config.touchRadius}f * resources.displayMetrics.density
    var touchStrength: Float = ${config.touchStrength.toFixed(2)}f
    var touchMode: String = "${config.touchMode}"
    var waveSpeed: Float = ${config.waveSpeed.toFixed(2)}f
    var artSeed: Int = ${config.seed}

    private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
    private var baseX = FloatArray(0)
    private var baseY = FloatArray(0)
    private var scatterX = FloatArray(0)
    private var scatterY = FloatArray(0)
    private var offX = FloatArray(0)
    private var offY = FloatArray(0)
    private var velX = FloatArray(0)
    private var velY = FloatArray(0)
    private var densityArr = FloatArray(0)
    private var phases = FloatArray(0)
    private var count = 0

    private var touchActive = false
    private var touchNx = 0f
    private var touchNy = 0f
    private var elapsed = 0f

    private val animator = ValueAnimator.ofFloat(0f, 1f).apply {
        duration = 1000L
        repeatCount = ValueAnimator.INFINITE
        interpolator = LinearInterpolator()
        addUpdateListener {
            elapsed += 0.016f
            stepPhysics(0.016f)
            invalidate()
        }
    }

    init {
        setLayerType(LAYER_TYPE_HARDWARE, null)
        // Parse custom XML attributes from R.styleable.${name}View here if needed
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        animator.start()
    }

    override fun onDetachedFromWindow() {
        animator.cancel()
        super.onDetachedFromWindow()
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        rebuildField(w, h)
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN, MotionEvent.ACTION_MOVE -> {
                touchActive = true
                touchNx = (event.x / width.coerceAtLeast(1)) * 2f - 1f
                touchNy = (event.y / height.coerceAtLeast(1)) * 2f - 1f
                return true
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                touchActive = false
                performClick()
                return true
            }
        }
        return super.onTouchEvent(event)
    }

    override fun performClick(): Boolean = super.performClick()

    private fun rebuildField(w: Int, h: Int) {
        val rng = Random(artSeed)
        val cols = max(16, (w / max(4f, dotSpacingPx)).toInt())
        val rows = max(16, (h / max(4f, dotSpacingPx)).toInt())
        val bx = ArrayList<Float>(); val by = ArrayList<Float>()
        val sx = ArrayList<Float>(); val sy = ArrayList<Float>()
        val den = ArrayList<Float>(); val ph = ArrayList<Float>()
        for (r in 0 until rows) {
            val ny = ((r + 0.5f) / rows) * 2f - 1f
            for (c in 0 until cols) {
                val nx = ((c + 0.5f) / cols) * 2f - 1f
                val d = densityField(nx, ny, artSeed)
                if (d <= 0.06f) continue
                val ang = rng.nextFloat() * PI.toFloat() * 2f
                val mag = 0.05f + rng.nextFloat() * 0.22f
                bx.add(nx); by.add(ny)
                sx.add(cos(ang) * mag); sy.add(sin(ang) * mag)
                den.add(d); ph.add(rng.nextFloat() * PI.toFloat() * 2f)
            }
        }
        count = bx.size
        baseX = bx.toFloatArray(); baseY = by.toFloatArray()
        scatterX = sx.toFloatArray(); scatterY = sy.toFloatArray()
        offX = FloatArray(count); offY = FloatArray(count)
        velX = FloatArray(count); velY = FloatArray(count)
        densityArr = den.toFloatArray(); phases = ph.toFloatArray()
    }

    private fun stepPhysics(dt: Float) {
        val stiffness = ${config.springStiffness.toFixed(3)}f * 68f
        val damping = exp(-5.4f * dt)
        val touchR = (touchRadiusPx / max(100f, min(width, height).toFloat())) * 2f
        val animAmp = (waveSpeed * 0.5f).coerceIn(0f, 1f)
        val animRate = if (animAmp > 0f) 0.35f + animAmp * 1.15f else 0f
        for (i in 0 until count) {
            val tx = scatterX[i] * dispersal + if (animAmp > 0f) sin(elapsed * animRate + phases[i]) * (0.005f * animAmp) else 0f
            val ty = scatterY[i] * dispersal + if (animAmp > 0f) cos(elapsed * animRate + phases[i]) * (0.005f * animAmp) else 0f
            var ax = (tx - offX[i]) * stiffness
            var ay = (ty - offY[i]) * stiffness
            if (touchActive) {
                val dx = baseX[i] + offX[i] - touchNx
                val dy = baseY[i] + offY[i] - touchNy
                val dist = hypot(dx, dy)
                if (dist < touchR && dist > 1e-4f) {
                    val f = (1f - dist / touchR).pow(2f) * touchStrength * 4.5f
                    ax += (dx / dist) * f * if (touchMode == "attract") -0.7f else 1f
                    ay += (dy / dist) * f * if (touchMode == "attract") -0.7f else 1f
                }
            }
            velX[i] = (velX[i] + ax * dt) * damping
            velY[i] = (velY[i] + ay * dt) * damping
            offX[i] += velX[i] * dt
            offY[i] += velY[i] * dt
        }
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val hw = width * 0.5f; val hh = height * 0.5f
        val baseRad = max(1f, dotSpacingPx * 0.44f * dotScale)
        for (i in 0 until count) {
            val cx = (baseX[i] + offX[i] + 1f) * hw
            val cy = (baseY[i] + offY[i] + 1f) * hh
            val d = densityArr[i]
            paint.color = if (d > 0.5f) primaryColor else secondaryColor
            paint.alpha = ((0.35f + d * 0.65f) * 255).toInt().coerceIn(40, 255)
            val rad = baseRad * (0.42f + d * 0.78f)
            canvas.drawCircle(cx, cy, rad, paint)
        }
    }

    ${kotlinDensityFunction(config.preset).replace('private fun', 'private fun')}

    private fun smoothstep(e0: Float, e1: Float, x: Float): Float {
        val t = ((x - e0) / (e1 - e0)).coerceIn(0f, 1f); return t * t * (3f - 2f * t)
    }
    private fun sdSegment(px: Float, py: Float, ax: Float, ay: Float, bx: Float, by: Float): Float {
        val h = (((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / max(1e-6f, (bx - ax).pow(2) + (by - ay).pow(2))).coerceIn(0f, 1f)
        return hypot(px - ax - (bx - ax) * h, py - ay - (by - ay) * h)
    }
    private fun softEllipse(px: Float, py: Float, cx: Float, cy: Float, rx: Float, ry: Float, ang: Float): Float {
        val c = cos(ang); val s = sin(ang); val dx = px - cx; val dy = py - cy
        return hypot((dx * c + dy * s) / rx, (-dx * s + dy * c) / ry)
    }
    private fun hash2D(ix: Int, iy: Int, seed: Int): Float {
        var n = ix * 374761393 + iy * 668265263 + seed * 1442695041
        n = n xor (n ushr 13); n *= 1274126177
        return ((n xor (n ushr 16)).toUInt().toFloat()) / 4294967295f
    }
    private fun valueNoise(x: Float, y: Float, seed: Int): Float {
        val ix = floor(x).toInt(); val iy = floor(y).toInt()
        val fx = x - ix; val fy = y - iy
        val ux = fx * fx * (3f - 2f * fx); val uy = fy * fy * (3f - 2f * fy)
        return hash2D(ix, iy, seed) + (hash2D(ix + 1, iy, seed) - hash2D(ix, iy, seed)) * ux +
            (hash2D(ix, iy + 1, seed) - hash2D(ix, iy, seed)) * uy
    }
    private fun fbm(x: Float, y: Float, seed: Int): Float {
        var s = 0f; var a = 0.5f; var f = 1f
        repeat(4) { i -> s += a * valueNoise(x * f, y * f, seed + i * 31); f *= 2.02f; a *= 0.5f }
        return s
    }
}
`;

  return [
    { filename: `view_${config.preset.replace(/-/g, '_')}.xml`, language: 'xml', label: 'layout.xml', code: layoutXml },
    { filename: `attrs_${config.preset.replace(/-/g, '_')}.xml`, language: 'xml', label: 'attrs.xml', code: attrsXml },
    { filename: `bg_${config.preset.replace(/-/g, '_')}.xml`, language: 'xml', label: 'drawable.xml', code: bgXml },
    { filename: `${name}View.kt`, language: 'kotlin', label: `${name}View.kt`, code: viewKt },
  ];
}

function jsDensityFunction(preset: PresetId): string {
  switch (preset) {
    case 'topographic-ripple':
      return `function densityField(nx, ny, seed) {
  const e = fbm(nx * 1.9 + 0.5, ny * 1.9 - 0.3, seed) * 0.72 + fbm(nx * 3.1 - 1.2, ny * 3.1 + 0.8, seed + 41) * 0.28 + 0.22 * (1 - Math.hypot(nx * 0.85, ny * 0.85));
  const v = (Math.pow(0.5 + 0.5 * Math.sin(e * 26), 3.2) * 0.82 + smoothstep(0.35, 0.85, e) * 0.25) * (1 - smoothstep(0.72, 1.03, Math.hypot(nx * 0.96, ny * 0.96)));
  return v < 0.08 ? 0 : Math.min(1, v);
}`;
    case 'orbital-lattice':
      return `function densityField(nx, ny, seed) {
  const r = Math.hypot(nx, ny), a = Math.atan2(ny, nx) + (seed % 7) * 0.45;
  const ring = Math.pow(0.5 + 0.5 * Math.cos(r * 22 - a * 2), 2.4);
  const spiral = Math.pow(0.5 + 0.5 * Math.sin(r * 14 + a * 5), 2.6);
  const v = (ring * 0.56 + spiral * 0.48) * (0.45 + 0.55 * Math.exp(-Math.pow((r - 0.42) / 0.34, 2))) * (1 - smoothstep(0.68, 0.98, r)) * smoothstep(0.06, 0.19, r);
  return v < 0.09 ? 0 : Math.min(1, v);
}`;
    case 'wave-interference':
      return `function densityField(nx, ny, seed) {
  const p = (seed % 100) * 0.06;
  const w = (Math.sin(Math.hypot(nx + 0.42, ny + 0.32) * 24 + p) + Math.sin(Math.hypot(nx - 0.46, ny + 0.18) * 22 - p * 0.7) + Math.sin(Math.hypot(nx - 0.04, ny - 0.48) * 20 + 0.8)) / 3;
  const v = Math.pow(0.5 + 0.5 * w, 1.9) * (1 - smoothstep(0.68, 1.02, Math.hypot(nx * 0.95, ny * 0.92)));
  return v < 0.1 ? 0 : Math.min(1, v);
}`;
    case 'constellation-flow':
      return `function densityField(nx, ny, seed) {
  const off = (seed % 13) * 0.27;
  const flow = Math.sin(nx * 3.8 + Math.cos(ny * 3.1 + off) * 1.6) + 0.55 * Math.cos(ny * 4.4 - Math.sin(nx * 2.9 - off) * 1.4);
  const r1 = Math.exp(-Math.pow((ny + Math.sin(nx * 2.6 + off) * 0.34) / 0.22, 2));
  const r2 = Math.exp(-Math.pow((ny - 0.24 - Math.cos(nx * 2.2 - off) * 0.28) / 0.2, 2));
  const v = Math.max(r1 * 0.85, r2 * 0.8) * (0.42 + 0.62 * Math.pow(0.5 + 0.5 * Math.sin(flow * 6.5), 2.1)) * (1 - smoothstep(0.75, 1.02, Math.abs(nx))) * (1 - smoothstep(0.72, 1.02, Math.abs(ny)));
  return v < 0.1 ? 0 : Math.min(1, v);
}`;
    case 'voronoi-stipple':
      return `function densityField(nx, ny, seed) {
  const sx = (nx + 1) * 3.6, sy = (ny + 1) * 3.6, ix = Math.floor(sx), iy = Math.floor(sy);
  let f1 = 99, f2 = 99;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const px = ix + dx + hash2D(ix + dx, iy + dy, seed) * 0.86 + 0.07;
    const py = iy + dy + hash2D(ix + dx, iy + dy, seed + 73) * 0.86 + 0.07;
    const d = Math.hypot(sx - px, sy - py);
    if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) { f2 = d; }
  }
  const v = Math.max(1 - smoothstep(0, 0.22, f2 - f1), (1 - smoothstep(0, 0.34, f1)) * 0.55) * (1 - smoothstep(0.76, 1.02, Math.hypot(nx * 0.94, ny * 0.94)));
  return v < 0.09 ? 0 : Math.min(1, v);
}`;
  }
}

export function generateHtmlFiles(config: ArtConfig): ExportFile[] {
  const name = toPascalName(config.preset);
  const colors = resolveEffectiveColors(config);
  const code = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${name} — Procedural Canvas</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 100%; height: 100%; overflow: hidden; background: ${colors.background}; font-family: system-ui, -apple-system, sans-serif; }
    canvas { display: block; width: 100%; height: 100%; touch-action: none; cursor: crosshair; }
    .hint { position: fixed; bottom: 12px; left: 50%; transform: translateX(-50%); font-size: 11px; color: ${colors.dotPrimary}; opacity: 0.72; pointer-events: none; letter-spacing: 0.01em; }
  </style>
</head>
<body>
  <canvas id="art"></canvas>
  <div class="hint">Drag to ${config.touchMode} · Click to pulse</div>
  <script>
    const CFG = ${JSON.stringify({
      background: colors.background,
      dotPrimary: colors.dotPrimary,
      dotSecondary: colors.dotSecondary,
      dotShape: config.dotShape,
      spacing: config.spacing,
      density: config.density,
      depth3d: config.depth3d,
      dotScale: config.dotScale,
      dispersal: config.dispersal,
      contrast: config.contrast,
      invert: config.invert,
      mirrorSide: config.mirrorSide,
      mirrorOpacity: config.mirrorOpacity,
      touchRadius: config.touchRadius,
      touchStrength: config.touchStrength,
      touchMode: config.touchMode,
      springStiffness: config.springStiffness,
      waveSpeed: config.waveSpeed,
      seed: config.seed,
      playing: config.playing,
    }, null, 2)};

    const canvas = document.getElementById('art');
    const ctx = canvas.getContext('2d');
    const clamp01 = (v) => v <= 0 ? 0 : v >= 1 ? 1 : v;
    const smoothstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
    const sdSegment = (px, py, ax, ay, bx, by) => {
      const h = clamp01(((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1e-6));
      return Math.hypot(px - ax - (bx - ax) * h, py - ay - (by - ay) * h);
    };
    const softEllipse = (px, py, cx, cy, rx, ry, ang) => {
      const c = Math.cos(ang), s = Math.sin(ang), dx = px - cx, dy = py - cy;
      return Math.hypot((dx * c + dy * s) / rx, (-dx * s + dy * c) / ry);
    };
    const hash2D = (ix, iy, seed) => {
      let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
      n = (n ^ (n >>> 13)) | 0; n = Math.imul(n, 1274126177);
      return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
    };
    const valueNoise = (x, y, seed) => {
      const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
      const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
      const a = hash2D(ix, iy, seed), b = hash2D(ix + 1, iy, seed), c = hash2D(ix, iy + 1, seed), d = hash2D(ix + 1, iy + 1, seed);
      return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
    };
    const fbm = (x, y, seed) => {
      let s = 0, a = 0.5, f = 1;
      for (let i = 0; i < 4; i++) { s += a * valueNoise(x * f, y * f, seed + i * 31); f *= 2.02; a *= 0.5; }
      return s;
    };
    const mulberry32 = (seed) => {
      let st = seed >>> 0;
      return () => { st = (st + 0x6D2B79F5) | 0; let t = Math.imul(st ^ (st >>> 15), 1 | st); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    };
    ${jsDensityFunction(config.preset)}

    let w = 0, h = 0, pts = [], pointer = { active: false, nx: 0, ny: 0, burst: 0, bx: 0, by: 0 }, elapsed = 0, last = performance.now();
    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const rng = mulberry32(CFG.seed);
      const step = Math.max(4, CFG.spacing);
      const cols = Math.floor(w / step), rows = Math.floor(h / step);
      pts = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const nx = ((c + 0.5) / cols) * 2 - 1, ny = ((r + 0.5) / rows) * 2 - 1;
        const raw = densityField(nx, ny, CFG.seed);
        if (raw <= 0.04) continue;
        const d = Math.pow(raw, 1 / CFG.contrast);
        if (d < 0.16 && rng() > d * 4.5) continue;
        const ang = rng() * Math.PI * 2, mag = (0.04 + Math.pow(rng(), 0.72) * 0.24) * (1.18 - d * 0.45);
        pts.push({ bx: nx, by: ny, sx: Math.cos(ang) * mag, sy: Math.sin(ang) * mag - rng() * 0.035, ox: 0, oy: 0, vx: 0, vy: 0, d, ph: rng() * Math.PI * 2, j: rng() });
      }
    }
    window.addEventListener('resize', resize);
    canvas.addEventListener('pointermove', (e) => { pointer.active = true; pointer.nx = (e.clientX / w) * 2 - 1; pointer.ny = (e.clientY / h) * 2 - 1; });
    canvas.addEventListener('pointerleave', () => pointer.active = false);
    canvas.addEventListener('pointerdown', (e) => { pointer.burst = 1; pointer.bx = (e.clientX / w) * 2 - 1; pointer.by = (e.clientY / h) * 2 - 1; });
    resize();

    function frame(now) {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000)); last = now;
      if (CFG.playing) elapsed += dt;
      const touchR = (CFG.touchRadius / Math.max(100, Math.min(w, h))) * 2;
      const damp = Math.exp(-5.4 * dt), stiff = CFG.springStiffness * 68;
      ctx.fillStyle = CFG.background; ctx.fillRect(0, 0, w, h);
      const baseR = Math.max(0.85, CFG.spacing * 0.44 * CFG.dotScale);
      const prim = [], sec = [];
      const animAmp = Math.min(1, Math.max(0, CFG.waveSpeed * 0.5));
      const animRate = animAmp > 0 ? 0.35 + animAmp * 1.15 : 0;
      const waveXY = animAmp * (0.005 + CFG.dispersal * 0.015);
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const tx = p.sx * CFG.dispersal + (animAmp > 0 ? Math.sin(elapsed * animRate + p.ph) * waveXY : 0);
        const ty = p.sy * CFG.dispersal + (animAmp > 0 ? Math.cos(elapsed * animRate + p.ph) * waveXY : 0);
        let ax = (tx - p.ox) * stiff, ay = (ty - p.oy) * stiff;
        const cx = p.bx + p.ox, cy = p.by + p.oy;
        if (pointer.active) {
          const dx = cx - pointer.nx, dy = cy - pointer.ny, dist = Math.hypot(dx, dy);
          if (dist < touchR && dist > 1e-4) {
            const f = ((1 - dist / touchR) ** 2) * CFG.touchStrength * 4.5;
            const dir = CFG.touchMode === 'attract' ? -0.7 : 1;
            const swirl = CFG.touchMode === 'scatter' ? (p.j - 0.5) * 2.4 : 0;
            ax += (dx / dist - (dy / dist) * swirl * 0.45) * f * dir;
            ay += (dy / dist + (dx / dist) * swirl * 0.45) * f * dir;
          }
        }
        if (pointer.burst > 0.01) {
          const bx = cx - pointer.bx, by = cy - pointer.by, bd = Math.hypot(bx, by);
          if (bd < touchR * 1.45 && bd > 1e-4) {
            const bf = (1 - bd / (touchR * 1.45)) * pointer.burst * CFG.touchStrength * 14;
            p.vx += (bx / bd) * bf * dt * 12; p.vy += (by / bd) * bf * dt * 12;
          }
        }
        p.vx = (p.vx + ax * dt) * damp; p.vy = (p.vy + ay * dt) * damp;
        p.ox += p.vx * dt; p.oy += p.vy * dt;
        (p.d > 0.48 ? prim : sec).push(p);
      }
      const groups = [[CFG.dotPrimary, prim, 0.88], [CFG.dotSecondary, sec, 0.62]];
      for (const [color, arr, alpha] of groups) {
        if (!arr.length) continue;
        ctx.fillStyle = color; ctx.globalAlpha = alpha;
        if (CFG.dotShape === 'square' || (CFG.dispersal > 0.65 && baseR < 1.9)) {
          for (let i = 0; i < arr.length; i++) {
            const p = arr[i];
            const px = (p.bx + p.ox + 1) * w * 0.5, py = (p.by + p.oy + 1) * h * 0.5;
            const s = Math.max(1.1, baseR * (0.42 + p.d * 0.78) * 1.65);
            ctx.fillRect(px - s * 0.5, py - s * 0.5, s, s);
          }
        } else {
          ctx.beginPath();
          for (let i = 0; i < arr.length; i++) {
            const p = arr[i];
            const px = (p.bx + p.ox + 1) * w * 0.5, py = (p.by + p.oy + 1) * h * 0.5;
            const r = Math.max(0.7, baseR * (0.42 + p.d * 0.78));
            ctx.moveTo(px + r, py); ctx.arc(px, py, r, 0, Math.PI * 2);
          }
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      if (pointer.burst > 0) pointer.burst = Math.max(0, pointer.burst - dt * 3.4);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  </script>
</body>
</html>
`;
  return [
    { filename: `${config.preset}.html`, language: 'html', label: `${config.preset}.html`, code },
  ];
}

export function generateReactFiles(config: ArtConfig): ExportFile[] {
  const name = toPascalName(config.preset);
  const colors = resolveEffectiveColors(config);
  const code = `import { useEffect, useRef } from 'react';

export interface ${name}Props {
  background?: string;
  dotPrimary?: string;
  dotSecondary?: string;
  dotShape?: 'circle' | 'square' | 'diamond' | 'ring' | 'cross' | 'triangle' | 'line' | 'star';
  spacing?: number;
  density?: number;
  depth3d?: number;
  dotScale?: number;
  dispersal?: number;
  touchRadius?: number;
  touchStrength?: number;
  touchMode?: 'repel' | 'attract' | 'scatter';
  springStiffness?: number;
  waveSpeed?: number;
  seed?: number;
  playing?: boolean;
  className?: string;
}

const clamp01 = (v: number) => (v <= 0 ? 0 : v >= 1 ? 1 : v);
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const sdSegment = (px: number, py: number, ax: number, ay: number, bx: number, by: number) => {
  const h = clamp01(((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1e-6));
  return Math.hypot(px - ax - (bx - ax) * h, py - ay - (by - ay) * h);
};
const softEllipse = (px: number, py: number, cx: number, cy: number, rx: number, ry: number, ang: number) => {
  const c = Math.cos(ang), s = Math.sin(ang), dx = px - cx, dy = py - cy;
  return Math.hypot((dx * c + dy * s) / rx, (-dx * s + dy * c) / ry);
};
const hash2D = (ix: number, iy: number, seed: number) => {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
};
const valueNoise = (x: number, y: number, seed: number) => {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy, seed), b = hash2D(ix + 1, iy, seed), c = hash2D(ix, iy + 1, seed), d = hash2D(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
};
const fbm = (x: number, y: number, seed: number) => {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < 4; i++) { s += a * valueNoise(x * f, y * f, seed + i * 31); f *= 2.02; a *= 0.5; }
  return s;
};
${jsDensityFunction(config.preset).replace(
  'function densityField(nx, ny, seed)',
  'function densityField(nx: number, ny: number, seed: number): number'
)}

export function ${name}({
  background = '${colors.background}',
  dotPrimary = '${colors.dotPrimary}',
  dotSecondary = '${colors.dotSecondary}',
  dotShape = '${config.dotShape}',
  spacing = ${config.spacing},
  density = ${config.density.toFixed(2)},
  depth3d = ${config.depth3d.toFixed(2)},
  dotScale = ${config.dotScale.toFixed(2)},
  dispersal = ${config.dispersal.toFixed(2)},
  touchRadius = ${config.touchRadius},
  touchStrength = ${config.touchStrength.toFixed(2)},
  touchMode = '${config.touchMode}',
  springStiffness = ${config.springStiffness.toFixed(3)},
  waveSpeed = ${config.waveSpeed.toFixed(2)},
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

    let raf = 0;
    let width = 0;
    let height = 0;
    let elapsed = 0;
    let last = performance.now();
    const pointer = { active: false, nx: 0, ny: 0, burst: 0, bx: 0, by: 0 };

    type Dot = { bx: number; by: number; sx: number; sy: number; ox: number; oy: number; vx: number; vy: number; d: number; ph: number; j: number };
    let dots: Dot[] = [];

    const rebuild = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(120, rect.width);
      height = Math.max(120, rect.height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      let st = seed >>> 0;
      const rng = () => { st = (st + 0x6d2b79f5) | 0; let t = Math.imul(st ^ (st >>> 15), 1 | st); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

      const step = Math.max(4, spacing);
      const cols = Math.floor(width / step);
      const rows = Math.floor(height / step);
      dots = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const nx = ((c + 0.5) / cols) * 2 - 1;
          const ny = ((r + 0.5) / rows) * 2 - 1;
          const raw = densityField(nx, ny, seed);
          if (raw <= 0.04) continue;
          const d = Math.pow(raw, 1 / ${config.contrast.toFixed(2)});
          if (d < 0.16 && rng() > d * 4.5) continue;
          const ang = rng() * Math.PI * 2;
          const mag = (0.04 + Math.pow(rng(), 0.72) * 0.24) * (1.18 - d * 0.45);
          dots.push({ bx: nx, by: ny, sx: Math.cos(ang) * mag, sy: Math.sin(ang) * mag - rng() * 0.035, ox: 0, oy: 0, vx: 0, vy: 0, d, ph: rng() * Math.PI * 2, j: rng() });
        }
      }
    };

    const onMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.active = true;
      pointer.nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    };
    const onDown = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.burst = 1;
      pointer.bx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.by = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    };
    const onLeave = () => { pointer.active = false; };

    let resizeRaf = 0;
    const ro = new ResizeObserver(() => {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => { resizeRaf = 0; rebuild(); });
    });
    ro.observe(canvas);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointerleave', onLeave);
    rebuild();

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      if (playing) elapsed += dt;

      const touchR = (touchRadius / Math.max(100, Math.min(width, height))) * 2;
      const damp = Math.exp(-5.4 * dt);
      const stiff = springStiffness * 68;
      const baseR = Math.max(0.85, spacing * 0.44 * dotScale);

      ctx.fillStyle = background;
      ctx.fillRect(0, 0, width, height);

      const animAmp = Math.min(1, Math.max(0, waveSpeed * 0.5));
      const animRate = animAmp > 0 ? 0.35 + animAmp * 1.15 : 0;
      const waveXY = animAmp * (0.005 + dispersal * 0.015);
      for (const p of dots) {
        const tx = p.sx * dispersal + (animAmp > 0 ? Math.sin(elapsed * animRate + p.ph) * waveXY : 0);
        const ty = p.sy * dispersal + (animAmp > 0 ? Math.cos(elapsed * animRate + p.ph) * waveXY : 0);
        let ax = (tx - p.ox) * stiff;
        let ay = (ty - p.oy) * stiff;
        const cx = p.bx + p.ox, cy = p.by + p.oy;
        if (pointer.active) {
          const dx = cx - pointer.nx, dy = cy - pointer.ny, dist = Math.hypot(dx, dy);
          if (dist < touchR && dist > 1e-4) {
            const f = (1 - dist / touchR) ** 2 * touchStrength * 4.5;
            const dir = touchMode === 'attract' ? -0.7 : 1;
            const swirl = touchMode === 'scatter' ? (p.j - 0.5) * 2.4 : 0;
            ax += (dx / dist - (dy / dist) * swirl * 0.45) * f * dir;
            ay += (dy / dist + (dx / dist) * swirl * 0.45) * f * dir;
          }
        }
        if (pointer.burst > 0.01) {
          const bx = cx - pointer.bx, by = cy - pointer.by, bd = Math.hypot(bx, by);
          if (bd < touchR * 1.45 && bd > 1e-4) {
            const bf = (1 - bd / (touchR * 1.45)) * pointer.burst * touchStrength * 14;
            p.vx += (bx / bd) * bf * dt * 12;
            p.vy += (by / bd) * bf * dt * 12;
          }
        }
        p.vx = (p.vx + ax * dt) * damp;
        p.vy = (p.vy + ay * dt) * damp;
        p.ox += p.vx * dt;
        p.oy += p.vy * dt;

        const px = (p.bx + p.ox + 1) * width * 0.5;
        const py = (p.by + p.oy + 1) * height * 0.5;
        const r = Math.max(0.7, baseR * (0.42 + p.d * 0.78));
        ctx.fillStyle = p.d > 0.48 ? dotPrimary : dotSecondary;
        ctx.globalAlpha = Math.min(1, Math.max(0.18, 0.34 + p.d * 0.66));
        if (dotShape === 'square' && dispersal < 0.68) {
          const s = r * 1.72;
          ctx.fillRect(px - s * 0.5, py - s * 0.5, s, s);
        } else {
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      if (pointer.burst > 0) pointer.burst = Math.max(0, pointer.burst - dt * 3.4);
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      ro.disconnect();
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerleave', onLeave);
    };
  }, [background, dotPrimary, dotSecondary, dotShape, spacing, density, depth3d, dotScale, dispersal, touchRadius, touchStrength, touchMode, springStiffness, waveSpeed, seed, playing]);

  return <canvas ref={canvasRef} className={className} style={{ touchAction: 'none' }} />;
}
`;

  return [
    { filename: `${name}.tsx`, language: 'tsx', label: `${name}.tsx`, code },
  ];
}

export function generateSvgFiles(config: ArtConfig, customField?: CustomFieldData | null): ExportFile[] {
  const width = 420;
  const height = 540;
  const colors = resolveEffectiveColors(config);
  const mirrorSide = config.mirrorSide ?? 'off';
  const mirrorOpacity = Math.max(0.15, Math.min(1, config.mirrorOpacity ?? 0.55));
  const layout = getMirrorLayout(width, height, mirrorSide);
  const sizeRatio = mirrorSide === 'off' ? 1 : Math.min(layout.drawW / width, layout.drawH / height);

  const svgConfig: ArtConfig = {
    ...config,
    spacing: Math.max(config.spacing + 1.0, 5.8),
  };
  const particles = buildParticles(svgConfig, width, height, customField, 3200);
  const densityFactor = Math.max(0.25, Math.min(2.4, config.density ?? 1.0));
  const densityRadiusScale = 1 / Math.pow(Math.max(0.45, densityFactor), 0.28);
  const baseRadius = Math.max(0.65, svgConfig.spacing * 0.44 * svgConfig.dotScale * densityRadiusScale * (0.35 + 0.65 * sizeRatio));
  const dispersal = svgConfig.dispersal;
  const depth3d = Math.max(0, Math.min(1, config.depth3d ?? 0));
  const fov = 3.15;

  const projected = particles
    .map((p) => {
      const px = p.baseX + p.scatterX * dispersal;
      const py = p.baseY + p.scatterY * dispersal;
      const pz = p.baseZ * 0.56 * depth3d;
      const persp = depth3d > 0.01 ? fov / Math.max(1.2, fov - pz) : 1;
      const depthNorm = depth3d > 0.01 ? Math.min(1, Math.max(0, (pz + 0.55) / 1.1)) : 0.5;
      const cx = layout.drawX + (px * persp + 1) * layout.drawW * 0.5;
      const cy = layout.drawY + (py * persp + 1) * layout.drawH * 0.5;
      const scatterScale = 1 - dispersal * 0.24 + (p.grainScale - 1) * dispersal * 0.6;
      const r = Math.max(
        0.55,
        baseRadius * (0.4 + p.density * 0.76) * scatterScale * persp * (0.82 + depthNorm * 0.36)
      );
      const alpha = Math.min(1, Math.max(0.18, (0.32 + p.density * 0.68) * (0.65 + depthNorm * 0.35)));
      const fill = p.tintMix < 0.5 ? colors.dotPrimary : colors.dotSecondary;
      return { p, cx, cy, r, alpha, fill, depthNorm };
    })
    .filter((it) => it.cx >= -8 && it.cx <= width + 8 && it.cy >= -8 && it.cy <= height + 8)
    .sort((a, b) => a.depthNorm - b.depthNorm);

  const shapeNode = (
    p: (typeof projected)[number]['p'],
    cx: number,
    cy: number,
    r: number,
    aStr: string,
    fill: string
  ): string => {
    switch (config.dotShape) {
      case 'square': {
        const s = r * 1.62;
        return `  <rect x="${(cx - s * 0.5).toFixed(1)}" y="${(cy - s * 0.5).toFixed(1)}" width="${s.toFixed(1)}" height="${s.toFixed(1)}" fill="${fill}" fill-opacity="${aStr}" />`;
      }
      case 'diamond': {
        const d = r * 1.18;
        return `  <polygon points="${cx.toFixed(1)},${(cy - d).toFixed(1)} ${(cx + d).toFixed(1)},${cy.toFixed(1)} ${cx.toFixed(1)},${(cy + d).toFixed(1)} ${(cx - d).toFixed(1)},${cy.toFixed(1)}" fill="${fill}" fill-opacity="${aStr}" />`;
      }
      case 'triangle': {
        const d = r * 1.24;
        return `  <polygon points="${cx.toFixed(1)},${(cy - d).toFixed(1)} ${(cx + d * 0.92).toFixed(1)},${(cy + d * 0.72).toFixed(1)} ${(cx - d * 0.92).toFixed(1)},${(cy + d * 0.72).toFixed(1)}" fill="${fill}" fill-opacity="${aStr}" />`;
      }
      case 'star': {
        const o = r * 1.28;
        const inn = r * 0.42;
        const pts = [
          [cx, cy - o],
          [cx + inn * 0.75, cy - inn * 0.75],
          [cx + o, cy],
          [cx + inn * 0.75, cy + inn * 0.75],
          [cx, cy + o],
          [cx - inn * 0.75, cy + inn * 0.75],
          [cx - o, cy],
          [cx - inn * 0.75, cy - inn * 0.75],
        ]
          .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
          .join(' ');
        return `  <polygon points="${pts}" fill="${fill}" fill-opacity="${aStr}" />`;
      }
      case 'ring':
        return `  <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${Math.max(0.85, r).toFixed(1)}" fill="none" stroke="${fill}" stroke-width="${Math.max(0.7, r * 0.36).toFixed(1)}" stroke-opacity="${aStr}" />`;
      case 'cross': {
        const arm = r * 1.18;
        return `  <path d="M${(cx - arm).toFixed(1)},${cy.toFixed(1)}H${(cx + arm).toFixed(1)}M${cx.toFixed(1)},${(cy - arm).toFixed(1)}V${(cy + arm).toFixed(1)}" stroke="${fill}" stroke-width="${Math.max(0.8, r * 0.38).toFixed(1)}" stroke-linecap="round" stroke-opacity="${aStr}" />`;
      }
      case 'line': {
        const len = r * 1.55;
        const ang = Math.atan2(p.normalX, -p.normalY) + p.jitter * 0.25;
        const dx = Math.cos(ang) * len;
        const dy = Math.sin(ang) * len;
        return `  <line x1="${(cx - dx).toFixed(1)}" y1="${(cy - dy).toFixed(1)}" x2="${(cx + dx).toFixed(1)}" y2="${(cy + dy).toFixed(1)}" stroke="${fill}" stroke-width="${Math.max(0.85, r * 0.44).toFixed(1)}" stroke-linecap="round" stroke-opacity="${aStr}" />`;
      }
      case 'circle':
      default:
        return `  <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${fill}" fill-opacity="${aStr}" />`;
    }
  };

  const nodes: string[] = [];
  for (const { p, cx, cy, r, alpha, fill } of projected) {
    nodes.push(shapeNode(p, cx, cy, r, alpha.toFixed(2), fill));
  }

  let mirrorBlock = '';
  if (mirrorSide !== 'off' && layout.seamAxis !== 'none') {
    const seam = layout.seamPos;
    const mScale = layout.mirrorScale;
    const mNodes: string[] = [];
    for (const { p, cx, cy, r, alpha, fill } of projected) {
      let mx = cx;
      let my = cy;
      let fade = 1;
      if (mirrorSide === 'bottom') {
        const d = Math.max(0, seam - cy);
        my = seam + 4 + d * mScale;
        fade = Math.max(0, 1 - d / Math.max(1, layout.drawH * 0.92));
      } else if (mirrorSide === 'top') {
        const d = Math.max(0, cy - seam);
        my = seam - 4 - d * mScale;
        fade = Math.max(0, 1 - d / Math.max(1, layout.drawH * 0.92));
      } else if (mirrorSide === 'right') {
        const d = Math.max(0, seam - cx);
        mx = seam + 4 + d * mScale;
        fade = Math.max(0, 1 - d / Math.max(1, layout.drawW * 0.92));
      } else {
        const d = Math.max(0, cx - seam);
        mx = seam - 4 - d * mScale;
        fade = Math.max(0, 1 - d / Math.max(1, layout.drawW * 0.92));
      }
      const ma = alpha * mirrorOpacity * fade;
      if (ma <= 0.04) continue;
      mNodes.push('  ' + shapeNode(p, mx, my, r * 0.92, ma.toFixed(2), fill));
    }
    const seamLine =
      layout.seamAxis === 'horizontal'
        ? `  <line x1="${(width * 0.08).toFixed(1)}" y1="${seam.toFixed(1)}" x2="${(width * 0.92).toFixed(1)}" y2="${seam.toFixed(1)}" stroke="${colors.dotSecondary}" stroke-opacity="0.18" stroke-width="1" />`
        : `  <line x1="${seam.toFixed(1)}" y1="${(height * 0.08).toFixed(1)}" x2="${seam.toFixed(1)}" y2="${(height * 0.92).toFixed(1)}" stroke="${colors.dotSecondary}" stroke-opacity="0.18" stroke-width="1" />`;
    mirrorBlock = `\n  <g id="reflection" data-mirror-side="${mirrorSide}">\n${mNodes.join('\n')}\n  </g>\n${seamLine}`;
  }

  const code = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <rect width="${width}" height="${height}" fill="${colors.background}" />
${nodes.join('\n')}${mirrorBlock}
</svg>`;

  return [
    { filename: `${config.preset}.svg`, language: 'svg', label: `${config.preset}.svg`, code },
  ];
}

function slugifyFilename(label: string): string {
  const base = label
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || 'artwork';
}

export function generateTxtFiles(
  config: ArtConfig,
  customField?: CustomFieldData | null,
  activeBraille?: { id: string; text: string } | null
): ExportFile[] {
  if (activeBraille) {
    const filename = `${activeBraille.id}.txt`;
    return [
      {
        filename,
        language: 'txt',
        label: filename,
        code: activeBraille.text,
      },
    ];
  }
  const stem = customField ? slugifyFilename(customField.label) : config.preset;
  const code = customField ? fieldToBrailleTxt(customField, 64) : configToBrailleTxt(config, 64);
  const filename = `${stem}.txt`;
  return [{ filename, language: 'txt', label: filename, code }];
}

export function generateExportFiles(
  format: ExportFormat,
  config: ArtConfig,
  customField?: CustomFieldData | null,
  activeBraille?: { id: string; text: string } | null
): ExportFile[] {
  switch (format) {
    case 'compose':
      return activeBraille
        ? generateBrailleComposeFiles(config, activeBraille)
        : generateParityComposeFiles(config, customField);
    case 'xml':
      return activeBraille
        ? generateBrailleXmlFiles(config, activeBraille)
        : generateParityXmlFiles(config, customField);
    case 'html':
      return activeBraille
        ? generateBrailleHtmlFiles(config, activeBraille)
        : generateParityHtmlFiles(config, customField);
    case 'react':
      return activeBraille
        ? generateBrailleReactFiles(config, activeBraille)
        : generateParityReactFiles(config, customField);
    case 'dart':
      return activeBraille
        ? generateBrailleDartFiles(config, activeBraille)
        : generateParityDartFiles(config, customField);
    case 'svg':
      return activeBraille
        ? generateBrailleSvgFiles(config, activeBraille)
        : generateSvgFiles(config, customField);
    case 'txt':
      return generateTxtFiles(config, customField, activeBraille);
  }
}

export const FORMAT_META: { id: ExportFormat; label: string; runtime: string }[] = [
  { id: 'compose', label: 'Compose', runtime: 'Kotlin · Jetpack Compose Canvas' },
  { id: 'xml', label: 'XML', runtime: 'Android XML · Custom View' },
  { id: 'html', label: 'HTML', runtime: 'Standalone HTML5 · Vanilla JS' },
  { id: 'react', label: 'React', runtime: 'TypeScript · React TSX' },
  { id: 'dart', label: 'Dart', runtime: 'Dart · Flutter CustomPainter' },
  { id: 'svg', label: 'SVG', runtime: 'Pure Vector Snapshot' },
  { id: 'txt', label: 'TXT', runtime: 'Design-only Braille Text (.txt)' },
];
