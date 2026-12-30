export type TimeframeKey = 'Weekly' | 'Daily' | '4h' | '1h' | '30min' | '15min' | '5min' | '2min';
export type ShortTfKey = '1w' | '1d' | '4h' | '1h' | '30m' | '15m' | '5m' | '2m';
export type PairKey = '1w1d' | '1d4h' | '1d1h' | '4h1h' | '4h30m' | '1h15m';
export type PeriodKey = '1d' | '5d' | '1m' | '3m' | '6m' | 'ytd' | '1y';
export type Grade = '' | 'A+' | 'A' | 'B' | 'C' | 'D' | 'E';

export type CanvasTheme = 'light' | 'tv_dark' | 'tv_hollow';
export type AppTheme = CanvasTheme | 'finviz';
export type LightPalette = 'Navy' | 'Black' | 'Forest Green';

export type PageId = 'routine' | 'sector' | 'glance' | 'perf' | 'ep' | 'breadth' | 'tracker';
export type LayoutMode = 'single' | 'multi' | 'quad';
export type ViewMode = 'scroll' | 'focus';
export type RoutineFilter = 'all' | 'lrs' | 'trs' | 'lwk' | 'rslead' | 'flagged' | 'rated';
export type GlanceFilterKey =
  | 'dc_bo'
  | 'dc_bd'
  | 'rs_lead'
  | 'rs_lag'
  | 'rsnh'
  | 'lrs'
  | 'trs'
  | 'lwk'
  | 'ep4'
  | 'rs_pos'
  | 'rs_neg';
export type GlanceFilterMode = 'any' | 'all';
export type SortKey = 'default' | 'perf1d' | 'perf1w' | 'perf1m' | 'rs' | 'score' | 'alpha';

export interface CandleColorPair {
  up: string;
  dn: string;
  matchVol: boolean;
  hollowUp: boolean;
}

export interface ThemeCandleColors {
  light: CandleColorPair;
  tv_dark: CandleColorPair;
  tv_hollow: CandleColorPair;
}

export interface ChartVisualConfig {
  theme: AppTheme;
  candleColors: ThemeCandleColors;
  showEpHve: boolean;
  showDonchian: boolean;
  showStructure: boolean;
  showVolume: boolean;
}

export interface OhlcvBar {
  time: number; // epoch ms
  label: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface StructureEvent {
  index: number;
  kind: '+BOS' | '-BOS' | '+CHoCH' | '-CHoCH';
  price: number;
}

export interface GapZone {
  startIndex: number;
  direction: 'up' | 'down';
  top: number;
  bottom: number;
}

export interface EpEvent {
  index: number;
  code: 9 | 4 | -4 | -9;
  pct: number;
  volume: number;
  rvol: number;
  label: string;
}

export interface HighVolEvent {
  index: number;
  volume: number;
  isHve: boolean;
  rvol: number;
  label: string;
}

export interface SwingPoint {
  index: number;
  kind: 'H' | 'L';
  price: number;
}

export interface TapeAnalysis {
  tf: TimeframeKey;
  chanLen: number;
  bars: OhlcvBar[];
  chanHi: Array<number | null>;
  chanLo: Array<number | null>;
  chanMid: Array<number | null>;
  volSma50: Array<number | null>;
  epEvents: EpEvent[];
  volEvents: HighVolEvent[];
  histMaxVol: number;
  hveIndex: number;
  structure: StructureEvent[];
  gaps: GapZone[];
  swings: SwingPoint[];
  lastClose: number;
  lastPosPct: number;
  isBreakout: boolean;
  isBreakdown: boolean;
  structSummary: string;
  gapSummary: string;
}

export interface PeriodPerf {
  startPx: number;
  chgPx: number;
  pct: number;
  startDate: string;
}

export interface SymbolRecord {
  sym: string;
  name: string;
  isEtf: boolean;
  stepId: string;
  sectorEtf: string;
  sectorName: string;
  lastPx: number;
  lastDate: string;
  setupLabel: string;
  rsMode: 'LRS' | 'TRS' | 'LWK' | 'LONG' | 'NEUTRAL';
  isLrs: boolean;
  isTrs: boolean;
  isLwk: boolean;
  isLong: boolean;
  rsLead: boolean;
  rsLag: boolean;
  rsNewHigh: boolean;
  rsVsSpy1m: number;
  rsRank: number;
  bkt: number;
  atr50: number;
  tapeScore: number;
  structStr: string;
  gapLabel: string;
  midStop1h: number | null;
  midTrail4h: number | null;
  riskPct: number | null;
  periods: Partial<Record<PeriodKey, PeriodPerf>>;
  chgFromOpen: number;
  volume: number;
  volumeM: number;
  closingRange: number;
  volBuzz: number;
  relVol: number;
  dollarVolM: number;
  marketCapB: number;
  perf1d: number;
  perf1w: number;
  perf1m: number;
  perf3m: number;
  perf6m: number;
  perfYtd: number;
  perf1y: number;
  run4wFromLow: number;
  epUp5d: number;
  epUp5dMax: number | null;
  epUp5dAgo: number | null;
  epUp5dDate: string;
  epUp5dRvol: number | null;
  epUp10d: number;
  epUp10dMax: number | null;
  epUp10dAgo: number | null;
  epUp10dDate: string;
  epUp10dRvol: number | null;
  epDn10d: number;
  epDn10dMin: number | null;
  epDn10dAgo: number | null;
  hasHveRecent: boolean;
}

export interface RoutineStep {
  stepNum: number;
  id: string;
  shortLabel: string;
  label: string;
  hint: string;
  kind: 'group' | 'stocks';
  symbols: string[];
  parentEtf?: string;
}

export interface HistoryDay {
  flagged: string[];
  ratings: Record<string, Grade>;
  updatedAt: string;
}

export interface RoutineState {
  flagged: string[];
  ratings: Record<string, Grade>;
  days: Record<string, HistoryDay>;
  notes?: Record<string, string>;
  coreSymbols?: string[];
}

export interface CustomWatchlist {
  id: string;
  name: string;
  symbols: string[];
  updatedAt: string;
}

export interface StreakMeta {
  streak: number;
  days10: number;
  isNewToday: boolean;
  prevGrade: Grade;
  upgraded: boolean;
}

export interface TreemapItem<T = unknown> {
  weight: number;
  payload: T;
}

export interface TreemapRect<T = unknown> {
  x: number;
  y: number;
  w: number;
  h: number;
  item: TreemapItem<T>;
}
