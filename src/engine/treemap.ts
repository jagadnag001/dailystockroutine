import type { PeriodKey, SymbolRecord, TreemapItem, TreemapRect } from '../types';
import { BASE_ROUTINE_STEPS, ETF_HOLDINGS_MAP, SECTOR_FULL_NAMES } from '../data/universe';

/** Squarified Treemap solver partitioning [x, y, w, h] into non-overlapping rectangles */
export function computeTreemapRects<T>(
  items: Array<TreemapItem<T>>,
  x: number,
  y: number,
  w: number,
  h: number,
): Array<TreemapRect<T>> {
  if (!items.length || w <= 1 || h <= 1) return [];
  const totalW = items.reduce((acc, it) => acc + Math.max(0.2, it.weight), 0);
  const scale = (w * h) / (totalW || 1);
  const rem = items
    .map((it) => ({ item: it, area: Math.max(0.2, it.weight) * scale }))
    .sort((a, b) => b.area - a.area);

  const out: Array<TreemapRect<T>> = [];

  const worstAspect = (row: Array<{ item: TreemapItem<T>; area: number }>, sideLen: number): number => {
    if (!row.length || sideLen <= 0) return Infinity;
    let sum = 0;
    let mx = 0;
    let mn = Infinity;
    for (const r of row) {
      sum += r.area;
      if (r.area > mx) mx = r.area;
      if (r.area < mn) mn = r.area;
    }
    const s2 = sideLen * sideLen;
    return Math.max((s2 * mx) / (sum * sum), (sum * sum) / (s2 * mn));
  };

  let rx = x;
  let ry = y;
  let rw = w;
  let rh = h;
  let row: Array<{ item: TreemapItem<T>; area: number }> = [];

  const layoutRow = (curRow: Array<{ item: TreemapItem<T>; area: number }>) => {
    const sum = curRow.reduce((a, b) => a + b.area, 0);
    if (rw >= rh) {
      const stripW = sum / (rh || 1);
      let cy = ry;
      for (const r of curRow) {
        const ch = r.area / (stripW || 1);
        out.push({ item: r.item, x: rx, y: cy, w: stripW, h: ch });
        cy += ch;
      }
      rx += stripW;
      rw = Math.max(0, rw - stripW);
    } else {
      const stripH = sum / (rw || 1);
      let cx = rx;
      for (const r of curRow) {
        const cw = r.area / (stripH || 1);
        out.push({ item: r.item, x: cx, y: ry, w: cw, h: stripH });
        cx += cw;
      }
      ry += stripH;
      rh = Math.max(0, rh - stripH);
    }
  };

  for (const entry of rem) {
    const shortSide = Math.min(rw, rh);
    if (!row.length || worstAspect([...row, entry], shortSide) <= worstAspect(row, shortSide)) {
      row.push(entry);
    } else {
      layoutRow(row);
      row = [entry];
    }
  }
  if (row.length) layoutRow(row);

  return out;
}

export interface SectorRow {
  sym: string;
  name: string;
  lastPx: number;
  lastDate: string;
  startPx: number | null;
  startDate: string;
  chgPx: number | null;
  chgPct: number | null;
  holdingsCount: number;
  setupLabel: string;
  isLrs: boolean;
  isTrs: boolean;
  rsRank: number;
  bkt: number;
}

export function buildSectorOverview(
  records: Record<string, SymbolRecord>,
  group: 'spdr' | 'rsp' | 'tech' | 'all',
  tf: PeriodKey,
): { rows: SectorRow[]; benchmark: SectorRow | null; maxAbsPct: number } {
  const stepMap = new Map(BASE_ROUTINE_STEPS.map((s) => [s.id, s.symbols]));
  let syms: string[];
  if (group === 'rsp') syms = stepMap.get('step_rsp') || [];
  else if (group === 'tech') syms = stepMap.get('step_tech') || [];
  else if (group === 'all') {
    syms = Array.from(
      new Set([
        ...(stepMap.get('step_spdr') || []),
        ...(stepMap.get('step_rsp') || []),
        ...(stepMap.get('step_tech') || []),
      ]),
    );
  } else {
    syms = stepMap.get('step_spdr') || [];
  }

  const makeRow = (sym: string): SectorRow | null => {
    const r = records[sym];
    if (!r) return null;
    const p = r.periods[tf];
    const hList = (ETF_HOLDINGS_MAP[sym] || []).filter((s) => s in records);
    return {
      sym,
      name: SECTOR_FULL_NAMES[sym] || sym,
      lastPx: r.lastPx,
      lastDate: r.lastDate,
      startPx: p?.startPx ?? null,
      startDate: p?.startDate ?? '',
      chgPx: p?.chgPx ?? null,
      chgPct: p?.pct ?? null,
      holdingsCount: hList.length,
      setupLabel: r.setupLabel,
      isLrs: r.isLrs,
      isTrs: r.isTrs,
      rsRank: r.rsRank,
      bkt: r.bkt,
    };
  };

  const rows = syms.map(makeRow).filter((x): x is SectorRow => x !== null);
  rows.sort((a, b) => (b.chgPct ?? -999) - (a.chgPct ?? -999) || a.sym.localeCompare(b.sym));
  const benchmark = makeRow('SPY');
  const maxAbsPct = Math.max(
    1,
    ...rows.map((r) => Math.abs(r.chgPct ?? 0)),
    Math.abs(benchmark?.chgPct ?? 0),
  );

  return { rows, benchmark, maxAbsPct };
}

export interface HoldingRow {
  sym: string;
  name: string;
  lastPx: number;
  startPx: number | null;
  chgPx: number | null;
  chgPct: number | null;
  alphaVsEtf: number | null;
  tileWeight: number;
  setupLabel: string;
  isLrs: boolean;
  isTrs: boolean;
  isLwk: boolean;
  bkt: number;
  rsRank: number;
  chgFromOpen: number;
  volumeM: number;
  closingRange: number;
  volBuzz: number;
  relVol: number;
  perf1d: number;
  perf1m: number;
  perfYtd: number;
}

export function buildSectorHoldings(
  records: Record<string, SymbolRecord>,
  etf: string,
  tf: PeriodKey,
): {
  etf: string;
  name: string;
  lastPx: number;
  lastDate: string;
  perf1d: number;
  periodPct: number | null;
  vsSpy: number | null;
  holdings: HoldingRow[];
  maxAbsPct: number;
} {
  const etfRec = records[etf];
  const spyRec = records['SPY'];
  const etfPct = etfRec?.periods[tf]?.pct ?? null;
  const spyPct = spyRec?.periods[tf]?.pct ?? null;
  const vsSpy = etfPct !== null && spyPct !== null ? Math.round((etfPct - spyPct) * 100) / 100 : null;

  const rawList = (ETF_HOLDINGS_MAP[etf] || []).filter((s) => s in records);
  const n = Math.max(1, rawList.length);

  const holdings: HoldingRow[] = rawList.map((sym, idx) => {
    const r = records[sym];
    const p = r.periods[tf];
    const cPct = p?.pct ?? null;
    const alpha = cPct !== null && etfPct !== null ? Math.round((cPct - etfPct) * 100) / 100 : null;
    const tileWeight = Math.round((1.0 + 3.0 * Math.pow(1 - idx / n, 1.7)) * 100) / 100;
    return {
      sym,
      name: r.name,
      lastPx: r.lastPx,
      startPx: p?.startPx ?? null,
      chgPx: p?.chgPx ?? null,
      chgPct: cPct,
      alphaVsEtf: alpha,
      tileWeight,
      setupLabel: r.setupLabel,
      isLrs: r.isLrs,
      isTrs: r.isTrs,
      isLwk: r.isLwk,
      bkt: r.bkt,
      rsRank: r.rsRank,
      chgFromOpen: r.chgFromOpen,
      volumeM: r.volumeM,
      closingRange: r.closingRange,
      volBuzz: r.volBuzz,
      relVol: r.relVol,
      perf1d: r.perf1d,
      perf1m: r.perf1m,
      perfYtd: r.perfYtd,
    };
  });

  holdings.sort((a, b) => (b.chgPct ?? -999) - (a.chgPct ?? -999) || a.sym.localeCompare(b.sym));
  const maxAbsPct = Math.max(1, ...holdings.map((h) => Math.abs(h.chgPct ?? 0)));

  return {
    etf,
    name: SECTOR_FULL_NAMES[etf] || etf,
    lastPx: etfRec?.lastPx ?? 0,
    lastDate: etfRec?.lastDate ?? '',
    perf1d: etfRec?.perf1d ?? 0,
    periodPct: etfPct,
    vsSpy,
    holdings,
    maxAbsPct,
  };
}

export function detectAutoLeaders(records: Record<string, SymbolRecord>, topN = 4): string[] {
  const candidates = Object.keys(ETF_HOLDINGS_MAP).filter((e) => e in records);
  candidates.sort((a, b) => {
    const ra = records[a];
    const rb = records[b];
    const sa = (ra.isLrs ? 25 : ra.isTrs ? 15 : 0) + ra.tapeScore + ra.perf1w * 2;
    const sb = (rb.isLrs ? 25 : rb.isTrs ? 15 : 0) + rb.tapeScore + rb.perf1w * 2;
    return sb - sa;
  });
  return candidates.slice(0, topN);
}

export function buildPerformancePayload(
  records: Record<string, SymbolRecord>,
  tf: 'open' | '1d' | '1w' | '1m' | '3m',
  scope: 'stocks' | 'etfs' | 'all',
  limit = 20,
): { poolSize: number; top: string[]; bottom: string[] } {
  const pool: Array<{ sym: string; val: number }> = [];
  for (const r of Object.values(records)) {
    if (scope === 'stocks' && r.isEtf) continue;
    if (scope === 'etfs' && !r.isEtf) continue;
    const val =
      tf === 'open'
        ? r.chgFromOpen
        : tf === '1d'
          ? r.perf1d
          : tf === '1w'
            ? r.perf1w
            : tf === '1m'
              ? r.perf1m
              : r.perf3m;
    pool.push({ sym: r.sym, val });
  }
  const top = [...pool]
    .sort((a, b) => b.val - a.val || a.sym.localeCompare(b.sym))
    .slice(0, limit)
    .map((x) => x.sym);
  const bottom = [...pool]
    .sort((a, b) => a.val - b.val || a.sym.localeCompare(b.sym))
    .slice(0, limit)
    .map((x) => x.sym);
  return { poolSize: pool.length, top, bottom };
}

export function buildEpMoversPayload(
  records: Record<string, SymbolRecord>,
  scope: 'stocks' | 'etfs' | 'all',
  minEp = 4.0,
  minM1 = 25.0,
): { ep5: string[]; ep10: string[]; m25: string[]; bear: string[] } {
  const ep5: Array<{ sym: string; score: number }> = [];
  const ep10: Array<{ sym: string; score: number }> = [];
  const m25: Array<{ sym: string; score: number }> = [];
  const bear: Array<{ sym: string; score: number }> = [];

  for (const r of Object.values(records)) {
    if (scope === 'stocks' && r.isEtf) continue;
    if (scope === 'etfs' && !r.isEtf) continue;

    if (r.epUp5dMax !== null && r.epUp5dMax >= minEp) {
      ep5.push({ sym: r.sym, score: r.epUp5dMax * 10 - (r.epUp5dAgo ?? 5) });
    }
    if (r.epUp10dMax !== null && r.epUp10dMax >= minEp) {
      ep10.push({ sym: r.sym, score: r.epUp10d * 20 + r.epUp10dMax });
    }
    if (r.perf1m >= minM1 || r.run4wFromLow >= minM1) {
      m25.push({ sym: r.sym, score: Math.max(r.perf1m, r.run4wFromLow) });
    }
    if ((r.epDn10dMin !== null && r.epDn10dMin <= -minEp) || r.perf1m <= -minM1) {
      bear.push({ sym: r.sym, score: Math.min(r.epDn10dMin ?? 0, r.perf1m / 2) });
    }
  }

  return {
    ep5: ep5.sort((a, b) => b.score - a.score).map((x) => x.sym),
    ep10: ep10.sort((a, b) => b.score - a.score).map((x) => x.sym),
    m25: m25.sort((a, b) => b.score - a.score).map((x) => x.sym),
    bear: bear.sort((a, b) => a.score - b.score).map((x) => x.sym),
  };
}

export function buildScreenerCsv(
  syms: string[],
  records: Record<string, SymbolRecord>,
  flaggedSet: Set<string>,
  ratings: Record<string, string>,
): string {
  const header = [
    'Symbol',
    'Flagged',
    'Grade',
    'Setup',
    'Last',
    'Open%',
    '1D%',
    '1W%',
    '1M%',
    '3M%',
    'Vol_M',
    'CloseRng%',
    'VolBuzz%',
    '1H_Stop',
    'Risk%',
    'RS_Rank',
    'Bucket',
  ];
  const lines = [header.join(',')];
  for (const s of syms) {
    const r = records[s];
    if (!r) continue;
    lines.push(
      [
        r.sym,
        flaggedSet.has(r.sym) ? 'YES' : 'NO',
        ratings[r.sym] || '',
        `"${r.setupLabel}"`,
        r.lastPx.toFixed(2),
        r.chgFromOpen.toFixed(2),
        r.perf1d.toFixed(2),
        r.perf1w.toFixed(2),
        r.perf1m.toFixed(2),
        r.perf3m.toFixed(2),
        r.volumeM.toFixed(2),
        r.closingRange.toFixed(0),
        r.volBuzz.toFixed(0),
        r.midStop1h !== null ? r.midStop1h.toFixed(2) : '',
        r.riskPct !== null ? r.riskPct.toFixed(2) : '',
        String(r.rsRank),
        `${r.bkt}/8`,
      ].join(','),
    );
  }
  return lines.join('\n');
}
