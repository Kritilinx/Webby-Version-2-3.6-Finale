export type ZoneId =
  | 'reception'
  | 'director'
  | 'workspace'
  | 'meeting'
  | 'research'
  | 'creative'
  | 'breakroom'
  | 'storage'
  | 'content_production';

export type LightingMood = 'morning' | 'golden';

export interface OfficeZoneInfo {
  id: ZoneId;
  code: string;
  name: string;
  department: string;
  description: string;
  accentColor: string;
  /** World space target the camera focuses on when inspecting this zone */
  focusTarget: [number, number, number];
  /** Relative zoom multiplier when focusing on this zone (1 = overview) */
  focusZoomMultiplier: number;
  /** Bounds for subtle hover/click floor hit pad */
  bounds: {
    center: [number, number, number];
    size: [number, number];
  };
  highlights: string[];
}

export const PALETTE = {
  // Architectural & Diorama Base
  backdropBg: '#ebe4d3',
  dioramaRim: '#c9935b',
  dioramaRimDark: '#a97442',
  wallWarmCream: '#f6ebd8',
  wallApricot: '#f3d4ad',
  wallTerracottaTrim: '#d89b6a',
  floorHoneyWood: '#dfb681',
  floorOakPlatform: '#cfa06b',
  porchSunnyYellow: '#ebc14b',

  // Woods
  lightWood: '#e7c697',
  warmOak: '#cf9b63',
  walnutWood: '#9e6f48',
  pergolaLimeWood: '#a8ca65',
  pergolaSageWood: '#8cb85c',

  // Cozy Pastels & Fabrics
  warmWhite: '#faf6ee',
  softBeige: '#e8dcc8',
  mutedGreen: '#7fb084',
  sageGreen: '#9cc29b',
  mossRug: '#a7c96f',
  softBlue: '#8eb6cc',
  skyBlue: '#a8cbe0',
  gentleOrange: '#e69b6c',
  apricotCushion: '#f2b88c',
  terracottaPot: '#c87653',
  wickerTan: '#c58f58',

  // Foliage
  leafBright: '#6bbd5b',
  leafMid: '#52a34b',
  leafDeep: '#3d853d',
  flowerPink: '#f0a6b3',
  flowerYellow: '#f5d261',
  soilBrown: '#6d4f3d',

  // Tech & Metals
  matteCharcoal: '#494542',
  softSlate: '#686b70',
  brushedBrass: '#d4b26a',
  ceramicWhite: '#fdfbf7',
  screenGlow: '#e7f4f2',
  warmLampGlow: '#ffe5a3',
} as const;

export const OFFICE_ZONES: OfficeZoneInfo[] = [
  {
    id: 'reception',
    code: 'A',
    name: 'Reception Area',
    department: 'Front Desk & Guest Welcome',
    description:
      'Sunlit entrance foyer with curved timber reception counter, visitor lounge bench, and welcoming greenery.',
    accentColor: '#7fb084',
    focusTarget: [-2.0, 0.7, 7.2],
    focusZoomMultiplier: 2.05,
    bounds: { center: [-2.0, 0.03, 7.3], size: [6.8, 6.2] },
    highlights: ['Curved reception desk', 'Visitor bench & side table', 'Entrance welcome step', 'Topiary planters'],
  },
  {
    id: 'director',
    code: 'B',
    name: 'Director Area',
    department: 'Executive Leadership',
    description:
      'Elevated oak platform featuring a rounded executive desk, dual-display workstation, plush armchair, and curated bookshelves.',
    accentColor: '#d9825b',
    focusTarget: [-9.5, 1.1, -6.5],
    focusZoomMultiplier: 2.0,
    bounds: { center: [-9.6, 0.27, -6.5], size: [7.6, 7.6] },
    highlights: ['Raised oak platform', 'Executive desk & ultrawide monitor', 'High-back armchair', 'Twin wall bookshelves'],
  },
  {
    id: 'workspace',
    code: 'C',
    name: 'Open Workspace',
    department: 'Core Engineering & Operations',
    description:
      'Spacious central pod of four rounded workstations beneath sunlit timber pergola beams, hanging globe lights, and trailing ivy.',
    accentColor: '#8eb6cc',
    focusTarget: [-0.3, 0.9, -4.0],
    focusZoomMultiplier: 1.85,
    bounds: { center: [-0.3, 0.03, -3.6], size: [8.8, 10.6] },
    highlights: ['4 ergonomic workstations', 'Acoustic planter divider', 'Pergola beams & hanging lamps', 'Storage credenzas'],
  },
  {
    id: 'meeting',
    code: 'D',
    name: 'Meeting Room',
    department: 'Strategy & Reviews',
    description:
      'Windowed collaboration room with a rounded oval conference table, six pastel chairs, wall display, and project whiteboard.',
    accentColor: '#6ca3bd',
    focusTarget: [9.2, 1.0, -6.5],
    focusZoomMultiplier: 1.95,
    bounds: { center: [9.2, 0.03, -6.5], size: [7.8, 7.6] },
    highlights: ['Oval conference table', '6 cushioned chairs', 'Presentation display', 'Sticky-note whiteboard'],
  },
  {
    id: 'research',
    code: 'E',
    name: 'Research Corner',
    department: 'Knowledge & Prototyping',
    description:
      'Quiet library alcove lined with full-height bookcases, a dedicated research terminal, specimen shelves, and a reading pouf.',
    accentColor: '#c9935b',
    focusTarget: [-9.6, 0.9, 1.1],
    focusZoomMultiplier: 2.1,
    bounds: { center: [-9.7, 0.03, 1.1], size: [7.2, 6.0] },
    highlights: ['Library bookshelves', 'Research workstation', 'Labeled drawer cabinet', 'Cozy reading pouf'],
  },
  {
    id: 'creative',
    code: 'F',
    name: 'Creative Corner',
    department: 'Visual Design & Studio',
    description:
      'Bright studio desk equipped with dual art monitors, pen drawing tablet, studio speakers, color swatches, and an inspiration pinboard.',
    accentColor: '#e69b6c',
    focusTarget: [-9.8, 0.9, 7.5],
    focusZoomMultiplier: 2.1,
    bounds: { center: [-9.8, 0.03, 7.5], size: [7.2, 5.6] },
    highlights: ['Dual-screen design desk', 'Pen tablet & studio monitors', 'Wall moodboard', 'Blueprint flat-file'],
  },
  {
    id: 'breakroom',
    code: 'G',
    name: 'Break Room',
    department: 'Lounge & Refreshments',
    description:
      'Warm hospitality nook with curved wicker-and-cushion sofas, pebble coffee table, and a sage kitchenette with espresso machine.',
    accentColor: '#7fb084',
    focusTarget: [7.8, 0.9, 7.1],
    focusZoomMultiplier: 1.9,
    bounds: { center: [7.8, 0.03, 7.1], size: [10.6, 6.4] },
    highlights: ['Curved lounge sofas', 'Pebble coffee table', 'Kitchenette counter', 'Espresso coffee machine'],
  },
  {
    id: 'storage',
    code: 'H',
    name: 'Storage Area',
    department: 'Supplies & Archive',
    description:
      'Neatly organized utility bay stocked with pastel archive boxes, tall supply cabinets, paper reams, and a rolling studio cart.',
    accentColor: '#9c8b75',
    focusTarget: [9.4, 0.9, 0.6],
    focusZoomMultiplier: 2.1,
    bounds: { center: [9.4, 0.03, 0.6], size: [7.4, 5.0] },
    highlights: ['Open supply shelving', 'Pastel archive boxes', 'Tall utility cabinets', 'Rolling supply cart'],
  },
  {
    id: 'content_production',
    code: 'I',
    name: 'Content Production Room',
    department: 'Creative & Content Studio',
    description:
      'Dedicated East Wing editorial room housing the Content Manager station, three parallel Writer desks, a live brief task board, and a 4-seat quality review table.',
    accentColor: '#d4825a',
    focusTarget: [18.5, 0.9, -0.4],
    focusZoomMultiplier: 1.85,
    bounds: { center: [18.5, 0.03, 0.0], size: [8.6, 21.2] },
    highlights: [
      'Content Manager workstation',
      '3 parallel AI Writer desks',
      'Editorial task board & brief display',
      '4-seat Quality Review collaboration table',
    ],
  },
];
