import {
  BRAILLE_CANVAS_H,
  BRAILLE_CANVAS_W,
  BrailleSceneId,
  createBrailleDotState,
  getBrailleSceneSpec,
  getBrailleViewportTransform,
  poseBrailleDots,
  resolveBrailleSceneId,
} from '../engine/brailleDotEngine';
import { getMirrorLayout, mixHexRgb, resolveEffectiveColors } from '../engine/particles';
import { ArtConfig, ExportFile } from '../engine/types';

function toPascalFromSlug(id: string): string {
  return id
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join('') || 'BrailleArt';
}

function hexToKotlinColor(hex: string): string {
  const clean = hex.replace('#', '').toUpperCase().padEnd(6, '0').slice(0, 6);
  return `Color(0xFF${clean})`;
}

function hexToXmlColor(hex: string): string {
  const clean = hex.replace('#', '').toUpperCase().padEnd(6, '0').slice(0, 6);
  return `#FF${clean}`;
}

function escapeKotlinRawString(text: string): string {
  return text.replace(/"""/g, '\\"\\"\\"');
}

function kotlinPoseBlock(sceneId: BrailleSceneId): string {
  switch (sceneId) {
    case 'god':
      return `// Winged Angel (GodPicture): wing beat with tip lag, halo ray stretch, and sweeping light pulse
private fun poseDots(t: Float, shape: BrailleShape, x: FloatArray, y: FloatArray, alpha: FloatArray, tone: FloatArray, cell: Float, left: Float, top: Float) {
    val haloX = 135f; val haloY = 58f
    val bob = sin(t * 0.9f) * 2.2f
    val light = (t * 46f) % 330f
    for (i in 0 until shape.count) {
        val dx = shape.xs[i] - haloX
        val dy = shape.ys[i] - haloY
        var cx = shape.xs[i]
        var cy = shape.ys[i]
        val fromHalo = hypot(dx, dy)
        val wing = ((abs(dx) - 34f) / 80f).coerceIn(0f, 1f).pow(1.4f)
        val isRay = dy < 0f && dx > -30f && dx < 38f && fromHalo > 22f
        val lit = if (t == 0f) 0f else bump(fromHalo - light, 15f)
        if (isRay) {
            val stretch = if (t == 0f) 1f else 1f + 0.1f * sin(t * 1.7f + dx * 0.35f)
            cx = haloX + dx * stretch
            cy = haloY + (cy - haloY) * stretch
            alpha[i] = if (t == 0f) 0.92f else 0.8f + 0.2f * sin(t * 2.6f - fromHalo * 0.3f)
            tone[i] = 1f
        } else {
            if (wing > 0f && t != 0f) {
                val beat = sin(t * 0.9f - wing * 1.3f)
                cy -= beat * wing * 8f
                cx += (if (dx < 0f) -1f else 1f) * beat * wing * 3f
            }
            val fade = min(1f, (shape.height - shape.ys[i]) / 55f)
            alpha[i] = (0.72f + 0.28f * lit) * max(0.18f, fade)
            tone[i] = lit
        }
        x[i] = left + cx * cell
        y[i] = top + cy * cell + bob
    }
}`;
    case 'galaxy':
      return `// Spiral Galaxy (GalaxyPicture): tilted plane rotation, inclination breath, and core wave
private fun poseDots(t: Float, shape: BrailleShape, x: FloatArray, y: FloatArray, alpha: FloatArray, tone: FloatArray, cell: Float, left: Float, top: Float) {
    val tilt = (30f / 360f) * (2f * PI.toFloat())
    val tc = cos(tilt); val ts = sin(tilt)
    val turn = t * 0.14f
    val turnCos = cos(turn); val turnSin = sin(turn)
    val squash = 0.5f + if (t == 0f) 0f else 0.05f * sin(t * 0.28f)
    val light = (t * 32f) % 190f
    for (i in 0 until shape.count) {
        val dx = shape.xs[i] - shape.width * 0.505f
        val dy = shape.ys[i] - shape.height * 0.5f
        val fx = dx * tc + dy * ts
        val fy = (dy * tc - dx * ts) / 0.5f
        val fromCore = hypot(fx, fy)
        val along = fx * turnCos - fy * turnSin
        val across = (fx * turnSin + fy * turnCos) * squash
        x[i] = ${BRAILLE_CANVAS_W * 0.5}f + (along * tc - across * ts) * cell
        y[i] = ${BRAILLE_CANVAS_H * 0.5}f + (along * ts + across * tc) * cell
        val lit = if (t == 0f) 0f else bump(fromCore - light, 14f) * 0.65f
        val core = (1.25f - fromCore / 42f).coerceIn(0f, 1f)
        val twinkle = if (t != 0f && i % 7 == 0) 0.24f * sin(t * 2.2f + i) else 0f
        alpha[i] = (0.68f + 0.22f * core + lit * 0.3f + twinkle).coerceIn(0.18f, 1f)
        tone[i] = max(core * 0.85f, lit)
    }
}`;
    case 'lotus':
      return `// Lotus Flower (LotusPicture): blooming petals + rippled water reflection
private fun poseDots(t: Float, shape: BrailleShape, x: FloatArray, y: FloatArray, alpha: FloatArray, tone: FloatArray, cell: Float, left: Float, top: Float) {
    val waterY = 272f
    val heartX = shape.width * 0.5f
    val heartY = shape.height * 0.75f
    val bob = if (t == 0f) 0f else sin(t * 0.9f) * 2.8f
    for (i in 0 until shape.count) {
        val dx = shape.xs[i] - heartX
        val dy = shape.ys[i] - heartY
        val dist = hypot(dx, dy)
        val open = if (t == 0f) 1f else 1f + 0.07f * sin(t * 0.95f - dist * 0.07f)
        val px = left + (heartX + dx * open) * cell
        val py = waterY - (shape.height - heartY - dy * open) * cell
        x[i] = px
        y[i] = py + bob
        tone[i] = (1.2f - dist / 34f).coerceIn(0f, 1f)
        alpha[i] = 0.9f
    }
}`;
    case 'jellyfish':
      return `// Jellyfish (JellyfishPicture): traveling bell squeeze, tentacle sway, and bioluminescent pulse
private fun poseDots(t: Float, shape: BrailleShape, x: FloatArray, y: FloatArray, alpha: FloatArray, tone: FloatArray, cell: Float, left: Float, top: Float) {
    val midX = shape.width * 0.5f
    val beat = t * 1.75f
    val lift = if (t == 0f) 0f else sin(beat - 1.1f) * 11f
    val driftX = 180f + if (t == 0f) 0f else sin(t * 0.35f) * 15f
    val lean = if (t == 0f) 0f else sin(t * 0.35f + 1.2f) * 0.12f
    val glowPos = (t * 34f) % 150f
    for (i in 0 until shape.count) {
        val cx = shape.xs[i] - midX
        val cy = shape.ys[i]
        val tail = max(0f, cy / max(1f, shape.height) - 0.3f) / 0.7f
        val squeeze = if (t == 0f) 1f else 1f - (0.11f + 0.06f * tail) * sin(beat - cy * 0.045f)
        val sway = if (t == 0f) 0f else sin(t * 1.9f - cy * 0.09f + cx * 0.04f) * tail * 5f
        val bx = cx * squeeze + sway
        val by = cy * (if (t == 0f) 1f else 1f + 0.04f * sin(beat)) - shape.height * 0.5f
        x[i] = driftX + (bx - by * lean) * cell
        y[i] = 206f + (by + bx * lean) * cell - lift
        val glow = if (t == 0f) 0f else bump(cy - glowPos, 11f)
        tone[i] = max(1f - tail * 2.5f, glow).coerceIn(0f, 1f)
        alpha[i] = max(0.24f, 0.9f - 0.34f * tail * (1f - glow))
    }
}`;
    case 'flower':
    case 'lilies':
    case 'bouquet':
      return `// Botanical Sway (FlowerPicture): breeze anchored at stem root
private fun poseDots(t: Float, shape: BrailleShape, x: FloatArray, y: FloatArray, alpha: FloatArray, tone: FloatArray, cell: Float, left: Float, top: Float) {
    for (i in 0 until shape.count) {
        val reach = 1f - shape.ys[i] / max(1f, shape.height)
        val breeze = if (t == 0f) 0f else (sin(t * 0.95f - reach * 1.6f) + 0.35f * sin(t * 2.1f - reach * 3f)) * reach * sqrt(max(0f, reach)) * 9f
        x[i] = left + shape.xs[i] * cell + breeze
        y[i] = top + shape.ys[i] * cell
        tone[i] = if (reach > 0.45f) 1f else 0.15f
        alpha[i] = 0.88f
    }
}`;
    case 'brain':
      return `// Human Brain (DotStageView.Scene.BRAIN): subtle cortex breath and neural impulse wave
private fun poseDots(t: Float, shape: BrailleShape, x: FloatArray, y: FloatArray, alpha: FloatArray, tone: FloatArray, cell: Float, left: Float, top: Float) {
    val breath = if (t == 0f) 1f else 1f + 0.016f * sin(t * 1.95f)
    val cx0 = 180f; val cy0 = 215f
    val waveFront = (t * 42f) % 160f
    for (i in 0 until shape.count) {
        val bx = left + shape.xs[i] * cell
        val by = top + shape.ys[i] * cell
        x[i] = cx0 + (bx - cx0) * breath
        y[i] = cy0 + (by - cy0) * breath
        val pulse = if (t == 0f) 0f else bump(hypot(bx - cx0, by - cy0) - waveFront, 14f)
        tone[i] = pulse
        alpha[i] = 0.85f + 0.15f * pulse
    }
}`;
    case 'calm':
      return `// Meditating Figure (DotStageView.Scene.CALM): tranquil floating bob
private fun poseDots(t: Float, shape: BrailleShape, x: FloatArray, y: FloatArray, alpha: FloatArray, tone: FloatArray, cell: Float, left: Float, top: Float) {
    val bob = if (t == 0f) 0f else sin(t * 1.5f) * 5.2f
    for (i in 0 until shape.count) {
        x[i] = left + shape.xs[i] * cell
        y[i] = top + shape.ys[i] * cell + bob
        tone[i] = 0.85f
        alpha[i] = 0.94f
    }
}`;
    default:
      return `// Gentle ambient float
private fun poseDots(t: Float, shape: BrailleShape, x: FloatArray, y: FloatArray, alpha: FloatArray, tone: FloatArray, cell: Float, left: Float, top: Float) {
    val bob = if (t == 0f) 0f else sin(t * 1.2f) * 3f
    for (i in 0 until shape.count) {
        x[i] = left + shape.xs[i] * cell
        y[i] = top + shape.ys[i] * cell + bob
        tone[i] = 0f
        alpha[i] = 0.92f
    }
}`;
  }
}

function jsPoseFunction(sceneId: BrailleSceneId): string {
  switch (sceneId) {
    case 'god':
      return `function poseDots(t) {
  const haloX = 135, haloY = 58, bob = Math.sin(t * 0.9) * 2.2, light = (t * 46) % 330;
  for (let i = 0; i < count; i++) {
    const dx = shape.xs[i] - haloX, dy = shape.ys[i] - haloY;
    let cx = shape.xs[i], cy = shape.ys[i];
    const fromHalo = Math.hypot(dx, dy);
    const wing = Math.pow(Math.min(1, Math.max(0, (Math.abs(dx) - 34) / 80)), 1.4);
    const isRay = dy < 0 && dx > -30 && dx < 38 && fromHalo > 22;
    const lit = t === 0 ? 0 : bump(fromHalo - light, 15);
    if (isRay) {
      const s = t === 0 ? 1 : 1 + 0.1 * Math.sin(t * 1.7 + dx * 0.35);
      cx = haloX + dx * s; cy = haloY + (cy - haloY) * s;
      alpha[i] = t === 0 ? 0.92 : 0.8 + 0.2 * Math.sin(t * 2.6 - fromHalo * 0.3);
      tone[i] = 1;
    } else {
      if (wing > 0 && t !== 0) {
        const beat = Math.sin(t * 0.9 - wing * 1.3);
        cy -= beat * wing * 8; cx += (dx < 0 ? -1 : 1) * beat * wing * 3;
      }
      alpha[i] = (0.72 + 0.28 * lit) * Math.max(0.18, Math.min(1, (shape.height - shape.ys[i]) / 55));
      tone[i] = lit;
    }
    px[i] = originLeft + cx * cell; py[i] = originTop + cy * cell + bob;
  }
}`;
    case 'galaxy':
      return `function poseDots(t) {
  const tilt = 30 * Math.PI / 180, tc = Math.cos(tilt), ts = Math.sin(tilt);
  const turn = t * 0.14, c = Math.cos(turn), s = Math.sin(turn);
  const squash = 0.5 + (t === 0 ? 0 : 0.05 * Math.sin(t * 0.28));
  const light = (t * 32) % 190;
  for (let i = 0; i < count; i++) {
    const dx = shape.xs[i] - shape.width * 0.505, dy = shape.ys[i] - shape.height * 0.5;
    const fx = dx * tc + dy * ts, fy = (dy * tc - dx * ts) / 0.5;
    const fromCore = Math.hypot(fx, fy);
    const along = fx * c - fy * s, across = (fx * s + fy * c) * squash;
    px[i] = 180 + (along * tc - across * ts) * cell;
    py[i] = 215 + (along * ts + across * tc) * cell;
    const lit = t === 0 ? 0 : bump(fromCore - light, 14) * 0.65;
    const core = Math.min(1, Math.max(0, 1.25 - fromCore / 42));
    alpha[i] = Math.min(1, Math.max(0.18, 0.68 + 0.22 * core + lit * 0.3));
    tone[i] = Math.max(core * 0.85, lit);
  }
}`;
    case 'lotus':
      return `function poseDots(t) {
  const waterY = 272, hx = shape.width * 0.5, hy = shape.height * 0.75;
  const bob = t === 0 ? 0 : Math.sin(t * 0.9) * 2.8;
  for (let i = 0; i < count; i++) {
    const dx = shape.xs[i] - hx, dy = shape.ys[i] - hy, dist = Math.hypot(dx, dy);
    const open = t === 0 ? 1 : 1 + 0.07 * Math.sin(t * 0.95 - dist * 0.07);
    px[i] = originLeft + (hx + dx * open) * cell;
    py[i] = waterY - (shape.height - hy - dy * open) * cell + bob;
    tone[i] = Math.min(1, Math.max(0, 1.2 - dist / 34));
    alpha[i] = 0.9;
  }
}`;
    case 'jellyfish':
      return `function poseDots(t) {
  const midX = shape.width * 0.5, beat = t * 1.75;
  const lift = t === 0 ? 0 : Math.sin(beat - 1.1) * 11;
  const driftX = 180 + (t === 0 ? 0 : Math.sin(t * 0.35) * 15);
  const lean = t === 0 ? 0 : Math.sin(t * 0.35 + 1.2) * 0.12;
  const glowPos = (t * 34) % 150;
  for (let i = 0; i < count; i++) {
    const cx = shape.xs[i] - midX, cy = shape.ys[i];
    const tail = Math.max(0, cy / Math.max(1, shape.height) - 0.3) / 0.7;
    const squeeze = t === 0 ? 1 : 1 - (0.11 + 0.06 * tail) * Math.sin(beat - cy * 0.045);
    const sway = t === 0 ? 0 : Math.sin(t * 1.9 - cy * 0.09 + cx * 0.04) * tail * 5;
    const bx = cx * squeeze + sway, by = cy * (t === 0 ? 1 : 1 + 0.04 * Math.sin(beat)) - shape.height * 0.5;
    px[i] = driftX + (bx - by * lean) * cell;
    py[i] = 206 + (by + bx * lean) * cell - lift;
    const glow = t === 0 ? 0 : bump(cy - glowPos, 11);
    tone[i] = Math.min(1, Math.max(0, Math.max(1 - tail * 2.5, glow)));
    alpha[i] = Math.max(0.24, 0.9 - 0.34 * tail * (1 - glow));
  }
}`;
    case 'flower':
    case 'lilies':
    case 'bouquet':
      return `function poseDots(t) {
  for (let i = 0; i < count; i++) {
    const reach = 1 - shape.ys[i] / Math.max(1, shape.height);
    const breeze = t === 0 ? 0 : (Math.sin(t * 0.95 - reach * 1.6) + 0.35 * Math.sin(t * 2.1 - reach * 3)) * reach * Math.sqrt(Math.max(0, reach)) * 9;
    px[i] = originLeft + shape.xs[i] * cell + breeze;
    py[i] = originTop + shape.ys[i] * cell;
    tone[i] = reach > 0.45 ? 1 : 0.15;
    alpha[i] = 0.88;
  }
}`;
    case 'brain':
      return `function poseDots(t) {
  const breath = t === 0 ? 1 : 1 + 0.016 * Math.sin(t * 1.95);
  const waveFront = (t * 42) % 160;
  for (let i = 0; i < count; i++) {
    const bx = originLeft + shape.xs[i] * cell, by = originTop + shape.ys[i] * cell;
    px[i] = 180 + (bx - 180) * breath; py[i] = 215 + (by - 215) * breath;
    const pulse = t === 0 ? 0 : bump(Math.hypot(bx - 180, by - 215) - waveFront, 14);
    tone[i] = pulse; alpha[i] = 0.85 + 0.15 * pulse;
  }
}`;
    case 'calm':
      return `function poseDots(t) {
  const bob = t === 0 ? 0 : Math.sin(t * 1.5) * 5.2;
  for (let i = 0; i < count; i++) {
    px[i] = originLeft + shape.xs[i] * cell;
    py[i] = originTop + shape.ys[i] * cell + bob;
    tone[i] = 0.85; alpha[i] = 0.94;
  }
}`;
    default:
      return `function poseDots(t) {
  const bob = t === 0 ? 0 : Math.sin(t * 1.2) * 3;
  for (let i = 0; i < count; i++) {
    px[i] = originLeft + shape.xs[i] * cell;
    py[i] = originTop + shape.ys[i] * cell + bob;
    tone[i] = 0; alpha[i] = 0.92;
  }
}`;
  }
}

export function generateBrailleComposeFiles(
  config: ArtConfig,
  braille: { id: string; text: string }
): ExportFile[] {
  const name = toPascalFromSlug(braille.id);
  const sceneId = resolveBrailleSceneId(braille.id);
  const spec = getBrailleSceneSpec(sceneId);
  const colors = resolveEffectiveColors(config);
  const bg = hexToKotlinColor(colors.background);
  const primary = hexToKotlinColor(colors.dotPrimary);
  const secondary = hexToKotlinColor(colors.dotSecondary);
  const safeArt = escapeKotlinRawString(braille.text);

  const code = `package com.latticestudio.braille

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
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.input.pointer.pointerInput
import kotlin.math.*
import kotlin.random.Random

/**
 * Interactive Braille Dot Artwork (${spec.label}) for Jetpack Compose.
 * Matches DotShape.fromBraille() + Hilbert sorting + DotMesh square dots + heat-shift touch waves.
 * Scene animation: ${spec.animationName}
 */
@Composable
fun ${name}BrailleCanvas(
    modifier: Modifier = Modifier,
    dotShape: String = "${config.dotShape}",
    backgroundColor: Color = ${bg},
    dotPrimary: Color = ${primary},
    dotSecondary: Color = ${secondary},
    animationAmount: Int = ${Math.round(config.waveSpeed * 50)}, // 0 = still, 1..100 = ambient motion
    playing: Boolean = ${config.playing}
) {
    val shape = remember { BrailleShape.fromBraille(${name.toUpperCase()}_BRAILLE_TXT) }
    val count = shape.count
    val cell = remember(shape) { min(336f / max(1f, shape.width), 404f / max(1f, shape.height)).coerceAtMost(${spec.cell.toFixed(2)}f) }
    val left = remember(shape, cell) { (${BRAILLE_CANVAS_W}f - shape.width * cell) * 0.5f }
    val top = remember(shape, cell) { max(8f, (${BRAILLE_CANVAS_H}f - shape.height * cell) * 0.5f) }

    val baseX = remember(count) { FloatArray(count) }
    val baseY = remember(count) { FloatArray(count) }
    val offX = remember(count) { FloatArray(count) }
    val offY = remember(count) { FloatArray(count) }
    val vx = remember(count) { FloatArray(count) }
    val vy = remember(count) { FloatArray(count) }
    val heat = remember(count) { FloatArray(count) }
    val alpha = remember(count) { FloatArray(count) { 1f } }
    val tone = remember(count) { FloatArray(count) }
    val quirk = remember(count) { val r = Random(7); FloatArray(count) { r.nextFloat() } }
    val waves = remember { mutableStateListOf<DotWave>() }

    var touching by remember { mutableStateOf(false) }
    var touchPos by remember { mutableStateOf(Offset.Zero) }
    var elapsed by remember { mutableFloatStateOf(0f) }
    var frameTick by remember { mutableLongStateOf(0L) }

    LaunchedEffect(shape, animationAmount, playing) {
        poseDots(0f, shape, baseX, baseY, alpha, tone, cell, left, top)
        var lastNanos = 0L
        while (true) {
            withFrameNanos { nanos ->
                if (lastNanos == 0L) lastNanos = nanos
                val dt = ((nanos - lastNanos) / 1_000_000_000f).coerceIn(0.001f, 0.04f)
                lastNanos = nanos
                val amp = if (playing) (animationAmount / 100f).coerceIn(0f, 1f) else 0f
                val rate = if (amp > 0f) 0.35f + amp * 1.15f else 0f
                if (amp > 0f) {
                    elapsed += dt * rate
                    poseDots(elapsed, shape, baseX, baseY, alpha, tone, cell, left, top)
                }

                // 2-substep DotArtView spring physics + heat shift + expanding Wave rings
                val subDt = dt * 0.5f
                val cooling = exp(-2.6f * subDt)
                repeat(2) {
                    waves.indices.reversed().forEach { w ->
                        waves[w].radius += 620f * subDt
                        if (waves[w].radius > 540f) waves.removeAt(w)
                    }
                    for (i in 0 until count) {
                        heat[i] *= cooling
                        val pull = 7.5f + 4.2f * quirk[i]
                        var fx = -offX[i] * pull * pull - vx[i] * 1.4f * pull
                        var fy = -offY[i] * pull * pull - vy[i] * 1.4f * pull
                        if (touching) {
                            val dx = baseX[i] + offX[i] - touchPos.x
                            val dy = baseY[i] + offY[i] - touchPos.y
                            val dist = hypot(dx, dy)
                            if (dist < 62f && dist > 0.1f) {
                                val near = 1f - dist / 62f
                                fx += dx / dist * near * 6500f
                                fy += dy / dist * near * 6500f
                                heat[i] = max(heat[i], near * 1.4f)
                            }
                        }
                        for (wave in waves) {
                            val dx = baseX[i] + offX[i] - wave.x
                            val dy = baseY[i] + offY[i] - wave.y
                            val dist = hypot(dx, dy)
                            val off = abs(dist - wave.radius)
                            if (off < 36f && dist > 0.1f) {
                                val near = (1f - off / 36f) * wave.power
                                fx += dx / dist * near * 3200f
                                fy += dy / dist * near * 3200f
                                heat[i] = max(heat[i], near * 0.8f)
                            }
                        }
                        vx[i] += fx * subDt; vy[i] += fy * subDt
                        offX[i] += vx[i] * subDt; offY[i] += vy[i] * subDt
                    }
                }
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
                    val s = min(size.width / ${BRAILLE_CANVAS_W}f, size.height / ${BRAILLE_CANVAS_H}f)
                    val ox = (size.width - ${BRAILLE_CANVAS_W}f * s) * 0.5f
                    val oy = (size.height - ${BRAILLE_CANVAS_H}f * s) * 0.5f
                    val lx = (pos.x - ox) / s; val ly = (pos.y - oy) / s
                    if (waves.size >= 4) waves.removeAt(0)
                    waves += DotWave(lx, ly, 0.9f)
                }
            }
            .pointerInput(Unit) {
                detectDragGestures(
                    onDragStart = { pos ->
                        touching = true
                        val s = min(size.width / ${BRAILLE_CANVAS_W}f, size.height / ${BRAILLE_CANVAS_H}f)
                        val ox = (size.width - ${BRAILLE_CANVAS_W}f * s) * 0.5f
                        val oy = (size.height - ${BRAILLE_CANVAS_H}f * s) * 0.5f
                        touchPos = Offset((pos.x - ox) / s, (pos.y - oy) / s)
                    },
                    onDrag = { change, _ ->
                        change.consume()
                        val s = min(size.width / ${BRAILLE_CANVAS_W}f, size.height / ${BRAILLE_CANVAS_H}f)
                        val ox = (size.width - ${BRAILLE_CANVAS_W}f * s) * 0.5f
                        val oy = (size.height - ${BRAILLE_CANVAS_H}f * s) * 0.5f
                        touchPos = Offset((change.position.x - ox) / s, (change.position.y - oy) / s)
                    },
                    onDragEnd = { touching = false },
                    onDragCancel = { touching = false }
                )
            }
    ) {
        val _tick = frameTick
        val s = min(size.width / ${BRAILLE_CANVAS_W}f, size.height / ${BRAILLE_CANVAS_H}f)
        val ox = (size.width - ${BRAILLE_CANVAS_W}f * s) * 0.5f
        val oy = (size.height - ${BRAILLE_CANVAS_H}f * s) * 0.5f
        val dotSize = max(1.1f, cell * 0.78f * s)

        for (i in 0 until count) {
            val warmth = min(1f, heat[i])
            val shade = (tone[i] + (1f - 2f * tone[i]) * warmth).coerceIn(0f, 1f)
            val tint = lerp(dotPrimary, dotSecondary, shade)
            val cx = ox + (baseX[i] + offX[i]) * s
            val cy = oy + (baseY[i] + offY[i]) * s
            val d = dotSize * (1f + min(0.4f, warmth * 0.28f))
            if (dotShape == "circle") {
                drawCircle(color = tint, radius = d * 0.5f, center = Offset(cx, cy), alpha = alpha[i])
            } else {
                drawRect(color = tint, topLeft = Offset(cx - d * 0.5f, cy - d * 0.5f), size = Size(d, d), alpha = alpha[i])
            }
        }
    }
}

private class DotWave(val x: Float, val y: Float, val power: Float, var radius: Float = 0f)

private fun bump(distance: Float, width: Float): Float {
    val d = distance / width
    return if (abs(d) > 3f) 0f else exp(-d * d)
}

${kotlinPoseBlock(sceneId)}

private class BrailleShape(val xs: FloatArray, val ys: FloatArray, val width: Float, val height: Float) {
    val count get() = xs.size
    companion object {
        private val BRAILLE_X = intArrayOf(0, 0, 0, 1, 1, 1, 0, 1)
        private val BRAILLE_Y = intArrayOf(0, 1, 2, 0, 1, 2, 3, 3)

        fun fromBraille(art: String): BrailleShape {
            val rx = ArrayList<Int>(); val ry = ArrayList<Int>()
            art.lines().forEachIndexed { row, line ->
                line.forEachIndexed { col, ch ->
                    val bits = ch.code - 0x2800
                    if (bits in 1..255) for (b in 0 until 8) if ((bits shr b) and 1 == 1) {
                        rx += col * 2 + BRAILLE_X[b]
                        ry += row * 4 + BRAILLE_Y[b]
                    }
                }
            }
            if (rx.isEmpty()) return BrailleShape(floatArrayOf(0f), floatArrayOf(0f), 1f, 1f)
            val left = rx.min(); val top = ry.min()
            return BrailleShape(
                FloatArray(rx.size) { (rx[it] - left).toFloat() },
                FloatArray(ry.size) { (ry[it] - top).toFloat() },
                (rx.max() - left + 1).toFloat(),
                (ry.max() - top + 1).toFloat()
            )
        }
    }
}

private val ${name.toUpperCase()}_BRAILLE_TXT = """
${safeArt}
""".trimIndent()
`;

  return [{ filename: `${name}BrailleCanvas.kt`, language: 'kotlin', label: `${name}BrailleCanvas.kt`, code }];
}

export function generateBrailleXmlFiles(
  config: ArtConfig,
  braille: { id: string; text: string }
): ExportFile[] {
  const name = toPascalFromSlug(braille.id);
  const sceneId = resolveBrailleSceneId(braille.id);
  const spec = getBrailleSceneSpec(sceneId);
  const colors = resolveEffectiveColors(config);
  const bg = hexToXmlColor(colors.background);
  const primary = hexToXmlColor(colors.dotPrimary);
  const secondary = hexToXmlColor(colors.dotSecondary);
  const safeArt = escapeKotlinRawString(braille.text);

  const layoutXml = `<?xml version="1.0" encoding="utf-8"?>
<FrameLayout xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:app="http://schemas.android.com/apk/res-auto"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="@drawable/bg_${braille.id.replace(/-/g, '_')}">

    <com.latticestudio.braille.${name}DotView
        android:id="@+id/braille_dot_view"
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        app:dotPrimaryColor="${primary}"
        app:dotSecondaryColor="${secondary}"
        app:dotShape="${config.dotShape}"
        app:animationAmount="${Math.round(config.waveSpeed * 50)}" />
</FrameLayout>
`;

  const attrsXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <declare-styleable name="${name}DotView">
        <attr name="dotPrimaryColor" format="color" />
        <attr name="dotSecondaryColor" format="color" />
        <attr name="dotShape" format="enum">
            <enum name="square" value="0" />
            <enum name="circle" value="1" />
        </attr>
        <attr name="animationAmount" format="integer" />
    </declare-styleable>
</resources>
`;

  const bgXml = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="${bg}" />
    <corners android:radius="20dp" />
</shape>
`;

  const viewKt = `package com.latticestudio.braille

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.util.AttributeSet
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import androidx.core.graphics.ColorUtils
import kotlin.math.*
import kotlin.random.Random

/**
 * Custom Android View (${spec.label}) recreating DotArtView + square DotMesh rendering.
 * Animation: ${spec.animationName}
 */
class ${name}DotView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null
) : View(context, attrs) {

    private class Wave(val x: Float, val y: Float, var radius: Float = 0f, val power: Float = 0.9f)

    var dotShape: String = "${config.dotShape}"
    var animationAmount: Int = ${Math.round(config.waveSpeed * 50)}

    private val shape = BrailleShape.fromBraille(BRAILLE_TXT)
    private val count = shape.count
    private val cell = min(336f / max(1f, shape.width), 404f / max(1f, shape.height)).coerceAtMost(${spec.cell.toFixed(2)}f)
    private val originLeft = (${BRAILLE_CANVAS_W}f - shape.width * cell) * 0.5f
    private val originTop = max(8f, (${BRAILLE_CANVAS_H}f - shape.height * cell) * 0.5f)

    private val bx = FloatArray(count); private val by = FloatArray(count)
    private val offX = FloatArray(count); private val offY = FloatArray(count)
    private val vx = FloatArray(count); private val vy = FloatArray(count)
    private val heat = FloatArray(count); private val alpha = FloatArray(count) { 1f }
    private val tone = FloatArray(count)
    private val quirk = Random(7).let { r -> FloatArray(count) { r.nextFloat() } }
    private val waves = ArrayList<Wave>()

    private val shades = IntArray(16) {
        ColorUtils.blendARGB(Color.parseColor("${primary}"), Color.parseColor("${secondary}"), it / 15f)
    }
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }

    private var touching = false
    private var touchX = 0f; private var touchY = 0f
    private var time = 0f
    private var lastNanos = 0L

    init { poseDots(0f, shape, bx, by, alpha, tone, cell, originLeft, originTop) }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        val s = min(width / ${BRAILLE_CANVAS_W}f, height / ${BRAILLE_CANVAS_H}f)
        val ox = (width - ${BRAILLE_CANVAS_W}f * s) * 0.5f
        val oy = (height - ${BRAILLE_CANVAS_H}f * s) * 0.5f
        touchX = (event.x - ox) / s; touchY = (event.y - oy) / s
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                touching = true
                if (waves.size >= 4) waves.removeAt(0)
                waves += Wave(touchX, touchY)
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> touching = false
        }
        postInvalidateOnAnimation()
        return true
    }

    override fun onDraw(canvas: Canvas) {
        val now = System.nanoTime()
        val dt = if (lastNanos == 0L) 1f / 60f else ((now - lastNanos) / 1e9f).coerceAtMost(1f / 25f)
        lastNanos = now
        val amp = (animationAmount / 100f).coerceIn(0f, 1f)
        val rate = if (amp > 0f) 0.35f + amp * 1.15f else 0f
        if (amp > 0f) {
            time += dt * rate
            poseDots(time, shape, bx, by, alpha, tone, cell, originLeft, originTop)
        }
        step(dt / 2f); step(dt / 2f)

        val s = min(width / ${BRAILLE_CANVAS_W}f, height / ${BRAILLE_CANVAS_H}f)
        val ox = (width - ${BRAILLE_CANVAS_W}f * s) * 0.5f
        val oy = (height - ${BRAILLE_CANVAS_H}f * s) * 0.5f
        val d = max(1.1f, cell * 0.78f * s)
        for (i in 0 until count) {
            val w = min(1f, heat[i])
            val shade = (tone[i] + (1f - 2f * tone[i]) * w).coerceIn(0f, 1f)
            paint.color = shades[(shade * 15).toInt().coerceIn(0, 15)]
            paint.alpha = (alpha[i] * 255f).toInt().coerceIn(0, 255)
            val cx = ox + (bx[i] + offX[i]) * s; val cy = oy + (by[i] + offY[i]) * s
            val sz = d * (1f + min(0.4f, w * 0.28f))
            if (dotShape == "circle") canvas.drawCircle(cx, cy, sz * 0.5f, paint)
            else canvas.drawRect(cx - sz * 0.5f, cy - sz * 0.5f, cx + sz * 0.5f, cy + sz * 0.5f, paint)
        }
        if (amp > 0f || touching || waves.isNotEmpty()) postInvalidateOnAnimation()
    }

    private fun step(dt: Float) {
        waves.forEach { it.radius += 620f * dt }
        waves.removeAll { it.radius > 540f }
        val cooling = exp(-2.6f * dt)
        for (i in 0 until count) {
            heat[i] *= cooling
            val pull = 7.5f + 4.2f * quirk[i]
            var fx = -offX[i] * pull * pull - vx[i] * 1.4f * pull
            var fy = -offY[i] * pull * pull - vy[i] * 1.4f * pull
            if (touching) {
                val dx = bx[i] + offX[i] - touchX; val dy = by[i] + offY[i] - touchY
                val dist = hypot(dx, dy)
                if (dist < 62f && dist > 0.1f) {
                    val near = 1f - dist / 62f
                    fx += dx / dist * near * 6500f; fy += dy / dist * near * 6500f
                    heat[i] = max(heat[i], near * 1.4f)
                }
            }
            for (w in waves) {
                val dx = bx[i] + offX[i] - w.x; val dy = by[i] + offY[i] - w.y
                val dist = hypot(dx, dy); val off = abs(dist - w.radius)
                if (off < 36f && dist > 0.1f) {
                    val near = (1f - off / 36f) * w.power
                    fx += dx / dist * near * 3200f; fy += dy / dist * near * 3200f
                    heat[i] = max(heat[i], near * 0.8f)
                }
            }
            vx[i] += fx * dt; vy[i] += fy * dt
            offX[i] += vx[i] * dt; offY[i] += vy[i] * dt
        }
    }

    private fun bump(distance: Float, width: Float) = (distance / width).let { if (abs(it) > 3f) 0f else exp(-it * it) }

    ${kotlinPoseBlock(sceneId)}

    private class BrailleShape(val xs: FloatArray, val ys: FloatArray, val width: Float, val height: Float) {
        val count get() = xs.size
        companion object {
            private val BRAILLE_X = intArrayOf(0, 0, 0, 1, 1, 1, 0, 1)
            private val BRAILLE_Y = intArrayOf(0, 1, 2, 0, 1, 2, 3, 3)
            fun fromBraille(art: String): BrailleShape {
                val rx = ArrayList<Int>(); val ry = ArrayList<Int>()
                art.lines().forEachIndexed { r, line ->
                    line.forEachIndexed { c, ch ->
                        val bits = ch.code - 0x2800
                        if (bits in 1..255) for (b in 0 until 8) if ((bits shr b) and 1 == 1) {
                            rx += c * 2 + BRAILLE_X[b]; ry += r * 4 + BRAILLE_Y[b]
                        }
                    }
                }
                if (rx.isEmpty()) return BrailleShape(floatArrayOf(0f), floatArrayOf(0f), 1f, 1f)
                val l = rx.min(); val t = ry.min()
                return BrailleShape(FloatArray(rx.size) { (rx[it] - l).toFloat() }, FloatArray(ry.size) { (ry[it] - t).toFloat() }, (rx.max() - l + 1).toFloat(), (ry.max() - t + 1).toFloat())
            }
        }
    }

    companion object {
        private val BRAILLE_TXT = """
${safeArt}
""".trimIndent()
    }
}
`;

  const slug = braille.id.replace(/-/g, '_');
  return [
    { filename: `view_${slug}.xml`, language: 'xml', label: 'layout.xml', code: layoutXml },
    { filename: `attrs_${slug}.xml`, language: 'xml', label: 'attrs.xml', code: attrsXml },
    { filename: `bg_${slug}.xml`, language: 'xml', label: 'drawable.xml', code: bgXml },
    { filename: `${name}DotView.kt`, language: 'kotlin', label: `${name}DotView.kt`, code: viewKt },
  ];
}

export function generateBrailleHtmlFiles(
  config: ArtConfig,
  braille: { id: string; text: string }
): ExportFile[] {
  const sceneId = resolveBrailleSceneId(braille.id);
  const spec = getBrailleSceneSpec(sceneId);
  const colors = resolveEffectiveColors(config);
  const code = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${spec.label} — Braille Dot Canvas</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 100%; height: 100%; overflow: hidden; background: ${colors.background}; }
    canvas { display: block; width: 100%; height: 100%; touch-action: none; cursor: crosshair; }
  </style>
</head>
<body>
  <canvas id="braille"></canvas>
  <script>
    const BRAILLE_TXT = ${JSON.stringify(braille.text)};
    const CFG = ${JSON.stringify({
      background: colors.background,
      dotPrimary: colors.dotPrimary,
      dotSecondary: colors.dotSecondary,
      dotShape: config.dotShape,
      animationAmount: Math.round(config.waveSpeed * 50),
      playing: config.playing,
    }, null, 2)};

    const BRAILLE_X = [0, 0, 0, 1, 1, 1, 0, 1];
    const BRAILLE_Y = [0, 1, 2, 0, 1, 2, 3, 3];
    const bump = (d, w) => Math.abs(d / w) > 3 ? 0 : Math.exp(-(d / w) * (d / w));

    function fromBraille(art) {
      const rx = [], ry = [];
      art.split(/\\r?\\n/).forEach((line, row) => {
        for (let col = 0; col < line.length; col++) {
          const bits = line.charCodeAt(col) - 0x2800;
          if (bits >= 1 && bits <= 255) for (let b = 0; b < 8; b++) if ((bits >> b) & 1) {
            rx.push(col * 2 + BRAILLE_X[b]); ry.push(row * 4 + BRAILLE_Y[b]);
          }
        }
      });
      if (!rx.length) return { xs: [0], ys: [0], width: 1, height: 1, count: 1 };
      const minX = Math.min(...rx), minY = Math.min(...ry);
      return { xs: rx.map(v => v - minX), ys: ry.map(v => v - minY), width: Math.max(...rx) - minX + 1, height: Math.max(...ry) - minY + 1, count: rx.length };
    }

    const shape = fromBraille(BRAILLE_TXT);
    const count = shape.count;
    const cell = Math.min(${spec.cell.toFixed(2)}, 336 / Math.max(1, shape.width), 404 / Math.max(1, shape.height));
    const originLeft = (${BRAILLE_CANVAS_W} - shape.width * cell) * 0.5;
    const originTop = Math.max(8, (${BRAILLE_CANVAS_H} - shape.height * cell) * 0.5);

    const px = new Float32Array(count), py = new Float32Array(count);
    const offX = new Float32Array(count), offY = new Float32Array(count);
    const vx = new Float32Array(count), vy = new Float32Array(count);
    const heat = new Float32Array(count), alpha = new Float32Array(count).fill(1), tone = new Float32Array(count);
    let seed = 7;
    const quirk = Float32Array.from({ length: count }, () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; });

    ${jsPoseFunction(sceneId)}
    poseDots(0);

    const canvas = document.getElementById('braille');
    const ctx = canvas.getContext('2d');
    const waves = [];
    let touching = false, tx = 0, ty = 0, time = 0, last = performance.now(), w = 1, h = 1;

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    window.addEventListener('resize', resize);
    resize();

    function toLogical(e) {
      const s = Math.min(w / 360, h / 430);
      return { x: (e.clientX - (w - 360 * s) * 0.5) / s, y: (e.clientY - (h - 430 * s) * 0.5) / s };
    }
    canvas.addEventListener('pointerdown', e => { const p = toLogical(e); touching = true; tx = p.x; ty = p.y; if (waves.length >= 4) waves.shift(); waves.push({ x: tx, y: ty, radius: 0, power: 0.9 }); });
    canvas.addEventListener('pointermove', e => { if (!touching) return; const p = toLogical(e); tx = p.x; ty = p.y; });
    canvas.addEventListener('pointerup', () => touching = false);
    canvas.addEventListener('pointerleave', () => touching = false);

    const hexRgb = h => { const c = h.replace('#',''); return [parseInt(c.slice(0,2),16), parseInt(c.slice(2,4),16), parseInt(c.slice(4,6),16)]; };
    const [r1,g1,b1] = hexRgb(CFG.dotPrimary), [r2,g2,b2] = hexRgb(CFG.dotSecondary);
    const shades = Array.from({ length: 16 }, (_, i) => { const k = i / 15; return \`rgb(\${Math.round(r1+(r2-r1)*k)},\${Math.round(g1+(g2-g1)*k)},\${Math.round(b1+(b2-b1)*k)})\`; });

    function step(dt) {
      for (let i = waves.length - 1; i >= 0; i--) { waves[i].radius += 620 * dt; if (waves[i].radius > 540) waves.splice(i, 1); }
      const cool = Math.exp(-2.6 * dt);
      for (let i = 0; i < count; i++) {
        heat[i] *= cool;
        const pull = 7.5 + 4.2 * quirk[i];
        let fx = -offX[i] * pull * pull - vx[i] * 1.4 * pull;
        let fy = -offY[i] * pull * pull - vy[i] * 1.4 * pull;
        if (touching) {
          const dx = px[i] + offX[i] - tx, dy = py[i] + offY[i] - ty, dist = Math.hypot(dx, dy);
          if (dist < 62 && dist > 0.1) { const n = 1 - dist / 62; fx += dx / dist * n * 6500; fy += dy / dist * n * 6500; heat[i] = Math.max(heat[i], n * 1.4); }
        }
        for (const wv of waves) {
          const dx = px[i] + offX[i] - wv.x, dy = py[i] + offY[i] - wv.y, dist = Math.hypot(dx, dy), off = Math.abs(dist - wv.radius);
          if (off < 36 && dist > 0.1) { const n = (1 - off / 36) * wv.power; fx += dx / dist * n * 3200; fy += dy / dist * n * 3200; heat[i] = Math.max(heat[i], n * 0.8); }
        }
        vx[i] += fx * dt; vy[i] += fy * dt; offX[i] += vx[i] * dt; offY[i] += vy[i] * dt;
      }
    }

    function frame(now) {
      const dt = Math.min(0.04, Math.max(0.001, (now - last) / 1000)); last = now;
      const amp = CFG.playing ? Math.min(1, Math.max(0, CFG.animationAmount / 100)) : 0;
      const rate = amp > 0 ? 0.35 + amp * 1.15 : 0;
      if (amp > 0) { time += dt * rate; poseDots(time); }
      step(dt * 0.5); step(dt * 0.5);
      ctx.fillStyle = CFG.background; ctx.fillRect(0, 0, w, h);
      const s = Math.min(w / 360, h / 430), ox = (w - 360 * s) * 0.5, oy = (h - 430 * s) * 0.5;
      const d = Math.max(1.1, cell * 0.78 * s);
      for (let i = 0; i < count; i++) {
        const warm = Math.min(1, heat[i]), shade = Math.min(1, Math.max(0, tone[i] + (1 - 2 * tone[i]) * warm));
        ctx.fillStyle = shades[Math.round(shade * 15)]; ctx.globalAlpha = alpha[i];
        const cx = ox + (px[i] + offX[i]) * s, cy = oy + (py[i] + offY[i]) * s, sz = d * (1 + Math.min(0.4, warm * 0.28));
        if (CFG.dotShape === 'circle') { ctx.beginPath(); ctx.arc(cx, cy, sz * 0.5, 0, Math.PI * 2); ctx.fill(); }
        else ctx.fillRect(cx - sz * 0.5, cy - sz * 0.5, sz, sz);
      }
      ctx.globalAlpha = 1;
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  </script>
</body>
</html>`;

  return [{ filename: `${braille.id}.html`, language: 'html', label: `${braille.id}.html`, code }];
}

export function generateBrailleReactFiles(
  config: ArtConfig,
  braille: { id: string; text: string }
): ExportFile[] {
  const name = toPascalFromSlug(braille.id);
  const sceneId = resolveBrailleSceneId(braille.id);
  const spec = getBrailleSceneSpec(sceneId);
  const colors = resolveEffectiveColors(config);
  const code = `import { useEffect, useRef } from 'react';

const BRAILLE_TXT = ${JSON.stringify(braille.text)};

export interface ${name}BrailleProps {
  background?: string;
  dotPrimary?: string;
  dotSecondary?: string;
  dotShape?: 'square' | 'circle';
  animationAmount?: number; // 0 = still, 1..100 = ambient motion
  playing?: boolean;
  className?: string;
}

/**
 * Interactive ${spec.label} Braille Dot component (Square dots default).
 * Replicates Kotlin DotShape.fromBraille() + heat-shift touch repulsion + Wave rings.
 */
export function ${name}Braille({
  background = '${colors.background}',
  dotPrimary = '${colors.dotPrimary}',
  dotSecondary = '${colors.dotSecondary}',
  dotShape = '${config.dotShape === 'circle' ? 'circle' : 'square'}',
  animationAmount = ${Math.round(config.waveSpeed * 50)},
  playing = ${config.playing},
  className = 'w-full h-full block',
}: ${name}BrailleProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const BRAILLE_X = [0, 0, 0, 1, 1, 1, 0, 1];
    const BRAILLE_Y = [0, 1, 2, 0, 1, 2, 3, 3];
    const bump = (d: number, w: number) => (Math.abs(d / w) > 3 ? 0 : Math.exp(-(d / w) * (d / w)));

    const rx: number[] = [], ry: number[] = [];
    BRAILLE_TXT.split(/\\r?\\n/).forEach((line, row) => {
      for (let col = 0; col < line.length; col++) {
        const bits = line.charCodeAt(col) - 0x2800;
        if (bits >= 1 && bits <= 255) for (let b = 0; b < 8; b++) if ((bits >> b) & 1) {
          rx.push(col * 2 + BRAILLE_X[b]); ry.push(row * 4 + BRAILLE_Y[b]);
        }
      }
    });
    const minX = Math.min(...rx), minY = Math.min(...ry);
    const shape = {
      xs: rx.map((v) => v - minX),
      ys: ry.map((v) => v - minY),
      width: Math.max(...rx) - minX + 1,
      height: Math.max(...ry) - minY + 1,
    };
    const count = shape.xs.length;
    const cell = Math.min(${spec.cell.toFixed(2)}, 336 / Math.max(1, shape.width), 404 / Math.max(1, shape.height));
    const originLeft = (360 - shape.width * cell) * 0.5;
    const originTop = Math.max(8, (430 - shape.height * cell) * 0.5);

    const px = new Float32Array(count), py = new Float32Array(count);
    const offX = new Float32Array(count), offY = new Float32Array(count);
    const vx = new Float32Array(count), vy = new Float32Array(count);
    const heat = new Float32Array(count), alpha = new Float32Array(count).fill(1), tone = new Float32Array(count);
    let seed = 7;
    const quirk = Float32Array.from({ length: count }, () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; });

    ${jsPoseFunction(sceneId)}
    poseDots(0);

    let raf = 0, w = 1, h = 1, time = 0, last = performance.now(), touching = false, tx = 0, ty = 0;
    const waves: Array<{ x: number; y: number; radius: number; power: number }> = [];

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = Math.max(120, rect.width); h = Math.max(120, rect.height);
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const toLogical = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const s = Math.min(rect.width / 360, rect.height / 430);
      return { x: (e.clientX - rect.left - (rect.width - 360 * s) * 0.5) / s, y: (e.clientY - rect.top - (rect.height - 430 * s) * 0.5) / s };
    };
    const onDown = (e: PointerEvent) => { const p = toLogical(e); touching = true; tx = p.x; ty = p.y; if (waves.length >= 4) waves.shift(); waves.push({ x: tx, y: ty, radius: 0, power: 0.9 }); };
    const onMove = (e: PointerEvent) => { if (!touching) return; const p = toLogical(e); tx = p.x; ty = p.y; };
    const onUp = () => { touching = false; };

    let resizeRaf = 0;
    const ro = new ResizeObserver(() => {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => { resizeRaf = 0; resize(); });
    });
    ro.observe(canvas);
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointerleave', onUp);
    resize();

    const hex = (v: string) => { const c = v.replace('#', ''); return [parseInt(c.slice(0,2),16), parseInt(c.slice(2,4),16), parseInt(c.slice(4,6),16)]; };
    const [r1,g1,b1] = hex(dotPrimary), [r2,g2,b2] = hex(dotSecondary);
    const shades = Array.from({ length: 16 }, (_, i) => { const k = i / 15; return \`rgb(\${Math.round(r1+(r2-r1)*k)},\${Math.round(g1+(g2-g1)*k)},\${Math.round(b1+(b2-b1)*k)})\`; });

    const tick = (now: number) => {
      const dt = Math.min(0.04, Math.max(0.001, (now - last) / 1000)); last = now;
      const amp = playing ? Math.min(1, Math.max(0, animationAmount / 100)) : 0;
      const rate = amp > 0 ? 0.35 + amp * 1.15 : 0;
      if (amp > 0) { time += dt * rate; poseDots(time); }
      for (let pass = 0; pass < 2; pass++) {
        const sd = dt * 0.5, cool = Math.exp(-2.6 * sd);
        for (let i = waves.length - 1; i >= 0; i--) { waves[i].radius += 620 * sd; if (waves[i].radius > 540) waves.splice(i, 1); }
        for (let i = 0; i < count; i++) {
          heat[i] *= cool;
          const pull = 7.5 + 4.2 * quirk[i];
          let fx = -offX[i] * pull * pull - vx[i] * 1.4 * pull, fy = -offY[i] * pull * pull - vy[i] * 1.4 * pull;
          if (touching) {
            const dx = px[i] + offX[i] - tx, dy = py[i] + offY[i] - ty, d = Math.hypot(dx, dy);
            if (d < 62 && d > 0.1) { const n = 1 - d / 62; fx += dx / d * n * 6500; fy += dy / d * n * 6500; heat[i] = Math.max(heat[i], n * 1.4); }
          }
          for (const wv of waves) {
            const dx = px[i] + offX[i] - wv.x, dy = py[i] + offY[i] - wv.y, d = Math.hypot(dx, dy), off = Math.abs(d - wv.radius);
            if (off < 36 && d > 0.1) { const n = (1 - off / 36) * wv.power; fx += dx / d * n * 3200; fy += dy / d * n * 3200; heat[i] = Math.max(heat[i], n * 0.8); }
          }
          vx[i] += fx * sd; vy[i] += fy * sd; offX[i] += vx[i] * sd; offY[i] += vy[i] * sd;
        }
      }
      ctx.fillStyle = background; ctx.fillRect(0, 0, w, h);
      const s = Math.min(w / 360, h / 430), ox = (w - 360 * s) * 0.5, oy = (h - 430 * s) * 0.5;
      const d = Math.max(1.1, cell * 0.78 * s);
      for (let i = 0; i < count; i++) {
        const warm = Math.min(1, heat[i]), shade = Math.min(1, Math.max(0, tone[i] + (1 - 2 * tone[i]) * warm));
        ctx.fillStyle = shades[Math.round(shade * 15)]; ctx.globalAlpha = alpha[i];
        const cx = ox + (px[i] + offX[i]) * s, cy = oy + (py[i] + offY[i]) * s, sz = d * (1 + Math.min(0.4, warm * 0.28));
        if (dotShape === 'circle') { ctx.beginPath(); ctx.arc(cx, cy, sz * 0.5, 0, Math.PI * 2); ctx.fill(); }
        else ctx.fillRect(cx - sz * 0.5, cy - sz * 0.5, sz, sz);
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); if (resizeRaf) cancelAnimationFrame(resizeRaf); ro.disconnect(); canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointermove', onMove); canvas.removeEventListener('pointerup', onUp); canvas.removeEventListener('pointerleave', onUp); };
  }, [background, dotPrimary, dotSecondary, dotShape, animationAmount, playing]);

  return <canvas ref={canvasRef} className={className} style={{ touchAction: 'none' }} />;
}
`;

  return [{ filename: `${name}Braille.tsx`, language: 'tsx', label: `${name}Braille.tsx`, code }];
}

export function generateBrailleSvgFiles(
  config: ArtConfig,
  braille: { id: string; text: string }
): ExportFile[] {
  const sceneId = resolveBrailleSceneId(braille.id);
  const state = createBrailleDotState(braille.text, sceneId, 3800);
  poseBrailleDots(state, 0);

  const colors = resolveEffectiveColors(config);
  const mirrorSide = config.mirrorSide ?? 'off';
  const mirrorOpacity = Math.max(0.15, Math.min(1, config.mirrorOpacity ?? 0.55));
  const w = BRAILLE_CANVAS_W;
  const h = BRAILLE_CANVAS_H;
  const { scale, originX, originY } = getBrailleViewportTransform(w, h, mirrorSide);
  const dotSize = Math.max(0.95, state.dotSize * scale * Math.min(1.3, Math.max(0.65, config.dotScale / 0.82)));
  const nodes: string[] = [];
  const projected: Array<{ cx: number; cy: number; a: number; fill: string }> = [];

  for (let i = 0; i < state.count; i++) {
    const a = state.alpha[i];
    if (a <= 0.08) continue;
    const [r, g, b] = mixHexRgb(colors.dotPrimary, colors.dotSecondary, state.tone[i]);
    const fill = `rgb(${r},${g},${b})`;
    const cx = originX + state.x[i] * scale;
    const cy = originY + state.y[i] * scale;
    projected.push({ cx, cy, a, fill });
    if (config.dotShape === 'circle') {
      nodes.push(
        `  <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(dotSize * 0.5).toFixed(2)}" fill="${fill}" fill-opacity="${a.toFixed(2)}" />`
      );
    } else {
      nodes.push(
        `  <rect x="${(cx - dotSize * 0.5).toFixed(1)}" y="${(cy - dotSize * 0.5).toFixed(1)}" width="${dotSize.toFixed(2)}" height="${dotSize.toFixed(2)}" fill="${fill}" fill-opacity="${a.toFixed(2)}" />`
      );
    }
  }

  let mirrorBlock = '';
  if (mirrorSide !== 'off') {
    const layout = getMirrorLayout(w, h, mirrorSide);
    const seam = layout.seamPos;
    const mScale = layout.mirrorScale;
    const mNodes: string[] = [];
    for (const { cx, cy, a, fill } of projected) {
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
      const ma = a * mirrorOpacity * fade;
      if (ma <= 0.04) continue;
      if (config.dotShape === 'circle') {
        mNodes.push(
          `    <circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="${(dotSize * 0.46).toFixed(2)}" fill="${fill}" fill-opacity="${ma.toFixed(2)}" />`
        );
      } else {
        const ms = dotSize * 0.92;
        mNodes.push(
          `    <rect x="${(mx - ms * 0.5).toFixed(1)}" y="${(my - ms * 0.5).toFixed(1)}" width="${ms.toFixed(2)}" height="${ms.toFixed(2)}" fill="${fill}" fill-opacity="${ma.toFixed(2)}" />`
        );
      }
    }
    mirrorBlock = `\n  <g id="reflection" data-mirror-side="${mirrorSide}">\n${mNodes.join('\n')}\n  </g>`;
  }

  const code = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
  <rect width="${w}" height="${h}" fill="${colors.background}" />
${nodes.join('\n')}${mirrorBlock}
</svg>`;

  return [{ filename: `${braille.id}.svg`, language: 'svg', label: `${braille.id}.svg`, code }];
}
