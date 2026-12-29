import 'dart:typed_data';

enum PresetId {
  topographicRipple('topographic-ripple'),
  orbitalLattice('orbital-lattice'),
  waveInterference('wave-interference'),
  constellationFlow('constellation-flow'),
  voronoiStipple('voronoi-stipple');

  const PresetId(this.wireName);
  final String wireName;

  static PresetId fromWireName(String name) =>
      PresetId.values.firstWhere((e) => e.wireName == name, orElse: () => PresetId.topographicRipple);
}

enum TouchMode {
  repel('repel', 'Repel', 'Clean radial push with heat shift on hover or drag.'),
  attract('attract', 'Attract', 'Draws dots gently toward the pointer with warm highlight.'),
  scatter('scatter', 'Scatter', 'Adds swirling jitter and drag momentum along the wake.');

  const TouchMode(this.wireName, this.label, this.hint);
  final String wireName;
  final String label;
  final String hint;
}

enum TouchReaction {
  wave('wave', 'Wave', 'Clean expanding ring wave and heat shift matching Braille art.'),
  ripple('ripple', 'Ripple', 'Harmonic double-echo water ripples radiating outward.'),
  pulse('pulse', 'Pulse', 'Soft radial lift and bloom glow without scattering dots.'),
  scatter('scatter', 'Scatter', 'Energetic randomized burst dispersal on tap or click.');

  const TouchReaction(this.wireName, this.label, this.hint);
  final String wireName;
  final String label;
  final String hint;
}

enum MirrorSide { off, bottom, top, left, right }

enum DotShape {
  square('square', 'Square'),
  circle('circle', 'Dots'),
  diamond('diamond', 'Diamond'),
  ring('ring', 'Ring'),
  cross('cross', 'Cross'),
  triangle('triangle', 'Triangle'),
  line('line', 'Dash'),
  star('star', 'Star');

  const DotShape(this.wireName, this.label);
  final String wireName;
  final String label;
}

enum RenderStyle { matrix, dispersed, interactive }

enum ExportFormat { compose, xml, react, dart, svg, txt, html }

enum StageFrame { phone, square, wide }

enum QualityCap {
  low('Low', 6000),
  balanced('Balanced', 12000),
  high('High', 24000);

  const QualityCap(this.label, this.limit);
  final String label;
  final int limit;
}

enum PaletteId {
  sagePaper('sage-paper'),
  carbonInk('carbon-ink'),
  cobaltPrint('cobalt-print'),
  terracottaClay('terracotta-clay');

  const PaletteId(this.wireName);
  final String wireName;
}

class PalettePreset {
  const PalettePreset({
    required this.id,
    required this.name,
    required this.background,
    required this.dotPrimary,
    required this.dotSecondary,
    required this.accentBar,
    required this.accentBarActive,
    required this.inkText,
  });

  final PaletteId id;
  final String name;
  final String background;
  final String dotPrimary;
  final String dotSecondary;
  final String accentBar;
  final String accentBarActive;
  final String inkText;
}

class ArtPresetMeta {
  const ArtPresetMeta({
    required this.id,
    required this.name,
    required this.category,
    required this.summary,
    required this.animationName,
    required this.introName,
    required this.recommendedShape,
    required this.recommendedSpacing,
    required this.recommendedDotScale,
  });

  final PresetId id;
  final String name;
  final String category;
  final String summary;
  final String animationName;
  final String introName;
  final DotShape recommendedShape;
  final double recommendedSpacing;
  final double recommendedDotScale;
}

class ArtConfig {
  const ArtConfig({
    required this.preset,
    required this.palette,
    required this.background,
    required this.dotPrimary,
    required this.dotSecondary,
    required this.dotShape,
    required this.spacing,
    required this.density,
    required this.qualityCap,
    required this.dotScale,
    required this.dispersal,
    required this.contrast,
    required this.invert,
    required this.mirrorSide,
    required this.mirrorOpacity,
    required this.depth3d,
    required this.tilt3d,
    required this.touchRadius,
    required this.touchStrength,
    required this.touchMode,
    required this.touchReaction,
    required this.springStiffness,
    required this.waveSpeed,
    required this.seed,
    required this.playing,
    required this.showOverlayMockup,
  });

  final PresetId preset;
  final PaletteId palette;
  final String background;
  final String dotPrimary;
  final String dotSecondary;
  final DotShape dotShape;
  final double spacing;
  final double density;
  final QualityCap qualityCap;
  final double dotScale;
  final double dispersal;
  final double contrast;
  final bool invert;
  final MirrorSide mirrorSide;
  final double mirrorOpacity;
  final double depth3d;
  final bool tilt3d;
  final double touchRadius;
  final double touchStrength;
  final TouchMode touchMode;
  final TouchReaction touchReaction;
  final double springStiffness;
  final double waveSpeed;
  final int seed;
  final bool playing;
  final bool showOverlayMockup;

  ArtConfig copyWith({
    PresetId? preset,
    PaletteId? palette,
    String? background,
    String? dotPrimary,
    String? dotSecondary,
    DotShape? dotShape,
    double? spacing,
    double? density,
    QualityCap? qualityCap,
    double? dotScale,
    double? dispersal,
    double? contrast,
    bool? invert,
    MirrorSide? mirrorSide,
    double? mirrorOpacity,
    double? depth3d,
    bool? tilt3d,
    double? touchRadius,
    double? touchStrength,
    TouchMode? touchMode,
    TouchReaction? touchReaction,
    double? springStiffness,
    double? waveSpeed,
    int? seed,
    bool? playing,
    bool? showOverlayMockup,
  }) {
    return ArtConfig(
      preset: preset ?? this.preset,
      palette: palette ?? this.palette,
      background: background ?? this.background,
      dotPrimary: dotPrimary ?? this.dotPrimary,
      dotSecondary: dotSecondary ?? this.dotSecondary,
      dotShape: dotShape ?? this.dotShape,
      spacing: spacing ?? this.spacing,
      density: density ?? this.density,
      qualityCap: qualityCap ?? this.qualityCap,
      dotScale: dotScale ?? this.dotScale,
      dispersal: dispersal ?? this.dispersal,
      contrast: contrast ?? this.contrast,
      invert: invert ?? this.invert,
      mirrorSide: mirrorSide ?? this.mirrorSide,
      mirrorOpacity: mirrorOpacity ?? this.mirrorOpacity,
      depth3d: depth3d ?? this.depth3d,
      tilt3d: tilt3d ?? this.tilt3d,
      touchRadius: touchRadius ?? this.touchRadius,
      touchStrength: touchStrength ?? this.touchStrength,
      touchMode: touchMode ?? this.touchMode,
      touchReaction: touchReaction ?? this.touchReaction,
      springStiffness: springStiffness ?? this.springStiffness,
      waveSpeed: waveSpeed ?? this.waveSpeed,
      seed: seed ?? this.seed,
      playing: playing ?? this.playing,
      showOverlayMockup: showOverlayMockup ?? this.showOverlayMockup,
    );
  }
}

class Particle {
  Particle({
    required this.baseX,
    required this.baseY,
    required this.scatterX,
    required this.scatterY,
    this.offsetX = 0,
    this.offsetY = 0,
    this.vx = 0,
    this.vy = 0,
    required this.density,
    required this.phase,
    required this.jitter,
    required this.tintMix,
    required this.baseZ,
    this.offsetZ = 0,
    this.vz = 0,
    required this.normalX,
    required this.normalY,
    required this.grainScale,
    this.poseX,
    this.poseY,
    this.poseAlpha,
    this.tone,
    this.heat,
    this.wait,
    this.shown,
    this.baseTone,
  });

  final double baseX;
  final double baseY;
  final double scatterX;
  final double scatterY;
  double offsetX;
  double offsetY;
  double vx;
  double vy;
  final double density;
  final double phase;
  final double jitter;
  final double tintMix;
  final double baseZ;
  double offsetZ;
  double vz;
  final double normalX;
  final double normalY;
  final double grainScale;
  double? poseX;
  double? poseY;
  double? poseAlpha;
  double? tone;
  double? heat;
  double? wait;
  double? shown;
  double? baseTone;
}

class ParticleWave {
  ParticleWave({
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

class PointerState {
  PointerState({
    this.active = false,
    this.nx = 0,
    this.ny = 0,
    this.vx = 0,
    this.vy = 0,
    this.tiltX = 0,
    this.tiltY = 0,
    this.burst = 0,
    this.burstX = 0,
    this.burstY = 0,
    List<ParticleWave>? waves,
  }) : waves = waves ?? <ParticleWave>[];

  bool active;
  double nx;
  double ny;
  double vx;
  double vy;
  double tiltX;
  double tiltY;
  double burst;
  double burstX;
  double burstY;
  List<ParticleWave> waves;
}

class CustomFieldData {
  const CustomFieldData({
    required this.width,
    required this.height,
    required this.values,
    required this.label,
  });

  final int width;
  final int height;
  final Float32List values;
  final String label;
}

class ExportFile {
  const ExportFile({
    required this.filename,
    required this.language,
    required this.label,
    required this.code,
  });

  final String filename;
  final String language;
  final String label;
  final String code;
}

const List<PalettePreset> kPalettes = [
  PalettePreset(
    id: PaletteId.sagePaper,
    name: 'Sage Paper',
    background: '#F7FAF2',
    dotPrimary: '#445C46',
    dotSecondary: '#7B8B7B',
    accentBar: '#698468',
    accentBarActive: '#365836',
    inkText: '#1A211B',
  ),
  PalettePreset(
    id: PaletteId.carbonInk,
    name: 'Carbon Ink',
    background: '#F8F8F6',
    dotPrimary: '#1E2320',
    dotSecondary: '#6F7772',
    accentBar: '#3D4440',
    accentBarActive: '#141815',
    inkText: '#141815',
  ),
  PalettePreset(
    id: PaletteId.cobaltPrint,
    name: 'Cobalt Print',
    background: '#F4F7FA',
    dotPrimary: '#244A73',
    dotSecondary: '#6784A3',
    accentBar: '#3F6A96',
    accentBarActive: '#18375A',
    inkText: '#132438',
  ),
  PalettePreset(
    id: PaletteId.terracottaClay,
    name: 'Mineral Clay',
    background: '#FAF6F2',
    dotPrimary: '#6F4232',
    dotSecondary: '#A27866',
    accentBar: '#8D5B47',
    accentBarActive: '#5B3122',
    inkText: '#2A1B15',
  ),
];

const List<ArtPresetMeta> kArtPresets = [
  ArtPresetMeta(
    id: PresetId.topographicRipple,
    name: 'Topographic Ripple',
    category: 'Contour Etching · Elevation Map',
    summary:
        'Multi-peak elevation contour lines carved as razor-sharp square dots with rising harmonic ridge sweeps and tactile wave physics.',
    animationName: 'Contour ridge sweep · Peak pulse',
    introName: 'Elevation strata rise',
    recommendedShape: DotShape.square,
    recommendedSpacing: 5.5,
    recommendedDotScale: 0.82,
  ),
  ArtPresetMeta(
    id: PresetId.orbitalLattice,
    name: 'Orbital Lattice',
    category: 'Tilted Galaxy · Spiral Arms',
    summary:
        'Inclined logarithmic spiral disk with radiant core fade, delicate twinkling arm nodes, and spring-loaded orbital wave ripples.',
    animationName: 'Tilted disk orbit · Core wave',
    introName: 'Orbital swirl gather',
    recommendedShape: DotShape.square,
    recommendedSpacing: 5.5,
    recommendedDotScale: 0.82,
  ),
  ArtPresetMeta(
    id: PresetId.waveInterference,
    name: 'Wave Interference',
    category: 'Chladni Nodes · Standing Waves',
    summary:
        'Three-source acoustic superposition forming crisp high-contrast nodal rings and airy harmonic pockets across the frame.',
    animationName: 'Standing wave breathe · Node glow',
    introName: 'Three-node convergence',
    recommendedShape: DotShape.square,
    recommendedSpacing: 5.5,
    recommendedDotScale: 0.82,
  ),
  ArtPresetMeta(
    id: PresetId.constellationFlow,
    name: 'Constellation Flow',
    category: 'Silk Ribbons · Harmonic Stream',
    summary:
        'Delicate calligraphic vector ribbons traced in crisp micro-squares with airy negative space and luminous drifting pulse waves.',
    animationName: 'Ribbon drift · Light stream',
    introName: 'Streams sweep from margins',
    recommendedShape: DotShape.square,
    recommendedSpacing: 5.5,
    recommendedDotScale: 0.8,
  ),
  ArtPresetMeta(
    id: PresetId.voronoiStipple,
    name: 'Cellular Stipple',
    category: 'Voronoi Membranes · Mineral Etch',
    summary:
        'Crisp cellular distance walls and seed stars inspired by botanical leaf venation, reacting with heat shift and expanding tap rings.',
    animationName: 'Facet breathe · Mineral pulse',
    introName: 'Cell facets burst & lock',
    recommendedShape: DotShape.square,
    recommendedSpacing: 5.5,
    recommendedDotScale: 0.82,
  ),
];

const ArtConfig kDefaultConfig = ArtConfig(
  preset: PresetId.topographicRipple,
  palette: PaletteId.sagePaper,
  background: '#F7FAF2',
  dotPrimary: '#445C46',
  dotSecondary: '#7B8B7B',
  dotShape: DotShape.square,
  spacing: 5.5,
  density: 1.0,
  qualityCap: QualityCap.balanced,
  dotScale: 0.78,
  dispersal: 0.0,
  contrast: 1.08,
  invert: false,
  mirrorSide: MirrorSide.off,
  mirrorOpacity: 0.55,
  depth3d: 0.38,
  tilt3d: true,
  touchRadius: 110.0,
  touchStrength: 1.35,
  touchMode: TouchMode.repel,
  touchReaction: TouchReaction.wave,
  springStiffness: 0.08,
  waveSpeed: 0.0,
  seed: 4219,
  playing: true,
  showOverlayMockup: false,
);
