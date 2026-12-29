import 'dart:math' as math;
import 'dart:typed_data';

import 'particles.dart';
import 'types.dart';

enum BrailleSceneId {
  god,
  galaxy,
  flower,
  lilies,
  lotus,
  bouquet,
  jellyfish,
  brain,
  calm,
  generic,
}

class BrailleWave {
  BrailleWave({
    required this.x,
    required this.y,
    required this.power,
    required this.radius,
  });

  double x;
  double y;
  double power;
  double radius;
}

class BraillePointer {
  BraillePointer({
    this.touching = false,
    this.x = 0,
    this.y = 0,
    List<BrailleWave>? waves,
    this.tiltX = 0,
    this.tiltY = 0,
  }) : waves = waves ?? <BrailleWave>[];

  bool touching;
  double x;
  double y;
  List<BrailleWave> waves;
  double tiltX;
  double tiltY;
}

class BrailleStepOptions {
  const BrailleStepOptions({
    this.dispersal = 0.0,
    this.springStiffness = 0.08,
    this.tilt3d = false,
    this.depth3d = 0.0,
  });

  final double dispersal;
  final double springStiffness;
  final bool tilt3d;
  final double depth3d;
}

class BrailleSceneSpec {
  const BrailleSceneSpec({
    required this.id,
    required this.label,
    required this.cell,
    required this.topOffset,
    required this.maxDots,
    required this.animationName,
    required this.introName,
  });

  final BrailleSceneId id;
  final String label;
  final double cell;
  final double topOffset;
  final int maxDots;
  final String animationName;
  final String introName;
}

class BrailleViewportTransform {
  const BrailleViewportTransform({
    required this.scale,
    required this.originX,
    required this.originY,
  });

  final double scale;
  final double originX;
  final double originY;
}

/// Logical picture space matching Kotlin DotPicture (360 x 430 dp).
const double kBrailleCanvasW = 360.0;
const double kBrailleCanvasH = 430.0;
const double kBrailleCenterX = 188.0;
const double kBrailleCenterY = 205.0;
const double kBrailleDotFill = 0.78;
const int kBrailleMaxWaves = 4;

const int _curveSize = 256;
const double _twoPi = math.pi * 2;
const List<int> _brailleX = [0, 0, 0, 1, 1, 1, 0, 1];
const List<int> _brailleY = [0, 1, 2, 0, 1, 2, 3, 3];

const List<(double, double, double, double)> _tulips = [
  (30.5, 13.5, 15, 15),
  (61.5, 15, 15, 14),
  (11, 34.5, 13, 13),
  (87, 29, 12, 13.5),
];

const List<(double, double, double)> _flowerBlossoms = [(0.53, 0.56, 34)];
const List<(double, double, double)> _lilyBlossoms = [
  (0.67, 0.31, 25),
  (0.23, 0.46, 24),
  (0.54, 0.68, 27),
];

const int _pollenCount = 36;
const int _planktonCount = 45;
const double _lotusWaterY = 272.0;

final math.Random _idleRng = math.Random();

double _hypot(double x, double y) => math.sqrt(x * x + y * y);

int _imul32(int a, int b) =>
    ((a & 0xFFFFFFFF) * (b & 0xFFFFFFFF)).toSigned(32);

BrailleSceneId resolveBrailleSceneId(String? designId) {
  switch (designId) {
    case 'winged-angel':
      return BrailleSceneId.god;
    case 'spiral-galaxy':
      return BrailleSceneId.galaxy;
    case 'floral-swirl':
      return BrailleSceneId.flower;
    case 'lily-stem':
      return BrailleSceneId.lilies;
    case 'lotus-flower':
      return BrailleSceneId.lotus;
    case 'tulip-bouquet':
      return BrailleSceneId.bouquet;
    case 'jellyfish':
      return BrailleSceneId.jellyfish;
    case 'human-brain':
      return BrailleSceneId.brain;
    case 'meditating-figure':
      return BrailleSceneId.calm;
    default:
      return BrailleSceneId.generic;
  }
}

BrailleSceneSpec getBrailleSceneSpec(BrailleSceneId sceneId) {
  switch (sceneId) {
    case BrailleSceneId.god:
      return const BrailleSceneSpec(
        id: BrailleSceneId.god,
        label: 'Winged Angel',
        cell: 1.56,
        topOffset: 8,
        maxDots: 16384,
        animationName: 'Wing beat · Halo light sweep',
        introName: 'Wings unfold from spine',
      );
    case BrailleSceneId.galaxy:
      return const BrailleSceneSpec(
        id: BrailleSceneId.galaxy,
        label: 'Spiral Galaxy',
        cell: 1.65,
        topOffset: 0,
        maxDots: 16384,
        animationName: 'Tilted disk orbit · Core pulse',
        introName: 'Orbital swirl gather',
      );
    case BrailleSceneId.flower:
      return const BrailleSceneSpec(
        id: BrailleSceneId.flower,
        label: 'Floral Swirl',
        cell: 2.05,
        topOffset: 0,
        maxDots: 16384,
        animationName: 'Petal breath · Breeze · Pollen',
        introName: 'Grow from stem base',
      );
    case BrailleSceneId.lilies:
      return const BrailleSceneSpec(
        id: BrailleSceneId.lilies,
        label: 'Lily Stem',
        cell: 2.05,
        topOffset: 0,
        maxDots: 16384,
        animationName: 'Three-bloom breeze · Pollen',
        introName: 'Grow from stem base',
      );
    case BrailleSceneId.bouquet:
      return const BrailleSceneSpec(
        id: BrailleSceneId.bouquet,
        label: 'Tulip Bouquet',
        cell: 2.95,
        topOffset: 0,
        maxDots: 16384,
        animationName: 'Tulip sway · Bud spring open',
        introName: 'Stems rise, tulips bloom',
      );
    case BrailleSceneId.lotus:
      return const BrailleSceneSpec(
        id: BrailleSceneId.lotus,
        label: 'Lotus Flower',
        cell: 3.3,
        topOffset: 0,
        maxDots: 16384,
        animationName: 'Blooming petals · Water reflection',
        introName: 'Unfold from waterline',
      );
    case BrailleSceneId.jellyfish:
      return const BrailleSceneSpec(
        id: BrailleSceneId.jellyfish,
        label: 'Jellyfish',
        cell: 2.9,
        topOffset: 0,
        maxDots: 16384,
        animationName: 'Bell squeeze · Glow · Plankton',
        introName: 'Rise from the deep',
      );
    case BrailleSceneId.brain:
      return const BrailleSceneSpec(
        id: BrailleSceneId.brain,
        label: 'Human Brain',
        cell: 3.9,
        topOffset: 0,
        maxDots: 16384,
        animationName: 'Cortex breath · Impulse waves',
        introName: 'Burst & assemble',
      );
    case BrailleSceneId.calm:
      return const BrailleSceneSpec(
        id: BrailleSceneId.calm,
        label: 'Meditating Figure',
        cell: 4.5,
        topOffset: 0,
        maxDots: 16384,
        animationName: 'Levitation bob · Aura rings',
        introName: 'Gather from ground',
      );
    case BrailleSceneId.generic:
      return const BrailleSceneSpec(
        id: BrailleSceneId.generic,
        label: 'Braille Matrix',
        cell: 2.8,
        topOffset: 0,
        maxDots: 16384,
        animationName: 'Ambient float · Ring pulse',
        introName: 'Spiral swirl assemble',
      );
  }
}

int _hilbertIndex(int startX, int startY) {
  var x = startX;
  var y = startY;
  var index = 0;
  var step = _curveSize >> 1;
  while (step > 0) {
    final right = (x & step) > 0 ? 1 : 0;
    final down = (y & step) > 0 ? 1 : 0;
    index += step * step * ((3 * right) ^ down);
    if (down == 0) {
      if (right == 1) {
        x = _curveSize - 1 - x;
        y = _curveSize - 1 - y;
      }
      final swap = x;
      x = y;
      y = swap;
    }
    step >>= 1;
  }
  return index;
}

double _bump(double distance, double width) {
  final d = distance / width;
  return d.abs() > 3 ? 0.0 : math.exp(-d * d);
}

double _radians(double deg) => (deg / 360.0) * _twoPi;

double Function() _createMulberry32(int seed) {
  var state = seed & 0xFFFFFFFF;
  return () {
    state = (state + 0x6D2B79F5) & 0xFFFFFFFF;
    var t = _imul32(state ^ (state >> 15), 1 | state);
    t = (t + _imul32(t ^ ((t & 0xFFFFFFFF) >> 7), 61 | t)) ^ t;
    final u = (t ^ ((t & 0xFFFFFFFF) >> 14)) & 0xFFFFFFFF;
    return u / 4294967296.0;
  };
}

class DecodedBrailleShape {
  const DecodedBrailleShape({
    required this.xs,
    required this.ys,
    required this.groups,
    required this.width,
    required this.height,
    required this.count,
  });

  final Float32List xs;
  final Float32List ys;
  final Int32List groups;
  final double width;
  final double height;
  final int count;
}

class _HilbertItem {
  const _HilbertItem(this.x, this.y, this.group, this.h);

  final int x;
  final int y;
  final int group;
  final int h;
}

/// Exact Dart port of `decodeBrailleShape` with Hilbert curve sorting.
DecodedBrailleShape decodeBrailleShape(
  String art, {
  bool stripSpaces = false,
  bool bouquetGroups = false,
  int maxDots = 16384,
}) {
  final source = stripSpaces ? art.replaceAll(' ', '') : art;
  final lines = source.replaceAll('\r', '').split('\n');
  final rawX = <int>[];
  final rawY = <int>[];

  for (var row = 0; row < lines.length; row++) {
    final line = lines[row];
    for (var col = 0; col < line.length; col++) {
      final bits = line.codeUnitAt(col) - 0x2800;
      if (bits >= 1 && bits <= 255) {
        for (var bit = 0; bit < 8; bit++) {
          if (((bits >> bit) & 1) != 0) {
            rawX.add(col * 2 + _brailleX[bit]);
            rawY.add(row * 4 + _brailleY[bit]);
          }
        }
      }
    }
  }

  if (rawX.isEmpty) {
    return DecodedBrailleShape(
      xs: Float32List.fromList([0]),
      ys: Float32List.fromList([0]),
      groups: Int32List.fromList([0]),
      width: 1,
      height: 1,
      count: 1,
    );
  }

  var minX = rawX[0];
  var maxX = rawX[0];
  var minY = rawY[0];
  var maxY = rawY[0];
  for (var i = 1; i < rawX.length; i++) {
    if (rawX[i] < minX) minX = rawX[i];
    if (rawX[i] > maxX) maxX = rawX[i];
    if (rawY[i] < minY) minY = rawY[i];
    if (rawY[i] > maxY) maxY = rawY[i];
  }

  final width = (maxX - minX + 1).toDouble();
  final height = (maxY - minY + 1).toDouble();
  final span = math.max(1, math.max(maxX - minX, maxY - minY));

  final items = <_HilbertItem>[];
  for (var i = 0; i < rawX.length; i++) {
    final x = rawX[i] - minX;
    final y = rawY[i] - minY;
    var group = 0;
    if (bouquetGroups) {
      for (var t = 0; t < _tulips.length; t++) {
        final (cx, cy, hw, hh) = _tulips[t];
        if ((x - cx).abs() < hw && (y - cy).abs() < hh) {
          group = t + 1;
          break;
        }
      }
    }
    final hx = ((x / span) * (_curveSize - 1)).floor().clamp(0, _curveSize - 1);
    final hy = ((y / span) * (_curveSize - 1)).floor().clamp(0, _curveSize - 1);
    items.add(_HilbertItem(x, y, group, _hilbertIndex(hx, hy)));
  }

  items.sort((a, b) => a.h.compareTo(b.h));

  final finalItems = items.length > maxDots
      ? List<_HilbertItem>.generate(
          maxDots,
          (i) => items[(i * items.length / maxDots).floor()],
        )
      : items;

  final count = finalItems.length;
  final xs = Float32List(count);
  final ys = Float32List(count);
  final groups = Int32List(count);
  for (var i = 0; i < count; i++) {
    xs[i] = finalItems[i].x.toDouble();
    ys[i] = finalItems[i].y.toDouble();
    groups[i] = finalItems[i].group;
  }

  return DecodedBrailleShape(
    xs: xs,
    ys: ys,
    groups: groups,
    width: width,
    height: height,
    count: count,
  );
}

class BrailleDotState {
  BrailleDotState({
    required this.sceneId,
    required this.spec,
    required this.shape,
    required this.shapeCount,
    required this.count,
    required this.dotSize,
    required this.cell,
    required this.left,
    required this.top,
    required this.rootX,
    required this.rootY,
    required this.x,
    required this.y,
    required this.alpha,
    required this.tone,
    required this.scatterX,
    required this.scatterY,
    required this.baseZ,
    required this.offX,
    required this.offY,
    required this.speedX,
    required this.speedY,
    required this.heat,
    required this.wait,
    required this.shown,
    required this.quirk,
    required this.auxA,
    required this.auxB,
    required this.auxI,
    this.nextIdleWave = 3.2,
    this.disturbed = false,
    this.lastDispersal = 0.0,
    this.time = 0.0,
  });

  final BrailleSceneId sceneId;
  final BrailleSceneSpec spec;
  final DecodedBrailleShape shape;
  final int shapeCount;
  final int count;
  final double dotSize;
  final double cell;
  final double left;
  final double top;
  final double rootX;
  final double rootY;

  final Float32List x;
  final Float32List y;
  final Float32List alpha;
  final Float32List tone;

  final Float32List scatterX;
  final Float32List scatterY;
  final Float32List baseZ;
  final Float32List offX;
  final Float32List offY;
  final Float32List speedX;
  final Float32List speedY;
  final Float32List heat;
  final Float32List wait;
  final Float32List shown;
  final Float32List quirk;

  final Float32List auxA;
  final Float32List auxB;
  final Int32List auxI;

  double nextIdleWave;
  bool disturbed;
  double lastDispersal;
  double time;
}

/// Returns the effective rendered dot count for a Braille design given the
/// density multiplier.
int getBrailleEffectiveDotCount(int baseCount, [double density = 1.0]) {
  final safe = density.isFinite ? density : 1.0;
  final d = safe.clamp(0.25, 2.4).toDouble();
  if (d <= 1.0) {
    return math.max(1, (baseCount * d).round());
  }
  return (baseCount * (1.0 + (d - 1.0) / 1.4)).round();
}

BrailleDotState createBrailleDotState(
  String art,
  BrailleSceneId sceneId, {
  int maxDots = 16384,
  int seed = 7,
}) {
  final spec = getBrailleSceneSpec(sceneId);
  final shape = decodeBrailleShape(
    art,
    stripSpaces: sceneId == BrailleSceneId.bouquet,
    bouquetGroups: sceneId == BrailleSceneId.bouquet,
    maxDots: math.min(
      maxDots,
      sceneId == BrailleSceneId.lotus ? maxDots ~/ 2 : maxDots,
    ),
  );

  final shapeCount = shape.count;
  final extraCount = switch (sceneId) {
    BrailleSceneId.lotus => shapeCount,
    BrailleSceneId.flower || BrailleSceneId.lilies => _pollenCount,
    BrailleSceneId.jellyfish => _planktonCount,
    _ => 0,
  };
  final count = shapeCount + extraCount;

  final padX = sceneId == BrailleSceneId.god ? 12.0 : 24.0;
  final padY = sceneId == BrailleSceneId.god ? 8.0 : 26.0;
  double cell;
  if (sceneId == BrailleSceneId.brain ||
      sceneId == BrailleSceneId.calm ||
      sceneId == BrailleSceneId.bouquet ||
      sceneId == BrailleSceneId.generic) {
    cell = math.min(
      (kBrailleCanvasW - padX * 2) / math.max(1.0, shape.width),
      (kBrailleCanvasH - padY * 2) / math.max(1.0, shape.height),
    );
  } else {
    final fitCell = math.min(
      (kBrailleCanvasW - padX) / math.max(1.0, shape.width),
      (kBrailleCanvasH - padY) / math.max(1.0, shape.height),
    );
    cell = math.min(
      spec.cell,
      fitCell * (sceneId == BrailleSceneId.lotus ? 0.92 : 1.0),
    );
  }

  final left =
      (sceneId == BrailleSceneId.flower || sceneId == BrailleSceneId.lilies)
      ? kBrailleCenterX + 6 - (shape.width * cell) * 0.5
      : (kBrailleCanvasW - shape.width * cell) * 0.5;
  final top = sceneId == BrailleSceneId.god
      ? math.max(6.0, (kBrailleCanvasH - shape.height * cell) * 0.35)
      : math.max(10.0, (kBrailleCanvasH - shape.height * cell) * 0.5);

  final rootX =
      left + (sceneId == BrailleSceneId.flower ? 0.6 : 0.5) * shape.width * cell;
  final rootY = top + shape.height * cell;

  final rng = _createMulberry32(seed == 0 ? 7 : seed);
  final quirk = Float32List(count);
  final scatterX = Float32List(count);
  final scatterY = Float32List(count);
  for (var i = 0; i < count; i++) {
    quirk[i] = rng();
    final ang = rng() * _twoPi;
    final spread = 14.0 + math.pow(rng(), 0.72).toDouble() * 58.0;
    scatterX[i] = math.cos(ang) * spread;
    scatterY[i] = math.sin(ang) * spread;
  }

  final auxA = Float32List(shapeCount);
  final auxB = Float32List(shapeCount);
  final auxI = Int32List(shapeCount);

  if (sceneId == BrailleSceneId.god) {
    const haloX = 135.0;
    const haloY = 58.0;
    for (var i = 0; i < shapeCount; i++) {
      final dx = shape.xs[i] - haloX;
      final dy = shape.ys[i] - haloY;
      auxA[i] = math
          .pow(((dx.abs() - 34.0) / 80.0).clamp(0.0, 1.0), 1.4)
          .toDouble();
      final fromHalo = _hypot(dx, dy);
      auxB[i] = fromHalo;
      auxI[i] = dy < 0 && dx > -30 && dx < 38 && fromHalo > 22 ? 1 : 0;
    }
  } else if (sceneId == BrailleSceneId.galaxy) {
    final tilt = _radians(30);
    final tc = math.cos(tilt);
    final ts = math.sin(tilt);
    const squash = 0.5;
    for (var i = 0; i < shapeCount; i++) {
      final dx = shape.xs[i] - shape.width * 0.505;
      final dy = shape.ys[i] - shape.height * 0.5;
      auxA[i] = dx * tc + dy * ts;
      auxB[i] = (dy * tc - dx * ts) / squash;
    }
  } else if (sceneId == BrailleSceneId.flower ||
      sceneId == BrailleSceneId.lilies) {
    final blossoms =
        sceneId == BrailleSceneId.flower ? _flowerBlossoms : _lilyBlossoms;
    for (var i = 0; i < shapeCount; i++) {
      var bestW = 0.0;
      var bestB = 0;
      for (var b = 0; b < blossoms.length; b++) {
        final (bxf, byf, br) = blossoms[b];
        final bx = bxf * shape.width;
        final by = byf * shape.height;
        final dist = _hypot(shape.xs[i] - bx, shape.ys[i] - by);
        final w = 1.0 - ((dist / br - 0.75) / 0.6).clamp(0.0, 1.0).toDouble();
        if (w > bestW) {
          bestW = w;
          bestB = b;
        }
      }
      auxA[i] = bestW;
      auxI[i] = bestB;
    }
  }

  final alpha = Float32List(count)..fillRange(0, count, 1.0);
  final shown = Float32List(count)..fillRange(0, count, 1.0);
  final baseZ = Float32List(count);

  final state = BrailleDotState(
    sceneId: sceneId,
    spec: spec,
    shape: shape,
    shapeCount: shapeCount,
    count: count,
    dotSize: math.max(1.15, cell * kBrailleDotFill),
    cell: cell,
    left: left,
    top: top,
    rootX: rootX,
    rootY: rootY,
    x: Float32List(count),
    y: Float32List(count),
    alpha: alpha,
    tone: Float32List(count),
    scatterX: scatterX,
    scatterY: scatterY,
    baseZ: baseZ,
    offX: Float32List(count),
    offY: Float32List(count),
    speedX: Float32List(count),
    speedY: Float32List(count),
    heat: Float32List(count),
    wait: Float32List(count),
    shown: shown,
    quirk: quirk,
    auxA: auxA,
    auxB: auxB,
    auxI: auxI,
  );

  poseBrailleDots(state, 0.0);
  const halfW = kBrailleCanvasW * 0.5;
  const halfH = kBrailleCanvasH * 0.5;
  for (var i = 0; i < count; i++) {
    final nx = (state.x[i] - halfW) / halfW;
    final ny = (state.y[i] - halfH) / halfH;
    final radial = math.max(0.0, 1.0 - _hypot(nx, ny) * 0.78);
    final organic = (quirk[i] - 0.5) * 0.24;
    baseZ[i] = (radial * 0.76 + state.tone[i] * 0.22 + organic - 0.08)
        .clamp(-0.2, 1.0)
        .toDouble();
  }
  return state;
}

/// Exact scene-specific pose animations for all 9 Braille designs plus generic.
void poseBrailleDots(BrailleDotState state, double time) {
  final sceneId = state.sceneId;
  final shape = state.shape;
  final shapeCount = state.shapeCount;
  final cell = state.cell;
  final left = state.left;
  final top = state.top;
  final x = state.x;
  final y = state.y;
  final alpha = state.alpha;
  final tone = state.tone;
  final auxA = state.auxA;
  final auxB = state.auxB;
  final auxI = state.auxI;

  switch (sceneId) {
    case BrailleSceneId.god:
      const haloX = 135.0;
      const haloY = 58.0;
      final bob = math.sin(time * 0.9) * 2.2;
      final light = (time * 46.0) % 330.0;
      for (var i = 0; i < shapeCount; i++) {
        final dx = shape.xs[i] - haloX;
        var cx = shape.xs[i];
        var cy = shape.ys[i];
        final fromHalo = auxB[i];
        final wing = auxA[i];
        final lit = time == 0.0 ? 0.0 : _bump(fromHalo - light, 15.0);
        if (auxI[i] == 1) {
          final stretch =
              time == 0.0 ? 1.0 : 1.0 + 0.1 * math.sin(time * 1.7 + dx * 0.35);
          cx = haloX + dx * stretch;
          cy = haloY + (cy - haloY) * stretch;
          alpha[i] = time == 0.0
              ? 0.92
              : 0.8 + 0.2 * math.sin(time * 2.6 - fromHalo * 0.3);
          tone[i] = 1.0;
        } else {
          if (wing > 0 && time != 0.0) {
            final beat = math.sin(time * 0.9 - wing * 1.3);
            cy -= beat * wing * 8.0;
            cx += (dx < 0 ? -1 : 1) * beat * wing * 3.0;
          }
          final fade = math.min(1.0, (shape.height - shape.ys[i]) / 55.0);
          alpha[i] = (0.72 + 0.28 * lit) * math.max(0.18, fade);
          tone[i] = lit;
        }
        x[i] = left + cx * cell;
        y[i] = top + cy * cell + bob;
      }
      break;

    case BrailleSceneId.galaxy:
      final tilt = _radians(30);
      final tc = math.cos(tilt);
      final ts = math.sin(tilt);
      final turn = time * 0.14;
      final turnCos = math.cos(turn);
      final turnSin = math.sin(turn);
      final squash = 0.5 + (time == 0.0 ? 0.0 : 0.05 * math.sin(time * 0.28));
      final light = (time * 32.0) % 190.0;
      for (var i = 0; i < shapeCount; i++) {
        final fx = auxA[i];
        final fy = auxB[i];
        final fromCore = _hypot(fx, fy);
        final along = fx * turnCos - fy * turnSin;
        final across = (fx * turnSin + fy * turnCos) * squash;
        x[i] = kBrailleCanvasW * 0.5 + (along * tc - across * ts) * cell;
        y[i] = kBrailleCanvasH * 0.5 + (along * ts + across * tc) * cell;
        final lit = time == 0.0 ? 0.0 : _bump(fromCore - light, 14.0) * 0.65;
        final core = (1.25 - fromCore / 42.0).clamp(0.0, 1.0).toDouble();
        final twinkle = (time != 0.0 && i % 7 == 0)
            ? 0.24 * math.sin(time * 2.2 + i)
            : 0.0;
        alpha[i] = (0.68 + 0.22 * core + lit * 0.3 + twinkle)
            .clamp(0.18, 1.0)
            .toDouble();
        tone[i] = math.max(core * 0.85, lit);
      }
      break;

    case BrailleSceneId.flower:
    case BrailleSceneId.lilies:
      final blossoms =
          sceneId == BrailleSceneId.flower ? _flowerBlossoms : _lilyBlossoms;
      for (var i = 0; i < shapeCount; i++) {
        var cx = shape.xs[i];
        var cy = shape.ys[i];
        final reach = 1.0 - cy / math.max(1.0, shape.height);
        final petal = auxA[i];
        if (petal > 0 && time != 0.0) {
          final b = auxI[i];
          final (bxf, byf, _) = blossoms[b];
          final bx = bxf * shape.width;
          final by = byf * shape.height;
          final dx = cx - bx;
          final dy = cy - by;
          final dist = _hypot(dx, dy);
          final open =
              0.08 * petal * math.sin(time * 1.15 + b * 1.9 - dist * 0.05);
          cx += dx * open;
          cy += dy * open;
        }
        final breeze = time == 0.0
            ? 0.0
            : (math.sin(time * 0.95 - reach * 1.6) +
                      0.35 * math.sin(time * 2.1 - reach * 3.0)) *
                  reach *
                  math.sqrt(math.max(0.0, reach)) *
                  9.0;
        x[i] = left + cx * cell + breeze;
        y[i] = top + cy * cell;
        alpha[i] = (0.76 + 0.2 * petal) * math.min(1.0, 0.22 + reach * 6.0);
        tone[i] = petal;
      }
      for (var grain = 0; grain < _pollenCount; grain++) {
        final i = shapeCount + grain;
        if (time == 0.0) {
          alpha[i] = 0.0;
          x[i] = left;
          y[i] = top;
          continue;
        }
        final life = (time * 0.1 + grain * 0.618) % 1.0;
        final b = grain % blossoms.length;
        final (bxf, byf, _) = blossoms[b];
        x[i] =
            left +
            bxf * shape.width * cell +
            math.sin(grain * 2.4) * (12.0 + 85.0 * life) +
            math.sin(time * 0.8 + grain) * 7.0;
        y[i] =
            top +
            byf * shape.height * cell +
            math.cos(grain * 1.7) * 18.0 -
            life * 105.0;
        alpha[i] = math.sin(life * math.pi) * 0.9;
        tone[i] = 1.0;
      }
      break;

    case BrailleSceneId.bouquet:
      for (var i = 0; i < shapeCount; i++) {
        var px = left + shape.xs[i] * cell;
        var py = top + shape.ys[i] * cell;
        final g = shape.groups[i];
        if (g > 0) {
          final (tx, ty, _, hh) = _tulips[g - 1];
          final baseX = left + tx * cell;
          final baseY = top + (ty + hh) * cell;
          final open = time == 0.0
              ? 1.0
              : 0.92 + 0.08 * math.sin(time * 1.25 + g * 1.2);
          px = baseX + (px - baseX) * open;
          py = baseY + (py - baseY) * (0.94 + 0.06 * open);
          tone[i] = 1.0;
        } else {
          tone[i] = 0.0;
        }
        final reach = 1.0 - shape.ys[i] / math.max(1.0, shape.height);
        final breeze = time == 0.0
            ? 0.0
            : math.sin(time * 1.3 - reach * 1.2) * reach * reach * 4.0 * cell;
        x[i] = px + breeze;
        y[i] = py;
        alpha[i] = 0.92;
      }
      break;

    case BrailleSceneId.lotus:
      final heartX = shape.width * 0.5;
      final heartY = shape.height * 0.75;
      final bob = time == 0.0 ? 0.0 : math.sin(time * 0.9) * 2.8;
      for (var i = 0; i < shapeCount; i++) {
        final dx = shape.xs[i] - heartX;
        final dy = shape.ys[i] - heartY;
        final dist = _hypot(dx, dy);
        final open = time == 0.0
            ? 1.0
            : 1.0 + 0.07 * math.sin(time * 0.95 - dist * 0.07);
        final petalX = left + (heartX + dx * open) * cell;
        final petalY =
            _lotusWaterY - (shape.height - heartY - dy * open) * cell;
        x[i] = petalX;
        y[i] = petalY + bob;
        tone[i] = (1.2 - dist / 34.0).clamp(0.0, 1.0).toDouble();
        alpha[i] = 0.9;

        final mirrored = i + shapeCount;
        final depth = math.max(0.0, _lotusWaterY - petalY) * 0.58;
        final ripple = time == 0.0
            ? 0.0
            : math.sin(depth * 0.16 - time * 1.85) * (1.4 + depth * 0.055);
        x[mirrored] = petalX + ripple;
        y[mirrored] = _lotusWaterY + 8.0 + depth - bob;
        tone[mirrored] = tone[i];
        alpha[mirrored] = math.max(0.0, 0.42 - depth * 0.0028);
      }
      break;

    case BrailleSceneId.jellyfish:
      final midX = shape.width * 0.5;
      final beat = time * 1.75;
      final lift = time == 0.0 ? 0.0 : math.sin(beat - 1.1) * 11.0;
      final driftX =
          kBrailleCanvasW * 0.5 + (time == 0.0 ? 0.0 : math.sin(time * 0.35) * 15.0);
      final lean = time == 0.0 ? 0.0 : math.sin(time * 0.35 + 1.2) * 0.12;
      final glowPos = (time * 34.0) % 150.0;
      for (var i = 0; i < shapeCount; i++) {
        final cx = shape.xs[i] - midX;
        final cy = shape.ys[i];
        final tail =
            math.max(0.0, cy / math.max(1.0, shape.height) - 0.3) / 0.7;
        final squeeze = time == 0.0
            ? 1.0
            : 1.0 - (0.11 + 0.06 * tail) * math.sin(beat - cy * 0.045);
        final sway = time == 0.0
            ? 0.0
            : math.sin(time * 1.9 - cy * 0.09 + cx * 0.04) * tail * 5.0;
        final bodyX = cx * squeeze + sway;
        final bodyY =
            cy * (time == 0.0 ? 1.0 : 1.0 + 0.04 * math.sin(beat)) -
            shape.height * 0.5;
        x[i] = driftX + (bodyX - bodyY * lean) * cell;
        y[i] = kBrailleCanvasH * 0.48 + (bodyY + bodyX * lean) * cell - lift;
        final glow = time == 0.0 ? 0.0 : _bump(cy - glowPos, 11.0);
        tone[i] = math
            .max(1.0 - tail * 2.5, glow)
            .clamp(0.0, 1.0)
            .toDouble();
        alpha[i] = math.max(0.24, 0.9 - 0.34 * tail * (1.0 - glow));
      }
      for (var speck = 0; speck < _planktonCount; speck++) {
        final i = shapeCount + speck;
        if (time == 0.0) {
          alpha[i] = 0.0;
          x[i] = driftX;
          y[i] = kBrailleCanvasH;
          continue;
        }
        final rise =
            (time * (5.0 + (speck % 4) * 2.0) + speck * 61.0) % kBrailleCanvasH;
        x[i] =
            ((speck * 83) % kBrailleCanvasW) +
            math.sin(time * 0.6 + speck) * 8.0;
        y[i] = kBrailleCanvasH - rise;
        alpha[i] = 0.45;
        tone[i] = 0.4;
      }
      break;

    case BrailleSceneId.brain:
      final breath = time == 0.0 ? 1.0 : 1.0 + 0.016 * math.sin(time * 1.95);
      const cx0 = kBrailleCanvasW * 0.5;
      const cy0 = kBrailleCanvasH * 0.5;
      final waveFront = (time * 42.0) % 160.0;
      for (var i = 0; i < shapeCount; i++) {
        final bx = left + shape.xs[i] * cell;
        final by = top + shape.ys[i] * cell;
        x[i] = cx0 + (bx - cx0) * breath;
        y[i] = cy0 + (by - cy0) * breath;
        final d = _hypot(bx - cx0, by - cy0);
        final pulse = time == 0.0 ? 0.0 : _bump(d - waveFront, 14.0);
        tone[i] = pulse;
        alpha[i] = 0.85 + 0.15 * pulse;
      }
      break;

    case BrailleSceneId.calm:
      final bob = time == 0.0 ? 0.0 : math.sin(time * 1.5) * 5.2;
      for (var i = 0; i < shapeCount; i++) {
        x[i] = left + shape.xs[i] * cell;
        y[i] = top + shape.ys[i] * cell + bob;
        tone[i] = 0.85;
        alpha[i] = 0.94;
      }
      break;

    case BrailleSceneId.generic:
      final bob = time == 0.0 ? 0.0 : math.sin(time * 1.2) * 3.0;
      for (var i = 0; i < shapeCount; i++) {
        x[i] = left + shape.xs[i] * cell;
        y[i] = top + shape.ys[i] * cell + bob;
        tone[i] = 0.0;
        alpha[i] = 0.92;
      }
      break;
  }
}

/// Triggers the staggered scene-specific entrance transition.
void triggerBrailleIntro(BrailleDotState state) {
  poseBrailleDots(state, state.time);
  final sceneId = state.sceneId;
  final count = state.count;
  final shape = state.shape;
  final shapeCount = state.shapeCount;
  final x = state.x;
  final y = state.y;
  final offX = state.offX;
  final offY = state.offY;
  final speedX = state.speedX;
  final speedY = state.speedY;
  final heat = state.heat;
  final wait = state.wait;
  final shown = state.shown;
  final quirk = state.quirk;
  final left = state.left;
  final cell = state.cell;
  final rootX = state.rootX;
  final rootY = state.rootY;

  for (var i = 0; i < count; i++) {
    var sx =
        kBrailleCenterX +
        (x[i] - kBrailleCenterX) * 1.3 -
        (y[i] - kBrailleCenterY) * 0.8;
    var sy =
        kBrailleCenterY +
        (y[i] - kBrailleCenterY) * 1.3 +
        (x[i] - kBrailleCenterX) * 0.8;
    var delay =
        (_hypot(x[i] - kBrailleCenterX, y[i] - kBrailleCenterY) /
            kBrailleCanvasW) *
        0.7;

    if (sceneId == BrailleSceneId.god && i < shapeCount) {
      sx = left + (135.0 + (shape.xs[i] - 135.0) * 0.15) * cell;
      sy = y[i] + state.auxA[i] * 70.0;
      delay = state.auxB[i] * 0.003;
    } else if (sceneId == BrailleSceneId.flower ||
        sceneId == BrailleSceneId.lilies) {
      sx = rootX + (x[i] - rootX) * 0.1;
      sy = rootY + (y[i] - rootY) * 0.15;
      delay = (math.max(0.0, rootY - y[i]) / kBrailleCanvasH) * 0.65;
    } else if (sceneId == BrailleSceneId.bouquet && i < shapeCount) {
      sx = x[i];
      sy = kBrailleCanvasH + 24.0;
      delay = shape.groups[i] == 0
          ? (1.0 - shape.ys[i] / math.max(1.0, shape.height)) * 0.45 +
                quirk[i] * 0.08
          : 0.35 + shape.groups[i] * 0.11 + quirk[i] * 0.06;
    } else if (sceneId == BrailleSceneId.lotus) {
      sx = kBrailleCenterX + (x[i] - kBrailleCenterX) * 0.12;
      sy = _lotusWaterY + (y[i] - _lotusWaterY) * 0.12;
      delay = ((y[i] - _lotusWaterY).abs() / kBrailleCanvasH) * 0.5;
    } else if (sceneId == BrailleSceneId.jellyfish) {
      sx = kBrailleCenterX + (x[i] - kBrailleCenterX) * 0.5;
      sy = y[i] + 150.0;
      delay = math.max(0.0, (y[i] / kBrailleCanvasH) * 0.55);
    } else if (sceneId == BrailleSceneId.brain) {
      final dx = x[i] - kBrailleCanvasW * 0.5;
      final dy = y[i] - kBrailleCanvasH * 0.5;
      final dist = math.max(1.0, _hypot(dx, dy));
      sx = x[i] + (dx / dist) * (35.0 + 70.0 * quirk[i]);
      sy = y[i] + (dy / dist) * (35.0 + 70.0 * quirk[i]);
      delay = quirk[i] * 0.08;
    } else if (sceneId == BrailleSceneId.calm) {
      sx = x[i];
      sy = kBrailleCanvasH + 20.0;
      delay =
          (i < shapeCount
              ? (1.0 - shape.ys[i] / math.max(1.0, shape.height)) * 0.45
              : 0.0) +
          quirk[i] * 0.14;
    }

    offX[i] = sx - x[i];
    offY[i] = sy - y[i];
    speedX[i] = offY[i] * 1.8;
    speedY[i] = -offX[i] * 1.8;
    heat[i] = quirk[i];
    wait[i] = delay + quirk[i] * 0.12;
    shown[i] = 0.0;
  }
  state.disturbed = true;
}

/// 2-substep spring physics, touch repulsion/attraction/scatter, heat shift,
/// and expanding wave rings. Mutates [state] in place.
bool stepBrailleDots(
  BrailleDotState state,
  BraillePointer pointer,
  double dt,
  double animAmp, {
  double touchRadius = 64.0,
  double touchForce = 6500.0,
  TouchMode touchMode = TouchMode.repel,
  TouchReaction touchReaction = TouchReaction.wave,
  BrailleStepOptions? options,
}) {
  final safeDt = dt.clamp(0.001, 1.0 / 25.0).toDouble();
  final animRate = animAmp > 0 ? 0.35 + animAmp * 1.15 : 0.0;
  final dispersal = (options?.dispersal ?? 0.0).clamp(0.0, 1.0).toDouble();
  final springStiffness = options?.springStiffness ?? 0.08;
  final tilt3d = options?.tilt3d ?? false;
  final depth3d = (options?.depth3d ?? 0.0).clamp(0.0, 1.0).toDouble();

  if ((dispersal - state.lastDispersal).abs() > 1e-4) {
    state.lastDispersal = dispersal;
    state.disturbed = true;
  }

  if (animAmp > 0) {
    state.time += safeDt * animRate;
    poseBrailleDots(state, state.time);

    if (state.sceneId == BrailleSceneId.brain ||
        state.sceneId == BrailleSceneId.calm) {
      state.nextIdleWave -= safeDt * animRate;
      if (state.nextIdleWave <= 0) {
        state.nextIdleWave = 3.2;
        if (pointer.waves.length >= kBrailleMaxWaves) {
          pointer.waves.removeAt(0);
        }
        if (state.sceneId == BrailleSceneId.brain) {
          pointer.waves.add(
            BrailleWave(
              x: kBrailleCanvasW * (0.28 + 0.44 * _idleRng.nextDouble()),
              y: kBrailleCanvasH * (0.34 + 0.32 * _idleRng.nextDouble()),
              power: 0.45 * animAmp,
              radius: 0.0,
            ),
          );
        } else {
          pointer.waves.add(
            BrailleWave(
              x: kBrailleCanvasW * 0.5,
              y: kBrailleCanvasH * 0.5,
              power: 0.32 * animAmp,
              radius: 0.0,
            ),
          );
        }
        state.disturbed = true;
      }
    }
  }

  final targetTiltX = tilt3d && pointer.touching
      ? ((pointer.x / kBrailleCanvasW) * 2 - 1) * 0.95
      : (tilt3d && depth3d > 0.05 && animAmp > 0
            ? math.sin(state.time * 0.55) * 0.34 * animAmp
            : 0.0);
  final targetTiltY = tilt3d && pointer.touching
      ? ((pointer.y / kBrailleCanvasH) * 2 - 1) * 0.85
      : (tilt3d && depth3d > 0.05 && animAmp > 0
            ? math.cos(state.time * 0.44) * 0.24 * animAmp
            : 0.0);
  final curTiltX = pointer.tiltX;
  final curTiltY = pointer.tiltY;
  final hasTiltDelta =
      (targetTiltX - curTiltX).abs() > 0.002 ||
      (targetTiltY - curTiltY).abs() > 0.002;
  if (hasTiltDelta || curTiltX != 0.0 || curTiltY != 0.0) {
    final tiltLerp = 1.0 - math.exp(-5.5 * safeDt);
    final nextTiltX = curTiltX + (targetTiltX - curTiltX) * tiltLerp;
    final nextTiltY = curTiltY + (targetTiltY - curTiltY) * tiltLerp;
    pointer.tiltX =
        nextTiltX.abs() < 0.001 && targetTiltX == 0.0 ? 0.0 : nextTiltX;
    pointer.tiltY =
        nextTiltY.abs() < 0.001 && targetTiltY == 0.0 ? 0.0 : nextTiltY;
  }
  final tiltMoving = pointer.tiltX.abs() > 0.002 || pointer.tiltY.abs() > 0.002;

  final shouldStep =
      state.disturbed || pointer.touching || pointer.waves.isNotEmpty;
  if (!shouldStep) return animAmp > 0 || tiltMoving;

  final subDt = safeDt * 0.5;
  for (var pass = 0; pass < 2; pass++) {
    _stepSub(
      state,
      pointer,
      subDt,
      touchRadius,
      touchForce,
      touchMode,
      touchReaction,
      dispersal,
      springStiffness,
    );
  }

  return animAmp > 0 ||
      state.disturbed ||
      pointer.touching ||
      pointer.waves.isNotEmpty ||
      tiltMoving;
}

void _stepSub(
  BrailleDotState state,
  BraillePointer pointer,
  double dt,
  double touchRadius,
  double touchForce,
  TouchMode touchMode,
  TouchReaction touchReaction,
  double dispersal,
  double springStiffness,
) {
  const waveSpeed = 620.0;
  final waveBand = switch (touchReaction) {
    TouchReaction.ripple => 62.0,
    TouchReaction.pulse => 76.0,
    TouchReaction.wave || TouchReaction.scatter => 36.0,
  };
  final waveForce = switch (touchReaction) {
    TouchReaction.pulse => 2100.0,
    TouchReaction.ripple => 2800.0,
    TouchReaction.scatter => 3600.0,
    TouchReaction.wave => 3200.0,
  };

  for (var w = pointer.waves.length - 1; w >= 0; w--) {
    pointer.waves[w].radius += waveSpeed * dt;
    if (pointer.waves[w].radius > kBrailleCanvasH * 1.25) {
      pointer.waves.removeAt(w);
    }
  }

  final count = state.count;
  final x = state.x;
  final y = state.y;
  final scatterX = state.scatterX;
  final scatterY = state.scatterY;
  final offX = state.offX;
  final offY = state.offY;
  final speedX = state.speedX;
  final speedY = state.speedY;
  final heat = state.heat;
  final wait = state.wait;
  final shown = state.shown;
  final quirk = state.quirk;

  final cooling = math.exp(-2.6 * dt);
  final appearing = math.min(1.0, dt * 5.2);
  final rSq = touchRadius * touchRadius;
  final stiffScale = math
      .sqrt(math.max(0.01, springStiffness) / 0.08)
      .clamp(0.45, 2.2)
      .toDouble();
  var unrest = 0.0;

  for (var i = 0; i < count; i++) {
    if (wait[i] > 0) {
      wait[i] -= dt;
      unrest = 1.0;
      continue;
    }
    shown[i] += (1.0 - shown[i]) * appearing;
    heat[i] *= cooling;

    final tx = scatterX[i] * dispersal;
    final ty = scatterY[i] * dispersal;
    final pull = (7.5 + 4.2 * quirk[i]) * stiffScale;
    var fx = (tx - offX[i]) * pull * pull - speedX[i] * 1.4 * pull;
    var fy = (ty - offY[i]) * pull * pull - speedY[i] * 1.4 * pull;

    if (pointer.touching) {
      final dx = x[i] + offX[i] - pointer.x;
      final dy = y[i] + offY[i] - pointer.y;
      final distSq = dx * dx + dy * dy;
      if (distSq < rSq && distSq > 0.01) {
        final dist = math.sqrt(distSq);
        final near = 1.0 - dist / touchRadius;
        final ux = dx / dist;
        final uy = dy / dist;
        if (touchMode == TouchMode.attract) {
          fx -= ux * near * touchForce * 0.78;
          fy -= uy * near * touchForce * 0.78;
        } else if (touchMode == TouchMode.scatter) {
          final swirl = (quirk[i] - 0.5) * 2.2;
          fx += (ux - uy * swirl * 0.45) * near * touchForce;
          fy += (uy + ux * swirl * 0.45) * near * touchForce;
        } else {
          fx += ux * near * touchForce;
          fy += uy * near * touchForce;
        }
        final nextHeat = near * 1.4;
        if (nextHeat > heat[i]) heat[i] = nextHeat;
      }
    }

    for (var w = 0; w < pointer.waves.length; w++) {
      final wave = pointer.waves[w];
      if (wave.radius < 0) continue;
      final dx = x[i] + offX[i] - wave.x;
      final dy = y[i] + offY[i] - wave.y;
      final dist = _hypot(dx, dy);
      final delta = dist - wave.radius;
      final off = delta.abs();
      if (off < waveBand && dist > 0.1) {
        final near = (1.0 - off / waveBand) * wave.power;
        final ux = dx / dist;
        final uy = dy / dist;
        if (touchReaction == TouchReaction.ripple) {
          final osc = math.sin((delta / waveBand) * math.pi * 2.5);
          fx += ux * osc * near * waveForce;
          fy += uy * osc * near * waveForce;
          final nextHeat = near * 0.78;
          if (nextHeat > heat[i]) heat[i] = nextHeat;
        } else if (touchReaction == TouchReaction.pulse) {
          fx += ux * near * waveForce;
          fy += uy * near * waveForce;
          final nextHeat = near * 1.2;
          if (nextHeat > heat[i]) heat[i] = nextHeat;
        } else if (touchReaction == TouchReaction.scatter) {
          final spread = 0.55 + quirk[i] * 0.9;
          final swirl = (quirk[i] - 0.5) * 1.7;
          fx += (ux - uy * swirl * 0.35) * near * waveForce * spread;
          fy += (uy + ux * swirl * 0.35) * near * waveForce * spread;
          final nextHeat = near * 0.95;
          if (nextHeat > heat[i]) heat[i] = nextHeat;
        } else {
          fx += ux * near * waveForce;
          fy += uy * near * waveForce;
          final nextHeat = near * 0.8;
          if (nextHeat > heat[i]) heat[i] = nextHeat;
        }
      }
    }

    speedX[i] += fx * dt;
    speedY[i] += fy * dt;
    offX[i] += speedX[i] * dt;
    offY[i] += speedY[i] * dt;

    final m =
        (offX[i] - tx).abs() +
        (offY[i] - ty).abs() +
        (speedX[i].abs() + speedY[i].abs()) * 0.1 +
        heat[i];
    if (m > unrest) unrest = m;
  }

  state.disturbed =
      pointer.touching || pointer.waves.isNotEmpty || unrest > 0.06;
  if (!state.disturbed) {
    if (dispersal == 0.0) {
      offX.fillRange(0, count, 0.0);
      offY.fillRange(0, count, 0.0);
    } else {
      for (var i = 0; i < count; i++) {
        offX[i] = scatterX[i] * dispersal;
        offY[i] = scatterY[i] * dispersal;
      }
    }
    speedX.fillRange(0, count, 0.0);
    speedY.fillRange(0, count, 0.0);
    heat.fillRange(0, count, 0.0);
    wait.fillRange(0, count, 0.0);
    shown.fillRange(0, count, 1.0);
  }
}

BrailleViewportTransform getBrailleViewportTransform(
  double width,
  double height, [
  MirrorSide mirrorSide = MirrorSide.off,
]) {
  if (mirrorSide == MirrorSide.off) {
    final scale = math.min(width / kBrailleCanvasW, height / kBrailleCanvasH);
    return BrailleViewportTransform(
      scale: scale,
      originX: (width - kBrailleCanvasW * scale) * 0.5,
      originY: (height - kBrailleCanvasH * scale) * 0.5,
    );
  }
  final layout = getMirrorLayout(width, height, mirrorSide);
  final availW =
      (mirrorSide == MirrorSide.left || mirrorSide == MirrorSide.right)
      ? layout.drawW
      : width;
  final availH =
      (mirrorSide == MirrorSide.top || mirrorSide == MirrorSide.bottom)
      ? layout.drawH
      : height;
  final scale = math.min(availW / kBrailleCanvasW, availH / kBrailleCanvasH);
  final contentW = kBrailleCanvasW * scale;
  final contentH = kBrailleCanvasH * scale;
  if (mirrorSide == MirrorSide.bottom) {
    return BrailleViewportTransform(
      scale: scale,
      originX: (width - contentW) * 0.5,
      originY: layout.seamPos - contentH,
    );
  }
  if (mirrorSide == MirrorSide.top) {
    return BrailleViewportTransform(
      scale: scale,
      originX: (width - contentW) * 0.5,
      originY: layout.seamPos,
    );
  }
  if (mirrorSide == MirrorSide.right) {
    return BrailleViewportTransform(
      scale: scale,
      originX: layout.seamPos - contentW,
      originY: (height - contentH) * 0.5,
    );
  }
  return BrailleViewportTransform(
    scale: scale,
    originX: layout.seamPos,
    originY: (height - contentH) * 0.5,
  );
}
