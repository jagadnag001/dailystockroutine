import type {
  EpEvent,
  GapZone,
  HighVolEvent,
  OhlcvBar,
  PeriodKey,
  PeriodPerf,
  StructureEvent,
  SwingPoint,
  SymbolRecord,
  TapeAnalysis,
  TimeframeKey,
} from '../types';
import {
  ALL_ETF_SET,
  BASE_ROUTINE_STEPS,
  getAllUniverseSymbols,
  getParentSectorForSymbol,
  getSectorDisplayName,
  MARKET_CAP_ANCHORS,
  SECTOR_FULL_NAMES,
} from '../data/universe';
import { loadTapeBars } from './ohlcv';

/** Timeframe-aware EP4 / EP9 & HVE thresholds matching breakout_tape.py */
export const EP_TF_RULES: Record<
  TimeframeKey,
  { ep4Pct: number; ep9Pct: number; ep9Vol: number; minRvol: number }
> = {
  Weekly: { ep4Pct: 8.0, ep9Pct: 15.0, ep9Vol: 30_000_000, minRvol: 1.2 },
  Daily: { ep4Pct: 4.0, ep9Pct: 9.0, ep9Vol: 9_000_000, minRvol: 1.1 },
  '4h': { ep4Pct: 3.0, ep9Pct: 6.0, ep9Vol: 5_000_000, minRvol: 1.15 },
  '1h': { ep4Pct: 2.0, ep9Pct: 4.5, ep9Vol: 3_000_000, minRvol: 1.2 },
  '30min': { ep4Pct: 1.5, ep9Pct: 3.2, ep9Vol: 2_000_000, minRvol: 1.25 },
  '15min': { ep4Pct: 1.1, ep9Pct: 2.4, ep9Vol: 1_200_000, minRvol: 1.3 },
  '5min': { ep4Pct: 0.8, ep9Pct: 1.6, ep9Vol: 600_000, minRvol: 1.35 },
  '2min': { ep4Pct: 0.5, ep9Pct: 1.1, ep9Vol: 350_000, minRvol: 1.4 },
};

export function defaultChanLen(tf: TimeframeKey): number {
  return tf === 'Weekly' || tf === '2min' || tf === '5min' || tf === '15min' ? 10 : 20;
}

export function formatVolShort(v: number): string {
  const n = Number(v) || 0;
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${Math.round(n / 1e3)}K`;
  return n > 0 ? String(Math.round(n)) : '0';
}

export function normalizeTfKey(tf: string): TimeframeKey {
  const low = String(tf || '4h').trim().toLowerCase();
  const map: Record<string, TimeframeKey> = {
    '1w': 'Weekly',
    w: 'Weekly',
    weekly: 'Weekly',
    '1d': 'Daily',
    d: 'Daily',
    daily: 'Daily',
    '4h': '4h',
    '1h': '1h',
    '30m': '30min',
    '30min': '30min',
    '15m': '15min',
    '15min': '15min',
    '5m': '5min',
    '5min': '5min',
    '2m': '2min',
    '2min': '2min',
  };
  return map[low] || '4h';
}

export function analyzeTapeBars(
  bars: OhlcvBar[],
  tf: TimeframeKey,
  chanLen = defaultChanLen(tf),
): TapeAnalysis {
  const n = bars.length;
  const chanHi: Array<number | null> = new Array(n).fill(null);
  const chanLo: Array<number | null> = new Array(n).fill(null);
  const chanMid: Array<number | null> = new Array(n).fill(null);
  const volSma50: Array<number | null> = new Array(n).fill(null);

  let histMaxVol = 0;
  let hveIndex = -1;
  let volRollingSum = 0;

  for (let i = 0; i < n; i++) {
    const v = bars[i].volume;
    if (v > histMaxVol) {
      histMaxVol = v;
      hveIndex = i;
    }
    volRollingSum += v;
    if (i >= 50) volRollingSum -= bars[i - 50].volume;
    if (i >= 9) {
      volSma50[i] = volRollingSum / Math.min(i + 1, 50);
    }

    if (i >= 5) {
      const start = Math.max(0, i - chanLen);
      let hi = -Infinity;
      let lo = Infinity;
      for (let j = start; j < i; j++) {
        if (bars[j].high > hi) hi = bars[j].high;
        if (bars[j].low < lo) lo = bars[j].low;
      }
      chanHi[i] = round2(hi);
      chanLo[i] = round2(lo);
      chanMid[i] = round2((hi + lo) / 2);
    }
  }

  // EP4 / EP9 & High-Volume / HVE event detection
  const rule = EP_TF_RULES[tf];
  const epEvents: EpEvent[] = [];
  const volEvents: HighVolEvent[] = [];

  for (let i = 1; i < n; i++) {
    const prevC = bars[i - 1].close;
    const cur = bars[i];
    const pct = prevC > 0 ? ((cur.close / prevC) - 1) * 100 : 0;
    const absPct = Math.abs(pct);
    const v50 = volSma50[i] ?? 0;
    const rvol = v50 > 0 ? cur.volume / v50 : 1;

    if (absPct >= rule.ep4Pct) {
      const isEp9 = absPct >= rule.ep9Pct || (absPct >= rule.ep4Pct && cur.volume >= rule.ep9Vol);
      if (isEp9) {
        const code = pct >= 0 ? 9 : -9;
        epEvents.push({
          index: i,
          code,
          pct: round2(pct),
          volume: cur.volume,
          rvol: round2(rvol),
          label: pct >= 0 ? 'EP9' : '-EP9',
        });
      } else if (rvol >= rule.minRvol || v50 === 0) {
        const code = pct >= 0 ? 4 : -4;
        epEvents.push({
          index: i,
          code,
          pct: round2(pct),
          volume: cur.volume,
          rvol: round2(rvol),
          label: pct >= 0 ? 'EP4' : '-EP4',
        });
      }
    }

    const isHve = i === hveIndex && histMaxVol > 0;
    if (isHve || (v50 > 0 && rvol >= 2.0)) {
      volEvents.push({
        index: i,
        volume: cur.volume,
        isHve,
        rvol: round2(rvol),
        label: isHve ? `HVE ${formatVolShort(cur.volume)}` : formatVolShort(cur.volume),
      });
    }
  }

  // Keep HVE + top 4 non-HVE volume spikes so volume pane stays crisp & legible
  const hveEv = volEvents.filter((e) => e.isHve);
  const nonHve = volEvents
    .filter((e) => !e.isHve)
    .sort((a, b) => b.volume - a.volume)
    .slice(0, 4);
  const prunedVolEvents = [...hveEv, ...nonHve].sort((a, b) => a.index - b.index);

  // Swing High/Low pivots (3-bar fractal) + Market Structure (+BOS / -BOS / +CHoCH / -CHoCH)
  const swings: SwingPoint[] = [];
  for (let i = 3; i < n - 3; i++) {
    const h = bars[i].high;
    const l = bars[i].low;
    let isH = true;
    let isL = true;
    for (let k = i - 3; k <= i + 3; k++) {
      if (k === i) continue;
      if (bars[k].high >= h) isH = false;
      if (bars[k].low <= l) isL = false;
    }
    if (isH) swings.push({ index: i, kind: 'H', price: h });
    if (isL) swings.push({ index: i, kind: 'L', price: l });
  }

  const structure: StructureEvent[] = [];
  let trend: 'up' | 'down' | 'none' = 'none';
  let lastSwingH: number | null = null;
  let lastSwingL: number | null = null;
  let swingPtr = 0;

  for (let i = 0; i < n; i++) {
    while (swingPtr < swings.length && swings[swingPtr].index < i - 1) {
      const sw = swings[swingPtr];
      if (sw.kind === 'H') lastSwingH = sw.price;
      else lastSwingL = sw.price;
      swingPtr++;
    }
    const c = bars[i].close;
    if (lastSwingH !== null && c > lastSwingH) {
      const kind = trend === 'down' ? '+CHoCH' : '+BOS';
      structure.push({ index: i, kind, price: lastSwingH });
      trend = 'up';
      lastSwingH = null;
    } else if (lastSwingL !== null && c < lastSwingL) {
      const kind = trend === 'up' ? '-CHoCH' : '-BOS';
      structure.push({ index: i, kind, price: lastSwingL });
      trend = 'down';
      lastSwingL = null;
    }
  }

  // Unfilled Gap Zones (within last 60 bars)
  const gaps: GapZone[] = [];
  const gapStart = Math.max(1, n - 60);
  for (let i = gapStart; i < n; i++) {
    const prev = bars[i - 1];
    const cur = bars[i];
    if (cur.low > prev.high * 1.004) {
      let filled = false;
      for (let j = i + 1; j < n; j++) {
        if (bars[j].low <= prev.high) {
          filled = true;
          break;
        }
      }
      if (!filled) gaps.push({ startIndex: i, direction: 'up', top: cur.low, bottom: prev.high });
    } else if (cur.high < prev.low * 0.996) {
      let filled = false;
      for (let j = i + 1; j < n; j++) {
        if (bars[j].high >= prev.low) {
          filled = true;
          break;
        }
      }
      if (!filled) gaps.push({ startIndex: i, direction: 'down', top: prev.low, bottom: cur.high });
    }
  }

  const last = bars[n - 1];
  const lHi = chanHi[n - 1] ?? last.high;
  const lLo = chanLo[n - 1] ?? last.low;
  const span = Math.max(0.01, lHi - lLo);
  const lastPosPct = round2(Math.max(0, Math.min(100, ((last.close - lLo) / span) * 100)));
  const isBreakout = chanHi[n - 1] !== null && last.close >= (chanHi[n - 1] as number) * 0.996;
  const isBreakdown = chanLo[n - 1] !== null && last.close <= (chanLo[n - 1] as number) * 1.004;

  const latestStruct = structure.length ? structure[structure.length - 1].kind : 'Range';
  const latestGap = gaps.length ? (gaps[gaps.length - 1].direction === 'up' ? 'Up Gap' : 'Down Gap') : 'None';

  return {
    tf,
    chanLen,
    bars,
    chanHi,
    chanLo,
    chanMid,
    volSma50,
    epEvents,
    volEvents: prunedVolEvents,
    histMaxVol,
    hveIndex,
    structure: structure.slice(-6),
    gaps: gaps.slice(-3),
    swings: swings.slice(-10),
    lastClose: last.close,
    lastPosPct,
    isBreakout,
    isBreakdown,
    structSummary: latestStruct,
    gapSummary: latestGap,
  };
}

const PERIOD_BARS: Record<PeriodKey, number | null> = {
  '1d': 1,
  '5d': 5,
  '1m': 21,
  '3m': 63,
  '6m': 126,
  ytd: null,
  '1y': 252,
};

function computeIntradayVolumeMetrics(
  sym: string,
  bars: OhlcvBar[],
): {
  chgFromOpen: number;
  volume: number;
  volumeM: number;
  closingRange: number;
  volBuzz: number;
  relVol: number;
  dollarVolM: number;
  marketCapB: number;
} {
  if (!bars.length) {
    return {
      chgFromOpen: 0,
      volume: 0,
      volumeM: 0,
      closingRange: 50,
      volBuzz: 0,
      relVol: 1,
      dollarVolM: 0,
      marketCapB: MARKET_CAP_ANCHORS[sym] ?? 20,
    };
  }
  const last = bars[bars.length - 1];
  const chgFromOpen = last.open > 0 ? round2(((last.close - last.open) / last.open) * 100) : 0;
  const rng = last.high - last.low;
  const closingRange =
    rng > 0 ? round2(Math.max(0, Math.min(100, ((last.close - last.low) / rng) * 100))) : 50;

  const priorBars = bars.slice(Math.max(0, bars.length - 51), Math.max(1, bars.length - 1));
  const avgVol50 = priorBars.length > 0 ? avg(priorBars.map((b) => b.volume)) : last.volume;
  const relVol = avgVol50 > 0 ? round2(last.volume / avgVol50) : 1;
  const volBuzz = avgVol50 > 0 ? round2(((last.volume / avgVol50) - 1) * 100) : 0;
  const volume = Math.max(0, Math.round(last.volume));
  const volumeM = round2(volume / 1_000_000);
  const dollarVolM = round2((last.close * volume) / 1_000_000);

  let marketCapB = MARKET_CAP_ANCHORS[sym];
  if (!marketCapB) {
    const avgDollarM = (last.close * Math.max(100_000, avgVol50)) / 1_000_000;
    marketCapB = round2(Math.max(2.5, Math.min(350, avgDollarM * 0.055)));
  }

  return {
    chgFromOpen,
    volume,
    volumeM,
    closingRange,
    volBuzz,
    relVol,
    dollarVolM,
    marketCapB,
  };
}

function computeDailyPeriods(bars: OhlcvBar[]): {
  periods: Partial<Record<PeriodKey, PeriodPerf>>;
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
  atr50: number;
} {
  const n = bars.length;
  const lastPx = bars[n - 1].close;
  const lastYear = new Date(bars[n - 1].time).getUTCFullYear();
  const periods: Partial<Record<PeriodKey, PeriodPerf>> = {};

  for (const [pk, back] of Object.entries(PERIOD_BARS) as Array<[PeriodKey, number | null]>) {
    let baseIdx = -1;
    if (pk === 'ytd') {
      for (let i = n - 2; i >= 0; i--) {
        if (new Date(bars[i].time).getUTCFullYear() < lastYear) {
          baseIdx = i;
          break;
        }
      }
      if (baseIdx < 0) baseIdx = 0;
    } else {
      const need = back ?? 1;
      baseIdx = n > need ? n - 1 - need : pk === '1y' && n >= 180 ? 0 : -1;
    }
    if (baseIdx >= 0 && baseIdx < n - 1) {
      const sp = bars[baseIdx].close;
      if (sp > 0) {
        periods[pk] = {
          startPx: sp,
          chgPx: round2(lastPx - sp),
          pct: round2(((lastPx / sp) - 1) * 100),
          startDate: bars[baseIdx].label,
        };
      }
    }
  }

  // 4-week low-to-now surge
  const win21 = bars.slice(-Math.min(21, n));
  const minLow = Math.min(...win21.map((b) => b.low));
  const run4wFromLow = minLow > 0 ? round2(((lastPx / minLow) - 1) * 100) : 0;

  // Daily ATR50 ratio (current 5-day average TR vs 50-day SMA of TR)
  const trs: number[] = [];
  for (let i = 1; i < n; i++) {
    const tr = Math.max(
      bars[i].high - bars[i].low,
      Math.abs(bars[i].high - bars[i - 1].close),
      Math.abs(bars[i].low - bars[i - 1].close),
    );
    trs.push(tr);
  }
  const atr50Val = avg(trs.slice(-50));
  const atr5Val = avg(trs.slice(-5));
  const atr50 = atr50Val > 0 ? round2(atr5Val / atr50Val) : 1.0;

  // EP (+4% / -4%) scans over last 5D & 10D
  const scanEp = (win: number, up: boolean) => {
    const start = Math.max(1, n - win);
    let count = 0;
    let bestPct: number | null = null;
    let bestAgo: number | null = null;
    let bestDate = '';
    let bestRvol: number | null = null;

    for (let i = start; i < n; i++) {
      const prevC = bars[i - 1].close;
      const pct = prevC > 0 ? ((bars[i].close / prevC) - 1) * 100 : 0;
      const hit = up ? pct >= 4.0 : pct <= -4.0;
      if (!hit) continue;
      count++;
      const ago = n - 1 - i;
      const vSlice = bars.slice(Math.max(0, i - 20), i).map((b) => b.volume);
      const v20 = avg(vSlice);
      const rv = v20 > 0 ? round2(bars[i].volume / v20) : 1.0;
      if (bestPct === null || Math.abs(pct) > Math.abs(bestPct)) {
        bestPct = round2(pct);
        bestAgo = ago;
        bestDate = bars[i].label;
        bestRvol = rv;
      }
    }
    return { count, bestPct, bestAgo, bestDate, bestRvol };
  };

  const u5 = scanEp(5, true);
  const u10 = scanEp(10, true);
  const d10 = scanEp(10, false);

  return {
    periods,
    run4wFromLow,
    epUp5d: u5.count,
    epUp5dMax: u5.bestPct,
    epUp5dAgo: u5.bestAgo,
    epUp5dDate: u5.bestDate,
    epUp5dRvol: u5.bestRvol,
    epUp10d: u10.count,
    epUp10dMax: u10.bestPct,
    epUp10dAgo: u10.bestAgo,
    epUp10dDate: u10.bestDate,
    epUp10dRvol: u10.bestRvol,
    epDn10d: d10.count,
    epDn10dMin: d10.bestPct,
    epDn10dAgo: d10.bestAgo,
    atr50,
  };
}

function computeRsNewHigh(sym: string, daily: OhlcvBar[], spyDaily: OhlcvBar[]): boolean {
  if (sym.toUpperCase() === 'SPY') return false;
  const len = Math.min(63, daily.length, spyDaily.length);
  if (len < 15) return false;
  const symTail = daily.slice(-len);
  const spyTail = spyDaily.slice(-len);
  const ratios: number[] = [];
  for (let i = 0; i < len; i++) {
    const sc = spyTail[i].close;
    if (sc <= 0) return false;
    ratios.push(symTail[i].close / sc);
  }
  const lastIdx = ratios.length - 1;
  const latest = ratios[lastIdx];
  let priorMax = -Infinity;
  for (let i = 0; i < lastIdx; i++) {
    if (ratios[i] > priorMax) priorMax = ratios[i];
  }
  const fiveAgo = ratios[Math.max(0, lastIdx - 5)];
  return priorMax > 0 && latest >= priorMax * 0.992 && latest > fiveAgo;
}

let SNAPSHOT_CACHE: Record<string, SymbolRecord> | null = null;

export function buildUniverseRecords(): Record<string, SymbolRecord> {
  if (SNAPSHOT_CACHE) return SNAPSHOT_CACHE;

  const syms = getAllUniverseSymbols();
  const stepBySym = new Map<string, string>();
  for (const st of BASE_ROUTINE_STEPS) {
    for (const s of st.symbols) {
      if (!stepBySym.has(s)) stepBySym.set(s, st.id);
    }
  }

  // First compute SPY benchmark 1M & 3M for relative strength comparison
  const spyDaily = loadTapeBars('SPY', 'Daily');
  const spyPer = computeDailyPeriods(spyDaily).periods;
  const spy1m = spyPer['1m']?.pct ?? 0;
  const spy3m = spyPer['3m']?.pct ?? 0;

  const rawRows: Array<{ sym: string; rsComposite: number; rec: SymbolRecord }> = [];

  for (const sym of syms) {
    const daily = loadTapeBars(sym, 'Daily');
    const bars4h = loadTapeBars(sym, '4h');
    const bars1h = loadTapeBars(sym, '1h');

    const anDaily = analyzeTapeBars(daily, 'Daily', 20);
    const an4h = analyzeTapeBars(bars4h, '4h', 20);
    const an1h = analyzeTapeBars(bars1h, '1h', 20);
    const dp = computeDailyPeriods(daily);

    const p1d = dp.periods['1d']?.pct ?? 0;
    const p1w = dp.periods['5d']?.pct ?? 0;
    const p1m = dp.periods['1m']?.pct ?? 0;
    const p3m = dp.periods['3m']?.pct ?? 0;
    const p6m = dp.periods['6m']?.pct ?? 0;
    const pYtd = dp.periods['ytd']?.pct ?? 0;
    const p1y = dp.periods['1y']?.pct ?? 0;

    const rsComposite = p1m * 0.45 + p3m * 0.35 + p1w * 0.2;
    const rsLead = p1m > spy1m + 1.5 && p3m > spy3m;
    const rsLag = p1m < spy1m - 1.5 && p3m < spy3m;
    const rsNewHigh = computeRsNewHigh(sym, daily, spyDaily);
    const rsVsSpy1m = sym === 'SPY' ? 0 : round2(p1m - spy1m);

    const mid1h = an1h.chanMid[an1h.chanMid.length - 1];
    const mid4h = an4h.chanMid[an4h.chanMid.length - 1];
    const lastPx = an4h.lastClose;
    const riskPct = mid1h !== null && lastPx > 0 ? round2(Math.abs(((lastPx - mid1h) / lastPx) * 100)) : null;

    const bullish4h = an4h.isBreakout || an4h.lastPosPct >= 72 || an4h.structSummary.startsWith('+');
    const bearish4h = an4h.isBreakdown || an4h.lastPosPct <= 24 || an4h.structSummary.startsWith('-');

    let rsMode: SymbolRecord['rsMode'] = 'NEUTRAL';
    let setupLabel = 'Base / Chop';
    if (rsLead && bullish4h && an4h.lastPosPct >= 76) {
      rsMode = 'LRS';
      setupLabel = an4h.isBreakout ? 'LRS 4H Breakout' : 'LRS Tight Shelf';
    } else if (bullish4h && (p1w > 1.2 || an1h.isBreakout)) {
      rsMode = 'TRS';
      setupLabel = an1h.isBreakout ? 'TRS 1H Trigger' : 'TRS Momentum';
    } else if (bearish4h && p1m < spy1m - 2.0) {
      rsMode = 'LWK';
      setupLabel = an4h.isBreakdown ? 'LWK 4H Breakdown' : 'LWK Weak Structure';
    } else if (bullish4h) {
      rsMode = 'LONG';
      setupLabel = '4H Trend Long';
    }

    // 8-point tape bucket score
    let bkt = 0;
    if (an4h.lastPosPct >= 60) bkt++;
    if (an4h.isBreakout) bkt++;
    if (an1h.lastPosPct >= 60) bkt++;
    if (rsLead) bkt++;
    if (p1w > 0) bkt++;
    if (p1m > 0) bkt++;
    if (an4h.structSummary.startsWith('+')) bkt++;
    if (dp.epUp10d > 0) bkt++;

    const hasHveRecent = anDaily.hveIndex >= daily.length - 25;
    const tapeScore = round2(bkt * 11.5 + Math.max(-15, Math.min(20, p1m * 0.45)));
    const sectorEtf = getParentSectorForSymbol(sym);
    const intra = computeIntradayVolumeMetrics(sym, daily);

    rawRows.push({
      sym,
      rsComposite,
      rec: {
        sym,
        name: SECTOR_FULL_NAMES[sym] || sym,
        isEtf: ALL_ETF_SET.has(sym),
        stepId: stepBySym.get(sym) || 'step_qqq',
        sectorEtf,
        sectorName: getSectorDisplayName(sym, sectorEtf),
        lastPx,
        lastDate: daily[daily.length - 1].label,
        setupLabel,
        rsMode,
        isLrs: rsMode === 'LRS',
        isTrs: rsMode === 'TRS',
        isLwk: rsMode === 'LWK',
        isLong: rsMode === 'LRS' || rsMode === 'TRS' || rsMode === 'LONG',
        rsLead,
        rsLag,
        rsNewHigh,
        rsVsSpy1m,
        rsRank: 50,
        bkt,
        atr50: dp.atr50,
        tapeScore,
        structStr: an4h.structSummary,
        gapLabel: an4h.gapSummary,
        midStop1h: mid1h,
        midTrail4h: mid4h,
        riskPct,
        periods: dp.periods,
        chgFromOpen: intra.chgFromOpen,
        volume: intra.volume,
        volumeM: intra.volumeM,
        closingRange: intra.closingRange,
        volBuzz: intra.volBuzz,
        relVol: intra.relVol,
        dollarVolM: intra.dollarVolM,
        marketCapB: intra.marketCapB,
        perf1d: p1d,
        perf1w: p1w,
        perf1m: p1m,
        perf3m: p3m,
        perf6m: p6m,
        perfYtd: pYtd,
        perf1y: p1y,
        run4wFromLow: dp.run4wFromLow,
        epUp5d: dp.epUp5d,
        epUp5dMax: dp.epUp5dMax,
        epUp5dAgo: dp.epUp5dAgo,
        epUp5dDate: dp.epUp5dDate,
        epUp5dRvol: dp.epUp5dRvol,
        epUp10d: dp.epUp10d,
        epUp10dMax: dp.epUp10dMax,
        epUp10dAgo: dp.epUp10dAgo,
        epUp10dDate: dp.epUp10dDate,
        epUp10dRvol: dp.epUp10dRvol,
        epDn10d: dp.epDn10d,
        epDn10dMin: dp.epDn10dMin,
        epDn10dAgo: dp.epDn10dAgo,
        hasHveRecent,
      },
    });
  }

  // Compute percentile RS rank 1..99
  rawRows.sort((a, b) => a.rsComposite - b.rsComposite);
  const total = Math.max(1, rawRows.length - 1);
  const records: Record<string, SymbolRecord> = {};
  rawRows.forEach((row, idx) => {
    row.rec.rsRank = Math.max(1, Math.min(99, Math.round((idx / total) * 98) + 1));
    records[row.sym] = row.rec;
  });

  SNAPSHOT_CACHE = records;
  return records;
}

/** Materialize a complete SymbolRecord on the fly for any custom ticker added to a watchlist */
export function buildSingleSymbolRecord(symRaw: string): SymbolRecord {
  const sym = symRaw.trim().toUpperCase();
  if (SNAPSHOT_CACHE && SNAPSHOT_CACHE[sym]) return SNAPSHOT_CACHE[sym];

  const spyDaily = loadTapeBars('SPY', 'Daily');
  const spyPer = computeDailyPeriods(spyDaily).periods;
  const spy1m = spyPer['1m']?.pct ?? 0;
  const spy3m = spyPer['3m']?.pct ?? 0;

  const daily = loadTapeBars(sym, 'Daily');
  const bars4h = loadTapeBars(sym, '4h');
  const bars1h = loadTapeBars(sym, '1h');

  const anDaily = analyzeTapeBars(daily, 'Daily', 20);
  const an4h = analyzeTapeBars(bars4h, '4h', 20);
  const an1h = analyzeTapeBars(bars1h, '1h', 20);
  const dp = computeDailyPeriods(daily);

  const p1d = dp.periods['1d']?.pct ?? 0;
  const p1w = dp.periods['5d']?.pct ?? 0;
  const p1m = dp.periods['1m']?.pct ?? 0;
  const p3m = dp.periods['3m']?.pct ?? 0;
  const p6m = dp.periods['6m']?.pct ?? 0;
  const pYtd = dp.periods['ytd']?.pct ?? 0;
  const p1y = dp.periods['1y']?.pct ?? 0;

  const rsLead = p1m > spy1m + 1.5 && p3m > spy3m;
  const rsLag = p1m < spy1m - 1.5 && p3m < spy3m;
  const rsNewHigh = computeRsNewHigh(sym, daily, spyDaily);
  const rsVsSpy1m = sym === 'SPY' ? 0 : round2(p1m - spy1m);
  const mid1h = an1h.chanMid[an1h.chanMid.length - 1];
  const mid4h = an4h.chanMid[an4h.chanMid.length - 1];
  const lastPx = an4h.lastClose;
  const riskPct =
    mid1h !== null && lastPx > 0 ? round2(Math.abs(((lastPx - mid1h) / lastPx) * 100)) : null;

  const bullish4h = an4h.isBreakout || an4h.lastPosPct >= 72 || an4h.structSummary.startsWith('+');
  const bearish4h = an4h.isBreakdown || an4h.lastPosPct <= 24 || an4h.structSummary.startsWith('-');

  let rsMode: SymbolRecord['rsMode'] = 'NEUTRAL';
  let setupLabel = 'Base / Chop';
  if (rsLead && bullish4h && an4h.lastPosPct >= 76) {
    rsMode = 'LRS';
    setupLabel = an4h.isBreakout ? 'LRS 4H Breakout' : 'LRS Tight Shelf';
  } else if (bullish4h && (p1w > 1.2 || an1h.isBreakout)) {
    rsMode = 'TRS';
    setupLabel = an1h.isBreakout ? 'TRS 1H Trigger' : 'TRS Momentum';
  } else if (bearish4h && p1m < spy1m - 2.0) {
    rsMode = 'LWK';
    setupLabel = an4h.isBreakdown ? 'LWK 4H Breakdown' : 'LWK Weak Structure';
  } else if (bullish4h) {
    rsMode = 'LONG';
    setupLabel = '4H Trend Long';
  }

  let bkt = 0;
  if (an4h.lastPosPct >= 60) bkt++;
  if (an4h.isBreakout) bkt++;
  if (an1h.lastPosPct >= 60) bkt++;
  if (rsLead) bkt++;
  if (p1w > 0) bkt++;
  if (p1m > 0) bkt++;
  if (an4h.structSummary.startsWith('+')) bkt++;
  if (dp.epUp10d > 0) bkt++;

  const hasHveRecent = anDaily.hveIndex >= daily.length - 25;
  const tapeScore = round2(bkt * 11.5 + Math.max(-15, Math.min(20, p1m * 0.45)));
  const rsRank = Math.max(1, Math.min(99, Math.round(50 + (p1m - spy1m) * 1.4)));
  const sectorEtf = getParentSectorForSymbol(sym);
  const intra = computeIntradayVolumeMetrics(sym, daily);

  return {
    sym,
    name: SECTOR_FULL_NAMES[sym] || `${sym} Watchlist`,
    isEtf: ALL_ETF_SET.has(sym),
    stepId: 'custom_watchlist',
    sectorEtf,
    sectorName: getSectorDisplayName(sym, sectorEtf),
    lastPx,
    lastDate: daily[daily.length - 1].label,
    setupLabel,
    rsMode,
    isLrs: rsMode === 'LRS',
    isTrs: rsMode === 'TRS',
    isLwk: rsMode === 'LWK',
    isLong: rsMode === 'LRS' || rsMode === 'TRS' || rsMode === 'LONG',
    rsLead,
    rsLag,
    rsNewHigh,
    rsVsSpy1m,
    rsRank,
    bkt,
    atr50: dp.atr50,
    tapeScore,
    structStr: an4h.structSummary,
    gapLabel: an4h.gapSummary,
    midStop1h: mid1h,
    midTrail4h: mid4h,
    riskPct,
    periods: dp.periods,
    chgFromOpen: intra.chgFromOpen,
    volume: intra.volume,
    volumeM: intra.volumeM,
    closingRange: intra.closingRange,
    volBuzz: intra.volBuzz,
    relVol: intra.relVol,
    dollarVolM: intra.dollarVolM,
    marketCapB: intra.marketCapB,
    perf1d: p1d,
    perf1w: p1w,
    perf1m: p1m,
    perf3m: p3m,
    perf6m: p6m,
    perfYtd: pYtd,
    perf1y: p1y,
    run4wFromLow: dp.run4wFromLow,
    epUp5d: dp.epUp5d,
    epUp5dMax: dp.epUp5dMax,
    epUp5dAgo: dp.epUp5dAgo,
    epUp5dDate: dp.epUp5dDate,
    epUp5dRvol: dp.epUp5dRvol,
    epUp10d: dp.epUp10d,
    epUp10dMax: dp.epUp10dMax,
    epUp10dAgo: dp.epUp10dAgo,
    epUp10dDate: dp.epUp10dDate,
    epUp10dRvol: dp.epUp10dRvol,
    epDn10d: dp.epDn10d,
    epDn10dMin: dp.epDn10dMin,
    epDn10dAgo: dp.epDn10dAgo,
    hasHveRecent,
  };
}

/** Update a SymbolRecord in-place from freshly pulled live Yahoo Finance Daily bars */
export function applyLiveDailyBarsToRecord(rec: SymbolRecord, liveDaily: OhlcvBar[]): void {
  if (!liveDaily.length) return;
  const last = liveDaily[liveDaily.length - 1];
  const prevLastPx = rec.lastPx;
  const dp = computeDailyPeriods(liveDaily);
  const intra = computeIntradayVolumeMetrics(rec.sym, liveDaily);

  rec.lastPx = last.close;
  rec.lastDate = last.label;
  rec.periods = dp.periods;
  rec.chgFromOpen = intra.chgFromOpen;
  rec.volume = intra.volume;
  rec.volumeM = intra.volumeM;
  rec.closingRange = intra.closingRange;
  rec.volBuzz = intra.volBuzz;
  rec.relVol = intra.relVol;
  rec.dollarVolM = intra.dollarVolM;
  rec.perf1d = dp.periods['1d']?.pct ?? rec.perf1d;
  rec.perf1w = dp.periods['5d']?.pct ?? rec.perf1w;
  rec.perf1m = dp.periods['1m']?.pct ?? rec.perf1m;
  rec.perf3m = dp.periods['3m']?.pct ?? rec.perf3m;
  rec.perf6m = dp.periods['6m']?.pct ?? rec.perf6m;
  rec.perfYtd = dp.periods.ytd?.pct ?? rec.perfYtd;
  rec.perf1y = dp.periods['1y']?.pct ?? rec.perf1y;
  rec.run4wFromLow = dp.run4wFromLow;
  rec.epUp5d = dp.epUp5d;
  rec.epUp5dMax = dp.epUp5dMax;
  rec.epUp5dAgo = dp.epUp5dAgo;
  rec.epUp5dDate = dp.epUp5dDate;
  rec.epUp5dRvol = dp.epUp5dRvol;
  rec.epUp10d = dp.epUp10d;
  rec.epUp10dMax = dp.epUp10dMax;
  rec.epUp10dAgo = dp.epUp10dAgo;
  rec.epUp10dDate = dp.epUp10dDate;
  rec.epUp10dRvol = dp.epUp10dRvol;
  rec.epDn10d = dp.epDn10d;
  rec.epDn10dMin = dp.epDn10dMin;
  rec.epDn10dAgo = dp.epDn10dAgo;
  rec.atr50 = dp.atr50;

  const spyDaily = loadTapeBars('SPY', 'Daily');
  const spyPer = computeDailyPeriods(spyDaily).periods;
  const spy1m = spyPer['1m']?.pct ?? 0;
  const spy3m = spyPer['3m']?.pct ?? 0;
  rec.rsLead = rec.perf1m > spy1m + 1.5 && rec.perf3m > spy3m;
  rec.rsLag = rec.perf1m < spy1m - 1.5 && rec.perf3m < spy3m;
  rec.rsNewHigh = computeRsNewHigh(rec.sym, liveDaily, spyDaily);
  rec.rsVsSpy1m = rec.sym === 'SPY' ? 0 : round2(rec.perf1m - spy1m);

  if (prevLastPx > 0 && last.close > 0) {
    const ratio = last.close / prevLastPx;
    if (rec.midStop1h !== null) rec.midStop1h = round2(rec.midStop1h * ratio);
    if (rec.midTrail4h !== null) rec.midTrail4h = round2(rec.midTrail4h * ratio);
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function avg(arr: number[]): number {
  if (!arr.length) return 0;
  let s = 0;
  for (const x of arr) s += x;
  return s / arr.length;
}
