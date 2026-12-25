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
import { applyContrastTone, computeExposureAlpha, getMirrorLayout, mixHexRgb, resolveEffectiveColors } from '../engine/particles';
import { ArtConfig, ExportFile } from '../engine/types';
import {
  getExportMaxParticles,
  getSvgMaxParticles,
  jsColorContrastHelpers,
  kotlinColorContrastHelpers,
  renderSvgShapeNode,
} from './exportHelpers';

function kotlinComposeDrawShapeFn(): string {
  return `private fun androidx.compose.ui.graphics.drawscope.DrawScope.drawBrailleDot(
    shape: String,
    cx: Float,
    cy: Float,
    d: Float,
    tint: Color,
    alpha: Float
) {
    val r = d * 0.5f
    when (shape) {
        "circle" -> drawCircle(color = tint, radius = r, center = Offset(cx, cy), alpha = alpha)
        "diamond" -> {
            val k = r * 1.18f
            val path = androidx.compose.ui.graphics.Path().apply {
                moveTo(cx, cy - k); lineTo(cx + k, cy); lineTo(cx, cy + k); lineTo(cx - k, cy); close()
            }
            drawPath(path, color = tint, alpha = alpha)
        }
        "triangle" -> {
            val k = r * 1.24f
            val path = androidx.compose.ui.graphics.Path().apply {
                moveTo(cx, cy - k); lineTo(cx + k * 0.92f, cy + k * 0.72f); lineTo(cx - k * 0.92f, cy + k * 0.72f); close()
            }
            drawPath(path, color = tint, alpha = alpha)
        }
        "ring" -> drawCircle(
            color = tint,
            radius = max(0.8f, r * 1.05f),
            center = Offset(cx, cy),
            alpha = alpha,
            style = androidx.compose.ui.graphics.drawscope.Stroke(width = max(0.75f, r * 0.38f))
        )
        "cross" -> {
            val a = r * 1.18f
            val sw = max(0.75f, r * 0.38f)
            drawLine(tint, Offset(cx - a, cy), Offset(cx + a, cy), strokeWidth = sw, alpha = alpha)
            drawLine(tint, Offset(cx, cy - a), Offset(cx, cy + a), strokeWidth = sw, alpha = alpha)
        }
        "line" -> {
            val l = r * 1.45f
            drawLine(tint, Offset(cx - l * 0.7f, cy + l * 0.7f), Offset(cx + l * 0.7f, cy - l * 0.7f), strokeWidth = max(0.8f, r * 0.44f), alpha = alpha)
        }
        "star" -> {
            val o = r * 1.28f; val inn = r * 0.42f
            val path = androidx.compose.ui.graphics.Path().apply {
                moveTo(cx, cy - o); lineTo(cx + inn * 0.75f, cy - inn * 0.75f); lineTo(cx + o, cy)
                lineTo(cx + inn * 0.75f, cy + inn * 0.75f); lineTo(cx, cy + o); lineTo(cx - inn * 0.75f, cy + inn * 0.75f)
                lineTo(cx - o, cy); lineTo(cx - inn * 0.75f, cy - inn * 0.75f); close()
            }
            drawPath(path, color = tint, alpha = alpha)
        }
        else -> drawRect(color = tint, topLeft = Offset(cx - d * 0.5f, cy - d * 0.5f), size = Size(d, d), alpha = alpha)
    }
}`;
}

function jsDrawShapeFn(typed: boolean): string {
  const num = typed ? ': number' : '';
  const ctxT = typed ? ': CanvasRenderingContext2D' : '';
  const str = typed ? ': string' : '';
  return `function drawBrailleDot(ctx${ctxT}, shape${str}, cx${num}, cy${num}, d${num}) {
  const r = d * 0.5;
  switch (shape) {
    case 'circle':
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); break;
    case 'diamond': {
      const k = r * 1.18;
      ctx.beginPath(); ctx.moveTo(cx, cy - k); ctx.lineTo(cx + k, cy); ctx.lineTo(cx, cy + k); ctx.lineTo(cx - k, cy); ctx.closePath(); ctx.fill(); break;
    }
    case 'triangle': {
      const k = r * 1.24;
      ctx.beginPath(); ctx.moveTo(cx, cy - k); ctx.lineTo(cx + k * 0.92, cy + k * 0.72); ctx.lineTo(cx - k * 0.92, cy + k * 0.72); ctx.closePath(); ctx.fill(); break;
    }
    case 'ring':
      ctx.beginPath(); ctx.arc(cx, cy, Math.max(0.8, r * 1.05), 0, Math.PI * 2);
      ctx.lineWidth = Math.max(0.75, r * 0.38); ctx.stroke(); break;
    case 'cross': {
      const a = r * 1.18;
      ctx.lineWidth = Math.max(0.75, r * 0.38);
      ctx.beginPath(); ctx.moveTo(cx - a, cy); ctx.lineTo(cx + a, cy); ctx.moveTo(cx, cy - a); ctx.lineTo(cx, cy + a); ctx.stroke(); break;
    }
    case 'line': {
      const l = r * 1.45;
      ctx.lineWidth = Math.max(0.8, r * 0.44);
      ctx.beginPath(); ctx.moveTo(cx - l * 0.7, cy + l * 0.7); ctx.lineTo(cx + l * 0.7, cy - l * 0.7); ctx.stroke(); break;
    }
    case 'star': {
      const o = r * 1.28, inn = r * 0.42;
      ctx.beginPath(); ctx.moveTo(cx, cy - o); ctx.lineTo(cx + inn * 0.75, cy - inn * 0.75);
      ctx.lineTo(cx + o, cy); ctx.lineTo(cx + inn * 0.75, cy + inn * 0.75);
      ctx.lineTo(cx, cy + o); ctx.lineTo(cx - inn * 0.75, cy + inn * 0.75);
      ctx.lineTo(cx - o, cy); ctx.lineTo(cx - inn * 0.75, cy - inn * 0.75);
      ctx.closePath(); ctx.fill(); break;
    }
    default:
      ctx.fillRect(cx - r, cy - r, d, d); break;
  }
}`;
}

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
  const bg = hexToKotlinColor(config.background);
  const primary = hexToKotlinColor(config.dotPrimary);
  const secondary = hexToKotlinColor(config.dotSecondary);
  const safeArt = escapeKotlinRawString(braille.text);
  const maxParticles = getExportMaxParticles(config);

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
 * Matches DotShape.fromBraille() + Hilbert/staggered intro + mirror reflection + heat-shift waves.
 * Scene animation: ${spec.animationName}
 */
@Composable
fun ${name}BrailleCanvas(
    modifier: Modifier = Modifier,
    dotShape: String = "${config.dotShape}",
    dotScale: Float = ${config.dotScale.toFixed(2)}f,
    densityScale: Float = ${config.density.toFixed(2)}f,
    contrast: Float = ${config.contrast.toFixed(2)}f,
    invert: Boolean = ${config.invert ? 'true' : 'false'},
    mirrorSide: String = "${config.mirrorSide}",
    mirrorOpacity: Float = ${config.mirrorOpacity.toFixed(2)}f,
    depth3d: Float = ${config.depth3d.toFixed(2)}f,
    tilt3d: Boolean = ${config.tilt3d ? 'true' : 'false'},
    dispersal: Float = ${config.dispersal.toFixed(2)}f,
    touchRadius: Float = ${config.touchRadius.toFixed(1)}f,
    touchStrength: Float = ${config.touchStrength.toFixed(2)}f,
    touchMode: String = "${config.touchMode}",
    touchReaction: String = "${config.touchReaction}",
    springStiffness: Float = ${config.springStiffness.toFixed(3)}f,
    waveSpeed: Float = ${config.waveSpeed.toFixed(2)}f,
    maxParticles: Int = ${maxParticles},
    seed: Int = ${config.seed},
    backgroundColor: Color = ${bg},
    dotPrimary: Color = ${primary},
    dotSecondary: Color = ${secondary},
    animationAmount: Int = ${Math.round(config.waveSpeed * 50)}, // 0 = still, 1..100 = ambient motion
    playing: Boolean = ${config.playing}
) {
    val (effBg, effPrimary, effSecondary) = remember(backgroundColor, dotPrimary, dotSecondary, invert, contrast) {
        resolveEffectiveColors(backgroundColor, dotPrimary, dotSecondary, invert, contrast)
    }
    val shape = remember(maxParticles) { BrailleShape.fromBraille(${name.toUpperCase()}_BRAILLE_TXT, maxParticles) }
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
    val wait = remember(count) { FloatArray(count) }
    val shown = remember(count) { FloatArray(count) }
    val quirk = remember(count, seed) { val r = Random(seed); FloatArray(count) { r.nextFloat() } }
    val scatterX = remember(count, seed) { val r = Random(seed + 17); FloatArray(count) { (r.nextFloat() * 2f - 1f) * 32f } }
    val scatterY = remember(count, seed) { val r = Random(seed + 31); FloatArray(count) { (r.nextFloat() * 2f - 1f) * 32f } }
    val waves = remember { mutableStateListOf<DotWave>() }

    var touching by remember { mutableStateOf(false) }
    var touchPos by remember { mutableStateOf(Offset.Zero) }
    var tiltX by remember { mutableFloatStateOf(0f) }
    var tiltY by remember { mutableFloatStateOf(0f) }
    var elapsed by remember { mutableFloatStateOf(0f) }
    var frameTick by remember { mutableLongStateOf(0L) }

    LaunchedEffect(shape, animationAmount, waveSpeed, playing, dispersal, touchRadius, touchStrength, touchMode, touchReaction, springStiffness, depth3d, tilt3d, seed) {
        poseDots(0f, shape, baseX, baseY, alpha, tone, cell, left, top)
        for (i in 0 until count) {
            val dNorm = hypot(baseX[i] - ${BRAILLE_CANVAS_W * 0.5}f, baseY[i] - ${BRAILLE_CANVAS_H * 0.5}f) / 220f
            wait[i] = dNorm * 0.28f + quirk[i] * 0.16f
            shown[i] = 0f
            offY[i] = 16f * (0.4f + quirk[i] * 0.6f)
        }
        var lastNanos = 0L
        while (true) {
            withFrameNanos { nanos ->
                if (lastNanos == 0L) lastNanos = nanos
                val dt = ((nanos - lastNanos) / 1_000_000_000f).coerceIn(0.001f, 0.04f)
                lastNanos = nanos
                val speedFactor = if (animationAmount > 0) (animationAmount / 100f).coerceIn(0f, 1f) else (waveSpeed * 0.5f).coerceIn(0f, 1f)
                val amp = if (playing) speedFactor else 0f
                val rate = if (amp > 0f) 0.35f + amp * 1.15f else 0f
                if (amp > 0f) {
                    elapsed += dt * rate
                    poseDots(elapsed, shape, baseX, baseY, alpha, tone, cell, left, top)
                }

                // Smooth 3D tilt response
                val tTargetX = if (tilt3d && touching) ((touchPos.x / ${BRAILLE_CANVAS_W}f) * 2f - 1f) * 0.34f * depth3d else 0f
                val tTargetY = if (tilt3d && touching) ((touchPos.y / ${BRAILLE_CANVAS_H}f) * 2f - 1f) * 0.34f * depth3d else 0f
                tiltX += (tTargetX - tiltX) * min(1f, dt * 6f)
                tiltY += (tTargetY - tiltY) * min(1f, dt * 6f)

                val subDt = dt * 0.5f
                val cooling = exp(-2.6f * subDt)
                val touchR = (touchRadius * 0.58f).coerceIn(32f, 140f)
                val stiffScale = sqrt((springStiffness / 0.08f).coerceAtLeast(0.05f)).coerceIn(0.45f, 2.2f)
                val modeSign = if (touchMode == "attract") -0.75f else 1f
                repeat(2) {
                    waves.indices.reversed().forEach { w ->
                        waves[w].radius += 620f * subDt
                        if (waves[w].radius > 540f) waves.removeAt(w)
                    }
                    for (i in 0 until count) {
                        if (wait[i] > 0f) wait[i] = max(0f, wait[i] - subDt)
                        else shown[i] = min(1f, shown[i] + subDt * 3.2f)
                        heat[i] *= cooling
                        val tx = scatterX[i] * dispersal
                        val ty = scatterY[i] * dispersal
                        val pull = (7.5f + 4.2f * quirk[i]) * stiffScale
                        var fx = (tx - offX[i]) * pull * pull - vx[i] * 1.4f * pull
                        var fy = (ty - offY[i]) * pull * pull - vy[i] * 1.4f * pull
                        if (touching) {
                            val dx = baseX[i] + offX[i] - touchPos.x
                            val dy = baseY[i] + offY[i] - touchPos.y
                            val dist = hypot(dx, dy)
                            if (dist < touchR && dist > 0.1f) {
                                val near = 1f - dist / touchR
                                val swirl = if (touchMode == "scatter") (quirk[i] - 0.5f) * 2.2f else 0f
                                val push = near * 6500f * touchStrength * modeSign
                                fx += (dx / dist - (dy / dist) * swirl * 0.45f) * push
                                fy += (dy / dist + (dx / dist) * swirl * 0.45f) * push
                                heat[i] = max(heat[i], near * 1.4f)
                            }
                        }
                        val wBand = if (touchReaction == "ripple") 62f else if (touchReaction == "pulse") 76f else 36f
                        val wForce = if (touchReaction == "pulse") 2100f else if (touchReaction == "ripple") 2800f else if (touchReaction == "scatter") 3600f else 3200f
                        for (wave in waves) {
                            if (wave.radius < 0f) continue
                            val dx = baseX[i] + offX[i] - wave.x
                            val dy = baseY[i] + offY[i] - wave.y
                            val dist = hypot(dx, dy)
                            val delta = dist - wave.radius
                            val off = abs(delta)
                            if (off < wBand && dist > 0.1f) {
                                val near = (1f - off / wBand) * wave.power
                                val mod = when (touchReaction) {
                                    "ripple" -> sin((delta / wBand) * PI.toFloat() * 2.5f)
                                    "scatter" -> 0.55f + quirk[i] * 0.9f
                                    else -> 1f
                                }
                                fx += dx / dist * near * mod * wForce * touchStrength
                                fy += dy / dist * near * mod * wForce * touchStrength
                                heat[i] = max(heat[i], near * if (touchReaction == "pulse") 1.2f else 0.85f)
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
            .background(effBg)
            .pointerInput(mirrorSide, touchReaction) {
                detectTapGestures { pos ->
                    val isV = mirrorSide == "left" || mirrorSide == "right"
                    val isH = mirrorSide == "top" || mirrorSide == "bottom"
                    val bw = if (isV) size.width * 0.56f else size.width.toFloat()
                    val bh = if (isH) size.height * 0.62f else size.height.toFloat()
                    val s = min(bw / ${BRAILLE_CANVAS_W}f, bh / ${BRAILLE_CANVAS_H}f)
                    val ox = when (mirrorSide) { "right" -> 0f; "left" -> size.width - ${BRAILLE_CANVAS_W}f * s; else -> (size.width - ${BRAILLE_CANVAS_W}f * s) * 0.5f }
                    val oy = when (mirrorSide) { "bottom" -> 0f; "top" -> size.height - ${BRAILLE_CANVAS_H}f * s; else -> (size.height - ${BRAILLE_CANVAS_H}f * s) * 0.5f }
                    val lx = (pos.x - ox) / s; val ly = (pos.y - oy) / s
                    if (touchReaction == "ripple") {
                        while (waves.size > 2) waves.removeAt(0)
                        waves += DotWave(lx, ly, 0.92f, 0f)
                        waves += DotWave(lx, ly, 0.62f, -110f)
                    } else {
                        if (waves.size >= 4) waves.removeAt(0)
                        waves += DotWave(lx, ly, 0.9f)
                    }
                }
            }
            .pointerInput(mirrorSide) {
                detectDragGestures(
                    onDragStart = { pos ->
                        touching = true
                        val isV = mirrorSide == "left" || mirrorSide == "right"
                        val isH = mirrorSide == "top" || mirrorSide == "bottom"
                        val bw = if (isV) size.width * 0.56f else size.width.toFloat()
                        val bh = if (isH) size.height * 0.62f else size.height.toFloat()
                        val s = min(bw / ${BRAILLE_CANVAS_W}f, bh / ${BRAILLE_CANVAS_H}f)
                        val ox = when (mirrorSide) { "right" -> 0f; "left" -> size.width - ${BRAILLE_CANVAS_W}f * s; else -> (size.width - ${BRAILLE_CANVAS_W}f * s) * 0.5f }
                        val oy = when (mirrorSide) { "bottom" -> 0f; "top" -> size.height - ${BRAILLE_CANVAS_H}f * s; else -> (size.height - ${BRAILLE_CANVAS_H}f * s) * 0.5f }
                        touchPos = Offset((pos.x - ox) / s, (pos.y - oy) / s)
                    },
                    onDrag = { change, _ ->
                        change.consume()
                        val isV = mirrorSide == "left" || mirrorSide == "right"
                        val isH = mirrorSide == "top" || mirrorSide == "bottom"
                        val bw = if (isV) size.width * 0.56f else size.width.toFloat()
                        val bh = if (isH) size.height * 0.62f else size.height.toFloat()
                        val s = min(bw / ${BRAILLE_CANVAS_W}f, bh / ${BRAILLE_CANVAS_H}f)
                        val ox = when (mirrorSide) { "right" -> 0f; "left" -> size.width - ${BRAILLE_CANVAS_W}f * s; else -> (size.width - ${BRAILLE_CANVAS_W}f * s) * 0.5f }
                        val oy = when (mirrorSide) { "bottom" -> 0f; "top" -> size.height - ${BRAILLE_CANVAS_H}f * s; else -> (size.height - ${BRAILLE_CANVAS_H}f * s) * 0.5f }
                        touchPos = Offset((change.position.x - ox) / s, (change.position.y - oy) / s)
                    },
                    onDragEnd = { touching = false },
                    onDragCancel = { touching = false }
                )
            }
    ) {
        val _tick = frameTick
        val isV = mirrorSide == "left" || mirrorSide == "right"
        val isH = mirrorSide == "top" || mirrorSide == "bottom"
        val bw = if (isV) size.width * 0.56f else size.width
        val bh = if (isH) size.height * 0.62f else size.height
        val s = min(bw / ${BRAILLE_CANVAS_W}f, bh / ${BRAILLE_CANVAS_H}f)
        val ox = when (mirrorSide) { "right" -> 0f; "left" -> size.width - ${BRAILLE_CANVAS_W}f * s; else -> (size.width - ${BRAILLE_CANVAS_W}f * s) * 0.5f }
        val oy = when (mirrorSide) { "bottom" -> 0f; "top" -> size.height - ${BRAILLE_CANVAS_H}f * s; else -> (size.height - ${BRAILLE_CANVAS_H}f * s) * 0.5f }
        val scaleFactor = (dotScale / 0.78f).coerceIn(0.42f, 1.55f)
        val dotSize = (cell * 0.78f * s * scaleFactor).coerceIn(0.45f, cell * 1.22f * s)
        val dFactor = densityScale.coerceIn(0.18f, 2.4f)
        val extraFrac = if (dFactor > 1.02f) ((dFactor - 1f) / 1.4f).coerceIn(0f, 1f) else 0f

        for (i in 0 until count) {
            val reveal = shown[i]
            if (reveal <= 0.01f) continue
            if (dFactor < 0.995f && quirk[i] > dFactor) continue
            val warmth = min(1f, heat[i])
            val shadeRaw = (tone[i] + (1f - 2f * tone[i]) * warmth).coerceIn(0f, 1f)
            val shade = applyContrastTone(shadeRaw, contrast)
            val tint = lerp(effPrimary, effSecondary, shade)
            val zNorm = ((tone[i] - 0.5f) * 0.7f + (quirk[i] - 0.5f) * 0.35f) * depth3d
            val persp = if (depth3d > 0.01f) 3.15f / max(1.2f, 3.15f - zNorm * 0.55f) else 1f
            val lx = baseX[i] + offX[i] + (baseY[i] - ${BRAILLE_CANVAS_H * 0.5}f) * tiltX * 0.08f + tiltX * zNorm * 26f
            val ly = baseY[i] + offY[i] + (baseX[i] - ${BRAILLE_CANVAS_W * 0.5}f) * tiltY * 0.08f + tiltY * zNorm * 26f
            val cx = ox + (${BRAILLE_CANVAS_W * 0.5}f + (lx - ${BRAILLE_CANVAS_W * 0.5}f) * persp) * s
            val cy = oy + (${BRAILLE_CANVAS_H * 0.5}f + (ly - ${BRAILLE_CANVAS_H * 0.5}f) * persp) * s
            val d = dotSize * persp * (0.86f + zNorm * 0.28f) * (1f + min(0.4f, warmth * 0.28f)) * (0.45f + 0.55f * reveal)
            val a = computeExposureAlpha(alpha[i] * reveal, contrast, dotScale)
            drawBrailleDot(dotShape, cx, cy, d, tint, a)
            if (extraFrac > 0f && quirk[i] < extraFrac) {
                val sd = if (i % 2 == 0) 1f else -1f
                drawBrailleDot(dotShape, cx + sd * cell * s * 0.42f, cy - sd * cell * s * 0.42f, d * 0.76f, tint, min(1f, a * 0.85f))
            }

            if (mirrorSide != "off") {
                var mx = cx; var my = cy; var fade = 1f
                when (mirrorSide) {
                    "bottom" -> { val seam = size.height * 0.62f; val dist = max(0f, seam - cy); my = seam + 4f + dist * 0.62f; fade = (1f - dist / max(1f, bh)).coerceIn(0f, 1f) }
                    "top" -> { val seam = size.height * 0.38f; val dist = max(0f, cy - seam); my = seam - 4f - dist * 0.62f; fade = (1f - dist / max(1f, bh)).coerceIn(0f, 1f) }
                    "right" -> { val seam = size.width * 0.56f; val dist = max(0f, seam - cx); mx = seam + 4f + dist * 0.78f; fade = (1f - dist / max(1f, bw)).coerceIn(0f, 1f) }
                    else -> { val seam = size.width * 0.44f; val dist = max(0f, cx - seam); mx = seam - 4f - dist * 0.78f; fade = (1f - dist / max(1f, bw)).coerceIn(0f, 1f) }
                }
                val ma = min(0.95f, computeExposureAlpha(alpha[i] * reveal * mirrorOpacity * fade * 0.86f, contrast, dotScale))
                if (ma > 0.04f) drawBrailleDot(dotShape, mx, my, d * 0.92f, tint, ma)
            }
        }
    }
}

${kotlinColorContrastHelpers(true)}

${kotlinComposeDrawShapeFn()}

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

        fun fromBraille(art: String, maxParticles: Int = ${maxParticles}): BrailleShape {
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
            val stride = max(1, ceil(rx.size.toFloat() / max(100, maxParticles)).toInt())
            val outX = ArrayList<Float>(); val outY = ArrayList<Float>()
            var i = 0
            while (i < rx.size) {
                outX += (rx[i] - left).toFloat()
                outY += (ry[i] - top).toFloat()
                i += stride
            }
            return BrailleShape(
                outX.toFloatArray(),
                outY.toFloatArray(),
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
  const rawBg = hexToXmlColor(config.background);
  const primary = hexToXmlColor(config.dotPrimary);
  const secondary = hexToXmlColor(config.dotSecondary);
  const safeArt = escapeKotlinRawString(braille.text);
  const maxParticles = getExportMaxParticles(config);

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
        app:dotScale="${config.dotScale.toFixed(2)}"
        app:dotDensity="${config.density.toFixed(2)}"
        app:contrast="${config.contrast.toFixed(2)}"
        app:invertColors="${config.invert ? 'true' : 'false'}"
        app:mirrorSide="${config.mirrorSide}"
        app:mirrorOpacity="${config.mirrorOpacity.toFixed(2)}"
        app:depth3d="${config.depth3d.toFixed(2)}"
        app:tilt3d="${config.tilt3d ? 'true' : 'false'}"
        app:dispersal="${config.dispersal.toFixed(2)}"
        app:touchRadius="${config.touchRadius.toFixed(0)}dp"
        app:touchStrength="${config.touchStrength.toFixed(2)}"
        app:touchMode="${config.touchMode}"
        app:touchReaction="${config.touchReaction}"
        app:springStiffness="${config.springStiffness.toFixed(3)}"
        app:waveSpeed="${config.waveSpeed.toFixed(2)}"
        app:maxParticles="${maxParticles}"
        app:artSeed="${config.seed}"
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
            <enum name="diamond" value="2" />
            <enum name="ring" value="3" />
            <enum name="cross" value="4" />
            <enum name="triangle" value="5" />
            <enum name="line" value="6" />
            <enum name="star" value="7" />
        </attr>
        <attr name="dotScale" format="float" />
        <attr name="dotDensity" format="float" />
        <attr name="contrast" format="float" />
        <attr name="invertColors" format="boolean" />
        <attr name="mirrorSide" format="enum">
            <enum name="off" value="0" />
            <enum name="bottom" value="1" />
            <enum name="top" value="2" />
            <enum name="left" value="3" />
            <enum name="right" value="4" />
        </attr>
        <attr name="mirrorOpacity" format="float" />
        <attr name="depth3d" format="float" />
        <attr name="tilt3d" format="boolean" />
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
import android.graphics.Path
import android.util.AttributeSet
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import kotlin.math.*
import kotlin.random.Random

/**
 * Custom Android View (${spec.label}) recreating DotArtView + 8-shape DotMesh + mirror reflection.
 * Animation: ${spec.animationName}
 */
class ${name}DotView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null
) : View(context, attrs) {

    private class Wave(val x: Float, val y: Float, var radius: Float = 0f, val power: Float = 0.9f)

    var dotShape: String = "${config.dotShape}"
    var dotScale: Float = ${config.dotScale.toFixed(2)}f
    var densityScale: Float = ${config.density.toFixed(2)}f
    var contrast: Float = ${config.contrast.toFixed(2)}f
    var invert: Boolean = ${config.invert ? 'true' : 'false'}
    var mirrorSide: String = "${config.mirrorSide}"
    var mirrorOpacity: Float = ${config.mirrorOpacity.toFixed(2)}f
    var depth3d: Float = ${config.depth3d.toFixed(2)}f
    var tilt3d: Boolean = ${config.tilt3d ? 'true' : 'false'}
    var dispersal: Float = ${config.dispersal.toFixed(2)}f
    var touchRadius: Float = ${config.touchRadius.toFixed(1)}f
    var touchStrength: Float = ${config.touchStrength.toFixed(2)}f
    var touchMode: String = "${config.touchMode}"
    var touchReaction: String = "${config.touchReaction}"
    var springStiffness: Float = ${config.springStiffness.toFixed(3)}f
    var waveSpeed: Float = ${config.waveSpeed.toFixed(2)}f
    var maxParticles: Int = ${maxParticles}
    var artSeed: Int = ${config.seed}
    var animationAmount: Int = ${Math.round(config.waveSpeed * 50)}
    var backgroundColorValue: Int = Color.parseColor("${rawBg}")
    var dotPrimaryColor: Int = Color.parseColor("${primary}")
    var dotSecondaryColor: Int = Color.parseColor("${secondary}")

    private val shape = BrailleShape.fromBraille(BRAILLE_TXT, maxParticles)
    private val count = shape.count
    private val cell = min(336f / max(1f, shape.width), 404f / max(1f, shape.height)).coerceAtMost(${spec.cell.toFixed(2)}f)
    private val originLeft = (${BRAILLE_CANVAS_W}f - shape.width * cell) * 0.5f
    private val originTop = max(8f, (${BRAILLE_CANVAS_H}f - shape.height * cell) * 0.5f)

    private val bx = FloatArray(count); private val by = FloatArray(count)
    private val offX = FloatArray(count); private val offY = FloatArray(count)
    private val vx = FloatArray(count); private val vy = FloatArray(count)
    private val heat = FloatArray(count); private val alpha = FloatArray(count) { 1f }
    private val tone = FloatArray(count)
    private val wait = FloatArray(count); private val shown = FloatArray(count)
    private val quirk = Random(artSeed).let { r -> FloatArray(count) { r.nextFloat() } }
    private val scatterX = Random(artSeed + 17).let { r -> FloatArray(count) { (r.nextFloat() * 2f - 1f) * 32f } }
    private val scatterY = Random(artSeed + 31).let { r -> FloatArray(count) { (r.nextFloat() * 2f - 1f) * 32f } }
    private val waves = ArrayList<Wave>()

    private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
    private val scratchPath = Path()

    private var touching = false
    private var touchX = 0f; private var touchY = 0f
    private var tiltX = 0f; private var tiltY = 0f
    private var time = 0f
    private var lastNanos = 0L

    init {
        poseDots(0f, shape, bx, by, alpha, tone, cell, originLeft, originTop)
        for (i in 0 until count) {
            val dNorm = hypot(bx[i] - ${BRAILLE_CANVAS_W * 0.5}f, by[i] - ${BRAILLE_CANVAS_H * 0.5}f) / 220f
            wait[i] = dNorm * 0.28f + quirk[i] * 0.16f
            shown[i] = 0f
            offY[i] = 16f * (0.4f + quirk[i] * 0.6f)
        }
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        val isV = mirrorSide == "left" || mirrorSide == "right"
        val isH = mirrorSide == "top" || mirrorSide == "bottom"
        val bw = if (isV) width * 0.56f else width.toFloat()
        val bh = if (isH) height * 0.62f else height.toFloat()
        val s = min(bw / ${BRAILLE_CANVAS_W}f, bh / ${BRAILLE_CANVAS_H}f)
        val ox = when (mirrorSide) { "right" -> 0f; "left" -> width - ${BRAILLE_CANVAS_W}f * s; else -> (width - ${BRAILLE_CANVAS_W}f * s) * 0.5f }
        val oy = when (mirrorSide) { "bottom" -> 0f; "top" -> height - ${BRAILLE_CANVAS_H}f * s; else -> (height - ${BRAILLE_CANVAS_H}f * s) * 0.5f }
        touchX = (event.x - ox) / max(0.01f, s); touchY = (event.y - oy) / max(0.01f, s)
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                touching = true
                if (touchReaction == "ripple") {
                    while (waves.size > 2) waves.removeAt(0)
                    waves += Wave(touchX, touchY, 0f, 0.92f)
                    waves += Wave(touchX, touchY, -110f, 0.62f)
                } else {
                    if (waves.size >= 4) waves.removeAt(0)
                    waves += Wave(touchX, touchY)
                }
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> touching = false
        }
        postInvalidateOnAnimation()
        return true
    }

    private fun drawDot(canvas: Canvas, cx: Float, cy: Float, d: Float) {
        val r = d * 0.5f
        when (dotShape) {
            "circle" -> { paint.style = Paint.Style.FILL; canvas.drawCircle(cx, cy, r, paint) }
            "diamond" -> {
                val k = r * 1.18f; paint.style = Paint.Style.FILL; scratchPath.reset()
                scratchPath.moveTo(cx, cy - k); scratchPath.lineTo(cx + k, cy); scratchPath.lineTo(cx, cy + k); scratchPath.lineTo(cx - k, cy); scratchPath.close()
                canvas.drawPath(scratchPath, paint)
            }
            "triangle" -> {
                val k = r * 1.24f; paint.style = Paint.Style.FILL; scratchPath.reset()
                scratchPath.moveTo(cx, cy - k); scratchPath.lineTo(cx + k * 0.92f, cy + k * 0.72f); scratchPath.lineTo(cx - k * 0.92f, cy + k * 0.72f); scratchPath.close()
                canvas.drawPath(scratchPath, paint)
            }
            "ring" -> { paint.style = Paint.Style.STROKE; paint.strokeWidth = max(0.75f, r * 0.38f); canvas.drawCircle(cx, cy, max(0.8f, r * 1.05f), paint) }
            "cross" -> {
                val a = r * 1.18f; paint.style = Paint.Style.STROKE; paint.strokeWidth = max(0.75f, r * 0.38f)
                canvas.drawLine(cx - a, cy, cx + a, cy, paint); canvas.drawLine(cx, cy - a, cx, cy + a, paint)
            }
            "line" -> {
                val l = r * 1.45f; paint.style = Paint.Style.STROKE; paint.strokeWidth = max(0.8f, r * 0.44f)
                canvas.drawLine(cx - l * 0.7f, cy + l * 0.7f, cx + l * 0.7f, cy - l * 0.7f, paint)
            }
            "star" -> {
                val o = r * 1.28f; val inn = r * 0.42f; paint.style = Paint.Style.FILL; scratchPath.reset()
                scratchPath.moveTo(cx, cy - o); scratchPath.lineTo(cx + inn * 0.75f, cy - inn * 0.75f); scratchPath.lineTo(cx + o, cy)
                scratchPath.lineTo(cx + inn * 0.75f, cy + inn * 0.75f); scratchPath.lineTo(cx, cy + o); scratchPath.lineTo(cx - inn * 0.75f, cy + inn * 0.75f)
                scratchPath.lineTo(cx - o, cy); scratchPath.lineTo(cx - inn * 0.75f, cy - inn * 0.75f); scratchPath.close()
                canvas.drawPath(scratchPath, paint)
            }
            else -> { paint.style = Paint.Style.FILL; canvas.drawRect(cx - r, cy - r, cx + r, cy + r, paint) }
        }
    }

    override fun onDraw(canvas: Canvas) {
        val now = System.nanoTime()
        val dt = if (lastNanos == 0L) 1f / 60f else ((now - lastNanos) / 1e9f).coerceAtMost(1f / 25f)
        lastNanos = now
        val amp = if (animationAmount > 0) (animationAmount / 100f).coerceIn(0f, 1f) else (waveSpeed * 0.5f).coerceIn(0f, 1f)
        val rate = if (amp > 0f) 0.35f + amp * 1.15f else 0f
        if (amp > 0f) {
            time += dt * rate
            poseDots(time, shape, bx, by, alpha, tone, cell, originLeft, originTop)
        }
        val tTargetX = if (tilt3d && touching) ((touchX / ${BRAILLE_CANVAS_W}f) * 2f - 1f) * 0.34f * depth3d else 0f
        val tTargetY = if (tilt3d && touching) ((touchY / ${BRAILLE_CANVAS_H}f) * 2f - 1f) * 0.34f * depth3d else 0f
        tiltX += (tTargetX - tiltX) * min(1f, dt * 6f)
        tiltY += (tTargetY - tiltY) * min(1f, dt * 6f)

        val stillRevealing = step(dt / 2f) or step(dt / 2f)
        val effColors = resolveEffectiveColors(backgroundColorValue, dotPrimaryColor, dotSecondaryColor, invert, contrast)
        val effBg = effColors[0]; val effPrimary = effColors[1]; val effSecondary = effColors[2]
        canvas.drawColor(effBg)

        val isV = mirrorSide == "left" || mirrorSide == "right"
        val isH = mirrorSide == "top" || mirrorSide == "bottom"
        val bw = if (isV) width * 0.56f else width.toFloat()
        val bh = if (isH) height * 0.62f else height.toFloat()
        val s = min(bw / ${BRAILLE_CANVAS_W}f, bh / ${BRAILLE_CANVAS_H}f)
        val ox = when (mirrorSide) { "right" -> 0f; "left" -> width - ${BRAILLE_CANVAS_W}f * s; else -> (width - ${BRAILLE_CANVAS_W}f * s) * 0.5f }
        val oy = when (mirrorSide) { "bottom" -> 0f; "top" -> height - ${BRAILLE_CANVAS_H}f * s; else -> (height - ${BRAILLE_CANVAS_H}f * s) * 0.5f }
        val scaleFactor = (dotScale / 0.78f).coerceIn(0.42f, 1.55f)
        val d = (cell * 0.78f * s * scaleFactor).coerceIn(0.45f, cell * 1.22f * s)
        val dFactor = densityScale.coerceIn(0.18f, 2.4f)
        val extraFrac = if (dFactor > 1.02f) ((dFactor - 1f) / 1.4f).coerceIn(0f, 1f) else 0f

        for (i in 0 until count) {
            val reveal = shown[i]
            if (reveal <= 0.01f) continue
            if (dFactor < 0.995f && quirk[i] > dFactor) continue
            val w = min(1f, heat[i])
            val shade = applyContrastTone((tone[i] + (1f - 2f * tone[i]) * w).coerceIn(0f, 1f), contrast)
            paint.color = mixArgb(effPrimary, effSecondary, shade)
            val baseA = computeExposureAlpha(alpha[i] * reveal, contrast, dotScale)
            paint.alpha = (baseA * 255f).toInt().coerceIn(0, 255)
            val zNorm = ((tone[i] - 0.5f) * 0.7f + (quirk[i] - 0.5f) * 0.35f) * depth3d
            val persp = if (depth3d > 0.01f) 3.15f / max(1.2f, 3.15f - zNorm * 0.55f) else 1f
            val lx = bx[i] + offX[i] + (by[i] - ${BRAILLE_CANVAS_H * 0.5}f) * tiltX * 0.08f + tiltX * zNorm * 26f
            val ly = by[i] + offY[i] + (bx[i] - ${BRAILLE_CANVAS_W * 0.5}f) * tiltY * 0.08f + tiltY * zNorm * 26f
            val cx = ox + (${BRAILLE_CANVAS_W * 0.5}f + (lx - ${BRAILLE_CANVAS_W * 0.5}f) * persp) * s
            val cy = oy + (${BRAILLE_CANVAS_H * 0.5}f + (ly - ${BRAILLE_CANVAS_H * 0.5}f) * persp) * s
            val sz = d * persp * (0.86f + zNorm * 0.28f) * (1f + min(0.4f, w * 0.28f)) * (0.45f + 0.55f * reveal)
            drawDot(canvas, cx, cy, sz)
            if (extraFrac > 0f && quirk[i] < extraFrac) {
                val sd = if (i % 2 == 0) 1f else -1f
                paint.alpha = (min(1f, baseA * 0.85f) * 255f).toInt().coerceIn(0, 255)
                drawDot(canvas, cx + sd * cell * s * 0.42f, cy - sd * cell * s * 0.42f, sz * 0.76f)
            }

            if (mirrorSide != "off") {
                var mx = cx; var my = cy; var fade = 1f
                when (mirrorSide) {
                    "bottom" -> { val seam = height * 0.62f; val dist = max(0f, seam - cy); my = seam + 4f + dist * 0.62f; fade = (1f - dist / max(1f, bh)).coerceIn(0f, 1f) }
                    "top" -> { val seam = height * 0.38f; val dist = max(0f, cy - seam); my = seam - 4f - dist * 0.62f; fade = (1f - dist / max(1f, bh)).coerceIn(0f, 1f) }
                    "right" -> { val seam = width * 0.56f; val dist = max(0f, seam - cx); mx = seam + 4f + dist * 0.78f; fade = (1f - dist / max(1f, bw)).coerceIn(0f, 1f) }
                    else -> { val seam = width * 0.44f; val dist = max(0f, cx - seam); mx = seam - 4f - dist * 0.78f; fade = (1f - dist / max(1f, bw)).coerceIn(0f, 1f) }
                }
                val ma = (min(0.95f, computeExposureAlpha(alpha[i] * reveal * mirrorOpacity * fade * 0.86f, contrast, dotScale)) * 255f).toInt().coerceIn(0, 255)
                if (ma > 10) { paint.alpha = ma; drawDot(canvas, mx, my, sz * 0.92f) }
            }
        }
        if (amp > 0f || touching || waves.isNotEmpty() || stillRevealing) postInvalidateOnAnimation()
    }

    private fun step(dt: Float): Boolean {
        waves.forEach { it.radius += 620f * dt }
        waves.removeAll { it.radius > 540f }
        val cooling = exp(-2.6f * dt)
        val touchR = (touchRadius * 0.58f).coerceIn(32f, 140f)
        val stiffScale = sqrt((springStiffness / 0.08f).coerceAtLeast(0.05f)).coerceIn(0.45f, 2.2f)
        val modeSign = if (touchMode == "attract") -0.75f else 1f
        var moving = false
        for (i in 0 until count) {
            if (wait[i] > 0f) { wait[i] = max(0f, wait[i] - dt); moving = true }
            else if (shown[i] < 1f) { shown[i] = min(1f, shown[i] + dt * 3.2f); moving = true }
            heat[i] *= cooling
            val tx = scatterX[i] * dispersal; val ty = scatterY[i] * dispersal
            val pull = (7.5f + 4.2f * quirk[i]) * stiffScale
            var fx = (tx - offX[i]) * pull * pull - vx[i] * 1.4f * pull
            var fy = (ty - offY[i]) * pull * pull - vy[i] * 1.4f * pull
            if (touching) {
                val dx = bx[i] + offX[i] - touchX; val dy = by[i] + offY[i] - touchY
                val dist = hypot(dx, dy)
                if (dist < touchR && dist > 0.1f) {
                    val near = 1f - dist / touchR
                    val swirl = if (touchMode == "scatter") (quirk[i] - 0.5f) * 2.2f else 0f
                    val push = near * 6500f * touchStrength * modeSign
                    fx += (dx / dist - (dy / dist) * swirl * 0.45f) * push
                    fy += (dy / dist + (dx / dist) * swirl * 0.45f) * push
                    heat[i] = max(heat[i], near * 1.4f)
                }
            }
            val wBand = if (touchReaction == "ripple") 62f else if (touchReaction == "pulse") 76f else 36f
            val wForce = if (touchReaction == "pulse") 2100f else if (touchReaction == "ripple") 2800f else if (touchReaction == "scatter") 3600f else 3200f
            for (w in waves) {
                if (w.radius < 0f) continue
                val dx = bx[i] + offX[i] - w.x; val dy = by[i] + offY[i] - w.y
                val dist = hypot(dx, dy); val delta = dist - w.radius; val off = abs(delta)
                if (off < wBand && dist > 0.1f) {
                    val near = (1f - off / wBand) * w.power
                    val mod = when (touchReaction) { "ripple" -> sin((delta / wBand) * PI.toFloat() * 2.5f); "scatter" -> 0.55f + quirk[i] * 0.9f; else -> 1f }
                    fx += dx / dist * near * mod * wForce * touchStrength
                    fy += dy / dist * near * mod * wForce * touchStrength
                    heat[i] = max(heat[i], near * if (touchReaction == "pulse") 1.2f else 0.85f)
                }
            }
            vx[i] += fx * dt; vy[i] += fy * dt
            offX[i] += vx[i] * dt; offY[i] += vy[i] * dt
            if (abs(offX[i] - tx) > 0.05f || abs(offY[i] - ty) > 0.05f || heat[i] > 0.02f) moving = true
        }
        return moving
    }

    private fun bump(distance: Float, width: Float) = (distance / width).let { if (abs(it) > 3f) 0f else exp(-it * it) }

    ${kotlinColorContrastHelpers(false)}

    ${kotlinPoseBlock(sceneId)}

    private class BrailleShape(val xs: FloatArray, val ys: FloatArray, val width: Float, val height: Float) {
        val count get() = xs.size
        companion object {
            private val BRAILLE_X = intArrayOf(0, 0, 0, 1, 1, 1, 0, 1)
            private val BRAILLE_Y = intArrayOf(0, 1, 2, 0, 1, 2, 3, 3)
            fun fromBraille(art: String, maxParticles: Int = ${maxParticles}): BrailleShape {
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
                val stride = max(1, ceil(rx.size.toFloat() / max(100, maxParticles)).toInt())
                val ox = ArrayList<Float>(); val oy = ArrayList<Float>()
                var i = 0
                while (i < rx.size) { ox += (rx[i] - l).toFloat(); oy += (ry[i] - t).toFloat(); i += stride }
                return BrailleShape(ox.toFloatArray(), oy.toFloatArray(), (rx.max() - l + 1).toFloat(), (ry.max() - t + 1).toFloat())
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
  const maxParticles = getExportMaxParticles(config);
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
      background: config.background,
      dotPrimary: config.dotPrimary,
      dotSecondary: config.dotSecondary,
      dotShape: config.dotShape,
      dotScale: config.dotScale,
      density: config.density,
      contrast: config.contrast,
      invert: config.invert,
      mirrorSide: config.mirrorSide,
      mirrorOpacity: config.mirrorOpacity,
      depth3d: config.depth3d,
      tilt3d: config.tilt3d,
      dispersal: config.dispersal,
      touchRadius: config.touchRadius,
      touchStrength: config.touchStrength,
      touchMode: config.touchMode,
      touchReaction: config.touchReaction,
      springStiffness: config.springStiffness,
      waveSpeed: config.waveSpeed,
      maxParticles,
      seed: config.seed,
      animationAmount: Math.round(config.waveSpeed * 50),
      playing: config.playing,
    }, null, 2)};

    const BRAILLE_X = [0, 0, 0, 1, 1, 1, 0, 1];
    const BRAILLE_Y = [0, 1, 2, 0, 1, 2, 3, 3];
    const bump = (d, w) => Math.abs(d / w) > 3 ? 0 : Math.exp(-(d / w) * (d / w));
    ${jsColorContrastHelpers(false)}
    ${jsDrawShapeFn(false)}

    function fromBraille(art, maxP) {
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
      const stride = Math.max(1, Math.ceil(rx.length / Math.max(100, maxP)));
      const xs = [], ys = [];
      for (let i = 0; i < rx.length; i += stride) { xs.push(rx[i] - minX); ys.push(ry[i] - minY); }
      return { xs, ys, width: Math.max(...rx) - minX + 1, height: Math.max(...ry) - minY + 1, count: xs.length };
    }

    const shape = fromBraille(BRAILLE_TXT, CFG.maxParticles);
    const count = shape.count;
    const cell = Math.min(${spec.cell.toFixed(2)}, 336 / Math.max(1, shape.width), 404 / Math.max(1, shape.height));
    const originLeft = (${BRAILLE_CANVAS_W} - shape.width * cell) * 0.5;
    const originTop = Math.max(8, (${BRAILLE_CANVAS_H} - shape.height * cell) * 0.5);

    const px = new Float32Array(count), py = new Float32Array(count);
    const offX = new Float32Array(count), offY = new Float32Array(count);
    const vx = new Float32Array(count), vy = new Float32Array(count);
    const heat = new Float32Array(count), alpha = new Float32Array(count).fill(1), tone = new Float32Array(count);
    const wait = new Float32Array(count), shown = new Float32Array(count);
    let rngState = (CFG.seed >>> 0) || 7;
    const nextRand = () => { rngState = (rngState * 1664525 + 1013904223) >>> 0; return rngState / 4294967296; };
    const quirk = Float32Array.from({ length: count }, nextRand);
    const scatterX = Float32Array.from({ length: count }, () => (nextRand() * 2 - 1) * 32);
    const scatterY = Float32Array.from({ length: count }, () => (nextRand() * 2 - 1) * 32);

    ${jsPoseFunction(sceneId)}
    poseDots(0);
    for (let i = 0; i < count; i++) {
      const dNorm = Math.hypot(px[i] - 180, py[i] - 215) / 220;
      wait[i] = dNorm * 0.28 + quirk[i] * 0.16;
      shown[i] = 0;
      offY[i] = 16 * (0.4 + quirk[i] * 0.6);
    }

    const canvas = document.getElementById('braille');
    const ctx = canvas.getContext('2d');
    const waves = [];
    let touching = false, tx = 0, ty = 0, tiltX = 0, tiltY = 0, time = 0, last = performance.now(), w = 1, h = 1;

    function getViewport() {
      const isV = CFG.mirrorSide === 'left' || CFG.mirrorSide === 'right';
      const isH = CFG.mirrorSide === 'top' || CFG.mirrorSide === 'bottom';
      const bw = isV ? w * 0.56 : w;
      const bh = isH ? h * 0.62 : h;
      const s = Math.min(bw / 360, bh / 430);
      const ox = CFG.mirrorSide === 'right' ? 0 : CFG.mirrorSide === 'left' ? w - 360 * s : (w - 360 * s) * 0.5;
      const oy = CFG.mirrorSide === 'bottom' ? 0 : CFG.mirrorSide === 'top' ? h - 430 * s : (h - 430 * s) * 0.5;
      return { bw, bh, s, ox, oy };
    }

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    window.addEventListener('resize', resize);
    resize();

    function toLogical(e) {
      const { s, ox, oy } = getViewport();
      return { x: (e.clientX - ox) / Math.max(0.01, s), y: (e.clientY - oy) / Math.max(0.01, s) };
    }
    canvas.addEventListener('pointerdown', e => { const p = toLogical(e); touching = true; tx = p.x; ty = p.y; if (CFG.touchReaction === 'ripple') { while (waves.length > 2) waves.shift(); waves.push({ x: tx, y: ty, radius: 0, power: 0.92 }, { x: tx, y: ty, radius: -110, power: 0.62 }); } else { if (waves.length >= 4) waves.shift(); waves.push({ x: tx, y: ty, radius: 0, power: 0.9 }); } });
    canvas.addEventListener('pointermove', e => { if (!touching) return; const p = toLogical(e); tx = p.x; ty = p.y; });
    canvas.addEventListener('pointerup', () => touching = false);
    canvas.addEventListener('pointerleave', () => touching = false);

    const effColors = resolveEffectiveColors(CFG.background, CFG.dotPrimary, CFG.dotSecondary, CFG.invert, CFG.contrast);
    const [r1, g1, b1] = effColors.p, [r2, g2, b2] = effColors.s;
    document.body.style.background = effColors.bg;

    function step(dt) {
      for (let i = waves.length - 1; i >= 0; i--) { waves[i].radius += 620 * dt; if (waves[i].radius > 540) waves.splice(i, 1); }
      const cool = Math.exp(-2.6 * dt);
      const touchR = Math.min(140, Math.max(32, CFG.touchRadius * 0.58));
      const stiffScale = Math.min(2.2, Math.max(0.45, Math.sqrt(Math.max(0.05, CFG.springStiffness / 0.08))));
      const modeSign = CFG.touchMode === 'attract' ? -0.75 : 1;
      for (let i = 0; i < count; i++) {
        if (wait[i] > 0) wait[i] = Math.max(0, wait[i] - dt);
        else shown[i] = Math.min(1, shown[i] + dt * 3.2);
        heat[i] *= cool;
        const tgtX = scatterX[i] * CFG.dispersal, tgtY = scatterY[i] * CFG.dispersal;
        const pull = (7.5 + 4.2 * quirk[i]) * stiffScale;
        let fx = (tgtX - offX[i]) * pull * pull - vx[i] * 1.4 * pull;
        let fy = (tgtY - offY[i]) * pull * pull - vy[i] * 1.4 * pull;
        if (touching) {
          const dx = px[i] + offX[i] - tx, dy = py[i] + offY[i] - ty, dist = Math.hypot(dx, dy);
          if (dist < touchR && dist > 0.1) {
            const n = 1 - dist / touchR;
            const swirl = CFG.touchMode === 'scatter' ? (quirk[i] - 0.5) * 2.2 : 0;
            const push = n * 6500 * CFG.touchStrength * modeSign;
            fx += (dx / dist - (dy / dist) * swirl * 0.45) * push;
            fy += (dy / dist + (dx / dist) * swirl * 0.45) * push;
            heat[i] = Math.max(heat[i], n * 1.4);
          }
        }
        const wBand = CFG.touchReaction === 'ripple' ? 62 : CFG.touchReaction === 'pulse' ? 76 : 36;
        const wForce = CFG.touchReaction === 'pulse' ? 2100 : CFG.touchReaction === 'ripple' ? 2800 : CFG.touchReaction === 'scatter' ? 3600 : 3200;
        for (const wv of waves) {
          if (wv.radius < 0) continue;
          const dx = px[i] + offX[i] - wv.x, dy = py[i] + offY[i] - wv.y, dist = Math.hypot(dx, dy), delta = dist - wv.radius, off = Math.abs(delta);
          if (off < wBand && dist > 0.1) { const n = (1 - off / wBand) * wv.power; const mod = CFG.touchReaction === 'ripple' ? Math.sin((delta / wBand) * Math.PI * 2.5) : CFG.touchReaction === 'scatter' ? 0.55 + quirk[i] * 0.9 : 1; fx += dx / dist * n * mod * wForce * CFG.touchStrength; fy += dy / dist * n * mod * wForce * CFG.touchStrength; heat[i] = Math.max(heat[i], n * (CFG.touchReaction === 'pulse' ? 1.2 : 0.85)); }
        }
        vx[i] += fx * dt; vy[i] += fy * dt; offX[i] += vx[i] * dt; offY[i] += vy[i] * dt;
      }
    }

    function frame(now) {
      const dt = Math.min(0.04, Math.max(0.001, (now - last) / 1000)); last = now;
      const amp = CFG.playing ? Math.min(1, Math.max(0, (CFG.animationAmount || CFG.waveSpeed * 50) / 100)) : 0;
      const rate = amp > 0 ? 0.35 + amp * 1.15 : 0;
      if (amp > 0) { time += dt * rate; poseDots(time); }
      const ttX = CFG.tilt3d && touching ? ((tx / 360) * 2 - 1) * 0.34 * CFG.depth3d : 0;
      const ttY = CFG.tilt3d && touching ? ((ty / 430) * 2 - 1) * 0.34 * CFG.depth3d : 0;
      tiltX += (ttX - tiltX) * Math.min(1, dt * 6);
      tiltY += (ttY - tiltY) * Math.min(1, dt * 6);
      step(dt * 0.5); step(dt * 0.5);
      ctx.fillStyle = effColors.bg; ctx.fillRect(0, 0, w, h);
      const { bw, bh, s, ox, oy } = getViewport();
      const scaleFactor = Math.min(1.55, Math.max(0.42, CFG.dotScale / 0.78));
      const d = Math.min(cell * 1.22 * s, Math.max(0.45, cell * 0.78 * s * scaleFactor));
      const dFactor = Math.min(2.4, Math.max(0.18, CFG.density));
      const extraFrac = dFactor > 1.02 ? Math.min(1, (dFactor - 1) / 1.4) : 0;
      const yaw = tiltX * 0.34 * CFG.depth3d, pitch = -tiltY * 0.28 * CFG.depth3d;
      const cosY = Math.cos(yaw), sinY = Math.sin(yaw), cosP = Math.cos(pitch), sinP = Math.sin(pitch);
      const zScale = 0.48 * CFG.depth3d;
      for (let i = 0; i < count; i++) {
        const rev = shown[i];
        if (rev <= 0.01) continue;
        if (dFactor < 0.995 && quirk[i] > dFactor) continue;
        const warm = Math.min(1, heat[i]);
        const shade = applyContrastTone(Math.min(1, Math.max(0, tone[i] + (1 - 2 * tone[i]) * warm)), CFG.contrast);
        const col = 'rgb(' + Math.round(r1 + (r2 - r1) * shade) + ',' + Math.round(g1 + (g2 - g1) * shade) + ',' + Math.round(b1 + (b2 - b1) * shade) + ')';
        ctx.fillStyle = col; ctx.strokeStyle = col;
        const a = computeExposureAlpha(alpha[i] * rev, CFG.contrast, CFG.dotScale);
        ctx.globalAlpha = a;
        let lx = px[i] + offX[i], ly = py[i] + offY[i], persp = 1, depthSize = 1;
        if (CFG.depth3d > 0.01) {
          const nx = (lx - 180) / 180, ny = (ly - 215) / 215;
          const pz = ((tone[i] - 0.5) * 0.7 + (quirk[i] - 0.5) * 0.35) * zScale;
          const x1 = nx * cosY + pz * sinY, z1 = -nx * sinY + pz * cosY;
          const y2 = ny * cosP - z1 * sinP, z2 = ny * sinP + z1 * cosP;
          persp = 3.15 / Math.max(1.2, 3.15 - z2);
          const depthNorm = Math.min(1, Math.max(0, (z2 + 0.55) / 1.1));
          depthSize = 0.86 + depthNorm * 0.28;
          lx = 180 + x1 * persp * 180; ly = 215 + y2 * persp * 215;
        }
        const cx = ox + lx * s, cy = oy + ly * s;
        const sz = d * persp * depthSize * (1 + Math.min(0.4, warm * 0.28)) * (0.45 + 0.55 * rev);
        drawBrailleDot(ctx, CFG.dotShape, cx, cy, sz);
        if (extraFrac > 0 && quirk[i] < extraFrac) {
          const sd = i % 2 === 0 ? 1 : -1;
          ctx.globalAlpha = Math.min(1, a * 0.85);
          drawBrailleDot(ctx, CFG.dotShape, cx + sd * cell * s * 0.42, cy - sd * cell * s * 0.42, sz * 0.76);
        }

        if (CFG.mirrorSide !== 'off') {
          let mx = cx, my = cy, fade = 1;
          if (CFG.mirrorSide === 'bottom') { const seam = h * 0.62; const dist = Math.max(0, seam - cy); my = seam + 4 + dist * 0.62; fade = Math.max(0, 1 - dist / Math.max(1, bh)); }
          else if (CFG.mirrorSide === 'top') { const seam = h * 0.38; const dist = Math.max(0, cy - seam); my = seam - 4 - dist * 0.62; fade = Math.max(0, 1 - dist / Math.max(1, bh)); }
          else if (CFG.mirrorSide === 'right') { const seam = w * 0.56; const dist = Math.max(0, seam - cx); mx = seam + 4 + dist * 0.78; fade = Math.max(0, 1 - dist / Math.max(1, bw)); }
          else { const seam = w * 0.44; const dist = Math.max(0, cx - seam); mx = seam - 4 - dist * 0.78; fade = Math.max(0, 1 - dist / Math.max(1, bw)); }
          const ma = Math.min(0.95, computeExposureAlpha(alpha[i] * rev * CFG.mirrorOpacity * fade * 0.86, CFG.contrast, CFG.dotScale));
          if (ma > 0.04) { ctx.globalAlpha = ma; drawBrailleDot(ctx, CFG.dotShape, mx, my, sz * 0.92); }
        }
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
  const maxParticles = getExportMaxParticles(config);
  const code = `import { useEffect, useRef } from 'react';

const BRAILLE_TXT = ${JSON.stringify(braille.text)};

export interface ${name}BrailleProps {
  background?: string;
  dotPrimary?: string;
  dotSecondary?: string;
  dotShape?: 'circle' | 'square' | 'diamond' | 'ring' | 'cross' | 'triangle' | 'line' | 'star';
  dotScale?: number;
  density?: number;
  contrast?: number;
  invert?: boolean;
  mirrorSide?: 'off' | 'bottom' | 'top' | 'left' | 'right';
  mirrorOpacity?: number;
  depth3d?: number;
  tilt3d?: boolean;
  dispersal?: number;
  touchRadius?: number;
  touchStrength?: number;
  touchMode?: 'repel' | 'attract' | 'scatter';
  touchReaction?: 'wave' | 'ripple' | 'pulse' | 'scatter';
  springStiffness?: number;
  waveSpeed?: number;
  maxParticles?: number;
  seed?: number;
  animationAmount?: number; // 0 = still, 1..100 = ambient motion
  playing?: boolean;
  className?: string;
}

${jsColorContrastHelpers(true)}
${jsDrawShapeFn(true)}

/**
 * Interactive ${spec.label} Braille Dot component with full Lattice Studio parity.
 * Replicates Kotlin DotShape.fromBraille() + staggered intro + mirror reflection + Wave rings.
 */
export function ${name}Braille({
  background = '${config.background}',
  dotPrimary = '${config.dotPrimary}',
  dotSecondary = '${config.dotSecondary}',
  dotShape = '${config.dotShape}',
  dotScale = ${config.dotScale.toFixed(2)},
  density = ${config.density.toFixed(2)},
  contrast = ${config.contrast.toFixed(2)},
  invert = ${config.invert ? 'true' : 'false'},
  mirrorSide = '${config.mirrorSide}',
  mirrorOpacity = ${config.mirrorOpacity.toFixed(2)},
  depth3d = ${config.depth3d.toFixed(2)},
  tilt3d = ${config.tilt3d ? 'true' : 'false'},
  dispersal = ${config.dispersal.toFixed(2)},
  touchRadius = ${config.touchRadius.toFixed(1)},
  touchStrength = ${config.touchStrength.toFixed(2)},
  touchMode = '${config.touchMode}',
  touchReaction = '${config.touchReaction}',
  springStiffness = ${config.springStiffness.toFixed(3)},
  waveSpeed = ${config.waveSpeed.toFixed(2)},
  maxParticles = ${maxParticles},
  seed = ${config.seed},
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
    const stride = Math.max(1, Math.ceil(rx.length / Math.max(100, maxParticles)));
    const xs: number[] = [], ys: number[] = [];
    for (let i = 0; i < rx.length; i += stride) { xs.push(rx[i] - minX); ys.push(ry[i] - minY); }
    const shape = {
      xs,
      ys,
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
    const wait = new Float32Array(count), shown = new Float32Array(count);
    let rngState = (seed >>> 0) || 7;
    const nextRand = () => { rngState = (rngState * 1664525 + 1013904223) >>> 0; return rngState / 4294967296; };
    const quirk = Float32Array.from({ length: count }, nextRand);
    const scatterX = Float32Array.from({ length: count }, () => (nextRand() * 2 - 1) * 32);
    const scatterY = Float32Array.from({ length: count }, () => (nextRand() * 2 - 1) * 32);

    ${jsPoseFunction(sceneId)}
    poseDots(0);
    for (let i = 0; i < count; i++) {
      const dNorm = Math.hypot(px[i] - 180, py[i] - 215) / 220;
      wait[i] = dNorm * 0.28 + quirk[i] * 0.16;
      shown[i] = 0;
      offY[i] = 16 * (0.4 + quirk[i] * 0.6);
    }

    let raf = 0, w = 1, h = 1, time = 0, last = performance.now(), touching = false, tx = 0, ty = 0, tiltX = 0, tiltY = 0;
    const waves: Array<{ x: number; y: number; radius: number; power: number }> = [];

    const getViewport = () => {
      const isV = mirrorSide === 'left' || mirrorSide === 'right';
      const isH = mirrorSide === 'top' || mirrorSide === 'bottom';
      const bw = isV ? w * 0.56 : w;
      const bh = isH ? h * 0.62 : h;
      const s = Math.min(bw / 360, bh / 430);
      const ox = mirrorSide === 'right' ? 0 : mirrorSide === 'left' ? w - 360 * s : (w - 360 * s) * 0.5;
      const oy = mirrorSide === 'bottom' ? 0 : mirrorSide === 'top' ? h - 430 * s : (h - 430 * s) * 0.5;
      return { bw, bh, s, ox, oy };
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = Math.max(120, rect.width); h = Math.max(120, rect.height);
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const toLogical = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const { s, ox, oy } = getViewport();
      return { x: (e.clientX - rect.left - ox) / Math.max(0.01, s), y: (e.clientY - rect.top - oy) / Math.max(0.01, s) };
    };
    const onDown = (e: PointerEvent) => { const p = toLogical(e); touching = true; tx = p.x; ty = p.y; if (touchReaction === 'ripple') { while (waves.length > 2) waves.shift(); waves.push({ x: tx, y: ty, radius: 0, power: 0.92 }, { x: tx, y: ty, radius: -110, power: 0.62 }); } else { if (waves.length >= 4) waves.shift(); waves.push({ x: tx, y: ty, radius: 0, power: 0.9 }); } };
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

    const effColors = resolveEffectiveColors(background, dotPrimary, dotSecondary, invert, contrast);
    const [r1, g1, b1] = effColors.p, [r2, g2, b2] = effColors.s;
    const touchR = Math.min(140, Math.max(32, touchRadius * 0.58));
    const stiffScale = Math.min(2.2, Math.max(0.45, Math.sqrt(Math.max(0.05, springStiffness / 0.08))));
    const modeSign = touchMode === 'attract' ? -0.75 : 1;

    const tick = (now: number) => {
      const dt = Math.min(0.04, Math.max(0.001, (now - last) / 1000)); last = now;
      const amp = playing ? Math.min(1, Math.max(0, (animationAmount || waveSpeed * 50) / 100)) : 0;
      const rate = amp > 0 ? 0.35 + amp * 1.15 : 0;
      if (amp > 0) { time += dt * rate; poseDots(time); }
      const ttX = tilt3d && touching ? ((tx / 360) * 2 - 1) * 0.34 * depth3d : 0;
      const ttY = tilt3d && touching ? ((ty / 430) * 2 - 1) * 0.34 * depth3d : 0;
      tiltX += (ttX - tiltX) * Math.min(1, dt * 6);
      tiltY += (ttY - tiltY) * Math.min(1, dt * 6);
      for (let pass = 0; pass < 2; pass++) {
        const sd = dt * 0.5, cool = Math.exp(-2.6 * sd);
        for (let i = waves.length - 1; i >= 0; i--) { waves[i].radius += 620 * sd; if (waves[i].radius > 540) waves.splice(i, 1); }
        for (let i = 0; i < count; i++) {
          if (wait[i] > 0) wait[i] = Math.max(0, wait[i] - sd);
          else shown[i] = Math.min(1, shown[i] + sd * 3.2);
          heat[i] *= cool;
          const tgtX = scatterX[i] * dispersal, tgtY = scatterY[i] * dispersal;
          const pull = (7.5 + 4.2 * quirk[i]) * stiffScale;
          let fx = (tgtX - offX[i]) * pull * pull - vx[i] * 1.4 * pull, fy = (tgtY - offY[i]) * pull * pull - vy[i] * 1.4 * pull;
          if (touching) {
            const dx = px[i] + offX[i] - tx, dy = py[i] + offY[i] - ty, d = Math.hypot(dx, dy);
            if (d < touchR && d > 0.1) {
              const n = 1 - d / touchR;
              const swirl = touchMode === 'scatter' ? (quirk[i] - 0.5) * 2.2 : 0;
              const push = n * 6500 * touchStrength * modeSign;
              fx += (dx / d - (dy / d) * swirl * 0.45) * push;
              fy += (dy / d + (dx / d) * swirl * 0.45) * push;
              heat[i] = Math.max(heat[i], n * 1.4);
            }
          }
          const wBand = touchReaction === 'ripple' ? 62 : touchReaction === 'pulse' ? 76 : 36;
          const wForce = touchReaction === 'pulse' ? 2100 : touchReaction === 'ripple' ? 2800 : touchReaction === 'scatter' ? 3600 : 3200;
          for (const wv of waves) {
            if (wv.radius < 0) continue;
            const dx = px[i] + offX[i] - wv.x, dy = py[i] + offY[i] - wv.y, d = Math.hypot(dx, dy), delta = d - wv.radius, off = Math.abs(delta);
            if (off < wBand && d > 0.1) { const n = (1 - off / wBand) * wv.power; const mod = touchReaction === 'ripple' ? Math.sin((delta / wBand) * Math.PI * 2.5) : touchReaction === 'scatter' ? 0.55 + quirk[i] * 0.9 : 1; fx += dx / d * n * mod * wForce * touchStrength; fy += dy / d * n * mod * wForce * touchStrength; heat[i] = Math.max(heat[i], n * (touchReaction === 'pulse' ? 1.2 : 0.85)); }
          }
          vx[i] += fx * sd; vy[i] += fy * sd; offX[i] += vx[i] * sd; offY[i] += vy[i] * sd;
        }
      }
      ctx.fillStyle = effColors.bg; ctx.fillRect(0, 0, w, h);
      const { bw, bh, s, ox, oy } = getViewport();
      const scaleFactor = Math.min(1.55, Math.max(0.42, dotScale / 0.78));
      const d = Math.min(cell * 1.22 * s, Math.max(0.45, cell * 0.78 * s * scaleFactor));
      const dFactor = Math.min(2.4, Math.max(0.18, density));
      const extraFrac = dFactor > 1.02 ? Math.min(1, (dFactor - 1) / 1.4) : 0;
      for (let i = 0; i < count; i++) {
        const rev = shown[i];
        if (rev <= 0.01) continue;
        if (dFactor < 0.995 && quirk[i] > dFactor) continue;
        const warm = Math.min(1, heat[i]);
        const shade = applyContrastTone(Math.min(1, Math.max(0, tone[i] + (1 - 2 * tone[i]) * warm)), contrast);
        const col = 'rgb(' + Math.round(r1 + (r2 - r1) * shade) + ',' + Math.round(g1 + (g2 - g1) * shade) + ',' + Math.round(b1 + (b2 - b1) * shade) + ')';
        ctx.fillStyle = col; ctx.strokeStyle = col;
        const a = computeExposureAlpha(alpha[i] * rev, contrast, dotScale);
        ctx.globalAlpha = a;
        const zNorm = ((tone[i] - 0.5) * 0.7 + (quirk[i] - 0.5) * 0.35) * depth3d;
        const persp = depth3d > 0.01 ? 3.15 / Math.max(1.2, 3.15 - zNorm * 0.55) : 1;
        const lx = px[i] + offX[i] + (py[i] - 215) * tiltX * 0.08 + tiltX * zNorm * 26;
        const ly = py[i] + offY[i] + (px[i] - 180) * tiltY * 0.08 + tiltY * zNorm * 26;
        const cx = ox + (180 + (lx - 180) * persp) * s, cy = oy + (215 + (ly - 215) * persp) * s;
        const sz = d * persp * (0.86 + zNorm * 0.28) * (1 + Math.min(0.4, warm * 0.28)) * (0.45 + 0.55 * rev);
        drawBrailleDot(ctx, dotShape, cx, cy, sz);
        if (extraFrac > 0 && quirk[i] < extraFrac) {
          const sd = i % 2 === 0 ? 1 : -1;
          ctx.globalAlpha = Math.min(1, a * 0.85);
          drawBrailleDot(ctx, dotShape, cx + sd * cell * s * 0.42, cy - sd * cell * s * 0.42, sz * 0.76);
        }

        if (mirrorSide !== 'off') {
          let mx = cx, my = cy, fade = 1;
          if (mirrorSide === 'bottom') { const seam = h * 0.62; const dist = Math.max(0, seam - cy); my = seam + 4 + dist * 0.62; fade = Math.max(0, 1 - dist / Math.max(1, bh)); }
          else if (mirrorSide === 'top') { const seam = h * 0.38; const dist = Math.max(0, cy - seam); my = seam - 4 - dist * 0.62; fade = Math.max(0, 1 - dist / Math.max(1, bh)); }
          else if (mirrorSide === 'right') { const seam = w * 0.56; const dist = Math.max(0, seam - cx); mx = seam + 4 + dist * 0.78; fade = Math.max(0, 1 - dist / Math.max(1, bw)); }
          else { const seam = w * 0.44; const dist = Math.max(0, cx - seam); mx = seam - 4 - dist * 0.78; fade = Math.max(0, 1 - dist / Math.max(1, bw)); }
          const ma = Math.min(0.95, computeExposureAlpha(alpha[i] * rev * mirrorOpacity * fade * 0.86, contrast, dotScale));
          if (ma > 0.04) { ctx.globalAlpha = ma; drawBrailleDot(ctx, dotShape, mx, my, sz * 0.92); }
        }
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); if (resizeRaf) cancelAnimationFrame(resizeRaf); ro.disconnect(); canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointermove', onMove); canvas.removeEventListener('pointerup', onUp); canvas.removeEventListener('pointerleave', onUp); };
  }, [background, dotPrimary, dotSecondary, dotShape, dotScale, density, contrast, invert, mirrorSide, mirrorOpacity, depth3d, tilt3d, dispersal, touchRadius, touchStrength, touchMode, touchReaction, springStiffness, waveSpeed, maxParticles, seed, animationAmount, playing]);

  return <canvas ref={canvasRef} className={className} style={{ touchAction: 'none', background: resolveEffectiveColors(background, dotPrimary, dotSecondary, invert, contrast).bg }} />;
}
`;

  return [{ filename: `${name}Braille.tsx`, language: 'tsx', label: `${name}Braille.tsx`, code }];
}

export function generateBrailleSvgFiles(
  config: ArtConfig,
  braille: { id: string; text: string }
): ExportFile[] {
  const sceneId = resolveBrailleSceneId(braille.id);
  const state = createBrailleDotState(
    braille.text,
    sceneId,
    getSvgMaxParticles(config.qualityCap),
    config.seed
  );
  poseBrailleDots(state, 0);

  const colors = resolveEffectiveColors(config);
  const mirrorSide = config.mirrorSide ?? 'off';
  const mirrorOpacity = Math.max(0.15, Math.min(1, config.mirrorOpacity ?? 0.55));
  const depth3d = Math.max(0, Math.min(1, config.depth3d ?? 0));
  const dispersal = Math.max(0, Math.min(1, config.dispersal ?? 0));
  const densityFactor = Math.max(0.25, Math.min(2.4, config.density ?? 1.0));
  const thinDensity = densityFactor < 0.995;
  const emitMicro = densityFactor > 1.02;
  const extraFrac = emitMicro ? Math.min(1, (densityFactor - 1.0) / 1.4) : 0;

  const w = BRAILLE_CANVAS_W;
  const h = BRAILLE_CANVAS_H;
  const halfCW = w * 0.5;
  const halfCH = h * 0.5;
  const fov = 3.15;
  const zScale = 0.48 * depth3d;
  const { scale, originX, originY } = getBrailleViewportTransform(w, h, mirrorSide);
  const scaleFactor = Math.min(1.55, Math.max(0.42, config.dotScale / 0.78));
  const cellPx = state.cell * scale;
  const dotSize = Math.max(0.45, Math.min(cellPx * 1.22, cellPx * 0.78 * scaleFactor));
  const microOffset = cellPx * 0.42;

  const projected: Array<{
    cx: number;
    cy: number;
    r: number;
    baseA: number;
    a: number;
    fill: string;
    depthNorm: number;
  }> = [];

  for (let i = 0; i < state.count; i++) {
    if (thinDensity && state.quirk[i] > densityFactor) continue;
    const atX = state.x[i] + state.scatterX[i] * dispersal;
    const atY = state.y[i] + state.scatterY[i] * dispersal;
    const edge = Math.min(1, Math.max(0, Math.min(atY / 10, (h - atY) / 14)));
    const baseA = state.alpha[i] * edge;
    if (baseA <= 0.04) continue;

    let lx = atX;
    let ly = atY;
    let persp = 1;
    let depthNorm = 0.5;
    let depthSize = 1;
    if (depth3d > 0.01) {
      const nx = (atX - halfCW) / halfCW;
      const ny = (atY - halfCH) / halfCH;
      const pz = state.baseZ[i] * zScale;
      const denom = Math.max(1.2, fov - pz);
      persp = fov / denom;
      depthNorm = Math.min(1, Math.max(0, (pz + 0.55) / 1.1));
      depthSize = 0.86 + depthNorm * 0.28;
      lx = halfCW + nx * persp * halfCW;
      ly = halfCH + ny * persp * halfCH;
    }

    const cx = originX + lx * scale;
    const cy = originY + ly * scale;
    const r = Math.max(0.4, dotSize * persp * depthSize * 0.5);
    const toned = applyContrastTone(state.tone[i], config.contrast);
    const [cr, cg, cb] = mixHexRgb(colors.dotPrimary, colors.dotSecondary, toned);
    const fill = `rgb(${cr},${cg},${cb})`;
    const a = computeExposureAlpha(baseA, config.contrast, config.dotScale);
    projected.push({ cx, cy, r, baseA, a, fill, depthNorm });

    if (emitMicro && state.quirk[i] < extraFrac) {
      const ox = (i & 1 ? 1 : -1) * microOffset;
      const oy = (i & 2 ? 1 : -1) * microOffset;
      projected.push({
        cx: cx + ox,
        cy: cy + oy,
        r: Math.max(0.35, r * 0.76),
        baseA: baseA * 0.85,
        a: Math.min(1, a * 0.85),
        fill,
        depthNorm,
      });
    }
  }

  projected.sort((p1, p2) => p1.depthNorm - p2.depthNorm);

  const nodes: string[] = [];
  for (const { cx, cy, r, a, fill } of projected) {
    nodes.push(renderSvgShapeNode(config.dotShape, cx, cy, r, a.toFixed(2), fill));
  }

  let mirrorBlock = '';
  if (mirrorSide !== 'off') {
    const layout = getMirrorLayout(w, h, mirrorSide);
    const seam = layout.seamPos;
    const mScale = layout.mirrorScale;
    const mNodes: string[] = [];
    for (const { cx, cy, r, baseA, fill } of projected) {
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
      const ma = Math.min(0.95, computeExposureAlpha(baseA * mirrorOpacity * fade * 0.86, config.contrast, config.dotScale));
      if (ma <= 0.04) continue;
      mNodes.push('  ' + renderSvgShapeNode(config.dotShape, mx, my, r * 0.92, ma.toFixed(2), fill));
    }
    const seamLine =
      layout.seamAxis === 'horizontal'
        ? `  <line x1="${(w * 0.08).toFixed(1)}" y1="${seam.toFixed(1)}" x2="${(w * 0.92).toFixed(1)}" y2="${seam.toFixed(1)}" stroke="${colors.dotSecondary}" stroke-opacity="0.18" stroke-width="1" />`
        : `  <line x1="${seam.toFixed(1)}" y1="${(h * 0.08).toFixed(1)}" x2="${seam.toFixed(1)}" y2="${(h * 0.92).toFixed(1)}" stroke="${colors.dotSecondary}" stroke-opacity="0.18" stroke-width="1" />`;
    mirrorBlock = `\n  <g id="reflection" data-mirror-side="${mirrorSide}">\n${mNodes.join('\n')}\n  </g>\n${seamLine}`;
  }

  const code = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
  <rect width="${w}" height="${h}" fill="${colors.background}" />
${nodes.join('\n')}${mirrorBlock}
</svg>`;

  return [{ filename: `${braille.id}.svg`, language: 'svg', label: `${braille.id}.svg`, code }];
}
