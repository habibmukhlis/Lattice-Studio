import {
  applyContrastTone,
  computeExposureAlpha,
  getMirrorLayout,
  mixHexRgb,
  parseHexRgb,
  resolveEffectiveColors,
} from './particles';
import { ArtConfig, DotShape, MirrorSide, TouchMode, TouchReaction } from './types';

export type BrailleSceneId =
  | 'god'
  | 'galaxy'
  | 'flower'
  | 'lilies'
  | 'lotus'
  | 'bouquet'
  | 'jellyfish'
  | 'brain'
  | 'calm'
  | 'generic';

export interface BrailleWave {
  x: number;
  y: number;
  power: number;
  radius: number;
}

export interface BraillePointer {
  touching: boolean;
  x: number;
  y: number;
  waves: BrailleWave[];
  tiltX?: number;
  tiltY?: number;
}

export interface BrailleStepOptions {
  dispersal?: number;
  springStiffness?: number;
  tilt3d?: boolean;
  depth3d?: number;
}

export interface BrailleSceneSpec {
  id: BrailleSceneId;
  label: string;
  cell: number;
  topOffset: number;
  maxDots: number;
  animationName: string;
  introName: string;
}

/** Logical picture space matching Kotlin DotPicture (360 x 430 dp) */
export const BRAILLE_CANVAS_W = 360;
export const BRAILLE_CANVAS_H = 430;
export const BRAILLE_CENTER_X = 188;
export const BRAILLE_CENTER_Y = 205;
export const BRAILLE_DOT_FILL = 0.78;
export const BRAILLE_MAX_WAVES = 4;

const CURVE_SIZE = 256;
const TWO_PI = Math.PI * 2;
const BRAILLE_X = [0, 0, 0, 1, 1, 1, 0, 1];
const BRAILLE_Y = [0, 1, 2, 0, 1, 2, 3, 3];

/** Tulip bounding boxes matching Kotlin DotShape.TULIPS */
const TULIPS: Array<[number, number, number, number]> = [
  [30.5, 13.5, 15, 15],
  [61.5, 15, 15, 14],
  [11, 34.5, 13, 13],
  [87, 29, 12, 13.5],
];

const FLOWER_BLOSSOMS: Array<[number, number, number]> = [[0.53, 0.56, 34]];
const LILY_BLOSSOMS: Array<[number, number, number]> = [
  [0.67, 0.31, 25],
  [0.23, 0.46, 24],
  [0.54, 0.68, 27],
];

const POLLEN_COUNT = 36;
const PLANKTON_COUNT = 45;
const LOTUS_WATER_Y = 272;

export function resolveBrailleSceneId(designId?: string | null): BrailleSceneId {
  switch (designId) {
    case 'winged-angel':
      return 'god';
    case 'spiral-galaxy':
      return 'galaxy';
    case 'floral-swirl':
      return 'flower';
    case 'lily-stem':
      return 'lilies';
    case 'lotus-flower':
      return 'lotus';
    case 'tulip-bouquet':
      return 'bouquet';
    case 'jellyfish':
      return 'jellyfish';
    case 'human-brain':
      return 'brain';
    case 'meditating-figure':
      return 'calm';
    default:
      return 'generic';
  }
}

export function getBrailleSceneSpec(sceneId: BrailleSceneId): BrailleSceneSpec {
  switch (sceneId) {
    case 'god':
      return {
        id: 'god',
        label: 'Winged Angel',
        cell: 1.56,
        topOffset: 8,
        maxDots: 16384,
        animationName: 'Wing beat · Halo light sweep',
        introName: 'Wings unfold from spine',
      };
    case 'galaxy':
      return {
        id: 'galaxy',
        label: 'Spiral Galaxy',
        cell: 1.65,
        topOffset: 0,
        maxDots: 16384,
        animationName: 'Tilted disk orbit · Core pulse',
        introName: 'Orbital swirl gather',
      };
    case 'flower':
      return {
        id: 'flower',
        label: 'Floral Swirl',
        cell: 2.05,
        topOffset: 0,
        maxDots: 16384,
        animationName: 'Petal breath · Breeze · Pollen',
        introName: 'Grow from stem base',
      };
    case 'lilies':
      return {
        id: 'lilies',
        label: 'Lily Stem',
        cell: 2.05,
        topOffset: 0,
        maxDots: 16384,
        animationName: 'Three-bloom breeze · Pollen',
        introName: 'Grow from stem base',
      };
    case 'bouquet':
      return {
        id: 'bouquet',
        label: 'Tulip Bouquet',
        cell: 2.95,
        topOffset: 0,
        maxDots: 16384,
        animationName: 'Tulip sway · Bud spring open',
        introName: 'Stems rise, tulips bloom',
      };
    case 'lotus':
      return {
        id: 'lotus',
        label: 'Lotus Flower',
        cell: 3.3,
        topOffset: 0,
        maxDots: 16384,
        animationName: 'Blooming petals · Water reflection',
        introName: 'Unfold from waterline',
      };
    case 'jellyfish':
      return {
        id: 'jellyfish',
        label: 'Jellyfish',
        cell: 2.9,
        topOffset: 0,
        maxDots: 16384,
        animationName: 'Bell squeeze · Glow · Plankton',
        introName: 'Rise from the deep',
      };
    case 'brain':
      return {
        id: 'brain',
        label: 'Human Brain',
        cell: 3.9,
        topOffset: 0,
        maxDots: 16384,
        animationName: 'Cortex breath · Impulse waves',
        introName: 'Burst & assemble',
      };
    case 'calm':
      return {
        id: 'calm',
        label: 'Meditating Figure',
        cell: 4.5,
        topOffset: 0,
        maxDots: 16384,
        animationName: 'Levitation bob · Aura rings',
        introName: 'Gather from ground',
      };
    default:
      return {
        id: 'generic',
        label: 'Braille Matrix',
        cell: 2.8,
        topOffset: 0,
        maxDots: 16384,
        animationName: 'Ambient float · Ring pulse',
        introName: 'Spiral swirl assemble',
      };
  }
}

function hilbertIndex(startX: number, startY: number): number {
  let x = startX | 0;
  let y = startY | 0;
  let index = 0;
  let step = CURVE_SIZE >> 1;
  while (step > 0) {
    const right = (x & step) > 0 ? 1 : 0;
    const down = (y & step) > 0 ? 1 : 0;
    index += step * step * ((3 * right) ^ down);
    if (down === 0) {
      if (right === 1) {
        x = CURVE_SIZE - 1 - x;
        y = CURVE_SIZE - 1 - y;
      }
      const swap = x;
      x = y;
      y = swap;
    }
    step >>= 1;
  }
  return index;
}

function bump(distance: number, width: number): number {
  const d = distance / width;
  return Math.abs(d) > 3 ? 0 : Math.exp(-d * d);
}

function radians(deg: number): number {
  return (deg / 360) * TWO_PI;
}

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface DecodedBrailleShape {
  xs: Float32Array;
  ys: Float32Array;
  groups: Int32Array;
  width: number;
  height: number;
  count: number;
}

/**
 * Exact TypeScript port of Kotlin DotShape.fromBraille() with Hilbert curve sorting.
 */
export function decodeBrailleShape(
  art: string,
  options: { stripSpaces?: boolean; bouquetGroups?: boolean; maxDots?: number } = {}
): DecodedBrailleShape {
  const source = options.stripSpaces ? art.replace(/ /g, '') : art;
  const lines = source.replace(/\r/g, '').split('\n');
  const rawX: number[] = [];
  const rawY: number[] = [];

  for (let row = 0; row < lines.length; row++) {
    const line = lines[row];
    for (let col = 0; col < line.length; col++) {
      const bits = line.charCodeAt(col) - 0x2800;
      if (bits >= 1 && bits <= 255) {
        for (let bit = 0; bit < 8; bit++) {
          if ((bits >> bit) & 1) {
            rawX.push(col * 2 + BRAILLE_X[bit]);
            rawY.push(row * 4 + BRAILLE_Y[bit]);
          }
        }
      }
    }
  }

  if (rawX.length === 0) {
    return {
      xs: new Float32Array([0]),
      ys: new Float32Array([0]),
      groups: new Int32Array([0]),
      width: 1,
      height: 1,
      count: 1,
    };
  }

  let minX = rawX[0];
  let maxX = rawX[0];
  let minY = rawY[0];
  let maxY = rawY[0];
  for (let i = 1; i < rawX.length; i++) {
    if (rawX[i] < minX) minX = rawX[i];
    if (rawX[i] > maxX) maxX = rawX[i];
    if (rawY[i] < minY) minY = rawY[i];
    if (rawY[i] > maxY) maxY = rawY[i];
  }

  const width = maxX - minX + 1;
  const height = maxY - minY + 1;
  const span = Math.max(1, maxX - minX, maxY - minY);

  const items: Array<{ x: number; y: number; group: number; h: number }> = [];
  for (let i = 0; i < rawX.length; i++) {
    const x = rawX[i] - minX;
    const y = rawY[i] - minY;
    let group = 0;
    if (options.bouquetGroups) {
      const found = TULIPS.findIndex(
        ([cx, cy, hw, hh]) => Math.abs(x - cx) < hw && Math.abs(y - cy) < hh
      );
      group = found + 1;
    }
    const hx = Math.min(CURVE_SIZE - 1, Math.max(0, Math.floor((x / span) * (CURVE_SIZE - 1))));
    const hy = Math.min(CURVE_SIZE - 1, Math.max(0, Math.floor((y / span) * (CURVE_SIZE - 1))));
    items.push({ x, y, group, h: hilbertIndex(hx, hy) });
  }

  items.sort((a, b) => a.h - b.h);

  const maxDots = options.maxDots ?? 16384;
  let finalItems = items;
  if (items.length > maxDots) {
    finalItems = new Array(maxDots);
    for (let i = 0; i < maxDots; i++) {
      finalItems[i] = items[Math.floor((i * items.length) / maxDots)];
    }
  }

  const count = finalItems.length;
  const xs = new Float32Array(count);
  const ys = new Float32Array(count);
  const groups = new Int32Array(count);
  for (let i = 0; i < count; i++) {
    xs[i] = finalItems[i].x;
    ys[i] = finalItems[i].y;
    groups[i] = finalItems[i].group;
  }

  return { xs, ys, groups, width, height, count };
}

export interface BrailleDotState {
  sceneId: BrailleSceneId;
  spec: BrailleSceneSpec;
  shape: DecodedBrailleShape;
  shapeCount: number;
  count: number;
  dotSize: number;
  cell: number;
  left: number;
  top: number;
  rootX: number;
  rootY: number;

  // Posed target coordinates in logical 360x430 space
  x: Float32Array;
  y: Float32Array;
  alpha: Float32Array;
  tone: Float32Array;

  // Spring physics offsets & heat color shift
  scatterX: Float32Array;
  scatterY: Float32Array;
  baseZ: Float32Array;
  offX: Float32Array;
  offY: Float32Array;
  speedX: Float32Array;
  speedY: Float32Array;
  heat: Float32Array;
  wait: Float32Array;
  shown: Float32Array;
  quirk: Float32Array;

  // Precomputed scene-specific buffers
  auxA: Float32Array; // wing factor / flatX / petal weight
  auxB: Float32Array; // fromHalo / flatY
  auxI: Int32Array; // ray flag / blossom index

  nextIdleWave: number;
  disturbed: boolean;
  lastDispersal: number;
  time: number;
}

/**
 * Returns the effective rendered dot count for a Braille design given the density multiplier.
 */
export function getBrailleEffectiveDotCount(baseCount: number, density = 1.0): number {
  const d = Math.max(0.25, Math.min(2.4, Number.isFinite(density) ? density : 1.0));
  if (d <= 1.0) {
    return Math.max(1, Math.round(baseCount * d));
  }
  return Math.round(baseCount * (1 + (d - 1.0) / 1.4));
}

export function createBrailleDotState(
  art: string,
  sceneId: BrailleSceneId,
  maxDots = 16384,
  seed = 7
): BrailleDotState {
  const spec = getBrailleSceneSpec(sceneId);
  const shape = decodeBrailleShape(art, {
    stripSpaces: sceneId === 'bouquet',
    bouquetGroups: sceneId === 'bouquet',
    maxDots: Math.min(maxDots, sceneId === 'lotus' ? Math.floor(maxDots * 0.5) : maxDots),
  });

  const shapeCount = shape.count;
  const extraCount =
    sceneId === 'lotus'
      ? shapeCount
      : sceneId === 'flower' || sceneId === 'lilies'
      ? POLLEN_COUNT
      : sceneId === 'jellyfish'
      ? PLANKTON_COUNT
      : 0;
  const count = shapeCount + extraCount;

  // Compute responsive cell size fitting cleanly inside 360 x 430 logical viewport
  const padX = sceneId === 'god' ? 12 : 24;
  const padY = sceneId === 'god' ? 8 : 26;
  let cell = spec.cell;
  if (sceneId === 'brain' || sceneId === 'calm' || sceneId === 'bouquet' || sceneId === 'generic') {
    cell = Math.min((BRAILLE_CANVAS_W - padX * 2) / Math.max(1, shape.width), (BRAILLE_CANVAS_H - padY * 2) / Math.max(1, shape.height));
  } else {
    const fitCell = Math.min((BRAILLE_CANVAS_W - padX) / Math.max(1, shape.width), (BRAILLE_CANVAS_H - padY) / Math.max(1, shape.height));
    cell = Math.min(spec.cell, fitCell * (sceneId === 'lotus' ? 0.92 : 1.0));
  }

  const left =
    sceneId === 'flower' || sceneId === 'lilies'
      ? BRAILLE_CENTER_X + 6 - (shape.width * cell) * 0.5
      : (BRAILLE_CANVAS_W - shape.width * cell) * 0.5;
  const top =
    sceneId === 'god'
      ? Math.max(6, (BRAILLE_CANVAS_H - shape.height * cell) * 0.35)
      : Math.max(10, (BRAILLE_CANVAS_H - shape.height * cell) * 0.5);

  const rootX = left + (sceneId === 'flower' ? 0.6 : 0.5) * shape.width * cell;
  const rootY = top + shape.height * cell;

  const rng = createMulberry32(seed || 7);
  const quirk = new Float32Array(count);
  const scatterX = new Float32Array(count);
  const scatterY = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    quirk[i] = rng();
    const ang = rng() * TWO_PI;
    const spread = 14 + Math.pow(rng(), 0.72) * 58;
    scatterX[i] = Math.cos(ang) * spread;
    scatterY[i] = Math.sin(ang) * spread;
  }

  const auxA = new Float32Array(shapeCount);
  const auxB = new Float32Array(shapeCount);
  const auxI = new Int32Array(shapeCount);

  if (sceneId === 'god') {
    const haloX = 135;
    const haloY = 58;
    for (let i = 0; i < shapeCount; i++) {
      const dx = shape.xs[i] - haloX;
      const dy = shape.ys[i] - haloY;
      auxA[i] = Math.pow(Math.min(1, Math.max(0, (Math.abs(dx) - 34) / 80)), 1.4);
      const fromHalo = Math.hypot(dx, dy);
      auxB[i] = fromHalo;
      auxI[i] = dy < 0 && dx > -30 && dx < 38 && fromHalo > 22 ? 1 : 0;
    }
  } else if (sceneId === 'galaxy') {
    const tilt = radians(30);
    const tc = Math.cos(tilt);
    const ts = Math.sin(tilt);
    const squash = 0.5;
    for (let i = 0; i < shapeCount; i++) {
      const dx = shape.xs[i] - shape.width * 0.505;
      const dy = shape.ys[i] - shape.height * 0.5;
      const fx = dx * tc + dy * ts;
      const fy = (dy * tc - dx * ts) / squash;
      auxA[i] = fx;
      auxB[i] = fy;
    }
  } else if (sceneId === 'flower' || sceneId === 'lilies') {
    const blossoms = sceneId === 'flower' ? FLOWER_BLOSSOMS : LILY_BLOSSOMS;
    for (let i = 0; i < shapeCount; i++) {
      let bestW = 0;
      let bestB = 0;
      for (let b = 0; b < blossoms.length; b++) {
        const bx = blossoms[b][0] * shape.width;
        const by = blossoms[b][1] * shape.height;
        const br = blossoms[b][2];
        const dist = Math.hypot(shape.xs[i] - bx, shape.ys[i] - by);
        const w = 1 - Math.min(1, Math.max(0, (dist / br - 0.75) / 0.6));
        if (w > bestW) {
          bestW = w;
          bestB = b;
        }
      }
      auxA[i] = bestW;
      auxI[i] = bestB;
    }
  }

  const baseZ = new Float32Array(count);
  const state: BrailleDotState = {
    sceneId,
    spec,
    shape,
    shapeCount,
    count,
    dotSize: Math.max(1.15, cell * BRAILLE_DOT_FILL),
    cell,
    left,
    top,
    rootX,
    rootY,
    x: new Float32Array(count),
    y: new Float32Array(count),
    alpha: new Float32Array(count).fill(1),
    tone: new Float32Array(count),
    scatterX,
    scatterY,
    baseZ,
    offX: new Float32Array(count),
    offY: new Float32Array(count),
    speedX: new Float32Array(count),
    speedY: new Float32Array(count),
    heat: new Float32Array(count),
    wait: new Float32Array(count),
    shown: new Float32Array(count).fill(1),
    quirk,
    auxA,
    auxB,
    auxI,
    nextIdleWave: 3.2,
    disturbed: false,
    lastDispersal: 0,
    time: 0,
  };

  poseBrailleDots(state, 0);
  const halfW = BRAILLE_CANVAS_W * 0.5;
  const halfH = BRAILLE_CANVAS_H * 0.5;
  for (let i = 0; i < count; i++) {
    const nx = (state.x[i] - halfW) / halfW;
    const ny = (state.y[i] - halfH) / halfH;
    const radial = Math.max(0, 1 - Math.hypot(nx, ny) * 0.78);
    const organic = (quirk[i] - 0.5) * 0.24;
    baseZ[i] = Math.min(1, Math.max(-0.2, radial * 0.76 + state.tone[i] * 0.22 + organic - 0.08));
  }
  return state;
}

/**
 * Exact scene-specific Kotlin DotPicture.pose(time) animations for all 9 Braille designs.
 */
export function poseBrailleDots(state: BrailleDotState, time: number): void {
  const { sceneId, shape, shapeCount, cell, left, top, x, y, alpha, tone, auxA, auxB, auxI } = state;

  switch (sceneId) {
    case 'god': {
      const haloX = 135;
      const haloY = 58;
      const bob = Math.sin(time * 0.9) * 2.2;
      const light = (time * 46) % 330;
      for (let i = 0; i < shapeCount; i++) {
        const dx = shape.xs[i] - haloX;
        let cx = shape.xs[i];
        let cy = shape.ys[i];
        const fromHalo = auxB[i];
        const wing = auxA[i];
        const lit = time === 0 ? 0 : bump(fromHalo - light, 15);
        if (auxI[i] === 1) {
          const stretch = time === 0 ? 1 : 1 + 0.1 * Math.sin(time * 1.7 + dx * 0.35);
          cx = haloX + dx * stretch;
          cy = haloY + (cy - haloY) * stretch;
          alpha[i] = time === 0 ? 0.92 : 0.8 + 0.2 * Math.sin(time * 2.6 - fromHalo * 0.3);
          tone[i] = 1;
        } else {
          if (wing > 0 && time !== 0) {
            const beat = Math.sin(time * 0.9 - wing * 1.3);
            cy -= beat * wing * 8;
            cx += (dx < 0 ? -1 : 1) * beat * wing * 3;
          }
          const fade = Math.min(1, (shape.height - shape.ys[i]) / 55);
          alpha[i] = (0.72 + 0.28 * lit) * Math.max(0.18, fade);
          tone[i] = lit;
        }
        x[i] = left + cx * cell;
        y[i] = top + cy * cell + bob;
      }
      break;
    }

    case 'galaxy': {
      const tilt = radians(30);
      const tc = Math.cos(tilt);
      const ts = Math.sin(tilt);
      const turn = time * 0.14;
      const turnCos = Math.cos(turn);
      const turnSin = Math.sin(turn);
      const squash = 0.5 + (time === 0 ? 0 : 0.05 * Math.sin(time * 0.28));
      const light = (time * 32) % 190;
      for (let i = 0; i < shapeCount; i++) {
        const fx = auxA[i];
        const fy = auxB[i];
        const fromCore = Math.hypot(fx, fy);
        const along = fx * turnCos - fy * turnSin;
        const across = (fx * turnSin + fy * turnCos) * squash;
        x[i] = BRAILLE_CANVAS_W * 0.5 + (along * tc - across * ts) * cell;
        y[i] = BRAILLE_CANVAS_H * 0.5 + (along * ts + across * tc) * cell;
        const lit = time === 0 ? 0 : bump(fromCore - light, 14) * 0.65;
        const core = Math.min(1, Math.max(0, 1.25 - fromCore / 42));
        const twinkle = time !== 0 && i % 7 === 0 ? 0.24 * Math.sin(time * 2.2 + i) : 0;
        alpha[i] = Math.min(1, Math.max(0.18, 0.68 + 0.22 * core + lit * 0.3 + twinkle));
        tone[i] = Math.max(core * 0.85, lit);
      }
      break;
    }

    case 'flower':
    case 'lilies': {
      const blossoms = sceneId === 'flower' ? FLOWER_BLOSSOMS : LILY_BLOSSOMS;
      for (let i = 0; i < shapeCount; i++) {
        let cx = shape.xs[i];
        let cy = shape.ys[i];
        const reach = 1 - cy / Math.max(1, shape.height);
        const petal = auxA[i];
        if (petal > 0 && time !== 0) {
          const b = auxI[i];
          const bx = blossoms[b][0] * shape.width;
          const by = blossoms[b][1] * shape.height;
          const dx = cx - bx;
          const dy = cy - by;
          const dist = Math.hypot(dx, dy);
          const open = 0.08 * petal * Math.sin(time * 1.15 + b * 1.9 - dist * 0.05);
          cx += dx * open;
          cy += dy * open;
        }
        const breeze =
          time === 0
            ? 0
            : (Math.sin(time * 0.95 - reach * 1.6) + 0.35 * Math.sin(time * 2.1 - reach * 3)) *
              reach *
              Math.sqrt(Math.max(0, reach)) *
              9;
        x[i] = left + cx * cell + breeze;
        y[i] = top + cy * cell;
        alpha[i] = (0.76 + 0.2 * petal) * Math.min(1, 0.22 + reach * 6);
        tone[i] = petal;
      }
      for (let grain = 0; grain < POLLEN_COUNT; grain++) {
        const i = shapeCount + grain;
        if (time === 0) {
          alpha[i] = 0;
          x[i] = left;
          y[i] = top;
          continue;
        }
        const life = (time * 0.1 + grain * 0.618) % 1;
        const b = grain % blossoms.length;
        x[i] =
          left +
          blossoms[b][0] * shape.width * cell +
          Math.sin(grain * 2.4) * (12 + 85 * life) +
          Math.sin(time * 0.8 + grain) * 7;
        y[i] =
          top +
          blossoms[b][1] * shape.height * cell +
          Math.cos(grain * 1.7) * 18 -
          life * 105;
        alpha[i] = Math.sin(life * Math.PI) * 0.9;
        tone[i] = 1;
      }
      break;
    }

    case 'bouquet': {
      for (let i = 0; i < shapeCount; i++) {
        let px = left + shape.xs[i] * cell;
        let py = top + shape.ys[i] * cell;
        const g = shape.groups[i];
        if (g > 0) {
          const [tx, ty, , hh] = TULIPS[g - 1];
          const baseX = left + tx * cell;
          const baseY = top + (ty + hh) * cell;
          const open = time === 0 ? 1 : 0.92 + 0.08 * Math.sin(time * 1.25 + g * 1.2);
          px = baseX + (px - baseX) * open;
          py = baseY + (py - baseY) * (0.94 + 0.06 * open);
          tone[i] = 1;
        } else {
          tone[i] = 0;
        }
        const reach = 1 - shape.ys[i] / Math.max(1, shape.height);
        const breeze = time === 0 ? 0 : Math.sin(time * 1.3 - reach * 1.2) * reach * reach * 4 * cell;
        x[i] = px + breeze;
        y[i] = py;
        alpha[i] = 0.92;
      }
      break;
    }

    case 'lotus': {
      const heartX = shape.width * 0.5;
      const heartY = shape.height * 0.75;
      const bob = time === 0 ? 0 : Math.sin(time * 0.9) * 2.8;
      for (let i = 0; i < shapeCount; i++) {
        const dx = shape.xs[i] - heartX;
        const dy = shape.ys[i] - heartY;
        const dist = Math.hypot(dx, dy);
        const open = time === 0 ? 1 : 1 + 0.07 * Math.sin(time * 0.95 - dist * 0.07);
        const petalX = left + (heartX + dx * open) * cell;
        const petalY = LOTUS_WATER_Y - (shape.height - heartY - dy * open) * cell;
        x[i] = petalX;
        y[i] = petalY + bob;
        tone[i] = Math.min(1, Math.max(0, 1.2 - dist / 34));
        alpha[i] = 0.9;

        const mirrored = i + shapeCount;
        const depth = Math.max(0, LOTUS_WATER_Y - petalY) * 0.58;
        const ripple =
          time === 0 ? 0 : Math.sin(depth * 0.16 - time * 1.85) * (1.4 + depth * 0.055);
        x[mirrored] = petalX + ripple;
        y[mirrored] = LOTUS_WATER_Y + 8 + depth - bob;
        tone[mirrored] = tone[i];
        alpha[mirrored] = Math.max(0, 0.42 - depth * 0.0028);
      }
      break;
    }

    case 'jellyfish': {
      const midX = shape.width * 0.5;
      const beat = time * 1.75;
      const lift = time === 0 ? 0 : Math.sin(beat - 1.1) * 11;
      const driftX = BRAILLE_CANVAS_W * 0.5 + (time === 0 ? 0 : Math.sin(time * 0.35) * 15);
      const lean = time === 0 ? 0 : Math.sin(time * 0.35 + 1.2) * 0.12;
      const glowPos = (time * 34) % 150;
      for (let i = 0; i < shapeCount; i++) {
        const cx = shape.xs[i] - midX;
        const cy = shape.ys[i];
        const tail = Math.max(0, cy / Math.max(1, shape.height) - 0.3) / 0.7;
        const squeeze =
          time === 0 ? 1 : 1 - (0.11 + 0.06 * tail) * Math.sin(beat - cy * 0.045);
        const sway =
          time === 0 ? 0 : Math.sin(time * 1.9 - cy * 0.09 + cx * 0.04) * tail * 5;
        const bodyX = cx * squeeze + sway;
        const bodyY = cy * (time === 0 ? 1 : 1 + 0.04 * Math.sin(beat)) - shape.height * 0.5;
        x[i] = driftX + (bodyX - bodyY * lean) * cell;
        y[i] = BRAILLE_CANVAS_H * 0.48 + (bodyY + bodyX * lean) * cell - lift;
        const glow = time === 0 ? 0 : bump(cy - glowPos, 11);
        tone[i] = Math.min(1, Math.max(0, Math.max(1 - tail * 2.5, glow)));
        alpha[i] = Math.max(0.24, 0.9 - 0.34 * tail * (1 - glow));
      }
      for (let speck = 0; speck < PLANKTON_COUNT; speck++) {
        const i = shapeCount + speck;
        if (time === 0) {
          alpha[i] = 0;
          x[i] = driftX;
          y[i] = BRAILLE_CANVAS_H;
          continue;
        }
        const rise = (time * (5 + (speck % 4) * 2) + speck * 61) % BRAILLE_CANVAS_H;
        x[i] = ((speck * 83) % BRAILLE_CANVAS_W) + Math.sin(time * 0.6 + speck) * 8;
        y[i] = BRAILLE_CANVAS_H - rise;
        alpha[i] = 0.45;
        tone[i] = 0.4;
      }
      break;
    }

    case 'brain': {
      const breath = time === 0 ? 1 : 1 + 0.016 * Math.sin(time * 1.95);
      const cx0 = BRAILLE_CANVAS_W * 0.5;
      const cy0 = BRAILLE_CANVAS_H * 0.5;
      const waveFront = (time * 42) % 160;
      for (let i = 0; i < shapeCount; i++) {
        const bx = left + shape.xs[i] * cell;
        const by = top + shape.ys[i] * cell;
        x[i] = cx0 + (bx - cx0) * breath;
        y[i] = cy0 + (by - cy0) * breath;
        const d = Math.hypot(bx - cx0, by - cy0);
        const pulse = time === 0 ? 0 : bump(d - waveFront, 14);
        tone[i] = pulse;
        alpha[i] = 0.85 + 0.15 * pulse;
      }
      break;
    }

    case 'calm': {
      const bob = time === 0 ? 0 : Math.sin(time * 1.5) * 5.2;
      for (let i = 0; i < shapeCount; i++) {
        x[i] = left + shape.xs[i] * cell;
        y[i] = top + shape.ys[i] * cell + bob;
        tone[i] = 0.85;
        alpha[i] = 0.94;
      }
      break;
    }

    case 'generic':
    default: {
      const bob = time === 0 ? 0 : Math.sin(time * 1.2) * 3.0;
      for (let i = 0; i < shapeCount; i++) {
        x[i] = left + shape.xs[i] * cell;
        y[i] = top + shape.ys[i] * cell + bob;
        tone[i] = 0;
        alpha[i] = 0.92;
      }
      break;
    }
  }
}

/**
 * Triggers the authentic Kotlin DotArtView / DotStageView entrance transition.
 */
export function triggerBrailleIntro(state: BrailleDotState): void {
  poseBrailleDots(state, state.time);
  const { sceneId, count, shape, shapeCount, x, y, offX, offY, speedX, speedY, heat, wait, shown, quirk, left, top, cell, rootX, rootY } = state;

  for (let i = 0; i < count; i++) {
    let sx = BRAILLE_CENTER_X + (x[i] - BRAILLE_CENTER_X) * 1.3 - (y[i] - BRAILLE_CENTER_Y) * 0.8;
    let sy = BRAILLE_CENTER_Y + (y[i] - BRAILLE_CENTER_Y) * 1.3 + (x[i] - BRAILLE_CENTER_X) * 0.8;
    let delay = (Math.hypot(x[i] - BRAILLE_CENTER_X, y[i] - BRAILLE_CENTER_Y) / BRAILLE_CANVAS_W) * 0.7;

    if (sceneId === 'god' && i < shapeCount) {
      sx = left + (135 + (shape.xs[i] - 135) * 0.15) * cell;
      sy = y[i] + state.auxA[i] * 70;
      delay = state.auxB[i] * 0.003;
    } else if (sceneId === 'flower' || sceneId === 'lilies') {
      sx = rootX + (x[i] - rootX) * 0.1;
      sy = rootY + (y[i] - rootY) * 0.15;
      delay = (Math.max(0, rootY - y[i]) / BRAILLE_CANVAS_H) * 0.65;
    } else if (sceneId === 'bouquet' && i < shapeCount) {
      sx = x[i];
      sy = BRAILLE_CANVAS_H + 24;
      delay =
        shape.groups[i] === 0
          ? (1 - shape.ys[i] / Math.max(1, shape.height)) * 0.45 + quirk[i] * 0.08
          : 0.35 + shape.groups[i] * 0.11 + quirk[i] * 0.06;
    } else if (sceneId === 'lotus') {
      sx = BRAILLE_CENTER_X + (x[i] - BRAILLE_CENTER_X) * 0.12;
      sy = LOTUS_WATER_Y + (y[i] - LOTUS_WATER_Y) * 0.12;
      delay = (Math.abs(y[i] - LOTUS_WATER_Y) / BRAILLE_CANVAS_H) * 0.5;
    } else if (sceneId === 'jellyfish') {
      sx = BRAILLE_CENTER_X + (x[i] - BRAILLE_CENTER_X) * 0.5;
      sy = y[i] + 150;
      delay = Math.max(0, (y[i] / BRAILLE_CANVAS_H) * 0.55);
    } else if (sceneId === 'brain') {
      const dx = x[i] - BRAILLE_CANVAS_W * 0.5;
      const dy = y[i] - BRAILLE_CANVAS_H * 0.5;
      const dist = Math.max(1, Math.hypot(dx, dy));
      sx = x[i] + (dx / dist) * (35 + 70 * quirk[i]);
      sy = y[i] + (dy / dist) * (35 + 70 * quirk[i]);
      delay = quirk[i] * 0.08;
    } else if (sceneId === 'calm') {
      sx = x[i];
      sy = BRAILLE_CANVAS_H + 20;
      delay = (i < shapeCount ? (1 - shape.ys[i] / Math.max(1, shape.height)) * 0.45 : 0) + quirk[i] * 0.14;
    }

    offX[i] = sx - x[i];
    offY[i] = sy - y[i];
    speedX[i] = offY[i] * 1.8;
    speedY[i] = -offX[i] * 1.8;
    heat[i] = quirk[i];
    wait[i] = delay + quirk[i] * 0.12;
    shown[i] = 0;
  }
  state.disturbed = true;
}

/**
 * Exact 2-substep DotArtView spring physics, touch repulsion, heat color shift,
 * and expanding Wave rings. Zero-GC in-place mutation.
 */
export function stepBrailleDots(
  state: BrailleDotState,
  pointer: BraillePointer,
  dt: number,
  animAmp: number,
  touchRadius = 64,
  touchForce = 6500,
  touchMode: TouchMode = 'repel',
  touchReaction: TouchReaction = 'wave',
  options?: BrailleStepOptions
): boolean {
  const safeDt = Math.min(1 / 25, Math.max(0.001, dt));
  const animRate = animAmp > 0 ? 0.35 + animAmp * 1.15 : 0;
  const dispersal = Math.max(0, Math.min(1, options?.dispersal ?? 0));
  const springStiffness = options?.springStiffness ?? 0.08;
  const tilt3d = Boolean(options?.tilt3d);
  const depth3d = Math.max(0, Math.min(1, options?.depth3d ?? 0));

  if (Math.abs(dispersal - state.lastDispersal) > 1e-4) {
    state.lastDispersal = dispersal;
    state.disturbed = true;
  }

  if (animAmp > 0) {
    state.time += safeDt * animRate;
    poseBrailleDots(state, state.time);

    // Periodic subtle neural impulses on Brain / aura rings on Calm when Animation > 0
    if (state.sceneId === 'brain' || state.sceneId === 'calm') {
      state.nextIdleWave -= safeDt * animRate;
      if (state.nextIdleWave <= 0) {
        state.nextIdleWave = 3.2;
        if (pointer.waves.length >= BRAILLE_MAX_WAVES) pointer.waves.shift();
        if (state.sceneId === 'brain') {
          pointer.waves.push({
            x: BRAILLE_CANVAS_W * (0.28 + 0.44 * Math.random()),
            y: BRAILLE_CANVAS_H * (0.34 + 0.32 * Math.random()),
            power: 0.45 * animAmp,
            radius: 0,
          });
        } else {
          pointer.waves.push({
            x: BRAILLE_CANVAS_W * 0.5,
            y: BRAILLE_CANVAS_H * 0.5,
            power: 0.32 * animAmp,
            radius: 0,
          });
        }
        state.disturbed = true;
      }
    }
  }

  // Smoothly update 3D parallax camera tilt when enabled
  const targetTiltX =
    tilt3d && pointer.touching
      ? ((pointer.x / BRAILLE_CANVAS_W) * 2 - 1) * 0.95
      : tilt3d && depth3d > 0.05 && animAmp > 0
      ? Math.sin(state.time * 0.55) * 0.34 * animAmp
      : 0;
  const targetTiltY =
    tilt3d && pointer.touching
      ? ((pointer.y / BRAILLE_CANVAS_H) * 2 - 1) * 0.85
      : tilt3d && depth3d > 0.05 && animAmp > 0
      ? Math.cos(state.time * 0.44) * 0.24 * animAmp
      : 0;
  const curTiltX = pointer.tiltX ?? 0;
  const curTiltY = pointer.tiltY ?? 0;
  const hasTiltDelta = Math.abs(targetTiltX - curTiltX) > 0.002 || Math.abs(targetTiltY - curTiltY) > 0.002;
  if (hasTiltDelta || curTiltX !== 0 || curTiltY !== 0) {
    const tiltLerp = 1 - Math.exp(-5.5 * safeDt);
    const nextTiltX = curTiltX + (targetTiltX - curTiltX) * tiltLerp;
    const nextTiltY = curTiltY + (targetTiltY - curTiltY) * tiltLerp;
    pointer.tiltX = Math.abs(nextTiltX) < 0.001 && targetTiltX === 0 ? 0 : nextTiltX;
    pointer.tiltY = Math.abs(nextTiltY) < 0.001 && targetTiltY === 0 ? 0 : nextTiltY;
  }
  const tiltMoving = Math.abs(pointer.tiltX ?? 0) > 0.002 || Math.abs(pointer.tiltY ?? 0) > 0.002;

  const shouldStep = state.disturbed || pointer.touching || pointer.waves.length > 0;
  if (!shouldStep) return animAmp > 0 || tiltMoving;

  const subDt = safeDt * 0.5;
  for (let pass = 0; pass < 2; pass++) {
    stepSub(state, pointer, subDt, touchRadius, touchForce, touchMode, touchReaction, dispersal, springStiffness);
  }

  return animAmp > 0 || state.disturbed || pointer.touching || pointer.waves.length > 0 || tiltMoving;
}

function stepSub(
  state: BrailleDotState,
  pointer: BraillePointer,
  dt: number,
  touchRadius: number,
  touchForce: number,
  touchMode: TouchMode,
  touchReaction: TouchReaction,
  dispersal: number,
  springStiffness: number
): void {
  const waveSpeed = 620;
  const waveBand = touchReaction === 'ripple' ? 62 : touchReaction === 'pulse' ? 76 : 36;
  const waveForce =
    touchReaction === 'pulse' ? 2100 : touchReaction === 'ripple' ? 2800 : touchReaction === 'scatter' ? 3600 : 3200;

  for (let w = pointer.waves.length - 1; w >= 0; w--) {
    pointer.waves[w].radius += waveSpeed * dt;
    if (pointer.waves[w].radius > BRAILLE_CANVAS_H * 1.25) {
      pointer.waves.splice(w, 1);
    }
  }

  const { count, x, y, scatterX, scatterY, offX, offY, speedX, speedY, heat, wait, shown, quirk } = state;
  const cooling = Math.exp(-2.6 * dt);
  const appearing = Math.min(1, dt * 5.2);
  const rSq = touchRadius * touchRadius;
  const stiffScale = Math.max(0.45, Math.min(2.2, Math.sqrt(Math.max(0.01, springStiffness) / 0.08)));
  let unrest = 0;

  for (let i = 0; i < count; i++) {
    if (wait[i] > 0) {
      wait[i] -= dt;
      unrest = 1;
      continue;
    }
    shown[i] += (1 - shown[i]) * appearing;
    heat[i] *= cooling;

    const tx = scatterX[i] * dispersal;
    const ty = scatterY[i] * dispersal;
    const pull = (7.5 + 4.2 * quirk[i]) * stiffScale;
    let fx = (tx - offX[i]) * pull * pull - speedX[i] * 1.4 * pull;
    let fy = (ty - offY[i]) * pull * pull - speedY[i] * 1.4 * pull;

    if (pointer.touching) {
      const dx = x[i] + offX[i] - pointer.x;
      const dy = y[i] + offY[i] - pointer.y;
      const distSq = dx * dx + dy * dy;
      if (distSq < rSq && distSq > 0.01) {
        const dist = Math.sqrt(distSq);
        const near = 1 - dist / touchRadius;
        const ux = dx / dist;
        const uy = dy / dist;
        if (touchMode === 'attract') {
          fx -= ux * near * touchForce * 0.78;
          fy -= uy * near * touchForce * 0.78;
        } else if (touchMode === 'scatter') {
          const swirl = (quirk[i] - 0.5) * 2.2;
          fx += (ux - uy * swirl * 0.45) * near * touchForce;
          fy += (uy + ux * swirl * 0.45) * near * touchForce;
        } else {
          fx += ux * near * touchForce;
          fy += uy * near * touchForce;
        }
        const nextHeat = near * 1.4;
        if (nextHeat > heat[i]) heat[i] = nextHeat;
      }
    }

    for (let w = 0; w < pointer.waves.length; w++) {
      const wave = pointer.waves[w];
      if (wave.radius < 0) continue;
      const dx = x[i] + offX[i] - wave.x;
      const dy = y[i] + offY[i] - wave.y;
      const dist = Math.hypot(dx, dy);
      const delta = dist - wave.radius;
      const off = Math.abs(delta);
      if (off < waveBand && dist > 0.1) {
        const near = (1 - off / waveBand) * wave.power;
        const ux = dx / dist;
        const uy = dy / dist;
        if (touchReaction === 'ripple') {
          const osc = Math.sin((delta / waveBand) * Math.PI * 2.5);
          fx += ux * osc * near * waveForce;
          fy += uy * osc * near * waveForce;
          const nextHeat = near * 0.78;
          if (nextHeat > heat[i]) heat[i] = nextHeat;
        } else if (touchReaction === 'pulse') {
          fx += ux * near * waveForce;
          fy += uy * near * waveForce;
          const nextHeat = near * 1.2;
          if (nextHeat > heat[i]) heat[i] = nextHeat;
        } else if (touchReaction === 'scatter') {
          const spread = 0.55 + quirk[i] * 0.9;
          const swirl = (quirk[i] - 0.5) * 1.7;
          fx += (ux - uy * swirl * 0.35) * near * waveForce * spread;
          fy += (uy + ux * swirl * 0.35) * near * waveForce * spread;
          const nextHeat = near * 0.95;
          if (nextHeat > heat[i]) heat[i] = nextHeat;
        } else {
          fx += ux * near * waveForce;
          fy += uy * near * waveForce;
          const nextHeat = near * 0.8;
          if (nextHeat > heat[i]) heat[i] = nextHeat;
        }
      }
    }

    speedX[i] += fx * dt;
    speedY[i] += fy * dt;
    offX[i] += speedX[i] * dt;
    offY[i] += speedY[i] * dt;

    const m =
      Math.abs(offX[i] - tx) +
      Math.abs(offY[i] - ty) +
      (Math.abs(speedX[i]) + Math.abs(speedY[i])) * 0.1 +
      heat[i];
    if (m > unrest) unrest = m;
  }

  state.disturbed = pointer.touching || pointer.waves.length > 0 || unrest > 0.06;
  if (!state.disturbed) {
    if (dispersal === 0) {
      offX.fill(0);
      offY.fill(0);
    } else {
      for (let i = 0; i < count; i++) {
        offX[i] = scatterX[i] * dispersal;
        offY[i] = scatterY[i] * dispersal;
      }
    }
    speedX.fill(0);
    speedY.fill(0);
    heat.fill(0);
    wait.fill(0);
    shown.fill(1);
  }
}

export function getBrailleViewportTransform(
  width: number,
  height: number,
  mirrorSide: MirrorSide = 'off'
): {
  scale: number;
  originX: number;
  originY: number;
} {
  if (mirrorSide === 'off') {
    const scale = Math.min(width / BRAILLE_CANVAS_W, height / BRAILLE_CANVAS_H);
    return {
      scale,
      originX: (width - BRAILLE_CANVAS_W * scale) * 0.5,
      originY: (height - BRAILLE_CANVAS_H * scale) * 0.5,
    };
  }
  const layout = getMirrorLayout(width, height, mirrorSide);
  const availW = mirrorSide === 'left' || mirrorSide === 'right' ? layout.drawW : width;
  const availH = mirrorSide === 'top' || mirrorSide === 'bottom' ? layout.drawH : height;
  const scale = Math.min(availW / BRAILLE_CANVAS_W, availH / BRAILLE_CANVAS_H);
  const contentW = BRAILLE_CANVAS_W * scale;
  const contentH = BRAILLE_CANVAS_H * scale;
  if (mirrorSide === 'bottom') {
    return { scale, originX: (width - contentW) * 0.5, originY: layout.seamPos - contentH };
  }
  if (mirrorSide === 'top') {
    return { scale, originX: (width - contentW) * 0.5, originY: layout.seamPos };
  }
  if (mirrorSide === 'right') {
    return { scale, originX: layout.seamPos - contentW, originY: (height - contentH) * 0.5 };
  }
  return { scale, originX: layout.seamPos, originY: (height - contentH) * 0.5 };
}

function drawBrailleShape(
  ctx: CanvasRenderingContext2D,
  shape: DotShape,
  cx: number,
  cy: number,
  size: number
): void {
  const r = size * 0.5;
  switch (shape) {
    case 'circle':
      ctx.moveTo(cx + r, cy);
      ctx.arc(cx, cy, r, 0, TWO_PI);
      break;
    case 'diamond':
      ctx.moveTo(cx, cy - r * 1.15);
      ctx.lineTo(cx + r * 1.15, cy);
      ctx.lineTo(cx, cy + r * 1.15);
      ctx.lineTo(cx - r * 1.15, cy);
      ctx.closePath();
      break;
    case 'triangle':
      ctx.moveTo(cx, cy - r * 1.2);
      ctx.lineTo(cx + r * 1.1, cy + r * 0.9);
      ctx.lineTo(cx - r * 1.1, cy + r * 0.9);
      ctx.closePath();
      break;
    case 'star': {
      const o = r * 1.24;
      const inn = r * 0.42;
      ctx.moveTo(cx, cy - o);
      ctx.lineTo(cx + inn * 0.75, cy - inn * 0.75);
      ctx.lineTo(cx + o, cy);
      ctx.lineTo(cx + inn * 0.75, cy + inn * 0.75);
      ctx.lineTo(cx, cy + o);
      ctx.lineTo(cx - inn * 0.75, cy + inn * 0.75);
      ctx.lineTo(cx - o, cy);
      ctx.lineTo(cx - inn * 0.75, cy - inn * 0.75);
      ctx.closePath();
      break;
    }
    case 'ring':
      ctx.moveTo(cx + r, cy);
      ctx.arc(cx, cy, Math.max(0.8, r * 0.95), 0, TWO_PI);
      break;
    case 'cross':
      ctx.moveTo(cx - r * 1.1, cy);
      ctx.lineTo(cx + r * 1.1, cy);
      ctx.moveTo(cx, cy - r * 1.1);
      ctx.lineTo(cx, cy + r * 1.1);
      break;
    case 'line':
      ctx.moveTo(cx - r, cy + r);
      ctx.lineTo(cx + r, cy - r);
      break;
    case 'square':
    default:
      ctx.rect(cx - r, cy - r, size, size);
      break;
  }
}

const SHADE_STEPS = 12;
const ALPHA_TIERS = 3;
const ALPHA_TIER_BASES = [0.34, 0.66, 0.94];
const TOTAL_BUCKETS = SHADE_STEPS * ALPHA_TIERS;
const bucketScratch: number[][] = Array.from({ length: TOTAL_BUCKETS }, () => []);
let brailleScratchCap = 0;
let alphaScratch = new Float32Array(0);
let projXScratch = new Float32Array(0);
let projYScratch = new Float32Array(0);
let projSizeScratch = new Float32Array(0);

function ensureBrailleScratch(needed: number): void {
  if (needed <= brailleScratchCap) return;
  brailleScratchCap = Math.max(needed, 4096);
  alphaScratch = new Float32Array(brailleScratchCap);
  projXScratch = new Float32Array(brailleScratchCap);
  projYScratch = new Float32Array(brailleScratchCap);
  projSizeScratch = new Float32Array(brailleScratchCap);
}

/**
 * Renders decoded Braille dots using batched shade & alpha-tier buckets matching Kotlin DotMesh
 * with Square dots as the crisp default, decoupled Particle Scale vs Contrast/Exposure,
 * deterministic density thinning/micro-stipple, 3D tilt/relief, and mirror reflection.
 */
export function renderBrailleDots(
  ctx: CanvasRenderingContext2D,
  state: BrailleDotState,
  config: Pick<ArtConfig, 'background' | 'dotPrimary' | 'dotSecondary' | 'dotShape' | 'dotScale' | 'depth3d'> &
    Partial<Pick<ArtConfig, 'contrast' | 'invert' | 'mirrorSide' | 'mirrorOpacity' | 'density' | 'tilt3d' | 'dispersal'>>,
  width: number,
  height: number,
  tiltX = 0,
  tiltY = 0
): void {
  const colors = resolveEffectiveColors(config);
  ctx.fillStyle = colors.background;
  ctx.fillRect(0, 0, width, height);

  const count = state.count;
  if (count === 0) return;

  const densityFactor = Math.max(0.25, Math.min(2.4, config.density ?? 1.0));
  const emitMicro = densityFactor > 1.02;
  const extraFrac = emitMicro ? Math.min(1, (densityFactor - 1.0) / 1.4) : 0;
  ensureBrailleScratch(emitMicro ? count * 2 : count);

  const mirrorSide = config.mirrorSide ?? 'off';
  const mirrorOpacity = Math.max(0.15, Math.min(1, config.mirrorOpacity ?? 0.55));
  const depth3d = Math.max(0, Math.min(1, config.depth3d ?? 0));

  const { scale, originX, originY } = getBrailleViewportTransform(width, height, mirrorSide);
  const scaleFactor = Math.min(1.55, Math.max(0.42, config.dotScale / 0.78));
  const cellPx = state.cell * scale;
  const rawDot = cellPx * BRAILLE_DOT_FILL * scaleFactor;
  const dotSize = Math.max(0.45, Math.min(cellPx * 1.22, rawDot));
  const shape = config.dotShape;
  const isStroked = shape === 'ring' || shape === 'cross' || shape === 'line';

  // Quantize into 12 shades x 3 alpha tiers (ink -> accent) to minimize Canvas draw calls
  const shadeCss = new Array<string>(SHADE_STEPS);
  for (let s = 0; s < SHADE_STEPS; s++) {
    const [r, g, b] = mixHexRgb(colors.dotPrimary, colors.dotSecondary, s / (SHADE_STEPS - 1));
    shadeCss[s] = `rgb(${r},${g},${b})`;
  }
  for (let b = 0; b < TOTAL_BUCKETS; b++) bucketScratch[b].length = 0;

  // 3D rotation angles (radians) driven by pointer parallax + depth slider
  const yaw = tiltX * 0.34 * depth3d;
  const pitch = -tiltY * 0.28 * depth3d;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  const fov = 3.15;
  const zScale = 0.48 * depth3d;
  const halfCW = BRAILLE_CANVAS_W * 0.5;
  const halfCH = BRAILLE_CANVAS_H * 0.5;

  const thinDensity = densityFactor < 0.995;
  const microOffset = cellPx * 0.42;

  for (let i = 0; i < count; i++) {
    if (thinDensity && state.quirk[i] > densityFactor) {
      alphaScratch[i] = 0;
      continue;
    }
    const atX = state.x[i] + state.offX[i];
    const atY = state.y[i] + state.offY[i];
    const edge = Math.min(1, Math.max(0, Math.min(atY / 10, (BRAILLE_CANVAS_H - atY) / 14)));
    const a = state.alpha[i] * state.shown[i] * edge;
    if (a <= 0.04) {
      alphaScratch[i] = 0;
      continue;
    }
    alphaScratch[i] = a;

    let lx = atX;
    let ly = atY;
    let persp = 1;
    let depthSize = 1;
    if (depth3d > 0.01) {
      const nx = (atX - halfCW) / halfCW;
      const ny = (atY - halfCH) / halfCH;
      const pz = state.baseZ[i] * zScale;
      const x1 = nx * cosY + pz * sinY;
      const z1 = -nx * sinY + pz * cosY;
      const y2 = ny * cosP - z1 * sinP;
      const z2 = ny * sinP + z1 * cosP;
      const denom = Math.max(1.2, fov - z2);
      persp = fov / denom;
      const depthNorm = Math.min(1, Math.max(0, (z2 + 0.55) / 1.1));
      depthSize = 0.86 + depthNorm * 0.28;
      lx = halfCW + x1 * persp * halfCW;
      ly = halfCH + y2 * persp * halfCH;
    }

    const px = originX + lx * scale;
    const py = originY + ly * scale;
    const boost = 1 + Math.min(0.42, state.heat[i] * 0.28);
    const sz = dotSize * boost * persp * depthSize;

    projXScratch[i] = px;
    projYScratch[i] = py;
    projSizeScratch[i] = sz;

    const warmth = Math.min(1, state.heat[i]);
    const rawShade = state.tone[i] + (1 - 2 * state.tone[i]) * warmth;
    const shade = applyContrastTone(rawShade, config.contrast);
    const sIdx = Math.min(SHADE_STEPS - 1, Math.max(0, Math.round(shade * (SHADE_STEPS - 1))));
    const tier = a < 0.45 ? 0 : a < 0.78 ? 1 : 2;
    const bucketIdx = tier * SHADE_STEPS + sIdx;
    bucketScratch[bucketIdx].push(i);

    if (emitMicro && state.quirk[i] < extraFrac) {
      const mIdx = count + i;
      const ox = (i & 1 ? 1 : -1) * microOffset;
      const oy = (i & 2 ? 1 : -1) * microOffset;
      projXScratch[mIdx] = px + ox;
      projYScratch[mIdx] = py + oy;
      projSizeScratch[mIdx] = Math.max(0.4, sz * 0.76);
      bucketScratch[bucketIdx].push(mIdx);
    }
  }

  // Subtle depth shadow behind elevated dots when 3D depth > 15%
  if (depth3d > 0.15) {
    const shOffX = 1.1 + depth3d * 2.8 + tiltX * 1.4 * depth3d;
    const shOffY = 1.3 + depth3d * 3.4 + tiltY * 1.4 * depth3d;
    const shadowStep = count > 6000 ? 3 : 2;
    ctx.fillStyle = colors.dotSecondary;
    ctx.globalAlpha = Math.min(0.18, depth3d * 0.15);
    ctx.beginPath();
    for (let i = 0; i < count; i += shadowStep) {
      if (alphaScratch[i] < 0.45) continue;
      const sz = projSizeScratch[i];
      const sx = projXScratch[i] + shOffX;
      const sy = projYScratch[i] + shOffY;
      ctx.rect(sx - sz * 0.5, sy - sz * 0.5, sz, sz);
    }
    ctx.fill();
  }

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(0.85, dotSize * 0.34);

  for (let tier = 0; tier < ALPHA_TIERS; tier++) {
    const tierAlpha = computeExposureAlpha(ALPHA_TIER_BASES[tier], config.contrast, config.dotScale);
    for (let s = 0; s < SHADE_STEPS; s++) {
      const idxs = bucketScratch[tier * SHADE_STEPS + s];
      if (idxs.length === 0) continue;
      ctx.fillStyle = shadeCss[s];
      ctx.strokeStyle = shadeCss[s];
      ctx.globalAlpha = tierAlpha;

      ctx.beginPath();
      for (let k = 0; k < idxs.length; k++) {
        const i = idxs[k];
        drawBrailleShape(ctx, shape, projXScratch[i], projYScratch[i], projSizeScratch[i]);
      }
      if (isStroked) ctx.stroke();
      else ctx.fill();
    }
  }

  // Optional directional Reflection / Mirror plane (Bottom, Top, Left, Right)
  if (mirrorSide !== 'off') {
    const layout = getMirrorLayout(width, height, mirrorSide);
    const seam = layout.seamPos;
    const mScale = layout.mirrorScale;
    const [rb, gb, bb] = parseHexRgb(colors.background);
    const rippleOn = state.time > 0;

    ctx.save();
    ctx.beginPath();
    ctx.rect(layout.mirrorX, layout.mirrorY, layout.mirrorW, layout.mirrorH);
    ctx.clip();

    const mirrorAlphaBase = Math.min(0.95, computeExposureAlpha(mirrorOpacity * 0.86, config.contrast, config.dotScale));
    for (let tier = 0; tier < ALPHA_TIERS; tier++) {
      const tierMult = tier === 0 ? 0.45 : tier === 1 ? 0.78 : 1.0;
      for (let s = 0; s < SHADE_STEPS; s++) {
        const idxs = bucketScratch[tier * SHADE_STEPS + s];
        if (idxs.length === 0) continue;
        ctx.fillStyle = shadeCss[s];
        ctx.strokeStyle = shadeCss[s];
        ctx.globalAlpha = Math.min(0.95, mirrorAlphaBase * tierMult);

        ctx.beginPath();
        for (let k = 0; k < idxs.length; k++) {
          const i = idxs[k];
          const px = projXScratch[i];
          const py = projYScratch[i];
          let mx = px;
          let my = py;
          if (mirrorSide === 'bottom') {
            const d = Math.max(0, seam - py);
            const ripple = rippleOn ? Math.sin(d * 0.14 - state.time * 1.9) * (1.2 + d * 0.03) : 0;
            mx = px + ripple;
            my = seam + 4 + d * mScale;
          } else if (mirrorSide === 'top') {
            const d = Math.max(0, py - seam);
            const ripple = rippleOn ? Math.sin(d * 0.14 - state.time * 1.9) * (1.2 + d * 0.03) : 0;
            mx = px + ripple;
            my = seam - 4 - d * mScale;
          } else if (mirrorSide === 'right') {
            const d = Math.max(0, seam - px);
            const ripple = rippleOn ? Math.sin(d * 0.14 - state.time * 1.9) * (1.2 + d * 0.03) : 0;
            mx = seam + 4 + d * mScale;
            my = py + ripple;
          } else {
            const d = Math.max(0, px - seam);
            const ripple = rippleOn ? Math.sin(d * 0.14 - state.time * 1.9) * (1.2 + d * 0.03) : 0;
            mx = seam - 4 - d * mScale;
            my = py + ripple;
          }
          drawBrailleShape(ctx, shape, mx, my, projSizeScratch[i] * 0.92);
        }
        if (isStroked) ctx.stroke();
        else ctx.fill();
      }
    }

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
