import type { CustomWatchlist, Grade, SymbolRecord, TimeframeKey } from '../types';
import {
  ALL_ETF_SET,
  BASE_ROUTINE_STEPS,
  ETF_HOLDINGS_MAP,
  SECTOR_FULL_NAMES,
} from '../data/universe';
import { loadTapeBars } from './ohlcv';

export type BreadthAxisKey =
  | 'ticker'
  | 'chgFromOpen'
  | 'perf1d'
  | 'perf15m'
  | 'perf30m'
  | 'perf1h'
  | 'perf4h'
  | 'perf1w'
  | 'perf1m'
  | 'perf3m'
  | 'perf6m'
  | 'perfYtd'
  | 'perf1y'
  | 'closingRange'
  | 'volBuzz'
  | 'relVol'
  | 'volumeM'
  | 'dollarVolM'
  | 'marketCapB'
  | 'rsRank'
  | 'rsVsSpy1m'
  | 'tapeScore'
  | 'run4wFromLow'
  | 'atr50'
  | 'lastPx';

export type BreadthSizeKey =
  | 'marketCapB'
  | 'relVol'
  | 'volumeM'
  | 'dollarVolM'
  | 'volBuzz'
  | 'rsRank'
  | 'tapeScore'
  | 'absOpen'
  | 'abs1d'
  | 'uniform';

export type BreadthColorKey =
  | 'sector'
  | 'rsMode'
  | 'grade'
  | 'chgFromOpen'
  | 'perf1d'
  | 'perf15m'
  | 'perf30m'
  | 'perf1h'
  | 'perf4h'
  | 'perf1w'
  | 'perf1m'
  | 'perf3m'
  | 'perf6m'
  | 'perfYtd'
  | 'perf1y'
  | 'closingRange'
  | 'volBuzz'
  | 'relVol'
  | 'rsRank'
  | 'rsVsSpy1m';

export interface MetricOption<K extends string = string> {
  key: K;
  label: string;
  shortLabel: string;
  unit: 'pct' | 'num' | 'usd' | 'volM' | 'capB' | 'x' | 'idx';
  zeroCentered?: boolean;
}

export const BREADTH_AXIS_OPTIONS: Array<MetricOption<BreadthAxisKey>> = [
  { key: 'ticker', label: 'Ticker (A–Z)', shortLabel: 'Ticker', unit: 'idx' },
  { key: 'chgFromOpen', label: 'Change from Open %', shortLabel: 'Open %', unit: 'pct', zeroCentered: true },
  { key: 'perf1d', label: 'Change % (1D)', shortLabel: '1D %', unit: 'pct', zeroCentered: true },
  { key: 'perf15m', label: '15 Minute Performance', shortLabel: '15m %', unit: 'pct', zeroCentered: true },
  { key: 'perf30m', label: '30 Minute Performance', shortLabel: '30m %', unit: 'pct', zeroCentered: true },
  { key: 'perf1h', label: '1 Hour Performance', shortLabel: '1H %', unit: 'pct', zeroCentered: true },
  { key: 'perf4h', label: '4 Hour Performance', shortLabel: '4H %', unit: 'pct', zeroCentered: true },
  { key: 'perf1w', label: '1 Week Performance', shortLabel: '1W %', unit: 'pct', zeroCentered: true },
  { key: 'perf1m', label: '1 Month Performance', shortLabel: '1M %', unit: 'pct', zeroCentered: true },
  { key: 'perf3m', label: '3 Month Performance', shortLabel: '3M %', unit: 'pct', zeroCentered: true },
  { key: 'perf6m', label: '6 Month Performance', shortLabel: '6M %', unit: 'pct', zeroCentered: true },
  { key: 'perfYtd', label: 'Year to Date Performance', shortLabel: 'YTD %', unit: 'pct', zeroCentered: true },
  { key: 'perf1y', label: '1 Year Performance', shortLabel: '1Y %', unit: 'pct', zeroCentered: true },
  { key: 'closingRange', label: 'Closing Range %', shortLabel: 'Close Rng', unit: 'pct' },
  { key: 'volBuzz', label: 'Volume Buzz %', shortLabel: 'Vol Buzz', unit: 'pct', zeroCentered: true },
  { key: 'relVol', label: 'Relative Volume (x)', shortLabel: 'Rel Vol', unit: 'x' },
  { key: 'volumeM', label: 'Volume (Millions)', shortLabel: 'Vol (M)', unit: 'volM' },
  { key: 'dollarVolM', label: 'Dollar Volume ($M)', shortLabel: '$ Vol', unit: 'volM' },
  { key: 'marketCapB', label: 'Market Capitalization ($B)', shortLabel: 'Mkt Cap', unit: 'capB' },
  { key: 'rsRank', label: 'RS Rank (1–99)', shortLabel: 'RS Rank', unit: 'num' },
  { key: 'rsVsSpy1m', label: 'RS vs SPY (1M %)', shortLabel: 'RS vs SPY', unit: 'pct', zeroCentered: true },
  { key: 'tapeScore', label: 'Tape Score', shortLabel: 'Score', unit: 'num' },
  { key: 'run4wFromLow', label: '4-Week Run from Low %', shortLabel: '4W Run', unit: 'pct' },
  { key: 'atr50', label: 'ATR50 Ratio', shortLabel: 'ATR50', unit: 'x' },
  { key: 'lastPx', label: 'Price ($)', shortLabel: 'Price', unit: 'usd' },
];

export const BREADTH_Y_AXIS_OPTIONS = BREADTH_AXIS_OPTIONS.filter((o) => o.key !== 'ticker');

export const BREADTH_SIZE_OPTIONS: Array<{ key: BreadthSizeKey; label: string }> = [
  { key: 'marketCapB', label: 'Market Capitalization' },
  { key: 'relVol', label: 'Relative Volume' },
  { key: 'volumeM', label: 'Volume (Millions)' },
  { key: 'dollarVolM', label: 'Dollar Volume ($M)' },
  { key: 'volBuzz', label: 'Volume Buzz %' },
  { key: 'rsRank', label: 'RS Rank' },
  { key: 'tapeScore', label: 'Tape Score' },
  { key: 'absOpen', label: '|Change from Open %|' },
  { key: 'abs1d', label: '|1D Change %|' },
  { key: 'uniform', label: 'Uniform Size' },
];

export const BREADTH_COLOR_OPTIONS: Array<{
  key: BreadthColorKey;
  label: string;
  kind: 'categorical' | 'diverging' | 'sequential';
}> = [
  { key: 'sector', label: 'Sector', kind: 'categorical' },
  { key: 'rsMode', label: 'Setup / RS Mode', kind: 'categorical' },
  { key: 'grade', label: 'Routine Grade', kind: 'categorical' },
  { key: 'chgFromOpen', label: 'Change from Open %', kind: 'diverging' },
  { key: 'perf1d', label: 'Change % (1D)', kind: 'diverging' },
  { key: 'perf15m', label: '15 Minute Performance', kind: 'diverging' },
  { key: 'perf30m', label: '30 Minute Performance', kind: 'diverging' },
  { key: 'perf1h', label: '1 Hour Performance', kind: 'diverging' },
  { key: 'perf4h', label: '4 Hour Performance', kind: 'diverging' },
  { key: 'perf1w', label: '1 Week Performance', kind: 'diverging' },
  { key: 'perf1m', label: '1 Month Performance', kind: 'diverging' },
  { key: 'perf3m', label: '3 Month Performance', kind: 'diverging' },
  { key: 'perf6m', label: '6 Month Performance', kind: 'diverging' },
  { key: 'perfYtd', label: 'Year to Date Performance', kind: 'diverging' },
  { key: 'perf1y', label: '1 Year Performance', kind: 'diverging' },
  { key: 'closingRange', label: 'Closing Range %', kind: 'sequential' },
  { key: 'volBuzz', label: 'Volume Buzz %', kind: 'diverging' },
  { key: 'relVol', label: 'Relative Volume', kind: 'sequential' },
  { key: 'rsRank', label: 'RS Rank', kind: 'sequential' },
  { key: 'rsVsSpy1m', label: 'RS vs SPY (1M %)', kind: 'diverging' },
];

export interface BreadthPreset {
  id: string;
  label: string;
  xAxis: BreadthAxisKey;
  yAxis: BreadthAxisKey;
  sizeBy: BreadthSizeKey;
  colorBy: BreadthColorKey;
}

export const BREADTH_PRESETS: BreadthPreset[] = [
  {
    id: 'open_leaders',
    label: 'Intraday Open Leaders (Finviz)',
    xAxis: 'ticker',
    yAxis: 'chgFromOpen',
    sizeBy: 'marketCapB',
    colorBy: 'sector',
  },
  {
    id: 'rvol_1w_color',
    label: '1D Change · RelVol Size · 1W Heat',
    xAxis: 'ticker',
    yAxis: 'perf1d',
    sizeBy: 'relVol',
    colorBy: 'perf1w',
  },
  {
    id: 'volbuzz_vs_open',
    label: 'Volume Buzz vs Change from Open',
    xAxis: 'volBuzz',
    yAxis: 'chgFromOpen',
    sizeBy: 'dollarVolM',
    colorBy: 'sector',
  },
  {
    id: 'close_rng_vs_open',
    label: 'Closing Range vs Open %',
    xAxis: 'closingRange',
    yAxis: 'chgFromOpen',
    sizeBy: 'relVol',
    colorBy: 'perf1d',
  },
  {
    id: 'rs_vs_1m',
    label: 'RS Rank vs 1M Momentum',
    xAxis: 'rsRank',
    yAxis: 'perf1m',
    sizeBy: 'marketCapB',
    colorBy: 'rsMode',
  },
  {
    id: '1w_vs_1m',
    label: '1W vs 1M Rotation Map',
    xAxis: 'perf1w',
    yAxis: 'perf1m',
    sizeBy: 'marketCapB',
    colorBy: 'sector',
  },
  {
    id: 'rs_vs_1y',
    label: 'RS Rank vs 1Y Trend Leaders',
    xAxis: 'rsRank',
    yAxis: 'perf1y',
    sizeBy: 'marketCapB',
    colorBy: 'perf1m',
  },
];

// Finviz-inspired high-contrast sector palette
export const FINVIZ_SECTOR_COLORS: Record<string, string> = {
  Technology: '#9B6BFF',
  'Communication Services': '#34C789',
  'Consumer Cyclical': '#F29938',
  Industrials: '#38B2AC',
  'Consumer Defensive': '#E5538B',
  Healthcare: '#84CC16',
  'Basic Materials': '#A78BFA',
  Utilities: '#22C55E',
  Energy: '#EAB308',
  Financial: '#3B82F6',
  'Real Estate': '#F472B6',
  'Index / Broad ETF': '#60A5FA',
};

export const RS_MODE_COLORS: Record<string, string> = {
  LRS: '#10B981',
  TRS: '#3B82F6',
  LONG: '#22C55E',
  LWK: '#EF4444',
  NEUTRAL: '#64748B',
};

export const GRADE_COLORS: Record<string, string> = {
  'A+': '#16A34A',
  A: '#2563EB',
  B: '#F97316',
  C: '#8B5CF6',
  D: '#EF4444',
  E: '#991B1B',
  '': '#475569',
};

const INTRADAY_PERF_CACHE = new Map<string, number>();

function getIntradayReturn(sym: string, tf: TimeframeKey): number {
  const key = `${sym}::${tf}`;
  const hit = INTRADAY_PERF_CACHE.get(key);
  if (hit !== undefined) return hit;
  const bars = loadTapeBars(sym, tf);
  let pct = 0;
  if (bars.length >= 2) {
    const prev = bars[bars.length - 2].close;
    const cur = bars[bars.length - 1].close;
    if (prev > 0) pct = Math.round(((cur / prev) - 1) * 10000) / 100;
  }
  INTRADAY_PERF_CACHE.set(key, pct);
  return pct;
}

export function getMetricValue(
  rec: SymbolRecord,
  key: BreadthAxisKey | BreadthColorKey,
  alphaIdx = 0,
): number {
  switch (key) {
    case 'ticker':
      return alphaIdx;
    case 'chgFromOpen':
      return rec.chgFromOpen;
    case 'perf1d':
      return rec.perf1d;
    case 'perf15m':
      return getIntradayReturn(rec.sym, '15min');
    case 'perf30m':
      return getIntradayReturn(rec.sym, '30min');
    case 'perf1h':
      return getIntradayReturn(rec.sym, '1h');
    case 'perf4h':
      return getIntradayReturn(rec.sym, '4h');
    case 'perf1w':
      return rec.perf1w;
    case 'perf1m':
      return rec.perf1m;
    case 'perf3m':
      return rec.perf3m;
    case 'perf6m':
      return rec.perf6m;
    case 'perfYtd':
      return rec.perfYtd;
    case 'perf1y':
      return rec.perf1y;
    case 'closingRange':
      return rec.closingRange;
    case 'volBuzz':
      return rec.volBuzz;
    case 'relVol':
      return rec.relVol;
    case 'volumeM':
      return rec.volumeM;
    case 'dollarVolM':
      return rec.dollarVolM;
    case 'marketCapB':
      return rec.marketCapB;
    case 'rsRank':
      return rec.rsRank;
    case 'rsVsSpy1m':
      return rec.rsVsSpy1m;
    case 'tapeScore':
      return rec.tapeScore;
    case 'run4wFromLow':
      return rec.run4wFromLow;
    case 'atr50':
      return rec.atr50;
    case 'lastPx':
      return rec.lastPx;
    default:
      return rec.chgFromOpen;
  }
}

export function getSizeMetricValue(rec: SymbolRecord, sizeBy: BreadthSizeKey): number {
  switch (sizeBy) {
    case 'marketCapB':
      return Math.max(1, rec.marketCapB);
    case 'relVol':
      return Math.max(0.2, rec.relVol);
    case 'volumeM':
      return Math.max(0.1, rec.volumeM);
    case 'dollarVolM':
      return Math.max(1, rec.dollarVolM);
    case 'volBuzz':
      return Math.max(5, rec.volBuzz + 60);
    case 'rsRank':
      return Math.max(1, rec.rsRank);
    case 'tapeScore':
      return Math.max(1, rec.tapeScore + 20);
    case 'absOpen':
      return Math.max(0.15, Math.abs(rec.chgFromOpen));
    case 'abs1d':
      return Math.max(0.15, Math.abs(rec.perf1d));
    case 'uniform':
      return 1;
  }
}

export function formatMetricValue(val: number, key: BreadthAxisKey | BreadthColorKey): string {
  const opt = BREADTH_AXIS_OPTIONS.find((o) => o.key === key);
  if (!opt) return val.toFixed(1);
  if (opt.unit === 'pct') {
    if (opt.zeroCentered) {
      return `${val >= 0 ? '+' : ''}${val.toFixed(2)}%`;
    }
    return `${val.toFixed(0)}%`;
  }
  if (opt.unit === 'usd') return `$${val.toFixed(2)}`;
  if (opt.unit === 'volM') return `${val.toFixed(2)}M`;
  if (opt.unit === 'capB') return val >= 1000 ? `$${(val / 1000).toFixed(2)}T` : `$${val.toFixed(0)}B`;
  if (opt.unit === 'x') return `${val.toFixed(2)}x`;
  if (opt.unit === 'idx') return String(Math.round(val));
  return val.toFixed(0);
}

export interface UniverseOption {
  id: string;
  label: string;
  group: 'Broad' | 'Routine Steps' | 'Individual ETFs' | 'Watchlists';
}

export function buildBreadthUniverseOptions(
  watchlists: CustomWatchlist[],
  coreCount: number,
  flaggedCount: number,
): UniverseOption[] {
  const out: UniverseOption[] = [
    { id: 'step_qqq', label: 'QQQ (Nasdaq-100)', group: 'Broad' },
    { id: 'all_stocks', label: 'All Universe Stocks (500+)', group: 'Broad' },
    { id: 'all_etfs', label: 'All ETFs (Index + Sectors + Themes)', group: 'Broad' },
    { id: 'all_symbols', label: 'All Symbols (Stocks + ETFs)', group: 'Broad' },
    { id: 'step_index', label: '1. Index ETFs (15)', group: 'Routine Steps' },
    { id: 'step_spdr', label: '2. SPDR Sector ETFs (13)', group: 'Routine Steps' },
    { id: 'step_rsp', label: '3. RSP Equal-Weight ETFs (11)', group: 'Routine Steps' },
    { id: 'step_tech', label: '4. Tech & AI Theme ETFs (15)', group: 'Routine Steps' },
    { id: 'step_oef', label: '6. OEF S&P 100', group: 'Routine Steps' },
    { id: 'step_dia', label: '7. DIA 30', group: 'Routine Steps' },
    { id: 'step_mag7', label: '8. MAG7', group: 'Routine Steps' },
    { id: 'step_core', label: `9. Core Watchlist (${coreCount})`, group: 'Routine Steps' },
    { id: 'flagged', label: `★ Flagged (${flaggedCount})`, group: 'Routine Steps' },
  ];

  const etfKeys = [
    'SPY', 'RSP', 'QQQ', 'DIA', 'MAGS',
    'XLK', 'XLC', 'XLY', 'XLP', 'XLF', 'XLV', 'XLI', 'XLE', 'XLU', 'XLB', 'XLRE',
    'RSPC', 'RSPT', 'RSPD', 'RSPS', 'RSPF', 'RSPH', 'RSPN', 'RSPG', 'RSPU', 'RSPM', 'RSPR',
    'SMH', 'CIBR', 'IGV', 'AIQ', 'XBI', 'XRT', 'SKYY', 'WCLD', 'VGT', 'FTEC', 'FFTY', 'ARKK', 'FDN',
  ];
  for (const etf of etfKeys) {
    if (ETF_HOLDINGS_MAP[etf]?.length) {
      out.push({
        id: `etf:${etf}`,
        label: `${etf} — ${SECTOR_FULL_NAMES[etf] || etf} (${ETF_HOLDINGS_MAP[etf].length})`,
        group: 'Individual ETFs',
      });
    }
  }

  for (const wl of watchlists) {
    out.push({
      id: `wl:${wl.id}`,
      label: `${wl.name} (${wl.symbols.length})`,
      group: 'Watchlists',
    });
  }

  return out;
}

export function resolveBreadthUniverse(
  universeId: string,
  records: Record<string, SymbolRecord>,
  flaggedList: string[],
  coreSymbols: string[],
  watchlists: CustomWatchlist[],
): string[] {
  let raw: string[] = [];
  if (universeId === 'all_stocks') {
    raw = Object.values(records)
      .filter((r) => !r.isEtf)
      .map((r) => r.sym);
  } else if (universeId === 'all_etfs') {
    raw = Object.values(records)
      .filter((r) => r.isEtf || ALL_ETF_SET.has(r.sym))
      .map((r) => r.sym);
  } else if (universeId === 'all_symbols') {
    raw = Object.keys(records);
  } else if (universeId === 'step_core') {
    raw = coreSymbols.filter((s) => s in records);
  } else if (universeId === 'flagged') {
    raw = flaggedList.filter((s) => s in records);
  } else if (universeId.startsWith('wl:')) {
    const id = universeId.slice(3);
    const wl = watchlists.find((w) => w.id === id);
    raw = wl ? wl.symbols.filter((s) => s in records) : [];
  } else if (universeId.startsWith('etf:')) {
    const etf = universeId.slice(4);
    raw = (ETF_HOLDINGS_MAP[etf] || []).filter((s) => s in records);
  } else {
    const st = BASE_ROUTINE_STEPS.find((s) => s.id === universeId);
    raw = st ? st.symbols.filter((s) => s in records) : [];
  }

  return Array.from(new Set(raw)).sort((a, b) => a.localeCompare(b));
}

export function mapDivergingColor(val: number, maxAbs: number): string {
  const cap = Math.max(0.5, maxAbs);
  const t = Math.max(-1, Math.min(1, val / cap));
  if (Math.abs(t) < 0.06) return '#4B5563';
  if (t > 0) {
    // Muted slate-green -> vivid Finviz emerald (#22C55E)
    const r = Math.round(75 + (34 - 75) * t);
    const g = Math.round(105 + (197 - 105) * t);
    const b = Math.round(92 + (94 - 92) * t);
    return `rgb(${r}, ${g}, ${b})`;
  }
  const u = -t;
  // Muted slate-red -> vivid Finviz crimson (#EF4444)
  const r = Math.round(102 + (239 - 102) * u);
  const g = Math.round(76 + (68 - 76) * u);
  const b = Math.round(80 + (68 - 80) * u);
  return `rgb(${r}, ${g}, ${b})`;
}

export function mapSequentialColor(val: number, minVal: number, maxVal: number): string {
  const span = Math.max(1e-6, maxVal - minVal);
  const t = Math.max(0, Math.min(1, (val - minVal) / span));
  if (t < 0.5) {
    const u = t * 2;
    const r = Math.round(220 + (75 - 220) * u);
    const g = Math.round(68 + (85 - 68) * u);
    const b = Math.round(68 + (99 - 68) * u);
    return `rgb(${r}, ${g}, ${b})`;
  }
  const u = (t - 0.5) * 2;
  const r = Math.round(75 + (34 - 75) * u);
  const g = Math.round(85 + (197 - 85) * u);
  const b = Math.round(99 + (94 - 99) * u);
  return `rgb(${r}, ${g}, ${b})`;
}

export interface BubblePoint {
  sym: string;
  rec: SymbolRecord;
  alphaIdx: number;
  xVal: number;
  yVal: number;
  sizeVal: number;
  colorVal: number | string;
  fill: string;
  stroke: string;
  cx: number;
  cy: number;
  r: number;
}

export interface BreadthSummary {
  total: number;
  advancing: number;
  declining: number;
  advPct: number;
  posFromOpen: number;
  posFromOpenPct: number;
  avgClosingRange: number;
  medianVolBuzz: number;
  topLeader: { sym: string; val: number } | null;
  topLaggard: { sym: string; val: number } | null;
}

export interface BubbleLayoutResult {
  points: BubblePoint[];
  xDomain: [number, number];
  yDomain: [number, number];
  xTicks: number[];
  yTicks: number[];
  colorScaleMaxAbs: number;
  colorScaleRange: [number, number];
  summary: BreadthSummary;
  plotRect: { left: number; top: number; width: number; height: number };
}

function niceTicks(minV: number, maxV: number, count = 7): number[] {
  if (!Number.isFinite(minV) || !Number.isFinite(maxV) || maxV <= minV) {
    return [0];
  }
  const span = maxV - minV;
  const rawStep = span / Math.max(2, count);
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / mag;
  let niceNorm = 1;
  if (norm <= 1.2) niceNorm = 1;
  else if (norm <= 2.5) niceNorm = 2;
  else if (norm <= 5.5) niceNorm = 5;
  else niceNorm = 10;
  const step = niceNorm * mag;
  const start = Math.ceil(minV / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= maxV + step * 0.001; v += step) {
    ticks.push(Math.round(v * 1000) / 1000);
    if (ticks.length > 18) break;
  }
  return ticks;
}

export function computeBubbleLayout(params: {
  syms: string[];
  records: Record<string, SymbolRecord>;
  ratings: Record<string, Grade>;
  xAxis: BreadthAxisKey;
  yAxis: BreadthAxisKey;
  sizeBy: BreadthSizeKey;
  colorBy: BreadthColorKey;
  width: number;
  height: number;
  clampOutliers?: boolean;
}): BubbleLayoutResult {
  const { syms, records, ratings, xAxis, yAxis, sizeBy, colorBy, width, height, clampOutliers } =
    params;
  const plotRect = {
    left: 56,
    top: 22,
    width: Math.max(260, width - 82),
    height: Math.max(240, height - 62),
  };

  const valid = syms
    .map((sym, alphaIdx) => ({ sym, rec: records[sym], alphaIdx }))
    .filter((item): item is { sym: string; rec: SymbolRecord; alphaIdx: number } => Boolean(item.rec));

  if (!valid.length) {
    return {
      points: [],
      xDomain: [0, 10],
      yDomain: [-5, 5],
      xTicks: [0, 5, 10],
      yTicks: [-5, 0, 5],
      colorScaleMaxAbs: 5,
      colorScaleRange: [0, 100],
      summary: {
        total: 0,
        advancing: 0,
        declining: 0,
        advPct: 0,
        posFromOpen: 0,
        posFromOpenPct: 0,
        avgClosingRange: 0,
        medianVolBuzz: 0,
        topLeader: null,
        topLaggard: null,
      },
      plotRect,
    };
  }

  const rawItems = valid.map(({ sym, rec, alphaIdx }) => {
    const xVal = getMetricValue(rec, xAxis, alphaIdx + 1);
    const yVal = getMetricValue(rec, yAxis, alphaIdx + 1);
    const sizeVal = getSizeMetricValue(rec, sizeBy);
    return { sym, rec, alphaIdx, xVal, yVal, sizeVal };
  });

  // Compute summary breadth metrics
  let advancing = 0;
  let posFromOpen = 0;
  let crSum = 0;
  const vbVals: number[] = [];
  let topLeader: { sym: string; val: number } | null = null;
  let topLaggard: { sym: string; val: number } | null = null;

  for (const it of rawItems) {
    if (it.rec.perf1d >= 0) advancing++;
    if (it.rec.chgFromOpen >= 0) posFromOpen++;
    crSum += it.rec.closingRange;
    vbVals.push(it.rec.volBuzz);
    if (!topLeader || it.yVal > topLeader.val) topLeader = { sym: it.sym, val: it.yVal };
    if (!topLaggard || it.yVal < topLaggard.val) topLaggard = { sym: it.sym, val: it.yVal };
  }
  vbVals.sort((a, b) => a - b);
  const medianVolBuzz = vbVals[Math.floor(vbVals.length / 2)] ?? 0;
  const total = rawItems.length;

  const summary: BreadthSummary = {
    total,
    advancing,
    declining: total - advancing,
    advPct: Math.round((advancing / total) * 1000) / 10,
    posFromOpen,
    posFromOpenPct: Math.round((posFromOpen / total) * 1000) / 10,
    avgClosingRange: Math.round((crSum / total) * 10) / 10,
    medianVolBuzz: Math.round(medianVolBuzz * 10) / 10,
    topLeader,
    topLaggard,
  };

  // Axis domains (optional 2nd-98th percentile clamp for outlier resilience)
  const calcDomain = (vals: number[], isTicker: boolean): [number, number] => {
    if (isTicker) {
      return [0, Math.max(10, vals.length + 2)];
    }
    const sorted = [...vals].sort((a, b) => a - b);
    let lo = sorted[0];
    let hi = sorted[sorted.length - 1];
    if (clampOutliers && sorted.length >= 25) {
      lo = sorted[Math.floor(sorted.length * 0.02)];
      hi = sorted[Math.ceil(sorted.length * 0.98) - 1];
    }
    if (lo === hi) {
      lo -= 1;
      hi += 1;
    }
    const pad = (hi - lo) * 0.1;
    return [lo - pad, hi + pad];
  };

  const xDomain = calcDomain(
    rawItems.map((i) => i.xVal),
    xAxis === 'ticker',
  );
  const yDomain = calcDomain(
    rawItems.map((i) => i.yVal),
    false,
  );

  const xTicks = niceTicks(xDomain[0], xDomain[1], 10);
  const yTicks = niceTicks(yDomain[0], yDomain[1], 8);

  // Bubble radius scaling (sqrt scaling so bubble area ~ metric, matching Finviz)
  const sizeVals = rawItems.map((i) => i.sizeVal);
  const minSz = Math.min(...sizeVals);
  const maxSz = Math.max(...sizeVals);
  const densityScale = total > 240 ? 0.68 : total > 110 ? 0.85 : 1.0;
  const minR = 4.2 * densityScale;
  const maxR = (sizeBy === 'uniform' ? 9.5 : 31) * densityScale;

  // Color scale prep
  const colorMeta = BREADTH_COLOR_OPTIONS.find((c) => c.key === colorBy);
  let colorScaleMaxAbs = 9.9;
  let colorScaleRange: [number, number] = [0, 100];

  if (colorMeta && colorMeta.kind === 'diverging') {
    const absVals = rawItems.map((i) => Math.abs(getMetricValue(i.rec, colorBy, i.alphaIdx))).sort((a, b) => a - b);
    const p92 = absVals[Math.min(absVals.length - 1, Math.floor(absVals.length * 0.92))] || 3;
    colorScaleMaxAbs = Math.max(1.5, Math.ceil(p92 * 10) / 10);
  } else if (colorMeta && colorMeta.kind === 'sequential') {
    const vals = rawItems.map((i) => getMetricValue(i.rec, colorBy, i.alphaIdx));
    colorScaleRange = [Math.min(...vals), Math.max(...vals)];
    if (colorBy === 'closingRange' || colorBy === 'rsRank') {
      colorScaleRange = [0, 100];
    }
  }

  const xSpan = Math.max(1e-6, xDomain[1] - xDomain[0]);
  const ySpan = Math.max(1e-6, yDomain[1] - yDomain[0]);

  const points: BubblePoint[] = rawItems.map((it) => {
    const clampedX = Math.max(xDomain[0], Math.min(xDomain[1], it.xVal));
    const clampedY = Math.max(yDomain[0], Math.min(yDomain[1], it.yVal));
    const cx = plotRect.left + ((clampedX - xDomain[0]) / xSpan) * plotRect.width;
    const cy = plotRect.top + (1 - (clampedY - yDomain[0]) / ySpan) * plotRect.height;

    let r = minR;
    if (sizeBy === 'uniform' || maxSz <= minSz) {
      r = sizeBy === 'uniform' ? maxR : (minR + maxR) * 0.4;
    } else {
      const norm = (Math.sqrt(it.sizeVal) - Math.sqrt(minSz)) / Math.max(1e-6, Math.sqrt(maxSz) - Math.sqrt(minSz));
      r = minR + Math.max(0, Math.min(1, norm)) * (maxR - minR);
    }

    let fill = '#60A5FA';
    let colorVal: number | string = it.rec.sectorName;
    if (colorBy === 'sector') {
      colorVal = it.rec.sectorName;
      fill = FINVIZ_SECTOR_COLORS[it.rec.sectorName] || '#60A5FA';
    } else if (colorBy === 'rsMode') {
      colorVal = it.rec.rsMode;
      fill = RS_MODE_COLORS[it.rec.rsMode] || '#64748B';
    } else if (colorBy === 'grade') {
      const g = ratings[it.sym] || '';
      colorVal = g || 'Unrated';
      fill = GRADE_COLORS[g] || '#475569';
    } else if (colorMeta?.kind === 'diverging') {
      const cv = getMetricValue(it.rec, colorBy, it.alphaIdx);
      colorVal = cv;
      fill = mapDivergingColor(cv, colorScaleMaxAbs);
    } else {
      const cv = getMetricValue(it.rec, colorBy, it.alphaIdx);
      colorVal = cv;
      fill = mapSequentialColor(cv, colorScaleRange[0], colorScaleRange[1]);
    }

    return {
      sym: it.sym,
      rec: it.rec,
      alphaIdx: it.alphaIdx,
      xVal: it.xVal,
      yVal: it.yVal,
      sizeVal: it.sizeVal,
      colorVal,
      fill,
      stroke: 'rgba(255,255,255,0.62)',
      cx: Math.round(cx * 10) / 10,
      cy: Math.round(cy * 10) / 10,
      r: Math.round(r * 10) / 10,
    };
  });

  // Render larger bubbles first so smaller high-momentum bubbles stay hoverable on top
  points.sort((a, b) => b.r - a.r);

  return {
    points,
    xDomain,
    yDomain,
    xTicks,
    yTicks,
    colorScaleMaxAbs,
    colorScaleRange,
    summary,
    plotRect,
  };
}
