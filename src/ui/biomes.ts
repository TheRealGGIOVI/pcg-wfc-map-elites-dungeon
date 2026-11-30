export type BiomeId = 'crypt' | 'atlantis' | 'agartha' | 'caldera';

export type RgbStop = readonly [number, number, number];

export interface BiomeTheme {
  id: BiomeId;
  name: string;
  shortLabel: string;
  stamp: string;
  swatchColor: string;
  parchmentBg: string;
  gridLine: string;
  rockBase: string;
  rockInk: string;
  rockAccent: string;
  floorChamber: string;
  floorCorridor: string;
  floorSeam: string;
  wallFill: string;
  wallBevel: string;
  wallShadow: string;
  pillarFill: string;
  pillarStroke: string;
  pillarHighlight: string;
  treasureTint: string;
  treasureTick: string;
  trapTint: string;
  isolatedTint: string;
  frameStroke: string;
  bracketStroke: string;
  pathKeyColor: string;
  pathExitColor: string;
  startColor: string;
  keyColor: string;
  keyStroke: string;
  exitUnlocked: string;
  exitLocked: string;
  exitFillUnlocked: string;
  exitFillLocked: string;
  trapPlate: string;
  trapBorder: string;
  trapWarn: string;
  trapLethal: string;
  relicBase: string;
  relicHighlight: string;
  relicGlint: string;
  sentinelBody: string;
  sentinelTrim: string;
  sentinelEye: string;
  explorerCloak: string;
  explorerHood: string;
  explorerLantern: string;
  boltOuter: string;
  boltCore: string;
  decorPrimary: string;
  decorSecondary: string;
  decorAccent: string;
  ambientColor: string;
  wfcLowRgb: RgbStop;
  wfcHighRgb: RgbStop;
  chartBg: string;
  chartWell: string;
  chartGrid: string;
  chartBorder: string;
  chartAxisText: string;
  chartEmptyCell: string;
  chartEmptyBorder: string;
  chartCurveColor: string;
  chartCurveFill: string;
  chartScatterTitle: string;
  heatmapStops: readonly [RgbStop, RgbStop, RgbStop, RgbStop];
}

export const BIOMES: Record<BiomeId, BiomeTheme> = {
  crypt: {
    id: 'crypt',
    name: 'Overgrown Crypt',
    shortLabel: 'Crypt',
    stamp: 'FOLIO I · OVERGROWN CRYPT',
    swatchColor: '#356648',
    parchmentBg: '#f2ebd9',
    gridLine: 'rgba(43, 38, 32, 0.06)',
    rockBase: '#e2d8c3',
    rockInk: 'rgba(43, 38, 32, 0.16)',
    rockAccent: 'rgba(53, 102, 72, 0.22)',
    floorChamber: '#fbf7ee',
    floorCorridor: '#f2ebdb',
    floorSeam: 'rgba(43, 38, 32, 0.07)',
    wallFill: '#2b251e',
    wallBevel: '#786c5c',
    wallShadow: 'rgba(31, 27, 22, 0.09)',
    pillarFill: '#d7ccb7',
    pillarStroke: '#231f1b',
    pillarHighlight: '#fbf7ee',
    treasureTint: 'rgba(184, 130, 29, 0.12)',
    treasureTick: '#b8821d',
    trapTint: 'rgba(184, 68, 42, 0.09)',
    isolatedTint: 'rgba(184, 68, 42, 0.24)',
    frameStroke: '#3a3228',
    bracketStroke: '#b8442a',
    pathKeyColor: '#b8821d',
    pathExitColor: '#2a6f56',
    startColor: '#24527a',
    keyColor: '#d49a2a',
    keyStroke: '#4a3107',
    exitUnlocked: '#2a6f56',
    exitLocked: '#6f3b62',
    exitFillUnlocked: '#d7ece2',
    exitFillLocked: '#eadce6',
    trapPlate: '#d8cdb8',
    trapBorder: '#595045',
    trapWarn: '#c98a1e',
    trapLethal: '#b8442a',
    relicBase: '#2a6f56',
    relicHighlight: '#63b092',
    relicGlint: '#fcf9f2',
    sentinelBody: '#b8442a',
    sentinelTrim: '#d49a2a',
    sentinelEye: '#fcf9f2',
    explorerCloak: '#24527a',
    explorerHood: '#fcf9f2',
    explorerLantern: '#f4d37e',
    boltOuter: '#24527a',
    boltCore: '#f4d37e',
    decorPrimary: '#356648',
    decorSecondary: '#558f65',
    decorAccent: '#e3b857',
    ambientColor: 'rgba(212, 154, 42, 0.42)',
    wfcLowRgb: [237, 214, 166],
    wfcHighRgb: [78, 115, 148],
    chartBg: '#f6f1e6',
    chartWell: '#fcf9f2',
    chartGrid: '#ebe3d3',
    chartBorder: '#cfc3ae',
    chartAxisText: '#4a4238',
    chartEmptyCell: '#eae2d1',
    chartEmptyBorder: '#d7ccb8',
    chartCurveColor: '#2a6f56',
    chartCurveFill: 'rgba(42, 111, 86, 0.14)',
    chartScatterTitle: '#24527a',
    heatmapStops: [
      [238, 226, 188],
      [223, 160, 60],
      [196, 75, 44],
      [122, 30, 36]
    ]
  },

  atlantis: {
    id: 'atlantis',
    name: 'Sunken Atlantis',
    shortLabel: 'Atlantis',
    stamp: 'FOLIO II · SUNKEN ATLANTIS',
    swatchColor: '#1f7a6e',
    parchmentBg: '#e4eff0',
    gridLine: 'rgba(24, 61, 78, 0.07)',
    rockBase: '#bfd5da',
    rockInk: 'rgba(24, 61, 78, 0.22)',
    rockAccent: 'rgba(214, 106, 84, 0.28)',
    floorChamber: '#f2f9f9',
    floorCorridor: '#e2eff1',
    floorSeam: 'rgba(24, 61, 78, 0.08)',
    wallFill: '#183d4e',
    wallBevel: '#6393a3',
    wallShadow: 'rgba(21, 41, 51, 0.10)',
    pillarFill: '#dcebed',
    pillarStroke: '#152933',
    pillarHighlight: '#ffffff',
    treasureTint: 'rgba(214, 154, 42, 0.12)',
    treasureTick: '#b88224',
    trapTint: 'rgba(200, 90, 68, 0.10)',
    isolatedTint: 'rgba(200, 90, 68, 0.24)',
    frameStroke: '#1e4252',
    bracketStroke: '#c85a44',
    pathKeyColor: '#b88224',
    pathExitColor: '#1f7a6e',
    startColor: '#1b6575',
    keyColor: '#d9a434',
    keyStroke: '#4a3308',
    exitUnlocked: '#1f7a6e',
    exitLocked: '#5c4973',
    exitFillUnlocked: '#d6eee9',
    exitFillLocked: '#e5e0ec',
    trapPlate: '#c9dcdf',
    trapBorder: '#3b5b66',
    trapWarn: '#d49a2a',
    trapLethal: '#c85a44',
    relicBase: '#1f7a6e',
    relicHighlight: '#6ec4b4',
    relicGlint: '#f8fbfb',
    sentinelBody: '#c85a44',
    sentinelTrim: '#d9a434',
    sentinelEye: '#f8fbfb',
    explorerCloak: '#1b6575',
    explorerHood: '#f8fbfb',
    explorerLantern: '#f2d06b',
    boltOuter: '#1b6575',
    boltCore: '#8ee3d7',
    decorPrimary: '#23746d',
    decorSecondary: '#4aa396',
    decorAccent: '#d66a54',
    ambientColor: 'rgba(74, 163, 150, 0.40)',
    wfcLowRgb: [204, 232, 228],
    wfcHighRgb: [39, 98, 122],
    chartBg: '#edf4f5',
    chartWell: '#f8fbfb',
    chartGrid: '#dce8ea',
    chartBorder: '#b8cfd4',
    chartAxisText: '#2c4d59',
    chartEmptyCell: '#deeaec',
    chartEmptyBorder: '#c2d7dc',
    chartCurveColor: '#1f7a6e',
    chartCurveFill: 'rgba(31, 122, 110, 0.15)',
    chartScatterTitle: '#1b6575',
    heatmapStops: [
      [226, 240, 239],
      [112, 191, 178],
      [35, 116, 124],
      [23, 55, 94]
    ]
  },

  agartha: {
    id: 'agartha',
    name: 'Hollow Agartha',
    shortLabel: 'Agartha',
    stamp: 'FOLIO III · HOLLOW AGARTHA',
    swatchColor: '#7f4f94',
    parchmentBg: '#eee8de',
    gridLine: 'rgba(62, 47, 71, 0.06)',
    rockBase: '#d6cdc2',
    rockInk: 'rgba(62, 47, 71, 0.19)',
    rockAccent: 'rgba(127, 79, 148, 0.25)',
    floorChamber: '#f9f5ed',
    floorCorridor: '#ebe4d8',
    floorSeam: 'rgba(62, 47, 71, 0.07)',
    wallFill: '#34273b',
    wallBevel: '#8b7694',
    wallShadow: 'rgba(36, 28, 40, 0.10)',
    pillarFill: '#cbbbd4',
    pillarStroke: '#241c28',
    pillarHighlight: '#f7eefc',
    treasureTint: 'rgba(189, 131, 28, 0.12)',
    treasureTick: '#bd831c',
    trapTint: 'rgba(176, 70, 56, 0.10)',
    isolatedTint: 'rgba(176, 70, 56, 0.24)',
    frameStroke: '#3e2f47',
    bracketStroke: '#7f4f94',
    pathKeyColor: '#bd831c',
    pathExitColor: '#2b755d',
    startColor: '#633d78',
    keyColor: '#d99e2b',
    keyStroke: '#4a3107',
    exitUnlocked: '#2b755d',
    exitLocked: '#7f4f94',
    exitFillUnlocked: '#d6ebe2',
    exitFillLocked: '#eadff0',
    trapPlate: '#d9cfc7',
    trapBorder: '#57465c',
    trapWarn: '#d19126',
    trapLethal: '#b04638',
    relicBase: '#2b755d',
    relicHighlight: '#67b598',
    relicGlint: '#faf7f1',
    sentinelBody: '#b04638',
    sentinelTrim: '#d99e2b',
    sentinelEye: '#faf7f1',
    explorerCloak: '#633d78',
    explorerHood: '#faf7f1',
    explorerLantern: '#f2cb66',
    boltOuter: '#633d78',
    boltCore: '#d5a8ec',
    decorPrimary: '#7f4f94',
    decorSecondary: '#3c8e73',
    decorAccent: '#d69b3a',
    ambientColor: 'rgba(214, 155, 58, 0.45)',
    wfcLowRgb: [232, 214, 179],
    wfcHighRgb: [110, 74, 133],
    chartBg: '#f3eee6',
    chartWell: '#faf7f1',
    chartGrid: '#e6dfd4',
    chartBorder: '#cfc3b8',
    chartAxisText: '#4c3d52',
    chartEmptyCell: '#e7e0d5',
    chartEmptyBorder: '#d2c7bc',
    chartCurveColor: '#2b755d',
    chartCurveFill: 'rgba(43, 117, 93, 0.14)',
    chartScatterTitle: '#633d78',
    heatmapStops: [
      [242, 232, 210],
      [214, 158, 66],
      [148, 86, 158],
      [79, 34, 96]
    ]
  },

  caldera: {
    id: 'caldera',
    name: 'Obsidian Caldera',
    shortLabel: 'Lava',
    stamp: 'FOLIO IV · OBSIDIAN CALDERA',
    swatchColor: '#c43d1d',
    parchmentBg: '#e9e0d6',
    gridLine: 'rgba(34, 25, 22, 0.07)',
    rockBase: '#3b322e',
    rockInk: 'rgba(24, 18, 16, 0.55)',
    rockAccent: '#e05822',
    floorChamber: '#efe6dc',
    floorCorridor: '#e2d5c9',
    floorSeam: 'rgba(34, 25, 22, 0.09)',
    wallFill: '#1f1715',
    wallBevel: '#a85531',
    wallShadow: 'rgba(25, 16, 14, 0.16)',
    pillarFill: '#4a3d38',
    pillarStroke: '#1a1210',
    pillarHighlight: '#d97836',
    treasureTint: 'rgba(204, 119, 24, 0.13)',
    treasureTick: '#cc7718',
    trapTint: 'rgba(196, 61, 29, 0.12)',
    isolatedTint: 'rgba(196, 61, 29, 0.28)',
    frameStroke: '#3d2a24',
    bracketStroke: '#c43d1d',
    pathKeyColor: '#b86814',
    pathExitColor: '#2b6b62',
    startColor: '#7c3822',
    keyColor: '#e09624',
    keyStroke: '#3d2306',
    exitUnlocked: '#2b6b62',
    exitLocked: '#75394f',
    exitFillUnlocked: '#d5e6e2',
    exitFillLocked: '#e8d7dc',
    trapPlate: '#cfc1b5',
    trapBorder: '#57423a',
    trapWarn: '#d9881c',
    trapLethal: '#c43d1d',
    relicBase: '#2b6b62',
    relicHighlight: '#67aba0',
    relicGlint: '#faf6f0',
    sentinelBody: '#c43d1d',
    sentinelTrim: '#f09e30',
    sentinelEye: '#faf6f0',
    explorerCloak: '#7c3822',
    explorerHood: '#faf6f0',
    explorerLantern: '#f7b948',
    boltOuter: '#7c3822',
    boltCore: '#f7b948',
    decorPrimary: '#e05822',
    decorSecondary: '#f5a638',
    decorAccent: '#7c3822',
    ambientColor: 'rgba(240, 128, 36, 0.55)',
    wfcLowRgb: [232, 198, 144],
    wfcHighRgb: [110, 65, 56],
    chartBg: '#f0e8df',
    chartWell: '#faf6f0',
    chartGrid: '#e3d7cc',
    chartBorder: '#cbbcb0',
    chartAxisText: '#473630',
    chartEmptyCell: '#e3d8cd',
    chartEmptyBorder: '#cbbcb0',
    chartCurveColor: '#2b6b62',
    chartCurveFill: 'rgba(43, 107, 98, 0.15)',
    chartScatterTitle: '#7c3822',
    heatmapStops: [
      [230, 214, 192],
      [224, 138, 44],
      [196, 61, 29],
      [77, 22, 20]
    ]
  }
};

export const BIOME_LIST: readonly BiomeTheme[] = [
  BIOMES.crypt,
  BIOMES.atlantis,
  BIOMES.agartha,
  BIOMES.caldera
];
