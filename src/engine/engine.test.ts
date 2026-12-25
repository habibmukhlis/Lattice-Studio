import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BRAILLE_DESIGNS,
  configToBrailleTxt,
  decodeBrailleToField,
  fieldToBrailleTxt,
} from './brailleLibrary';
import {
  createBrailleDotState,
  decodeBrailleShape,
  poseBrailleDots,
  resolveBrailleSceneId,
  stepBrailleDots,
  triggerBrailleIntro,
} from './brailleDotEngine';
import {
  cleanImportName,
  containsBrailleChars,
  decodeCustomDesignDataUrl,
  isBrailleTextFile,
} from './customDesigns';
import { evaluateDensity } from './densityFields';
import {
  buildParticles,
  createRng,
  getMirrorLayout,
  getParticleChoreographyMeta,
  parseHexRgb,
  poseParticles,
  resolveEffectiveColors,
  stepParticles,
  triggerParticleIntro,
} from './particles';
import {
  ART_PRESETS,
  DEFAULT_CONFIG,
  ExportFormat,
  PARTICLE_SHAPES,
  PointerState,
  QUALITY_CAP_LIMITS,
} from './types';
import { generateExportFiles } from '../exporters/codeGenerators';

test('deterministic PRNG produces repeatable sequence for identical seed', () => {
  const a = createRng(4219);
  const b = createRng(4219);
  const c = createRng(1337);
  const seqA = [a(), a(), a(), a()];
  const seqB = [b(), b(), b(), b()];
  const seqC = [c(), c(), c(), c()];
  assert.deepEqual(seqA, seqB);
  assert.notDeepEqual(seqA, seqC);
});

test('all 5 presets generate bounded, non-empty particle fields', () => {
  for (const preset of ART_PRESETS) {
    const cfg = {
      ...DEFAULT_CONFIG,
      preset: preset.id,
      spacing: 8,
    };
    const pts = buildParticles(cfg, 320, 420);
    assert.ok(pts.length > 100, `Preset ${preset.id} produced too few dots: ${pts.length}`);
    for (const p of pts) {
      assert.ok(Number.isFinite(p.baseX) && p.baseX >= -1 && p.baseX <= 1);
      assert.ok(Number.isFinite(p.baseY) && p.baseY >= -1 && p.baseY <= 1);
      assert.ok(p.density > 0 && p.density <= 1);
    }
    const sample = evaluateDensity(preset.id, 0, 0, cfg.seed);
    assert.ok(sample >= 0 && sample <= 1);
  }
});

test('physics step reacts to touch repulsion, burst impulses, and stays finite', () => {
  const cfg = {
    ...DEFAULT_CONFIG,
    spacing: 10,
    touchMode: 'scatter' as const,
    touchReaction: 'scatter' as const,
    dispersal: 0,
  };
  const pts = buildParticles(cfg, 300, 360);
  const pointer: PointerState = {
    active: true,
    nx: 0.1,
    ny: 0,
    vx: 1.2,
    vy: -0.5,
    tiltX: 0,
    tiltY: 0,
    burst: 1,
    burstX: 0.1,
    burstY: 0,
  };

  stepParticles(pts, pointer, cfg, 300, 360, 0.016, 0.1);
  const maxDisp = Math.max(...pts.map((p) => Math.hypot(p.offsetX, p.offsetY)));
  assert.ok(maxDisp > 0.005, `Expected particles to react to touch/burst, got maxDisp=${maxDisp}`);
  for (const p of pts) {
    assert.ok(Number.isFinite(p.offsetX) && Number.isFinite(p.offsetY));
    assert.ok(Number.isFinite(p.vx) && Number.isFinite(p.vy));
  }
  assert.ok(pointer.burst < 1, 'Expected burst energy to decay after step');
});

test('dispersal morph drives particles away from matrix rest positions', () => {
  const cfg = { ...DEFAULT_CONFIG, spacing: 12, dispersal: 1.0, waveSpeed: 0 };
  const pts = buildParticles(cfg, 280, 340);
  const idle: PointerState = {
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
  };
  for (let i = 0; i < 40; i++) {
    stepParticles(pts, idle, cfg, 280, 340, 0.025, 0);
  }
  const avgDisp = pts.reduce((acc, p) => acc + Math.hypot(p.offsetX, p.offsetY), 0) / pts.length;
  assert.ok(avgDisp > 0.08, `Expected dispersed cloud average displacement > 0.08, got ${avgDisp}`);
});

test('all 5 export formats generate parameter-synced source code', () => {
  const formats: ExportFormat[] = ['compose', 'xml', 'html', 'react', 'dart', 'svg'];
  const customCfg = {
    ...DEFAULT_CONFIG,
    dotPrimary: '#244A73',
    background: '#F4F7FA',
    dispersal: 0.75,
    seed: 7777,
    spacing: 7,
  };

  for (const fmt of formats) {
    const files = generateExportFiles(fmt, customCfg);
    assert.ok(files.length >= 1, `Format ${fmt} returned no files`);
    const combined = files.map((f) => f.code).join('\n');
    assert.ok(combined.length > 200, `Format ${fmt} output unexpectedly short`);

    if (fmt === 'compose') {
      assert.match(combined, /@Composable/);
      assert.match(combined, /0xFF244A73/);
      assert.match(combined, /7777/);
      assert.match(combined, /0\.75f/);
    } else if (fmt === 'xml') {
      assert.equal(files.length, 4, 'XML bundle should provide layout, attrs, drawable, and custom View');
      assert.match(combined, /declare-styleable/);
      assert.match(combined, /#FF244A73/);
      assert.match(combined, /onTouchEvent/);
    } else if (fmt === 'html') {
      assert.match(combined, /<!doctype html>/i);
      assert.match(combined, /#244A73/);
      assert.match(combined, /7777/);
    } else if (fmt === 'react') {
      assert.match(combined, /export function TopographicRipple/);
      assert.match(combined, /#244A73/);
      assert.match(combined, /useRef/);
    } else if (fmt === 'dart') {
      assert.match(combined, /extends StatefulWidget/);
      assert.match(combined, /extends CustomPainter/);
      assert.match(combined, /0xFF244A73/);
      assert.match(combined, /7777/);
      assert.match(combined, /0\.75/);
    } else if (fmt === 'svg') {
      assert.match(combined, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
      assert.match(combined, /#244A73/);
      assert.match(combined, /<\/svg>$/);
    }
  }
});

test('all 9 Braille designs decode cleanly with accurate names', () => {
  assert.equal(BRAILLE_DESIGNS.length, 9);
  for (const design of BRAILLE_DESIGNS) {
    assert.ok(!/^god$/i.test(design.name.trim()), `Design ${design.id} should not be named God`);
    assert.ok(!/^design \d+$/i.test(design.name.trim()), `Design ${design.id} should not keep placeholder name`);
    const field = decodeBrailleToField(design.text, design.name);
    assert.equal(field.width, 112);
    assert.equal(field.height, 112);
    const active = field.values.reduce((acc, v) => acc + (v > 0.1 ? 1 : 0), 0);
    assert.ok(active > 150, `Design ${design.id} decoded too few active pixels: ${active}`);
  }
  const angel = BRAILLE_DESIGNS.find((d) => d.id === 'winged-angel');
  assert.equal(angel?.name, 'Winged Angel');
  const meditating = BRAILLE_DESIGNS.find((d) => d.id === 'meditating-figure');
  assert.equal(meditating?.name, 'Meditating Figure');
});

test('TXT exporter outputs pure design-only Braille artwork without headers or code', () => {
  const angel = BRAILLE_DESIGNS.find((d) => d.id === 'winged-angel')!;
  const exactFiles = generateExportFiles('txt', DEFAULT_CONFIG, null, {
    id: angel.id,
    text: angel.text,
  });
  assert.equal(exactFiles.length, 1);
  assert.equal(exactFiles[0].filename, 'winged-angel.txt');
  assert.equal(exactFiles[0].language, 'txt');
  assert.equal(exactFiles[0].code, angel.text);

  const procFiles = generateExportFiles('txt', DEFAULT_CONFIG);
  assert.equal(procFiles.length, 1);
  assert.equal(procFiles[0].filename, `${DEFAULT_CONFIG.preset}.txt`);
  assert.match(procFiles[0].code, /^[\u2800-\u28FF\n]+$/);

  const field = decodeBrailleToField(angel.text, angel.name);
  const roundtrip = fieldToBrailleTxt(field, 48);
  assert.match(roundtrip, /^[\u2800-\u28FF\n]+$/);

  const direct = configToBrailleTxt(DEFAULT_CONFIG, 48);
  assert.match(direct, /^[\u2800-\u28FF\n]+$/);
});

test('density slider scales particle count monotonically and computes 3D relief normals', () => {
  const low = buildParticles({ ...DEFAULT_CONFIG, density: 0.45, spacing: 8 }, 320, 420);
  const mid = buildParticles({ ...DEFAULT_CONFIG, density: 1.0, spacing: 8 }, 320, 420);
  const high = buildParticles({ ...DEFAULT_CONFIG, density: 1.9, spacing: 8 }, 320, 420);
  assert.ok(low.length < mid.length, `Expected low (${low.length}) < mid (${mid.length})`);
  assert.ok(mid.length < high.length, `Expected mid (${mid.length}) < high (${high.length})`);

  for (const p of mid) {
    assert.ok(Number.isFinite(p.baseZ) && p.baseZ >= -0.2 && p.baseZ <= 1);
    assert.ok(Number.isFinite(p.normalX) && Math.abs(p.normalX) <= 1);
    assert.ok(Number.isFinite(p.normalY) && Math.abs(p.normalY) <= 1);
  }
});

test('3D tilt and z-ripple physics respond smoothly to pointer and burst', () => {
  const cfg = { ...DEFAULT_CONFIG, density: 1.0, spacing: 10, depth3d: 0.8, tilt3d: true };
  const pts = buildParticles(cfg, 300, 360);
  const pointer: PointerState = {
    active: true,
    nx: 0.65,
    ny: -0.4,
    vx: 0,
    vy: 0,
    tiltX: 0,
    tiltY: 0,
    burst: 1,
    burstX: 0,
    burstY: 0,
  };
  for (let i = 0; i < 8; i++) {
    stepParticles(pts, pointer, cfg, 300, 360, 0.02, i * 0.02);
  }
  assert.ok(pointer.tiltX > 0.1, `Expected positive tiltX, got ${pointer.tiltX}`);
  assert.ok(pointer.tiltY < -0.05, `Expected negative tiltY, got ${pointer.tiltY}`);
  const maxZ = Math.max(...pts.map((p) => Math.abs(p.offsetZ)));
  assert.ok(maxZ > 0.01, `Expected 3D z-ripple displacement > 0.01, got ${maxZ}`);
});

test('all 8 particle shapes default to square and export valid SVG geometry', () => {
  assert.equal(DEFAULT_CONFIG.dotShape, 'square');
  assert.equal(PARTICLE_SHAPES.length, 8);
  assert.equal(PARTICLE_SHAPES[0].id, 'square');
  assert.equal(PARTICLE_SHAPES[0].label, 'Square');

  for (const shape of PARTICLE_SHAPES) {
    const [svg] = generateExportFiles('svg', {
      ...DEFAULT_CONFIG,
      dotShape: shape.id,
      depth3d: 0.5,
      density: 1.0,
    });
    assert.match(svg.code, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.match(svg.code, /<\/svg>$/);
    assert.ok(svg.code.split('\n').length > 40, `Expected geometry nodes for shape ${shape.id}`);
  }
});

test('default animation is 0 (completely still) and scales smoothly when increased', () => {
  assert.equal(DEFAULT_CONFIG.waveSpeed, 0);

  const idlePointer: PointerState = {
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
  };

  const stillPts = buildParticles({ ...DEFAULT_CONFIG, spacing: 12 }, 280, 340);
  for (let i = 0; i < 30; i++) {
    stepParticles(stillPts, idlePointer, { ...DEFAULT_CONFIG, spacing: 12 }, 280, 340, 0.025, i * 0.025);
  }
  const stillMaxDisp = Math.max(...stillPts.map((p) => Math.hypot(p.offsetX, p.offsetY, p.offsetZ)));
  assert.equal(stillMaxDisp, 0, 'Expected zero displacement when Animation slider is 0');
  assert.equal(idlePointer.tiltX, 0, 'Expected zero 3D wobble tiltX when Animation slider is 0');
  assert.equal(idlePointer.tiltY, 0, 'Expected zero 3D wobble tiltY when Animation slider is 0');

  const lowPointer: PointerState = { ...idlePointer };
  const highPointer: PointerState = { ...idlePointer };
  const lowCfg = { ...DEFAULT_CONFIG, spacing: 12, waveSpeed: 0.4 }; // slider 20
  const highCfg = { ...DEFAULT_CONFIG, spacing: 12, waveSpeed: 2.0 }; // slider 100
  const lowPts = buildParticles(lowCfg, 280, 340);
  const highPts = buildParticles(highCfg, 280, 340);
  for (let i = 0; i < 30; i++) {
    const t = i * 0.04;
    stepParticles(lowPts, lowPointer, lowCfg, 280, 340, 0.04, t);
    stepParticles(highPts, highPointer, highCfg, 280, 340, 0.04, t);
  }
  const lowMax = Math.max(...lowPts.map((p) => Math.hypot(p.offsetX, p.offsetY, p.offsetZ)));
  const highMax = Math.max(...highPts.map((p) => Math.hypot(p.offsetX, p.offsetY, p.offsetZ)));
  assert.ok(lowMax > 0.0005, `Expected subtle motion at Animation=20, got ${lowMax}`);
  assert.ok(highMax > lowMax * 2, `Expected stronger motion at Animation=100 (${highMax}) than 20 (${lowMax})`);
});

test('brailleDotEngine decodes exact Kotlin Braille bit positions and maps all 9 scenes', () => {
  // Single full Braille cell U+28FF has all 8 dots arranged in a 2x4 grid
  const fullCell = decodeBrailleShape('\u28FF');
  assert.equal(fullCell.count, 8);
  assert.equal(fullCell.width, 2);
  assert.equal(fullCell.height, 4);

  const expectedScenes: Record<string, string> = {
    'winged-angel': 'god',
    'spiral-galaxy': 'galaxy',
    'floral-swirl': 'flower',
    'lily-stem': 'lilies',
    'lotus-flower': 'lotus',
    'tulip-bouquet': 'bouquet',
    'jellyfish': 'jellyfish',
    'human-brain': 'brain',
    'meditating-figure': 'calm',
  };

  for (const design of BRAILLE_DESIGNS) {
    const sceneId = resolveBrailleSceneId(design.id);
    assert.equal(sceneId, expectedScenes[design.id], `Unexpected scene for ${design.id}`);

    const state = createBrailleDotState(design.text, sceneId, 1200);
    assert.ok(state.count > 100, `Scene ${sceneId} decoded too few dots: ${state.count}`);

    poseBrailleDots(state, 0);
    const x0 = Float32Array.from(state.x);
    const y0 = Float32Array.from(state.y);
    const t0 = Float32Array.from(state.tone);
    const a0 = Float32Array.from(state.alpha);

    poseBrailleDots(state, 1.2);
    let deltaSum = 0;
    for (let i = 0; i < state.count; i++) {
      assert.ok(Number.isFinite(state.x[i]) && Number.isFinite(state.y[i]));
      deltaSum +=
        Math.abs(state.x[i] - x0[i]) +
        Math.abs(state.y[i] - y0[i]) +
        Math.abs(state.tone[i] - t0[i]) +
        Math.abs(state.alpha[i] - a0[i]);
    }
    assert.ok(deltaSum > 5, `Expected scene ${sceneId} to animate at t=1.2, got delta=${deltaSum}`);
  }
});

test('brailleDotEngine stays still at Animation=0 and responds to touch heat, wave, and intro', () => {
  const angel = BRAILLE_DESIGNS.find((d) => d.id === 'winged-angel')!;
  const state = createBrailleDotState(angel.text, 'god', 1200);
  const pointer = { touching: false, x: 180, y: 200, waves: [] as Array<{ x: number; y: number; power: number; radius: number }> };

  // Still at Animation = 0 with no touch
  const keepRunning = stepBrailleDots(state, pointer, 0.016, 0);
  assert.equal(keepRunning, false, 'Expected idle loop to sleep when Animation=0 and untouched');
  assert.equal(state.time, 0);
  assert.equal(Math.max(...state.heat), 0);

  // Touch drag injects displacement and heat color shift
  pointer.touching = true;
  pointer.x = state.x[Math.floor(state.shapeCount * 0.5)];
  pointer.y = state.y[Math.floor(state.shapeCount * 0.5)];
  stepBrailleDots(state, pointer, 0.016, 0);
  const maxHeat = Math.max(...state.heat);
  const maxDisp = Math.max(...state.offX.map((v, i) => Math.hypot(v, state.offY[i])));
  assert.ok(maxHeat > 0.2, `Expected touch heat color shift > 0.2, got ${maxHeat}`);
  assert.ok(maxDisp > 0.1, `Expected touch repulsion displacement > 0.1, got ${maxDisp}`);

  // Expanding wave ring pushes dots
  pointer.touching = false;
  pointer.waves.push({ x: pointer.x, y: pointer.y, power: 1.0, radius: 0 });
  const runningWave = stepBrailleDots(state, pointer, 0.016, 0);
  assert.equal(runningWave, true, 'Expected active wave ring to keep animation loop awake');
  assert.ok(pointer.waves[0].radius > 0, 'Expected wave radius to expand');

  // Replay intro sets offX/offY and hides dots behind stagger wait
  triggerBrailleIntro(state);
  assert.equal(state.disturbed, true);
  assert.equal(state.shown[0], 0);
  assert.ok(Math.max(...state.offY.map((v) => Math.abs(v))) > 1, 'Expected intro offset > 1');
});

test('Kotlin-first Braille exporters replicate fromBraille, square dots, waves, and scene pose', () => {
  const angel = BRAILLE_DESIGNS.find((d) => d.id === 'winged-angel')!;
  const activeBraille = { id: angel.id, text: angel.text };

  const compose = generateExportFiles('compose', DEFAULT_CONFIG, null, activeBraille);
  const composeCode = compose.map((f) => f.code).join('\n');
  assert.match(composeCode, /fromBraille/);
  assert.match(composeCode, /GodPicture/);
  assert.match(composeCode, /poseDots/);
  assert.match(composeCode, /Wave|DotWave/);

  const xml = generateExportFiles('xml', DEFAULT_CONFIG, null, activeBraille);
  assert.equal(xml.length, 4);
  const xmlCode = xml.map((f) => f.code).join('\n');
  assert.match(xmlCode, /fromBraille/);
  assert.match(xmlCode, /onTouchEvent/);
  assert.match(xmlCode, /poseDots/);

  const html = generateExportFiles('html', DEFAULT_CONFIG, null, activeBraille);
  const htmlCode = html.map((f) => f.code).join('\n');
  assert.match(htmlCode, /<!doctype html>/i);
  assert.match(htmlCode, /fromBraille/);
  assert.match(htmlCode, /poseDots/);

  const react = generateExportFiles('react', DEFAULT_CONFIG, null, activeBraille);
  const reactCode = react.map((f) => f.code).join('\n');
  assert.match(reactCode, /fromBraille/);
  assert.match(reactCode, /poseDots/);

  const svg = generateExportFiles('svg', DEFAULT_CONFIG, null, activeBraille);
  assert.match(svg[0].code, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(svg[0].code, /<rect /);
  assert.match(svg[0].code, /<\/svg>$/);

  const txt = generateExportFiles('txt', DEFAULT_CONFIG, null, activeBraille);
  assert.equal(txt[0].code, angel.text);
});

test('all 5 Art Form presets have distinct pose choreography, staggered intro, heat shift, and tap waves', () => {
  for (const preset of ART_PRESETS) {
    const meta = getParticleChoreographyMeta(preset.id, false);
    assert.ok(meta.animationName.length > 5 && meta.introName.length > 5);

    const cfg = { ...DEFAULT_CONFIG, preset: preset.id, spacing: 10, waveSpeed: 0 };
    const pts = buildParticles(cfg, 300, 360);
    assert.ok(pts.length > 80, `Preset ${preset.id} should produce rich particles, got ${pts.length}`);

    poseParticles(pts, preset.id, 0, false);
    const x0 = pts.map((p) => p.poseX ?? p.baseX);
    const y0 = pts.map((p) => p.poseY ?? p.baseY);
    const t0 = pts.map((p) => p.tone ?? 0);

    poseParticles(pts, preset.id, 1.25, false);
    let delta = 0;
    for (let i = 0; i < pts.length; i++) {
      delta +=
        Math.abs((pts[i].poseX ?? 0) - x0[i]) +
        Math.abs((pts[i].poseY ?? 0) - y0[i]) +
        Math.abs((pts[i].tone ?? 0) - t0[i]);
    }
    assert.ok(delta > 1.5, `Expected preset ${preset.id} to animate at t=1.25, got delta=${delta}`);

    triggerParticleIntro(pts, preset.id, false);
    assert.equal(pts[0].shown, 0, `Expected ${preset.id} intro to reset reveal opacity`);
    assert.ok(Math.max(...pts.map((p) => Math.hypot(p.offsetX, p.offsetY))) > 0.15);

    // Touch heat & expanding wave ring work even when Animation slider is 0
    const fresh = buildParticles(cfg, 300, 360);
    const ptr: PointerState = {
      active: true,
      nx: fresh[Math.floor(fresh.length / 2)].baseX,
      ny: fresh[Math.floor(fresh.length / 2)].baseY,
      vx: 0,
      vy: 0,
      tiltX: 0,
      tiltY: 0,
      burst: 0,
      burstX: 0,
      burstY: 0,
      waves: [{ x: 0, y: 0, power: 1, radius: 0 }],
    };
    stepParticles(fresh, ptr, cfg, 300, 360, 0.016, 0, false);
    assert.ok(Math.max(...fresh.map((p) => p.heat ?? 0)) > 0.15, `Expected touch heat shift for ${preset.id}`);
    assert.ok((ptr.waves?.[0]?.radius ?? 0) > 0, `Expected expanding tap wave for ${preset.id}`);
  }
});

test('buildParticles never cuts off the bottom of dense designs when hitting maxParticles across screen sizes', () => {
  for (const [w, h, cap] of [
    [280, 210, 1800],
    [340, 255, 1800],
    [380, 285, 1800],
    [460, 345, 1800],
    [900, 700, 12000],
  ]) {
    const pts = buildParticles(
      { ...DEFAULT_CONFIG, preset: 'topographic-ripple', spacing: 5.5, density: 1.15, dispersal: 0 },
      w,
      h,
      null,
      cap
    );
    assert.ok(pts.length <= cap, `Expected <= ${cap} particles at ${w}x${h}, got ${pts.length}`);
    const maxY = Math.max(...pts.map((p) => p.baseY));
    assert.ok(maxY > 0.82, `Expected full bottom coverage at ${w}x${h} (cap=${cap}), got maxY=${maxY.toFixed(2)}`);
  }

  // Solid full-frame custom field must also span top-to-bottom without dropping bottom rows
  const solid = {
    width: 64,
    height: 64,
    values: new Float32Array(64 * 64).fill(1),
    label: 'Solid Test',
  };
  const customPts = buildParticles(
    { ...DEFAULT_CONFIG, spacing: 5.5, density: 1.25, dispersal: 0 },
    380,
    285,
    solid,
    1800
  );
  assert.ok(customPts.length <= 1800);
  const customMaxY = Math.max(...customPts.map((p) => p.baseY));
  assert.ok(customMaxY > 0.9, `Expected solid custom field full height, got maxY=${customMaxY.toFixed(2)}`);
});

test('resolveEffectiveColors inverts light and dark palettes with high contrast and getMirrorLayout covers all 5 sides', () => {
  const lum = (hex: string) => {
    const [r, g, b] = parseHexRgb(hex);
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  };

  // Light palette inverted -> dark background, bright dots
  const invLight = resolveEffectiveColors({ ...DEFAULT_CONFIG, invert: true });
  assert.ok(lum(invLight.background) < 0.35, `Expected dark inverted bg, got ${invLight.background}`);
  assert.ok(lum(invLight.dotPrimary) > 0.75, `Expected bright inverted dots, got ${invLight.dotPrimary}`);

  // Dark palette (Obsidian Mono) inverted -> light paper background, dark dots
  const invDark = resolveEffectiveColors({
    background: '#141915',
    dotPrimary: '#EAF0E6',
    dotSecondary: '#85A38A',
    invert: true,
  });
  assert.ok(lum(invDark.background) > 0.75, `Expected bright inverted bg from dark palette, got ${invDark.background}`);
  assert.ok(lum(invDark.dotPrimary) < 0.3, `Expected dark inverted dots from dark palette, got ${invDark.dotPrimary}`);

  // All 5 mirror sides return valid non-overlapping main + mirror regions
  const off = getMirrorLayout(400, 500, 'off');
  assert.equal(off.seamAxis, 'none');
  assert.equal(off.drawW, 400);
  assert.equal(off.drawH, 500);

  for (const side of ['bottom', 'top', 'left', 'right'] as const) {
    const layout = getMirrorLayout(400, 500, side);
    assert.equal(layout.seamAxis, side === 'bottom' || side === 'top' ? 'horizontal' : 'vertical');
    assert.ok(layout.drawW > 0 && layout.drawH > 0);
    assert.ok(layout.mirrorW > 0 && layout.mirrorH > 0);
    assert.ok(layout.seamPos > 0);
  }

  // SVG export reflects both invert colors and reflection layer
  const [svg] = generateExportFiles('svg', {
    ...DEFAULT_CONFIG,
    invert: true,
    mirrorSide: 'bottom',
    mirrorOpacity: 0.7,
  });
  assert.match(svg.code, new RegExp(invLight.background, 'i'));
  assert.match(svg.code, /id="reflection"/);
  assert.match(svg.code, /data-mirror-side="bottom"/);
});

test('unified import helpers classify files cleanly and decode Braille custom designs losslessly', async () => {
  assert.equal(cleanImportName('my-lotus_design.v2.txt'), 'my lotus design.v2');
  assert.equal(cleanImportName('  '), 'Imported Design');
  assert.equal(isBrailleTextFile('angel.txt', ''), true);
  assert.equal(isBrailleTextFile('angel', 'text/plain'), true);
  assert.equal(isBrailleTextFile('photo.png', 'image/png'), false);
  assert.equal(containsBrailleChars('plain text only'), false);
  assert.equal(containsBrailleChars('⠀⣿'), true);

  const sample = BRAILLE_DESIGNS[0];
  const decoded = await decodeCustomDesignDataUrl({
    id: 'custom-braille-1',
    name: 'Imported Brain',
    createdAt: Date.now(),
    dataUrl: 'data:image/png;base64,',
    width: 224,
    height: 224,
    kind: 'braille',
    brailleText: sample.text,
  });
  assert.equal(decoded.label, 'Imported Brain');
  assert.ok(decoded.values.some((v) => v > 0.2), 'Expected non-empty decoded Braille field');
});

test('qualityCap presets scale monotonically and unlock finer detail on dense designs', () => {
  assert.equal(DEFAULT_CONFIG.qualityCap, 'balanced');
  assert.ok(QUALITY_CAP_LIMITS.low < QUALITY_CAP_LIMITS.balanced);
  assert.ok(QUALITY_CAP_LIMITS.balanced < QUALITY_CAP_LIMITS.high);

  const solid = {
    width: 64,
    height: 64,
    values: new Float32Array(64 * 64).fill(1),
    label: 'Dense Solid',
  };
  const cfg = { ...DEFAULT_CONFIG, spacing: 5.5, density: 2.2, dispersal: 0 };
  const lowPts = buildParticles(cfg, 800, 800, solid, QUALITY_CAP_LIMITS.low);
  const balPts = buildParticles(cfg, 800, 800, solid, QUALITY_CAP_LIMITS.balanced);
  const highPts = buildParticles(cfg, 800, 800, solid, QUALITY_CAP_LIMITS.high);

  assert.ok(lowPts.length <= QUALITY_CAP_LIMITS.low);
  assert.ok(balPts.length <= QUALITY_CAP_LIMITS.balanced);
  assert.ok(highPts.length <= QUALITY_CAP_LIMITS.high);
  assert.ok(lowPts.length < balPts.length, `Expected low < balanced (${lowPts.length} vs ${balPts.length})`);
  assert.ok(balPts.length < highPts.length, `Expected balanced < high (${balPts.length} vs ${highPts.length})`);
});

test('Dart exporter generates valid Flutter CustomPainter code for Braille and inverted mirror configs', () => {
  const activeBraille = { id: BRAILLE_DESIGNS[0].id, text: BRAILLE_DESIGNS[0].text };
  const [dartFile] = generateExportFiles(
    'dart',
    { ...DEFAULT_CONFIG, invert: true, mirrorSide: 'bottom', mirrorOpacity: 0.72 },
    null,
    activeBraille
  );
  assert.equal(dartFile.language, 'dart');
  assert.match(dartFile.filename, /\.dart$/);
  assert.match(dartFile.code, /_decodeFromBraille/);
  assert.match(dartFile.code, /mirrorSide = 'bottom'/);
  assert.match(dartFile.code, /invert = true/);
  assert.match(dartFile.code, /CustomPainter/);
});

test('all 5 interactive exports maintain full attribute, animation, Braille, and customField parity', () => {
  const interactiveFormats: ExportFormat[] = ['compose', 'xml', 'html', 'react', 'dart'];
  const fullCfg = {
    ...DEFAULT_CONFIG,
    preset: 'orbital-lattice' as const,
    density: 1.85,
    contrast: 1.45,
    invert: true,
    mirrorSide: 'right' as const,
    mirrorOpacity: 0.68,
    depth3d: 0.72,
    tilt3d: true,
    dotShape: 'diamond' as const,
    dotScale: 1.12,
    spacing: 6.5,
    dispersal: 0.42,
    touchRadius: 118,
    touchStrength: 1.35,
    touchMode: 'attract' as const,
    touchReaction: 'ripple' as const,
    springStiffness: 0.195,
    waveSpeed: 1.25,
    qualityCap: 'high' as const,
    seed: 9182,
    playing: true,
  };

  // 1. Procedural preset parity
  for (const fmt of interactiveFormats) {
    const files = generateExportFiles(fmt, fullCfg);
    const code = files.map((f) => f.code).join('\n');
    for (const token of [
      '1.85',
      '1.45',
      'right',
      '0.68',
      '0.72',
      'diamond',
      '1.12',
      '0.42',
      '118',
      '1.35',
      'attract',
      'ripple',
      '0.195',
      '1.25',
      '24000',
      '9182',
      'shown',
      'wait',
    ]) {
      assert.ok(code.includes(token), `Procedural ${fmt} missing "${token}"`);
    }
    if (fmt === 'dart') {
      assert.match(code, /_poseOffset/);
    } else {
      assert.match(code, /poseOffset/);
    }
  }

  // 2. Braille design parity
  const activeBraille = { id: BRAILLE_DESIGNS[0].id, text: BRAILLE_DESIGNS[0].text };
  for (const fmt of interactiveFormats) {
    const files = generateExportFiles(fmt, fullCfg, null, activeBraille);
    const code = files.map((f) => f.code).join('\n');
    for (const token of [
      '1.85',
      '1.45',
      'right',
      '0.68',
      '0.72',
      'diamond',
      '1.12',
      '0.42',
      '118',
      '1.35',
      'attract',
      'ripple',
      '0.195',
      '24000',
      '9182',
      'shown',
      'wait',
    ]) {
      assert.ok(code.includes(token), `Braille ${fmt} missing "${token}"`);
    }
    if (fmt === 'dart') {
      assert.match(code, /_decodeFromBraille/);
    } else {
      assert.match(code, /fromBraille/);
      assert.match(code, /poseDots/);
    }
  }

  // 3. Custom drawing / uploaded image (customField) parity
  const values = new Float32Array(64 * 64);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      values[y * 64 + x] = Math.hypot(x - 32, y - 32) < 18 ? 0.92 : 0;
    }
  }
  const customField = {
    width: 64,
    height: 64,
    values,
    label: 'My Custom Mark',
  };
  for (const fmt of interactiveFormats) {
    const files = generateExportFiles(fmt, fullCfg, customField, null);
    const code = files.map((f) => f.code).join('\n');
    assert.ok(code.includes('My Custom Mark'), `CustomField ${fmt} missing label`);
    if (fmt === 'dart') {
      assert.match(code, /_kCustomFieldRows/);
    } else {
      assert.match(code, /CUSTOM_FIELD_ROWS/);
    }
    assert.match(code, /mirror|right/i, `CustomField ${fmt} missing mirror handling`);
  }

  const [svgCustom] = generateExportFiles('svg', fullCfg, customField, null);
  assert.match(svgCustom.code, /id="reflection"/);
  assert.match(svgCustom.code, /data-mirror-side="right"/);
});

test('touch defaults match Braille wave feel and all 4 touchReaction modes behave distinctly', () => {
  assert.equal(DEFAULT_CONFIG.touchMode, 'repel');
  assert.equal(DEFAULT_CONFIG.touchReaction, 'wave');

  // Procedural particle engine: verify all 4 reaction modes stay finite and differ from each other
  const results: Record<string, { disp: number; heat: number; z: number }> = {};
  for (const reaction of ['wave', 'ripple', 'pulse', 'scatter'] as const) {
    const cfg = { ...DEFAULT_CONFIG, spacing: 10, touchReaction: reaction, waveSpeed: 0 };
    const pts = buildParticles(cfg, 300, 360);
    const ptr: PointerState = {
      active: false,
      nx: 0,
      ny: 0,
      vx: 0,
      vy: 0,
      tiltX: 0,
      tiltY: 0,
      burst: reaction === 'pulse' || reaction === 'scatter' ? 0.8 : 0,
      burstX: 0,
      burstY: 0,
      waves:
        reaction === 'ripple'
          ? [
              { x: 0, y: 0, power: 1, radius: 0.2 },
              { x: 0, y: 0, power: 0.65, radius: -0.2 },
            ]
          : [{ x: 0, y: 0, power: 1, radius: 0.2 }],
    };
    stepParticles(pts, ptr, cfg, 300, 360, 0.02, 0, false);
    const disp = pts.reduce((acc, p) => acc + Math.hypot(p.offsetX, p.offsetY), 0);
    const heat = pts.reduce((acc, p) => acc + (p.heat ?? 0), 0);
    const z = pts.reduce((acc, p) => acc + Math.abs(p.offsetZ), 0);
    assert.ok(Number.isFinite(disp) && Number.isFinite(heat) && Number.isFinite(z));
    assert.ok(disp > 0.01 && heat > 0.1, `Expected reaction ${reaction} to animate particles`);
    if (reaction === 'ripple') {
      assert.ok((ptr.waves?.[1]?.radius ?? -1) > -0.2, 'Expected delayed echo wave to advance');
    }
    results[reaction] = { disp, heat, z };
  }
  assert.notEqual(results.wave.disp, results.scatter.disp, 'Wave and scatter should differ');
  assert.notEqual(results.wave.heat, results.pulse.heat, 'Wave and pulse heat should differ');

  // Braille dot engine: verify repel/attract/scatter and all 4 wave reactions
  const angel = BRAILLE_DESIGNS.find((d) => d.id === 'winged-angel')!;
  for (const reaction of ['wave', 'ripple', 'pulse', 'scatter'] as const) {
    const state = createBrailleDotState(angel.text, 'god', 1200);
    const ptr = {
      touching: false,
      x: 180,
      y: 200,
      waves: [{ x: 180, y: 200, power: 1, radius: 40 }],
    };
    const keep = stepBrailleDots(state, ptr, 0.016, 0, 64, 6500, 'attract', reaction);
    assert.equal(keep, true);
    const maxHeat = Math.max(...state.heat);
    assert.ok(Number.isFinite(maxHeat) && maxHeat > 0.05, `Expected Braille ${reaction} heat > 0.05`);
  }
});

