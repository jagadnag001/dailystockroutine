import type {
  GlanceFilterKey,
  GlanceFilterMode,
  SymbolRecord,
  TapeAnalysis,
  TimeframeKey,
} from '../types';
import { getTapeAnalysis } from './marketApi';

export interface GlanceFilterOption {
  key: GlanceFilterKey;
  label: string;
  title: string;
  tone: 'bull' | 'bear' | 'blue' | 'amber';
}

export const GLANCE_FILTER_OPTIONS: GlanceFilterOption[] = [
  {
    key: 'dc_bo',
    label: 'DC BO',
    title: 'Donchian Channel Breakout on active timeframe',
    tone: 'bull',
  },
  {
    key: 'dc_bd',
    label: 'DC BD',
    title: 'Donchian Channel Breakdown on active timeframe',
    tone: 'bear',
  },
  {
    key: 'rs_lead',
    label: 'RS Lead',
    title: 'Relative Strength Leader — outperforming SPY on 1M & 3M',
    tone: 'bull',
  },
  {
    key: 'rs_lag',
    label: 'Lag',
    title: 'Relative Strength Laggard — underperforming SPY on 1M & 3M',
    tone: 'bear',
  },
  {
    key: 'rsnh',
    label: 'RSNH',
    title: 'Relative Strength New High — RS line vs SPY at/near 3M peak',
    tone: 'bull',
  },
  {
    key: 'lrs',
    label: 'LRS',
    title: 'Leading Relative Strength setup',
    tone: 'bull',
  },
  {
    key: 'trs',
    label: 'TRS',
    title: 'Trending Relative Strength setup',
    tone: 'blue',
  },
  {
    key: 'lwk',
    label: 'LWK',
    title: 'Leading Weak / Breakdown setup',
    tone: 'bear',
  },
  {
    key: 'ep4',
    label: 'EP4',
    title: 'Episodic Pivot (+4% move in last 10D or active TF EP4/EP9)',
    tone: 'amber',
  },
  {
    key: 'rs_pos',
    label: '+RS',
    title: 'Outperforming SPY benchmark (1M return > SPY)',
    tone: 'bull',
  },
  {
    key: 'rs_neg',
    label: '-RS',
    title: 'Underperforming SPY benchmark (1M return < SPY)',
    tone: 'bear',
  },
];

export const VALID_GLANCE_FILTERS = new Set<GlanceFilterKey>(
  GLANCE_FILTER_OPTIONS.map((o) => o.key),
);

export type GlanceSignalMap = Record<GlanceFilterKey, boolean>;

/**
 * Evaluate all 11 CandleGlance filter predicates for a single symbol on the active timeframe.
 */
export function evaluateGlanceSignals(
  rec: SymbolRecord,
  analysis: TapeAnalysis | null,
  spyPerf1m: number,
  spyPerf3m: number,
): GlanceSignalMap {
  const isBenchmark = rec.sym.toUpperCase() === 'SPY';
  const rel1m = isBenchmark ? 0 : rec.perf1m - spyPerf1m;

  // Recent positive EP4/EP9 within the last 10 bars on the active timeframe OR daily 10D EP4 scanner
  let hasActiveTfEp = false;
  if (analysis && analysis.epEvents.length > 0) {
    const cutoff = Math.max(0, analysis.bars.length - 10);
    hasActiveTfEp = analysis.epEvents.some((ev) => ev.index >= cutoff && ev.code >= 4);
  }

  return {
    dc_bo: Boolean(analysis?.isBreakout),
    dc_bd: Boolean(analysis?.isBreakdown),
    rs_lead: Boolean(rec.rsLead),
    rs_lag: Boolean(rec.rsLag || (!rec.rsLead && rec.perf1m < spyPerf1m - 1.5 && rec.perf3m < spyPerf3m)),
    rsnh: Boolean(rec.rsNewHigh),
    lrs: Boolean(rec.isLrs),
    trs: Boolean(rec.isTrs),
    lwk: Boolean(rec.isLwk),
    ep4: rec.epUp5d > 0 || rec.epUp10d > 0 || hasActiveTfEp,
    rs_pos: !isBenchmark && rel1m > 0,
    rs_neg: !isBenchmark && rel1m < 0,
  };
}

/**
 * Pure toggle helper: toggling a specific filter adds/removes it from activeFilters.
 * Empty array means "All" is active.
 */
export function toggleGlanceFilter(
  current: GlanceFilterKey[],
  key: GlanceFilterKey | 'all',
): GlanceFilterKey[] {
  if (key === 'all') return [];
  if (current.includes(key)) {
    return current.filter((k) => k !== key);
  }
  return [...current, key];
}

export interface GlanceFilterResult {
  filtered: string[];
  counts: Record<GlanceFilterKey, number>;
}

/**
 * Filter a list of symbols by selected CandleGlance checkboxes and compute per-filter match counts
 * within the current basket so traders can see at a glance what has setups.
 */
export function filterGlanceSymbols(
  syms: string[],
  records: Record<string, SymbolRecord>,
  tfKey: TimeframeKey,
  activeFilters: GlanceFilterKey[],
  mode: GlanceFilterMode = 'any',
  getAnalysis: (sym: string, tf: TimeframeKey) => TapeAnalysis | null = (s, tf) =>
    getTapeAnalysis(s, tf).analysis,
): GlanceFilterResult {
  const spy = records['SPY'];
  const spy1m = spy?.perf1m ?? 0;
  const spy3m = spy?.perf3m ?? 0;

  const counts: Record<GlanceFilterKey, number> = {
    dc_bo: 0,
    dc_bd: 0,
    rs_lead: 0,
    rs_lag: 0,
    rsnh: 0,
    lrs: 0,
    trs: 0,
    lwk: 0,
    ep4: 0,
    rs_pos: 0,
    rs_neg: 0,
  };

  const filtered: string[] = [];

  for (const sym of syms) {
    const rec = records[sym];
    if (!rec) continue;
    const analysis = getAnalysis(sym, tfKey);
    const sig = evaluateGlanceSignals(rec, analysis, spy1m, spy3m);

    for (const opt of GLANCE_FILTER_OPTIONS) {
      if (sig[opt.key]) counts[opt.key]++;
    }

    if (activeFilters.length === 0) {
      filtered.push(sym);
    } else if (mode === 'all') {
      if (activeFilters.every((k) => sig[k])) filtered.push(sym);
    } else {
      if (activeFilters.some((k) => sig[k])) filtered.push(sym);
    }
  }

  return { filtered, counts };
}
