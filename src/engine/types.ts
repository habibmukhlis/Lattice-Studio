export type PresetId =
  | 'topographic-ripple'
  | 'orbital-lattice'
  | 'wave-interference'
  | 'constellation-flow'
  | 'voronoi-stipple';

export type TouchMode = 'repel' | 'attract' | 'scatter';
export type TouchReaction = 'wave' | 'ripple' | 'pulse' | 'scatter';
export type MirrorSide = 'off' | 'bottom' | 'top' | 'left' | 'right';

export const TOUCH_MODE_OPTIONS: Array<{ id: TouchMode; label: string; hint: string }> = [
  { id: 'repel', label: 'Repel', hint: 'Clean radial push with heat shift on hover or drag.' },
  { id: 'attract', label: 'Attract', hint: 'Draws dots gently toward the pointer with warm highlight.' },
  { id: 'scatter', label: 'Scatter', hint: 'Adds swirling jitter and drag momentum along the wake.' },
];

export const TOUCH_REACTION_OPTIONS: Array<{ id: TouchReaction; label: string; hint: string }> = [
  { id: 'wave', label: 'Wave', hint: 'Clean expanding ring wave and heat shift matching Braille art.' },
  { id: 'ripple', label: 'Ripple', hint: 'Harmonic double-echo water ripples radiating outward.' },
  { id: 'pulse', label: 'Pulse', hint: 'Soft radial lift and bloom glow without scattering dots.' },
  { id: 'scatter', label: 'Scatter', hint: 'Energetic randomized burst dispersal on tap or click.' },
];

export type DotShape =
  | 'circle'
  | 'square'
  | 'diamond'
  | 'ring'
  | 'cross'
  | 'triangle'
  | 'line'
  | 'star';

export interface ParticleShapeMeta {
  id: DotShape;
  label: string;
}

export const PARTICLE_SHAPES: ParticleShapeMeta[] = [
  { id: 'square', label: 'Square' },
  { id: 'circle', label: 'Dots' },
  { id: 'diamond', label: 'Diamond' },
  { id: 'ring', label: 'Ring' },
  { id: 'cross', label: 'Cross' },
  { id: 'triangle', label: 'Triangle' },
  { id: 'line', label: 'Dash' },
  { id: 'star', label: 'Star' },
];

export type RenderStyle = 'matrix' | 'dispersed' | 'interactive';

export type ExportFormat = 'compose' | 'xml' | 'html' | 'react' | 'dart' | 'svg' | 'txt';

export type StageFrame = 'phone' | 'square' | 'wide';

export type QualityCap = 'low' | 'balanced' | 'high';

export const QUALITY_CAP_LIMITS: Record<QualityCap, number> = {
  low: 6000,
  balanced: 12000,
  high: 24000,
};

export const QUALITY_CAP_OPTIONS: Array<{ id: QualityCap; label: string; cap: number }> = [
  { id: 'low', label: 'Low', cap: QUALITY_CAP_LIMITS.low },
  { id: 'balanced', label: 'Balanced', cap: QUALITY_CAP_LIMITS.balanced },
  { id: 'high', label: 'High', cap: QUALITY_CAP_LIMITS.high },
];

export type PaletteId = 'sage-paper' | 'carbon-ink' | 'cobalt-print' | 'terracotta-clay';

export interface PalettePreset {
  id: PaletteId;
  name: string;
  background: string;
  dotPrimary: string;
  dotSecondary: string;
  accentBar: string;
  accentBarActive: string;
  inkText: string;
}

export interface ArtPresetMeta {
  id: PresetId;
  name: string;
  category: string;
  summary: string;
  animationName: string;
  introName: string;
  recommendedShape: DotShape;
  recommendedSpacing: number;
  recommendedDotScale: number;
}

export interface ArtConfig {
  preset: PresetId;
  palette: PaletteId;
  background: string;
  dotPrimary: string;
  dotSecondary: string;
  dotShape: DotShape;
  spacing: number; // Base grid spacing in logical px (4..14)
  density: number; // Particle sampling density multiplier (0.25..2.4)
  qualityCap: QualityCap; // Max particle budget (low=6k, balanced=12k, high=24k)
  dotScale: number; // Max dot radius ratio (0.3..1.05)
  dispersal: number; // 0 = ordered matrix, 1 = organic scattered point cloud
  contrast: number; // Density curve contrast (0.6..1.8)
  invert: boolean; // Global dark/light negative inversion
  mirrorSide: MirrorSide; // Reflection / mirror placement side
  mirrorOpacity: number; // Reflection intensity (0.2..1.0)
  depth3d: number; // 3D relief & perspective depth intensity (0..1)
  tilt3d: boolean; // Interactive pointer-driven 3D parallax tilt
  touchRadius: number; // Interaction radius in logical px (40..220)
  touchStrength: number; // Force multiplier (0.3..2.5)
  touchMode: TouchMode;
  touchReaction: TouchReaction;
  springStiffness: number; // Return spring stiffness (0.02..0.22)
  waveSpeed: number; // Idle animation amount mapped to 0..100 slider (0..2.0; 0 = static)
  seed: number;
  playing: boolean;
  showOverlayMockup: boolean;
}

export interface Particle {
  /** Ordered halftone grid rest position (normalized -1..1) */
  baseX: number;
  baseY: number;
  /** Organic dispersed rest offset (normalized) */
  scatterX: number;
  scatterY: number;
  /** Current dynamic displacement offset (normalized) */
  offsetX: number;
  offsetY: number;
  /** Velocity (normalized per second) */
  vx: number;
  vy: number;
  /** Density intensity 0..1 */
  density: number;
  /** Deterministic per-particle random phase & jitter */
  phase: number;
  jitter: number;
  /** 0..1 blend weight for primary vs secondary tint */
  tintMix: number;
  /** Normalized elevation height (-0.2..1) for 3D relief projection */
  baseZ: number;
  /** Dynamic z-axis ripple displacement */
  offsetZ: number;
  /** Velocity along z-axis */
  vz: number;
  /** Estimated local surface normal X/Y for directional 3D lighting */
  normalX: number;
  normalY: number;
  /** Relative size factor for dispersed grain */
  grainScale: number;
  /** Posed target position & tone computed by choreography layer */
  poseX?: number;
  poseY?: number;
  poseAlpha?: number;
  tone?: number;
  /** Touch heat color shift 0..1+ (shifts ink <-> accent like DotArtView) */
  heat?: number;
  /** Entrance stagger wait time (seconds) and reveal opacity 0..1 */
  wait?: number;
  shown?: number;
  /** Base 0..1 tone before animation/heat */
  baseTone?: number;
}

export interface ParticleWave {
  /** Normalized center (-1..1) */
  x: number;
  y: number;
  power: number;
  /** Normalized expanding radius */
  radius: number;
}

export interface PointerState {
  active: boolean;
  /** Normalized coordinates (-1..1) matching stage dimensions */
  nx: number;
  ny: number;
  /** Pointer velocity in normalized units per second */
  vx: number;
  vy: number;
  /** Damped global 3D parallax tilt (-1..1) */
  tiltX: number;
  tiltY: number;
  /** Pulse burst strength 0..1 triggered on click/tap */
  burst: number;
  burstX: number;
  burstY: number;
  /** Active expanding shockwave rings launched by taps/clicks or idle impulses */
  waves?: ParticleWave[];
}

export interface ImageProcessOptions {
  maxDim?: number;
  invert?: boolean;
  edgeBoost?: number; // 0..1 Sobel detail enhancement
  autoContrast?: boolean;
}

export interface CustomDesign {
  id: string;
  name: string;
  createdAt: number;
  /** Compact PNG data URL storing the drawn or imported artwork */
  dataUrl: string;
  width: number;
  height: number;
  /** Source kind so Braille .txt imports keep lossless dot fidelity */
  kind?: 'sketch' | 'image' | 'braille';
  /** Original Unicode Braille text when kind === 'braille' */
  brailleText?: string;
}

export interface CustomFieldData {
  width: number;
  height: number;
  /** Row-major luminance density array 0..1 */
  values: Float32Array;
  label: string;
}

export interface ExportFile {
  filename: string;
  language: 'kotlin' | 'xml' | 'html' | 'tsx' | 'dart' | 'svg' | 'txt';
  label: string;
  code: string;
}

export const PALETTES: PalettePreset[] = [
  {
    id: 'sage-paper',
    name: 'Sage Paper',
    background: '#F7FAF2',
    dotPrimary: '#445C46',
    dotSecondary: '#7B8B7B',
    accentBar: '#698468',
    accentBarActive: '#365836',
    inkText: '#1A211B',
  },
  {
    id: 'carbon-ink',
    name: 'Carbon Ink',
    background: '#F8F8F6',
    dotPrimary: '#1E2320',
    dotSecondary: '#6F7772',
    accentBar: '#3D4440',
    accentBarActive: '#141815',
    inkText: '#141815',
  },
  {
    id: 'cobalt-print',
    name: 'Cobalt Print',
    background: '#F4F7FA',
    dotPrimary: '#244A73',
    dotSecondary: '#6784A3',
    accentBar: '#3F6A96',
    accentBarActive: '#18375A',
    inkText: '#132438',
  },
  {
    id: 'terracotta-clay',
    name: 'Mineral Clay',
    background: '#FAF6F2',
    dotPrimary: '#6F4232',
    dotSecondary: '#A27866',
    accentBar: '#8D5B47',
    accentBarActive: '#5B3122',
    inkText: '#2A1B15',
  },
];

export const ART_PRESETS: ArtPresetMeta[] = [
  {
    id: 'topographic-ripple',
    name: 'Topographic Ripple',
    category: 'Contour Etching · Elevation Map',
    summary: 'Multi-peak elevation contour lines carved as razor-sharp square dots with rising harmonic ridge sweeps and tactile wave physics.',
    animationName: 'Contour ridge sweep · Peak pulse',
    introName: 'Elevation strata rise',
    recommendedShape: 'square',
    recommendedSpacing: 5.5,
    recommendedDotScale: 0.82,
  },
  {
    id: 'orbital-lattice',
    name: 'Orbital Lattice',
    category: 'Tilted Galaxy · Spiral Arms',
    summary: 'Inclined logarithmic spiral disk with radiant core fade, delicate twinkling arm nodes, and spring-loaded orbital wave ripples.',
    animationName: 'Tilted disk orbit · Core wave',
    introName: 'Orbital swirl gather',
    recommendedShape: 'square',
    recommendedSpacing: 5.5,
    recommendedDotScale: 0.82,
  },
  {
    id: 'wave-interference',
    name: 'Wave Interference',
    category: 'Chladni Nodes · Standing Waves',
    summary: 'Three-source acoustic superposition forming crisp high-contrast nodal rings and airy harmonic pockets across the frame.',
    animationName: 'Standing wave breathe · Node glow',
    introName: 'Three-node convergence',
    recommendedShape: 'square',
    recommendedSpacing: 5.5,
    recommendedDotScale: 0.82,
  },
  {
    id: 'constellation-flow',
    name: 'Constellation Flow',
    category: 'Silk Ribbons · Harmonic Stream',
    summary: 'Delicate calligraphic vector ribbons traced in crisp micro-squares with airy negative space and luminous drifting pulse waves.',
    animationName: 'Ribbon drift · Light stream',
    introName: 'Streams sweep from margins',
    recommendedShape: 'square',
    recommendedSpacing: 5.5,
    recommendedDotScale: 0.8,
  },
  {
    id: 'voronoi-stipple',
    name: 'Cellular Stipple',
    category: 'Voronoi Membranes · Mineral Etch',
    summary: 'Crisp cellular distance walls and seed stars inspired by botanical leaf venation, reacting with heat shift and expanding tap rings.',
    animationName: 'Facet breathe · Mineral pulse',
    introName: 'Cell facets burst & lock',
    recommendedShape: 'square',
    recommendedSpacing: 5.5,
    recommendedDotScale: 0.82,
  },
];

export const DEFAULT_CONFIG: ArtConfig = {
  preset: 'topographic-ripple',
  palette: 'sage-paper',
  background: '#F7FAF2',
  dotPrimary: '#445C46',
  dotSecondary: '#7B8B7B',
  dotShape: 'square',
  spacing: 5.5,
  density: 1.0,
  qualityCap: 'balanced',
  dotScale: 0.78,
  dispersal: 0,
  contrast: 1.08,
  invert: false,
  mirrorSide: 'off',
  mirrorOpacity: 0.55,
  depth3d: 0.38,
  tilt3d: true,
  touchRadius: 110,
  touchStrength: 1.35,
  touchMode: 'repel',
  touchReaction: 'wave',
  springStiffness: 0.08,
  waveSpeed: 0,
  seed: 4219,
  playing: true,
  showOverlayMockup: false,
};

export const WEEKLY_BARS = [
  { day: 'M', ratio: 0.82, active: false },
  { day: 'T', ratio: 0.81, active: false },
  { day: 'W', ratio: 0.44, active: true },
  { day: 'T', ratio: 0.41, active: false },
  { day: 'F', ratio: 0.0, active: false },
  { day: 'S', ratio: 0.0, active: false },
  { day: 'S', ratio: 0.0, active: false },
];
