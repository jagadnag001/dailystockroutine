import React, { useMemo, useState } from 'react';
import {
  CandlestickChart,
  Check,
  Download,
  Expand,
  Pencil,
  Plus,
  RefreshCw,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ChartVisualConfig,
  CustomWatchlist,
  Grade,
  LayoutMode,
  PeriodKey,
  RoutineState,
  SymbolRecord,
  TimeframeKey,
} from '../types';
import {
  BASE_ROUTINE_STEPS,
  DIA_30_SYMS,
  ETF_HOLDINGS_MAP,
  GRADES,
  MAG7_SYMS,
  getAllUniverseSymbols,
} from '../data/universe';
import { buildEpMoversPayload, buildPerformancePayload, buildScreenerCsv } from '../engine/treemap';
import { buildTrackerPayload } from '../engine/streaks';
import {
  DEFAULT_PAIR_TFS,
  DEFAULT_QUAD_TFS,
  PAIR_LABELS,
  PAIR_ORDER,
  PAIR_TFS,
  QUAD_PRESETS,
  SINGLE_TFS,
  downloadTextFile,
  fmtPct,
} from '../utils/format';
import { CandlestickCanvas } from './CandlestickCanvas';
import { CandleGlanceWall } from './CandleGlanceWall';

type FolioThemeId =
  | 'lavender-press'
  | 'newsprint'
  | 'night-edition'
  | 'gazette-mono'
  | 'swiss-poster'
  | 'forest-ochre'
  | 'riso-pastel';

const FOLIO_THEMES: Array<{ id: FolioThemeId; label: string }> = [
  { id: 'night-edition', label: 'Night Edition' },
  { id: 'lavender-press', label: 'Lavender Press' },
  { id: 'newsprint', label: 'Newsprint' },
  { id: 'gazette-mono', label: 'Gazette Mono' },
  { id: 'swiss-poster', label: 'Swiss Poster' },
  { id: 'forest-ochre', label: 'Forest Ochre' },
  { id: 'riso-pastel', label: 'Riso Pastel' },
];

const SPREAD_LIST = [
  { num: '01', id: 'folio-spread-1', tab: 'Tape & Matrix', label: 'Market Overview & Universe' },
  { num: '02', id: 'folio-spread-2', tab: 'Chart View', label: 'Breakout Tape Terminal' },
  { num: '03', id: 'folio-spread-3', tab: 'Sector & RS', label: 'Sector Rotation & RSP Breadth' },
  { num: '04', id: 'folio-spread-4', tab: 'Breadth & EP', label: 'RS vs 1M Scatter & EP Radar' },
  { num: '05', id: 'folio-spread-5', tab: 'Top / Bot 20', label: 'Top Leaders vs Laggards' },
  { num: '06', id: 'folio-spread-6', tab: 'Streaks', label: '10-Day Persistence Heatmap' },
  { num: '07', id: 'folio-spread-7', tab: 'CandleGlance', label: 'CandleGlance Gallery' },
];

const SPDR_PAIRS: Array<{ sector: string; spdr: string; rsp: string }> = [
  { sector: 'Comm Services', spdr: 'XLC', rsp: 'RSPC' },
  { sector: 'Technology', spdr: 'XLK', rsp: 'RSPT' },
  { sector: 'Health Care', spdr: 'XLV', rsp: 'RSPH' },
  { sector: 'Discretionary', spdr: 'XLY', rsp: 'RSPD' },
  { sector: 'Financials', spdr: 'XLF', rsp: 'RSPF' },
  { sector: 'Industrials', spdr: 'XLI', rsp: 'RSPN' },
  { sector: 'Energy', spdr: 'XLE', rsp: 'RSPG' },
  { sector: 'Staples', spdr: 'XLP', rsp: 'RSPS' },
  { sector: 'Utilities', spdr: 'XLU', rsp: 'RSPU' },
  { sector: 'Materials', spdr: 'XLB', rsp: 'RSPM' },
  { sector: 'Real Estate', spdr: 'XLRE', rsp: 'RSPR' },
];

const FOLIO_THEME_STORAGE = 'folio.dashboard.theme.v1';

function loadInitialFolioTheme(appTheme: ChartVisualConfig['theme']): FolioThemeId {
  try {
    const saved = localStorage.getItem(FOLIO_THEME_STORAGE) as FolioThemeId | null;
    if (saved && FOLIO_THEMES.some((t) => t.id === saved)) return saved;
  } catch {
    // ignore
  }
  return appTheme === 'light' ? 'lavender-press' : 'night-edition';
}

interface FolioDashboardTabProps {
  records: Record<string, SymbolRecord>;
  state: RoutineState;
  flaggedSet: Set<string>;
  watchlists: CustomWatchlist[];
  config: ChartVisualConfig;
  dataVersion: number;
  search: string;
  onToggleFlag: (sym: string) => void;
  onSetRating: (sym: string, grade: Grade) => void;
  onInspectSymbol: (sym: string, list: string[]) => void;
  onPullLiveYahoo: (sym: string, tfs: TimeframeKey[]) => void;
  onCreateWatchlist: (name: string, tickersRaw: string) => CustomWatchlist;
  onRenameWatchlist: (id: string, nextName: string) => void;
  onAddWatchlistSymbols: (id: string, tickersRaw: string) => void;
  onRemoveWatchlistSymbol: (id: string, sym: string) => void;
  onReplaceWatchlistSymbols: (id: string, tickersRaw: string) => void;
  onDeleteWatchlist: (id: string) => void;
  onToast: (msg: string) => void;
}

export const FolioDashboardTab: React.FC<FolioDashboardTabProps> = ({
  records,
  state,
  flaggedSet,
  watchlists,
  config,
  dataVersion,
  search,
  onToggleFlag,
  onSetRating,
  onInspectSymbol,
  onPullLiveYahoo,
  onCreateWatchlist,
  onRenameWatchlist,
  onAddWatchlistSymbols,
  onRemoveWatchlistSymbol,
  onReplaceWatchlistSymbols,
  onDeleteWatchlist,
  onToast,
}) => {
  const [folioTheme, setFolioTheme] = useState<FolioThemeId>(() =>
    loadInitialFolioTheme(config.theme),
  );
  const [activeSpread, setActiveSpread] = useState<string>('01');
  const [dashViewMode, setDashViewMode] = useState<'tabs' | 'all'>('tabs');

  // Spread 01: Universe Matrix state (defaults to Step view + live CandleGlance directly below)
  const [matrixGroup, setMatrixGroup] = useState<'all' | 'grade' | 'setup' | 'step'>('step');
  const [selectedMatrixKey, setSelectedMatrixKey] = useState<string>('step_index');
  const [showStepGlance, setShowStepGlance] = useState<boolean>(true);
  const [hoverSym, setHoverSym] = useState<string>('SPY');

  // Custom Watchlist inline UI state
  const [creatingWl, setCreatingWl] = useState<boolean>(false);
  const [newWlName, setNewWlName] = useState<string>('');
  const [newWlTickers, setNewWlTickers] = useState<string>('');
  const [quickAddTickers, setQuickAddTickers] = useState<string>('');
  const [editingWlId, setEditingWlId] = useState<string | null>(null);
  const [editWlName, setEditWlName] = useState<string>('');
  const [editWlTickers, setEditWlTickers] = useState<string>('');
  const [confirmDeleteWlId, setConfirmDeleteWlId] = useState<string | null>(null);

  // Spread 02: Inline Breakout Tape Terminal state
  const [focusSym, setFocusSym] = useState<string>('SPY');
  const [termLayout, setTermLayout] = useState<LayoutMode>('multi');
  const [termPairTfs, setTermPairTfs] = useState<[TimeframeKey, TimeframeKey]>([...DEFAULT_PAIR_TFS]);
  const [termQuadTfs, setTermQuadTfs] = useState<
    [TimeframeKey, TimeframeKey, TimeframeKey, TimeframeKey]
  >([...DEFAULT_QUAD_TFS]);
  const [termTf, setTermTf] = useState<TimeframeKey>('Daily');

  // Spread 03: Sector Rotation period & view mode
  const [secPeriod, setSecPeriod] = useState<PeriodKey>('1m');
  const [secView, setSecView] = useState<'bars' | 'spdr' | 'rsp' | 'holdings'>('bars');
  const [secHoldingEtf, setSecHoldingEtf] = useState<string>('XLC');

  // Spread 04: Scatter filter, hover & view mode
  const [scatterFilter, setScatterFilter] = useState<'all' | 'stocks' | 'etfs' | 'flagged' | 'ep'>('all');
  const [scatterView, setScatterView] = useState<'scatter' | 'glance'>('scatter');
  const [scatterHover, setScatterHover] = useState<string | null>(null);

  // Spread 05: Top/Bot horizon, scope & view mode
  const [perfTf, setPerfTf] = useState<'1d' | '1w' | '1m' | '3m'>('1d');
  const [perfScope, setPerfScope] = useState<'stocks' | 'etfs' | 'all'>('stocks');
  const [perfView, setPerfView] = useState<'bars' | 'topGlance' | 'botGlance'>('bars');

  // Spread 06: Streaks view mode
  const [streakView, setStreakView] = useState<'matrix' | 'glance'>('matrix');

  // Spread 07: CandleGlance preset source (also accepts `wl:<id>` for custom watchlists)
  const [glanceSource, setGlanceSource] = useState<string>('flagged');

  const allSyms = useMemo(() => {
    const base = getAllUniverseSymbols().filter((s) => Boolean(records[s]));
    const q = search.trim().toUpperCase();
    if (!q) return base;
    return base.filter(
      (s) => s.includes(q) || (records[s]?.name.toUpperCase().includes(q) ?? false),
    );
  }, [records, search]);

  const trackerPayload = useMemo(() => buildTrackerPayload(state, records), [state, records]);
  const epPayload = useMemo(() => buildEpMoversPayload(records, 'all', 4.0, 25), [records]);
  const perfPayload = useMemo(
    () => buildPerformancePayload(records, perfTf, perfScope, 20),
    [records, perfTf, perfScope],
  );

  // Breadth KPIs
  const breadth = useMemo(() => {
    let bull = 0;
    let lrs = 0;
    let ep5 = 0;
    let topRs = 0;
    for (const s of allSyms) {
      const r = records[s];
      if (!r) continue;
      if (r.isLrs || r.isTrs || r.isLong) bull++;
      if (r.isLrs) lrs++;
      if (r.epUp5d > 0) ep5++;
      if (r.rsRank >= 80) topRs++;
    }
    const bullPct = allSyms.length ? Math.round((bull / allSyms.length) * 100) : 0;
    return { total: allSyms.length, bullPct, lrs, ep5, topRs };
  }, [allSyms, records]);

  // Spread 01: Universe Matrix groupings (every bucket carries a stable key so clicking selects it for CandleGlance below)
  const matrixGroups = useMemo(() => {
    if (matrixGroup === 'all') {
      return [{ key: 'all', short: 'All', label: `Full Universe (${allSyms.length})`, syms: allSyms }];
    }
    if (matrixGroup === 'grade') {
      const buckets: Array<{ key: string; short: string; label: string; syms: string[] }> = [];
      for (const g of GRADES) {
        const list = allSyms.filter((s) => (state.ratings[s] || '') === g);
        if (list.length) {
          buckets.push({ key: `grade_${g}`, short: `Grade ${g}`, label: `Grade ${g} (${list.length})`, syms: list });
        }
      }
      const unrated = allSyms.filter((s) => !state.ratings[s]);
      if (unrated.length) {
        buckets.push({ key: 'grade_none', short: 'Unrated', label: `Unrated (${unrated.length})`, syms: unrated });
      }
      return buckets;
    }
    if (matrixGroup === 'setup') {
      const lrs = allSyms.filter((s) => records[s]?.isLrs);
      const trs = allSyms.filter((s) => !records[s]?.isLrs && records[s]?.isTrs);
      const lng = allSyms.filter(
        (s) => !records[s]?.isLrs && !records[s]?.isTrs && records[s]?.isLong,
      );
      const lwk = allSyms.filter((s) => records[s]?.isLwk);
      const neu = allSyms.filter(
        (s) =>
          !records[s]?.isLrs &&
          !records[s]?.isTrs &&
          !records[s]?.isLong &&
          !records[s]?.isLwk,
      );
      return [
        { key: 'setup_lrs', short: 'LRS Breakouts', label: `LRS Breakouts (${lrs.length})`, syms: lrs },
        { key: 'setup_trs', short: 'TRS Momentum', label: `TRS Momentum (${trs.length})`, syms: trs },
        { key: 'setup_long', short: '4H Trend Long', label: `4H Trend Long (${lng.length})`, syms: lng },
        { key: 'setup_neu', short: 'Neutral / Base', label: `Neutral / Base (${neu.length})`, syms: neu },
        { key: 'setup_lwk', short: 'LWK Breakdowns', label: `LWK Breakdowns (${lwk.length})`, syms: lwk },
      ].filter((b) => b.syms.length > 0);
    }
    return BASE_ROUTINE_STEPS.map((st) => {
      const list = st.symbols.filter((s) => allSyms.includes(s));
      return { key: st.id, short: st.shortLabel, label: `${st.shortLabel} (${list.length})`, syms: list };
    }).filter((b) => b.syms.length > 0);
  }, [matrixGroup, allSyms, state.ratings, records]);

  const activeCustomWatchlist = useMemo(() => {
    if (!selectedMatrixKey.startsWith('wl:')) return null;
    const id = selectedMatrixKey.slice(3);
    return watchlists.find((w) => w.id === id) || null;
  }, [selectedMatrixKey, watchlists]);

  // Active group for the inline CandleGlance strip directly below "Read the tape."
  const activeStepGroup = useMemo(() => {
    if (selectedMatrixKey === 'flagged') {
      const fl = state.flagged.filter((s) => allSyms.includes(s));
      return { key: 'flagged', short: '★ Flagged', label: `★ Flagged (${fl.length})`, syms: fl };
    }
    if (activeCustomWatchlist) {
      const q = search.trim().toUpperCase();
      const syms = activeCustomWatchlist.symbols.filter((s) => {
        if (!records[s]) return false;
        if (!q) return true;
        return s.includes(q) || (records[s]?.name.toUpperCase().includes(q) ?? false);
      });
      return {
        key: `wl:${activeCustomWatchlist.id}`,
        short: activeCustomWatchlist.name,
        label: `${activeCustomWatchlist.name} (${syms.length})`,
        syms,
      };
    }
    return matrixGroups.find((g) => g.key === selectedMatrixKey) || matrixGroups[0] || null;
  }, [matrixGroups, selectedMatrixKey, state.flagged, allSyms, activeCustomWatchlist, records, search]);

  const squareColor = (sym: string): string => {
    const r = records[sym];
    if (!r) return '#64748B';
    const g = state.ratings[sym] || '';
    if (matrixGroup === 'grade') {
      if (g === 'A+') return '#16A34A';
      if (g === 'A') return '#2563EB';
      if (g === 'B') return '#EA580C';
      if (g === 'C') return '#7C3AED';
      if (g === 'D') return '#DC2626';
      if (g === 'E') return '#7F1D1D';
      return '#64748B';
    }
    if (r.isLrs) return '#10B981';
    if (r.isTrs) return '#3B82F6';
    if (r.isLong) return '#6366F1';
    if (r.isLwk) return '#EF4444';
    return '#64748B';
  };

  // Spread 02: Focus symbol & quick list
  const quickTapeSyms = useMemo(() => {
    const picks = ['SPY', 'QQQ', 'DIA', 'IWM', ...MAG7_SYMS, 'XLC', 'RSPH', ...state.flagged.slice(0, 12)];
    return Array.from(new Set(picks)).filter((s) => Boolean(records[s]));
  }, [state.flagged, records]);

  const activeFocusRec = records[focusSym] || records['SPY'];
  const activeFocusTfs: TimeframeKey[] =
    termLayout === 'single' ? [termTf] : termLayout === 'quad' ? termQuadTfs : termPairTfs;

  // Spread 03: Sector SPDR vs RSP comparison rows
  const sectorRows = useMemo(() => {
    const getPct = (sym: string): number => {
      const r = records[sym];
      if (!r) return 0;
      const p = r.periods[secPeriod];
      if (p) return p.pct;
      if (secPeriod === '1d') return r.perf1d;
      if (secPeriod === '5d') return r.perf1w;
      if (secPeriod === '1m') return r.perf1m;
      if (secPeriod === '3m') return r.perf3m;
      if (secPeriod === '6m') return r.perf6m;
      if (secPeriod === 'ytd') return r.perfYtd;
      return r.perf1y;
    };
    return SPDR_PAIRS.map((row) => ({
      ...row,
      spdrPct: getPct(row.spdr),
      rspPct: getPct(row.rsp),
      spread: getPct(row.rsp) - getPct(row.spdr),
    })).sort((a, b) => b.spdrPct - a.spdrPct);
  }, [records, secPeriod]);

  const maxSecAbs = useMemo(
    () =>
      Math.max(
        4,
        ...sectorRows.flatMap((r) => [Math.abs(r.spdrPct), Math.abs(r.rspPct)]),
      ),
    [sectorRows],
  );

  // Spread 04: Scatter points + simple OLS regression line
  const scatterData = useMemo(() => {
    const pts = allSyms
      .filter((s) => {
        const r = records[s];
        if (!r) return false;
        if (scatterFilter === 'stocks') return !r.isEtf;
        if (scatterFilter === 'etfs') return r.isEtf;
        if (scatterFilter === 'flagged') return flaggedSet.has(s);
        if (scatterFilter === 'ep') return r.epUp5d > 0 || r.epUp10d > 0;
        return true;
      })
      .map((s) => {
        const r = records[s]!;
        return {
          sym: s,
          x: r.rsRank,
          y: Math.max(-45, Math.min(65, r.perf1m)),
          rawY: r.perf1m,
          isEp: r.epUp5d > 0,
          isFlagged: flaggedSet.has(s),
          isBull: r.isLrs || r.isTrs,
          isLwk: r.isLwk,
        };
      });

    // OLS slope/intercept for visual reference trendline
    let sumX = 0;
    let sumY = 0;
    let sumXY = 0;
    let sumXX = 0;
    for (const p of pts) {
      sumX += p.x;
      sumY += p.y;
      sumXY += p.x * p.y;
      sumXX += p.x * p.x;
    }
    const n = pts.length || 1;
    const denom = n * sumXX - sumX * sumX;
    const slope = denom !== 0 ? (n * sumXY - sumX * sumY) / denom : 0;
    const intercept = (sumY - slope * sumX) / n;

    return { pts, slope, intercept };
  }, [allSyms, records, scatterFilter, flaggedSet]);

  // Spread 05: Active return helper
  const getPerfVal = (r: SymbolRecord): number => {
    if (perfTf === '1w') return r.perf1w;
    if (perfTf === '1m') return r.perf1m;
    if (perfTf === '3m') return r.perf3m;
    return r.perf1d;
  };

  const maxPerfAbs = useMemo(() => {
    const vals = [...perfPayload.top, ...perfPayload.bottom]
      .map((s) => (records[s] ? Math.abs(getPerfVal(records[s]!)) : 0));
    return Math.max(2, ...vals);
  }, [perfPayload, records, perfTf]);

  // Spread 07: CandleGlance source symbols
  const glanceSyms = useMemo(() => {
    if (glanceSource.startsWith('wl:')) {
      const id = glanceSource.slice(3);
      const wl = watchlists.find((w) => w.id === id);
      return wl ? wl.symbols.filter((s) => Boolean(records[s])) : [];
    }
    if (glanceSource === 'flagged') {
      return state.flagged.filter((s) => Boolean(records[s]));
    }
    if (glanceSource === 'mag7') {
      return MAG7_SYMS.filter((s) => Boolean(records[s]));
    }
    if (glanceSource === 'dia') {
      return DIA_30_SYMS.filter((s) => Boolean(records[s]));
    }
    if (glanceSource === 'topgrades') {
      return allSyms.filter((s) => state.ratings[s] === 'A+' || state.ratings[s] === 'A');
    }
    if (glanceSource === 'ep5') {
      return epPayload.ep5;
    }
    if (glanceSource === 'spdr') {
      return SPDR_PAIRS.map((p) => p.spdr).filter((s) => Boolean(records[s]));
    }
    return buildPerformancePayload(records, '1d', 'stocks', 20).top;
  }, [glanceSource, watchlists, state.flagged, state.ratings, allSyms, epPayload.ep5, records]);

  const handleFolioThemeChange = (next: FolioThemeId) => {
    setFolioTheme(next);
    try {
      localStorage.setItem(FOLIO_THEME_STORAGE, next);
    } catch {
      // ignore
    }
  };

  const selectSpread = (num: string, id: string) => {
    setActiveSpread(num);
    if (dashViewMode === 'all') {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const showSpread = (num: string) => dashViewMode === 'all' || activeSpread === num;
  const spreadClass = `folio-spread${dashViewMode === 'tabs' ? ' is-single-tab' : ''}`;

  const secHoldingSyms = useMemo(() => {
    const raw = ETF_HOLDINGS_MAP[secHoldingEtf] || [];
    return raw.filter((s) => Boolean(records[s]));
  }, [secHoldingEtf, records]);

  const scatterGlanceSyms = useMemo(
    () =>
      [...scatterData.pts]
        .sort((a, b) => b.x - a.x || b.rawY - a.rawY)
        .map((p) => p.sym),
    [scatterData.pts],
  );

  const handleExportUniverseCsv = () => {
    const csv = buildScreenerCsv(allSyms, records, flaggedSet, state.ratings);
    downloadTextFile(`folio_tape_universe_${trackerPayload.today}.csv`, csv);
    onToast(`Exported ${allSyms.length}-symbol Folio Tape CSV`);
  };

  const hoverRec = records[hoverSym];
  const scatterHoverRec = scatterHover ? records[scatterHover] : null;
  const activeSpreadMeta =
    SPREAD_LIST.find((sp) => sp.num === activeSpread) || SPREAD_LIST[0];

  return (
    <div
      className="folio-dash-root"
      data-folio-theme={folioTheme}
      data-testid="folio-dashboard"
    >
      {/* Editorial Header Band */}
      <div className="folio-band">
        <div className="folio-band-left">
          <span>{dashViewMode === 'all' ? 'ALL' : activeSpreadMeta.num}</span>
          <span>
            {dashViewMode === 'all' ? 'Full 7-Spread Briefing' : activeSpreadMeta.label}
          </span>
        </div>

        <div className="folio-band-center">FOLIO TAPE · Daily Stock Routine</div>

        <div className="folio-band-right">
          <div className="folio-mode-toggle" role="group" aria-label="Dashboard layout mode">
            <button
              type="button"
              className={`folio-mode-btn${dashViewMode === 'tabs' ? ' active' : ''}`}
              onClick={() => setDashViewMode('tabs')}
            >
              Tabbed
            </button>
            <button
              type="button"
              className={`folio-mode-btn${dashViewMode === 'all' ? ' active' : ''}`}
              onClick={() => setDashViewMode('all')}
            >
              All Spreads
            </button>
          </div>

          <select
            className="folio-theme-sel"
            aria-label="Folio editorial theme"
            value={folioTheme}
            onChange={(e) => handleFolioThemeChange(e.target.value as FolioThemeId)}
          >
            {FOLIO_THEMES.map((t) => (
              <option key={t.id} value={t.id}>
                Theme: {t.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="folio-sp-dot"
            style={{ width: 'auto', padding: '0 9px', borderRadius: 5 }}
            onClick={handleExportUniverseCsv}
            title="Download full universe CSV"
          >
            <Download size={11} style={{ marginRight: 4 }} />
            CSV
          </button>
        </div>
      </div>

      <div className="folio-container">
        {/* Masthead & Live Index Ticker Strip */}
        <div className="folio-masthead">
          <div className="folio-mast-brand">
            FOLIO TAPE <span>| Stock Chart Analysis</span>
          </div>
          <div className="folio-tape-strip">
            {['SPY', 'QQQ', 'DIA', 'IWM'].map((ix) => {
              const r = records[ix];
              if (!r) return null;
              return (
                <button
                  key={ix}
                  type="button"
                  className="folio-tape-item"
                  onClick={() => onInspectSymbol(ix, ['SPY', 'QQQ', 'DIA', 'IWM'])}
                >
                  <strong>{ix}</strong>
                  <span>${r.lastPx.toFixed(2)}</span>
                  <span style={{ color: r.perf1d >= 0 ? 'var(--f-pos)' : 'var(--f-neg)', fontWeight: 700 }}>
                    {fmtPct(r.perf1d)}
                  </span>
                  <span style={{ color: 'var(--f-ink-3)' }}>{r.setupLabel}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Named Dashboard Spread Tab Bar */}
        <div
          className="folio-tabbar"
          role="tablist"
          aria-label="Dashboard spread tabs"
          data-testid="dashboard-spread-tabs"
        >
          {SPREAD_LIST.map((sp) => {
            const isAct = activeSpread === sp.num;
            return (
              <button
                key={sp.num}
                type="button"
                role="tab"
                aria-selected={dashViewMode === 'tabs' ? isAct : undefined}
                className={`folio-tab${isAct ? ' active' : ''}`}
                onClick={() => selectSpread(sp.num, sp.id)}
              >
                <span className="folio-tab-num">{sp.num}</span>
                <span>{sp.tab}</span>
              </button>
            );
          })}
        </div>

        {/* ================================================================
            SPREAD 01: DAILY MARKET ROUTINE & 224-SYMBOL UNIVERSE MATRIX
            ================================================================ */}
        {showSpread('01') && (
        <section id="folio-spread-1" className={spreadClass}>
          <div className="folio-grid-2">
            <div>
              <div className="folio-kicker">SPREAD 01 · DAILY MARKET ROUTINE</div>
              <h1 className="folio-h1">Read the tape.</h1>
              <p className="folio-lede">
                A single-page visual briefing across {breadth.total} tracked US indices, SPDR &amp;
                equal-weight RSP sectors, and Nasdaq/S&amp;P 100 leaders. Click any matrix square,
                sector bar, scatter point, or mini-chart to launch the full-width breakout modal.
              </p>

              <div className="folio-kpi-strip">
                <div>
                  <div className="folio-kpi-num">{breadth.total}</div>
                  <div className="folio-kpi-cap">Tracked Symbols</div>
                </div>
                <div>
                  <div className="folio-kpi-num" style={{ color: 'var(--f-pos)' }}>
                    {breadth.bullPct}%
                  </div>
                  <div className="folio-kpi-cap">Bullish Structure</div>
                </div>
                <div>
                  <div className="folio-kpi-num" style={{ color: 'var(--f-accent-a)' }}>
                    {state.flagged.length}
                  </div>
                  <div className="folio-kpi-cap">Flagged Focus</div>
                </div>
                <div>
                  <div className="folio-kpi-num" style={{ color: 'var(--f-accent-b)' }}>
                    {breadth.ep5}
                  </div>
                  <div className="folio-kpi-cap">EP +4% (5D)</div>
                </div>
              </div>
            </div>

            <div className="folio-panel">
              <div className="folio-panel-hdr">
                <span className="folio-panel-title">
                  {allSyms.length}-SYMBOL UNIVERSE MATRIX · CLICK ANY GROUP OR SQUARE
                </span>
                <div className="folio-seg" role="group" aria-label="Matrix grouping">
                  {(
                    [
                      ['all', 'All'],
                      ['grade', 'Grade'],
                      ['setup', 'Setup'],
                      ['step', 'Step'],
                    ] as const
                  ).map(([id, lbl]) => (
                    <button
                      key={id}
                      type="button"
                      className={`folio-seg-btn${matrixGroup === id ? ' active' : ''}`}
                      onClick={() => setMatrixGroup(id)}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              {matrixGroups.map((grp) => {
                const isSelectedGrp = activeStepGroup?.key === grp.key;
                return (
                  <div
                    key={grp.key}
                    className="folio-matrix-grp"
                    style={{
                      padding: isSelectedGrp ? '6px 8px' : '2px 4px',
                      borderRadius: 6,
                      background: isSelectedGrp ? 'var(--f-tint-a)' : 'transparent',
                      border: isSelectedGrp ? '1px solid var(--f-accent-a)' : '1px solid transparent',
                    }}
                  >
                    <button
                      type="button"
                      className="folio-matrix-lbl"
                      onClick={() => {
                        setSelectedMatrixKey(grp.key);
                        setShowStepGlance(true);
                      }}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        background: 'transparent',
                        border: 'none',
                        padding: 0,
                        cursor: 'pointer',
                        color: isSelectedGrp ? 'var(--f-accent-a)' : 'var(--f-ink-2)',
                      }}
                    >
                      <span>{grp.label}</span>
                      {isSelectedGrp && (
                        <span style={{ fontSize: 10, opacity: 0.85 }}>● Showing CandleGlance below</span>
                      )}
                    </button>
                    <div className="folio-squares">
                      {grp.syms.map((sym) => (
                        <button
                          key={sym}
                          type="button"
                          className={`folio-sq${flaggedSet.has(sym) ? ' is-flagged' : ''}`}
                          style={{ background: squareColor(sym) }}
                          aria-label={`Inspect ${sym}`}
                          title={`${sym} · ${records[sym]?.name ?? ''}`}
                          onMouseEnter={() => setHoverSym(sym)}
                          onFocus={() => setHoverSym(sym)}
                          onClick={() => {
                            setSelectedMatrixKey(grp.key);
                            setFocusSym(sym);
                            onInspectSymbol(sym, grp.syms);
                          }}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}

              <div className="folio-readout">
                {hoverRec ? (
                  <>
                    <strong style={{ color: 'var(--f-ink)' }}>{hoverRec.sym}</strong>
                    <span>{hoverRec.name}</span>
                    <span>${hoverRec.lastPx.toFixed(2)}</span>
                    <span
                      style={{
                        color: hoverRec.perf1d >= 0 ? 'var(--f-pos)' : 'var(--f-neg)',
                        fontWeight: 700,
                      }}
                    >
                      1D {fmtPct(hoverRec.perf1d)}
                    </span>
                    <span>1M {fmtPct(hoverRec.perf1m)}</span>
                    <span>RS {hoverRec.rsRank}</span>
                    <span>{hoverRec.setupLabel}</span>
                    {state.ratings[hoverRec.sym] && (
                      <strong>Grade {state.ratings[hoverRec.sym]}</strong>
                    )}
                  </>
                ) : (
                  <span>Hover any square to preview symbol metrics</span>
                )}
              </div>
            </div>
          </div>

          {/* Instant Step CandleGlance Wall + Custom Watchlists directly below "Read the tape." */}
          <div style={{ marginTop: 22 }} data-testid="read-tape-step-glance">
            <div
              className="folio-panel"
              style={{ padding: '12px 14px', marginBottom: showStepGlance ? 12 : 0 }}
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                  <span className="folio-panel-title" style={{ marginRight: 4 }}>
                    STEP CANDLEGLANCE:
                  </span>
                  {matrixGroups.map((grp) => (
                    <button
                      key={grp.key}
                      type="button"
                      className={`folio-btn${activeStepGroup?.key === grp.key ? ' primary' : ''}`}
                      onClick={() => {
                        setSelectedMatrixKey(grp.key);
                        setShowStepGlance(true);
                        setEditingWlId(null);
                        setConfirmDeleteWlId(null);
                      }}
                    >
                      {grp.short} ({grp.syms.length})
                    </button>
                  ))}
                  <button
                    type="button"
                    className={`folio-btn${selectedMatrixKey === 'flagged' ? ' primary' : ''}`}
                    onClick={() => {
                      setSelectedMatrixKey('flagged');
                      setShowStepGlance(true);
                      setEditingWlId(null);
                      setConfirmDeleteWlId(null);
                    }}
                  >
                    ★ Flagged ({state.flagged.length})
                  </button>

                  {/* Divider before custom user watchlists */}
                  <span
                    aria-hidden="true"
                    style={{
                      width: 1,
                      height: 20,
                      background: 'var(--f-rule)',
                      margin: '0 2px',
                      display: 'inline-block',
                    }}
                  />

                  {/* Custom User Watchlist Tabs */}
                  {watchlists.map((wl) => {
                    const wlKey = `wl:${wl.id}`;
                    const isAct = selectedMatrixKey === wlKey;
                    return (
                      <button
                        key={wl.id}
                        type="button"
                        data-testid={`watchlist-tab-${wl.id}`}
                        className={`folio-btn${isAct ? ' primary' : ''}`}
                        onClick={() => {
                          setSelectedMatrixKey(wlKey);
                          setShowStepGlance(true);
                          setCreatingWl(false);
                          setConfirmDeleteWlId(null);
                          if (editingWlId && editingWlId !== wl.id) setEditingWlId(null);
                        }}
                      >
                        {wl.name} ({wl.symbols.length})
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    data-testid="new-watchlist-btn"
                    className={`folio-btn${creatingWl ? ' primary' : ''}`}
                    title="Create a new custom watchlist tab"
                    onClick={() => {
                      setCreatingWl((v) => !v);
                      setEditingWlId(null);
                      setConfirmDeleteWlId(null);
                    }}
                  >
                    <Plus size={13} />
                    <span>Watchlist</span>
                  </button>
                </div>

                <button
                  type="button"
                  className={`folio-btn${showStepGlance ? ' primary' : ''}`}
                  onClick={() => setShowStepGlance((v) => !v)}
                >
                  <CandlestickChart size={13} />
                  <span>{showStepGlance ? 'CandleGlance: ON' : 'Show CandleGlance'}</span>
                </button>
              </div>

              {/* Inline Create New Watchlist Strip */}
              {creatingWl && (
                <form
                  data-testid="create-watchlist-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const created = onCreateWatchlist(newWlName, newWlTickers);
                    setSelectedMatrixKey(`wl:${created.id}`);
                    setShowStepGlance(true);
                    setNewWlName('');
                    setNewWlTickers('');
                    setCreatingWl(false);
                  }}
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: 8,
                    marginTop: 10,
                    paddingTop: 10,
                    borderTop: '1px solid var(--f-rule)',
                  }}
                >
                  <span className="folio-panel-title">NEW WATCHLIST:</span>
                  <input
                    type="text"
                    aria-label="Watchlist name"
                    placeholder="Tab name (e.g. Swing Focus)"
                    value={newWlName}
                    onChange={(e) => setNewWlName(e.target.value)}
                    autoFocus
                    style={{
                      padding: '5px 9px',
                      borderRadius: 5,
                      border: '1px solid var(--f-rule)',
                      background: 'var(--f-paper)',
                      color: 'var(--f-ink)',
                      fontSize: 12,
                      fontWeight: 600,
                      minWidth: 190,
                    }}
                  />
                  <input
                    type="text"
                    aria-label="Initial tickers"
                    placeholder="Tickers (e.g. NVDA, PLTR, SOFI, HOOD)"
                    value={newWlTickers}
                    onChange={(e) => setNewWlTickers(e.target.value)}
                    style={{
                      padding: '5px 9px',
                      borderRadius: 5,
                      border: '1px solid var(--f-rule)',
                      background: 'var(--f-paper)',
                      color: 'var(--f-ink)',
                      fontSize: 12,
                      fontFamily: '"JetBrains Mono", monospace',
                      minWidth: 280,
                      flex: '1 1 240px',
                    }}
                  />
                  <button type="submit" className="folio-btn primary">
                    <Check size={13} />
                    <span>Create Tab</span>
                  </button>
                  <button
                    type="button"
                    className="folio-btn"
                    onClick={() => {
                      setCreatingWl(false);
                      setNewWlName('');
                      setNewWlTickers('');
                    }}
                  >
                    <X size={13} />
                    <span>Cancel</span>
                  </button>
                </form>
              )}

              {/* Active Custom Watchlist Manager Bar (Quick Add, Clickable/Removable Chips, Edit/Rename/Delete) */}
              {activeCustomWatchlist && (
                <div
                  data-testid="active-watchlist-bar"
                  style={{
                    marginTop: 10,
                    paddingTop: 10,
                    borderTop: '1px solid var(--f-rule)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!quickAddTickers.trim()) return;
                        onAddWatchlistSymbols(activeCustomWatchlist.id, quickAddTickers);
                        setQuickAddTickers('');
                      }}
                      style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, flex: '1 1 320px' }}
                    >
                      <span className="folio-panel-title">
                        {activeCustomWatchlist.name.toUpperCase()}:
                      </span>
                      <input
                        type="text"
                        aria-label="Add tickers to watchlist"
                        placeholder="Add tickers (e.g. SOFI, HOOD, AMD)..."
                        value={quickAddTickers}
                        onChange={(e) => setQuickAddTickers(e.target.value)}
                        style={{
                          padding: '4px 9px',
                          borderRadius: 5,
                          border: '1px solid var(--f-rule)',
                          background: 'var(--f-paper)',
                          color: 'var(--f-ink)',
                          fontSize: 12,
                          fontFamily: '"JetBrains Mono", monospace',
                          minWidth: 230,
                        }}
                      />
                      <button type="submit" className="folio-btn primary">
                        <Plus size={12} />
                        <span>Add</span>
                      </button>
                    </form>

                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                      <button
                        type="button"
                        className={`folio-btn${editingWlId === activeCustomWatchlist.id ? ' primary' : ''}`}
                        onClick={() => {
                          if (editingWlId === activeCustomWatchlist.id) {
                            setEditingWlId(null);
                          } else {
                            setEditingWlId(activeCustomWatchlist.id);
                            setEditWlName(activeCustomWatchlist.name);
                            setEditWlTickers(activeCustomWatchlist.symbols.join(', '));
                            setConfirmDeleteWlId(null);
                          }
                        }}
                      >
                        <Pencil size={12} />
                        <span>Edit Watchlist</span>
                      </button>

                      {confirmDeleteWlId === activeCustomWatchlist.id ? (
                        <>
                          <button
                            type="button"
                            className="folio-btn"
                            style={{
                              borderColor: 'var(--f-neg)',
                              background: 'var(--f-neg)',
                              color: '#FFFFFF',
                            }}
                            onClick={() => {
                              const targetId = activeCustomWatchlist.id;
                              const remaining = watchlists.filter((w) => w.id !== targetId);
                              onDeleteWatchlist(targetId);
                              setConfirmDeleteWlId(null);
                              setEditingWlId(null);
                              setSelectedMatrixKey(
                                remaining.length ? `wl:${remaining[0].id}` : 'step_index',
                              );
                            }}
                          >
                            <Trash2 size={12} />
                            <span>Confirm Delete</span>
                          </button>
                          <button
                            type="button"
                            className="folio-btn"
                            onClick={() => setConfirmDeleteWlId(null)}
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="folio-btn"
                          style={{ color: 'var(--f-neg)' }}
                          onClick={() => setConfirmDeleteWlId(activeCustomWatchlist.id)}
                        >
                          <Trash2 size={12} />
                          <span>Delete</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Full Edit Form (Rename + Bulk Edit Symbols) */}
                  {editingWlId === activeCustomWatchlist.id && (
                    <form
                      data-testid="edit-watchlist-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (editWlName.trim() && editWlName.trim() !== activeCustomWatchlist.name) {
                          onRenameWatchlist(activeCustomWatchlist.id, editWlName);
                        }
                        onReplaceWatchlistSymbols(activeCustomWatchlist.id, editWlTickers);
                        setEditingWlId(null);
                      }}
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: 8,
                        padding: '8px 10px',
                        borderRadius: 6,
                        background: 'var(--f-paper)',
                        border: '1px solid var(--f-rule)',
                      }}
                    >
                      <input
                        type="text"
                        aria-label="Edit watchlist name"
                        value={editWlName}
                        onChange={(e) => setEditWlName(e.target.value)}
                        placeholder="Watchlist name"
                        style={{
                          padding: '5px 8px',
                          borderRadius: 5,
                          border: '1px solid var(--f-rule)',
                          background: 'var(--f-surface)',
                          color: 'var(--f-ink)',
                          fontSize: 12,
                          fontWeight: 700,
                          minWidth: 165,
                        }}
                      />
                      <input
                        type="text"
                        aria-label="Edit watchlist symbols"
                        value={editWlTickers}
                        onChange={(e) => setEditWlTickers(e.target.value)}
                        placeholder="Comma or space separated tickers"
                        style={{
                          padding: '5px 8px',
                          borderRadius: 5,
                          border: '1px solid var(--f-rule)',
                          background: 'var(--f-surface)',
                          color: 'var(--f-ink)',
                          fontSize: 12,
                          fontFamily: '"JetBrains Mono", monospace',
                          flex: '1 1 280px',
                        }}
                      />
                      <button type="submit" className="folio-btn primary">
                        <Check size={12} />
                        <span>Save Changes</span>
                      </button>
                      <button
                        type="button"
                        className="folio-btn"
                        onClick={() => setEditingWlId(null)}
                      >
                        Cancel
                      </button>
                    </form>
                  )}

                  {/* Quick Removable Ticker Chips */}
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 5 }}>
                    {activeCustomWatchlist.symbols.length === 0 ? (
                      <span style={{ fontSize: 11.5, color: 'var(--f-ink-3)' }}>
                        No stocks yet — type tickers above (e.g. NVDA, PLTR, SOFI) and click Add.
                      </span>
                    ) : (
                      activeCustomWatchlist.symbols.map((sym) => (
                        <span
                          key={sym}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            padding: '2px 6px 2px 8px',
                            borderRadius: 4,
                            border: '1px solid var(--f-rule)',
                            background: 'var(--f-paper)',
                            fontFamily: '"JetBrains Mono", monospace',
                            fontSize: 11.5,
                            fontWeight: 700,
                            color: 'var(--f-ink)',
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => onInspectSymbol(sym, activeCustomWatchlist.symbols)}
                            style={{
                              border: 'none',
                              background: 'transparent',
                              padding: 0,
                              color: 'inherit',
                              font: 'inherit',
                              cursor: 'pointer',
                            }}
                          >
                            {sym}
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove ${sym}`}
                            title={`Remove ${sym}`}
                            onClick={() => onRemoveWatchlistSymbol(activeCustomWatchlist.id, sym)}
                            style={{
                              border: 'none',
                              background: 'transparent',
                              padding: '0 2px',
                              color: 'var(--f-neg)',
                              cursor: 'pointer',
                              fontWeight: 800,
                              fontSize: 13,
                              lineHeight: 1,
                            }}
                          >
                            ×
                          </button>
                        </span>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {showStepGlance && activeStepGroup && (
              <CandleGlanceWall
                syms={activeStepGroup.syms}
                records={records}
                flaggedSet={flaggedSet}
                ratings={state.ratings}
                config={config}
                dataVersion={dataVersion}
                defaultTf="4h"
                defaultCols={4}
                defaultSize="M"
                defaultBars={56}
                initialLimit={30}
                onToggleFlag={onToggleFlag}
                onInspectSymbol={onInspectSymbol}
                onRemoveSymbol={
                  activeCustomWatchlist
                    ? (sym) => onRemoveWatchlistSymbol(activeCustomWatchlist.id, sym)
                    : undefined
                }
              />
            )}
          </div>
        </section>
        )}

        {/* ================================================================
            SPREAD 02: INTERACTIVE BREAKOUT TAPE TERMINAL
            ================================================================ */}
        {showSpread('02') && (
        <section id="folio-spread-2" className={spreadClass}>
          <div className="folio-kicker">SPREAD 02 · INTERACTIVE BREAKOUT TAPE TERMINAL</div>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'flex-end',
              gap: 12,
              marginBottom: 14,
            }}
          >
            <div>
              <h2 className="folio-h2">Step-by-step chart triage &amp; grading.</h2>
              <p className="folio-lede" style={{ marginBottom: 0 }}>
                Dual-timeframe candlestick charts with Donchian breakout channels, +BOS/+CHoCH
                structure, EP4/EP9 markers, and live Yahoo Finance updates synced to your custom
                candle &amp; volume palette.
              </p>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
              <div className="folio-seg">
                <button
                  type="button"
                  className={`folio-seg-btn${termLayout === 'multi' ? ' active' : ''}`}
                  onClick={() => setTermLayout('multi')}
                >
                  2x Multi
                </button>
                <button
                  type="button"
                  className={`folio-seg-btn${termLayout === 'quad' ? ' active' : ''}`}
                  onClick={() => setTermLayout('quad')}
                >
                  2x2 Quad
                </button>
                <button
                  type="button"
                  className={`folio-seg-btn${termLayout === 'single' ? ' active' : ''}`}
                  onClick={() => setTermLayout('single')}
                >
                  1x Single
                </button>
              </div>
              {termLayout === 'multi' ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                  <span className="tf-pick-grp">
                    <span className="tf-pick-lbl">P:</span>
                    <select
                      className="sel-mini"
                      aria-label="Dashboard primary timeframe"
                      value={termPairTfs[0]}
                      onChange={(e) =>
                        setTermPairTfs([e.target.value as TimeframeKey, termPairTfs[1]])
                      }
                    >
                      {SINGLE_TFS.map(([tfKey, lbl]) => (
                        <option key={tfKey} value={tfKey}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                    <span className="tf-pick-lbl">S:</span>
                    <select
                      className="sel-mini"
                      aria-label="Dashboard secondary timeframe"
                      value={termPairTfs[1]}
                      onChange={(e) =>
                        setTermPairTfs([termPairTfs[0], e.target.value as TimeframeKey])
                      }
                    >
                      {SINGLE_TFS.map(([tfKey, lbl]) => (
                        <option key={tfKey} value={tfKey}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                  </span>
                  <div className="folio-seg">
                    {PAIR_ORDER.map((pk) => {
                      const isMatch =
                        termPairTfs[0] === PAIR_TFS[pk][0] && termPairTfs[1] === PAIR_TFS[pk][1];
                      return (
                        <button
                          key={pk}
                          type="button"
                          className={`folio-seg-btn${isMatch ? ' active' : ''}`}
                          onClick={() => setTermPairTfs([...PAIR_TFS[pk]])}
                        >
                          {PAIR_LABELS[pk]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : termLayout === 'quad' ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                  <span className="tf-pick-grp">
                    {([0, 1, 2, 3] as const).map((slot) => (
                      <React.Fragment key={slot}>
                        <span className="tf-pick-lbl">{slot + 1}:</span>
                        <select
                          className="sel-mini"
                          aria-label={`Dashboard quad timeframe ${slot + 1}`}
                          value={termQuadTfs[slot]}
                          onChange={(e) => {
                            const next: [TimeframeKey, TimeframeKey, TimeframeKey, TimeframeKey] = [
                              ...termQuadTfs,
                            ];
                            next[slot] = e.target.value as TimeframeKey;
                            setTermQuadTfs(next);
                          }}
                        >
                          {SINGLE_TFS.map(([tfKey, lbl]) => (
                            <option key={tfKey} value={tfKey}>
                              {lbl}
                            </option>
                          ))}
                        </select>
                      </React.Fragment>
                    ))}
                  </span>
                  <div className="folio-seg">
                    {QUAD_PRESETS.map((qp) => {
                      const isMatch = qp.tfs.every((t, i) => termQuadTfs[i] === t);
                      return (
                        <button
                          key={qp.id}
                          type="button"
                          className={`folio-seg-btn${isMatch ? ' active' : ''}`}
                          onClick={() => setTermQuadTfs([...qp.tfs])}
                        >
                          {qp.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="folio-seg">
                  {SINGLE_TFS.map(([tfKey, lbl]) => (
                    <button
                      key={tfKey}
                      type="button"
                      className={`folio-seg-btn${termTf === tfKey ? ' active' : ''}`}
                      onClick={() => setTermTf(tfKey)}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="folio-panel">
            {/* Quick Ticker Ribbon */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 12 }}>
              {quickTapeSyms.map((s) => (
                <button
                  key={s}
                  type="button"
                  className={`folio-btn${focusSym === s ? ' primary' : ''}`}
                  onClick={() => setFocusSym(s)}
                >
                  {s}
                </button>
              ))}
            </div>

            {activeFocusRec && (
              <>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                    paddingBottom: 10,
                    marginBottom: 10,
                    borderBottom: '1px solid var(--f-rule)',
                  }}
                >
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: 10 }}>
                    <strong style={{ fontSize: 18, fontFamily: '"JetBrains Mono", monospace' }}>
                      {activeFocusRec.sym}
                    </strong>
                    <span style={{ color: 'var(--f-ink-2)', fontSize: 13 }}>
                      {activeFocusRec.name}
                    </span>
                    <span style={{ fontFamily: '"JetBrains Mono", monospace', fontWeight: 700 }}>
                      ${activeFocusRec.lastPx.toFixed(2)}
                    </span>
                    <span
                      style={{
                        fontFamily: '"JetBrains Mono", monospace',
                        fontWeight: 700,
                        color: activeFocusRec.perf1d >= 0 ? 'var(--f-pos)' : 'var(--f-neg)',
                      }}
                    >
                      1D {fmtPct(activeFocusRec.perf1d)}
                    </span>
                    <span style={{ fontSize: 12, color: 'var(--f-ink-3)' }}>
                      {activeFocusRec.setupLabel} · RS {activeFocusRec.rsRank}
                    </span>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                    <button
                      type="button"
                      className={`folio-btn${flaggedSet.has(activeFocusRec.sym) ? ' primary' : ''}`}
                      onClick={() => onToggleFlag(activeFocusRec.sym)}
                    >
                      <Star size={12} />
                      <span>{flaggedSet.has(activeFocusRec.sym) ? 'Flagged' : 'Flag'}</span>
                    </button>

                    <div className="folio-seg" role="group" aria-label={`Grade ${activeFocusRec.sym}`}>
                      {GRADES.map((g) => (
                        <button
                          key={g}
                          type="button"
                          className={`folio-seg-btn${state.ratings[activeFocusRec.sym] === g ? ' active' : ''}`}
                          onClick={() => onSetRating(activeFocusRec.sym, g)}
                        >
                          {g}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      className="folio-btn"
                      onClick={() => onPullLiveYahoo(activeFocusRec.sym, activeFocusTfs)}
                    >
                      <RefreshCw size={12} />
                      <span>Live YF</span>
                    </button>

                    <button
                      type="button"
                      className="folio-btn primary"
                      onClick={() => onInspectSymbol(activeFocusRec.sym, quickTapeSyms)}
                    >
                      <Expand size={12} />
                      <span>Full-Width</span>
                    </button>
                  </div>
                </div>

                <div
                  className={`chart-pair${termLayout === 'single' ? ' single' : termLayout === 'quad' ? ' quad' : ''}`}
                >
                  {activeFocusTfs.map((tf, tfIdx) => (
                    <div key={`${activeFocusRec.sym}-${tfIdx}-${tf}`} className="chart-pane">
                      <CandlestickCanvas
                        sym={activeFocusRec.sym}
                        tf={tf}
                        config={config}
                        dataVersion={dataVersion}
                        height={
                          termLayout === 'quad'
                            ? 300
                            : dashViewMode === 'tabs'
                              ? 460
                              : 390
                        }
                        maxBars={termLayout === 'quad' ? 72 : undefined}
                      />
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </section>
        )}

        {/* ================================================================
            SPREAD 03: SECTOR ROTATION — CAP-WEIGHTED SPDR vs EQUAL-WT RSP
            ================================================================ */}
        {showSpread('03') && (
        <section id="folio-spread-3" className={spreadClass}>
          <div className="folio-kicker">SPREAD 03 · SECTOR ROTATION &amp; PARTICIPATION BREADTH</div>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'flex-end',
              gap: 12,
              marginBottom: 16,
            }}
          >
            <div>
              <h2 className="folio-h2">Cap-weighted SPDR vs. Equal-weight RSP.</h2>
              <p className="folio-lede" style={{ marginBottom: 0 }}>
                Compare mega-cap leadership against broad equal-weight sector participation. Click
                any sector row to inspect its chart.
              </p>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <div className="folio-seg" role="group" aria-label="Sector view mode">
                {(
                  [
                    ['bars', 'Bars & Spread'],
                    ['spdr', 'SPDR Charts'],
                    ['rsp', 'RSP Charts'],
                    ['holdings', 'Holdings'],
                  ] as const
                ).map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    className={`folio-seg-btn${secView === id ? ' active' : ''}`}
                    onClick={() => setSecView(id)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <div className="folio-seg" role="group" aria-label="Sector rotation period">
                {(['1d', '5d', '1m', '3m', '6m', 'ytd', '1y'] as PeriodKey[]).map((pk) => (
                  <button
                    key={pk}
                    type="button"
                    className={`folio-seg-btn${secPeriod === pk ? ' active' : ''}`}
                    onClick={() => setSecPeriod(pk)}
                  >
                    {pk.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {secView === 'bars' && (
            <div className="folio-panel">
              <div className="folio-panel-hdr">
                <span className="folio-panel-title">
                  11 GICS SECTORS — {secPeriod.toUpperCase()} RETURN COMPARISON
                </span>
                <span style={{ fontSize: 11.5, color: 'var(--f-ink-2)', fontFamily: '"JetBrains Mono", monospace' }}>
                  <span style={{ color: 'var(--f-accent-a)', fontWeight: 700 }}>■ SPDR Cap-Wt</span>
                  {' · '}
                  <span style={{ color: 'var(--f-accent-b)', fontWeight: 700 }}>■ RSP Equal-Wt</span>
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                {sectorRows.map((row) => {
                  const spdrW = Math.min(100, (Math.abs(row.spdrPct) / maxSecAbs) * 100);
                  const rspW = Math.min(100, (Math.abs(row.rspPct) / maxSecAbs) * 100);
                  return (
                    <div
                      key={row.spdr}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '150px 1fr 220px',
                        alignItems: 'center',
                        gap: 12,
                        padding: '4px 0',
                        borderBottom: '1px solid var(--f-rule)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => onInspectSymbol(row.spdr, sectorRows.map((r) => r.spdr))}
                        style={{
                          textAlign: 'left',
                          background: 'transparent',
                          border: 'none',
                          padding: 0,
                          cursor: 'pointer',
                          color: 'var(--f-ink)',
                        }}
                      >
                        <div style={{ fontWeight: 700, fontSize: 12.5 }}>{row.sector}</div>
                        <div style={{ fontSize: 11, color: 'var(--f-ink-3)', fontFamily: '"JetBrains Mono", monospace' }}>
                          {row.spdr} / {row.rsp}
                        </div>
                      </button>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div
                            style={{
                              height: 10,
                              width: `${Math.max(2, spdrW)}%`,
                              background: 'var(--f-accent-a)',
                              borderRadius: 2,
                            }}
                          />
                          <span
                            style={{
                              fontFamily: '"JetBrains Mono", monospace',
                              fontSize: 11,
                              fontWeight: 700,
                              color: row.spdrPct >= 0 ? 'var(--f-pos)' : 'var(--f-neg)',
                            }}
                          >
                            {row.spdr} {fmtPct(row.spdrPct)}
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div
                            style={{
                              height: 10,
                              width: `${Math.max(2, rspW)}%`,
                              background: 'var(--f-accent-b)',
                              borderRadius: 2,
                            }}
                          />
                          <span
                            style={{
                              fontFamily: '"JetBrains Mono", monospace',
                              fontSize: 11,
                              fontWeight: 700,
                              color: row.rspPct >= 0 ? 'var(--f-pos)' : 'var(--f-neg)',
                            }}
                          >
                            {row.rsp} {fmtPct(row.rspPct)}
                          </span>
                        </div>
                      </div>

                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'flex-end',
                          gap: 8,
                        }}
                      >
                        <span
                          style={{
                            fontFamily: '"JetBrains Mono", monospace',
                            fontSize: 11.5,
                            color: row.spread >= 0 ? 'var(--f-pos)' : 'var(--f-ink-3)',
                          }}
                        >
                          RSP {fmtPct(row.spread)}
                        </span>
                        <button
                          type="button"
                          className="folio-btn"
                          onClick={() => {
                            setSecHoldingEtf(row.spdr);
                            setSecView('holdings');
                          }}
                        >
                          <CandlestickChart size={12} />
                          <span>Holdings ({(ETF_HOLDINGS_MAP[row.spdr] || []).length})</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {secView === 'spdr' && (
            <CandleGlanceWall
              syms={sectorRows.map((r) => r.spdr)}
              records={records}
              flaggedSet={flaggedSet}
              ratings={state.ratings}
              config={config}
              dataVersion={dataVersion}
              defaultTf="4h"
              defaultCols={4}
              defaultSize="M"
              defaultBars={56}
              initialLimit={15}
              onToggleFlag={onToggleFlag}
              onInspectSymbol={onInspectSymbol}
            />
          )}

          {secView === 'rsp' && (
            <CandleGlanceWall
              syms={sectorRows.map((r) => r.rsp)}
              records={records}
              flaggedSet={flaggedSet}
              ratings={state.ratings}
              config={config}
              dataVersion={dataVersion}
              defaultTf="4h"
              defaultCols={4}
              defaultSize="M"
              defaultBars={56}
              initialLimit={15}
              onToggleFlag={onToggleFlag}
              onInspectSymbol={onInspectSymbol}
            />
          )}

          {secView === 'holdings' && (
            <div>
              <div className="folio-panel" style={{ padding: '10px 14px', marginBottom: 12 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                  <span className="folio-panel-title" style={{ marginRight: 4 }}>
                    SPDR / EQ RSP HOLDINGS:
                  </span>
                  <button
                    type="button"
                    className={`folio-btn${secHoldingEtf === 'SPY' ? ' primary' : ''}`}
                    onClick={() => setSecHoldingEtf('SPY')}
                  >
                    SPY / RSP · All S&amp;P 500 ({(ETF_HOLDINGS_MAP.SPY || []).length})
                  </button>
                  {sectorRows.map((row) => {
                    const cnt = (ETF_HOLDINGS_MAP[row.spdr] || []).length;
                    return (
                      <button
                        key={row.spdr}
                        type="button"
                        className={`folio-btn${secHoldingEtf === row.spdr ? ' primary' : ''}`}
                        onClick={() => setSecHoldingEtf(row.spdr)}
                      >
                        {row.spdr}/{row.rsp} · {row.sector} ({cnt})
                      </button>
                    );
                  })}
                </div>
              </div>
              <CandleGlanceWall
                syms={secHoldingSyms}
                records={records}
                flaggedSet={flaggedSet}
                ratings={state.ratings}
                config={config}
                dataVersion={dataVersion}
                defaultTf="4h"
                defaultCols={4}
                defaultSize="M"
                defaultBars={56}
                initialLimit={secHoldingEtf === 'SPY' || secHoldingEtf === 'RSP' ? 36 : 90}
                onToggleFlag={onToggleFlag}
                onInspectSymbol={onInspectSymbol}
              />
            </div>
          )}
        </section>
        )}

        {/* ================================================================
            SPREAD 04: RS RANK vs 1M RETURN SCATTER & EP SURGE RADAR
            ================================================================ */}
        {showSpread('04') && (
        <section id="folio-spread-4" className={spreadClass}>
          <div className="folio-kicker">SPREAD 04 · MOMENTUM SCATTER &amp; EP SURGE RADAR</div>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'flex-end',
              gap: 12,
              marginBottom: 14,
            }}
          >
            <div>
              <h2 className="folio-h2">Relative strength vs. 1-month velocity.</h2>
              <p className="folio-lede" style={{ marginBottom: 0 }}>
                Upper-right quadrant isolates high-RS leaders accelerating on volume. Highlighted
                rings mark fresh EP +4% surge setups. Click any dot to open its chart.
              </p>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <div className="folio-seg" role="group" aria-label="Scatter view mode">
                <button
                  type="button"
                  className={`folio-seg-btn${scatterView === 'scatter' ? ' active' : ''}`}
                  onClick={() => setScatterView('scatter')}
                >
                  RS Scatter
                </button>
                <button
                  type="button"
                  className={`folio-seg-btn${scatterView === 'glance' ? ' active' : ''}`}
                  onClick={() => setScatterView('glance')}
                >
                  CandleGlance ({scatterGlanceSyms.length})
                </button>
              </div>
              <div className="folio-seg" role="group" aria-label="Scatter plot filter">
                {(
                  [
                    ['all', 'All'],
                    ['stocks', 'Stocks'],
                    ['etfs', 'ETFs'],
                    ['flagged', 'Flagged'],
                    ['ep', 'EP +4%'],
                  ] as const
                ).map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    className={`folio-seg-btn${scatterFilter === id ? ' active' : ''}`}
                    onClick={() => setScatterFilter(id)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {scatterView === 'scatter' ? (
          <div className="folio-panel">
            <div className="folio-panel-hdr">
              <span className="folio-panel-title">
                RS RANK (0–99) vs 1M RETURN (%) · {scatterData.pts.length} SYMBOLS PLOTTED
              </span>
              <span style={{ fontSize: 11, fontFamily: '"JetBrains Mono", monospace', color: 'var(--f-ink-3)' }}>
                {scatterHoverRec
                  ? `${scatterHoverRec.sym} · $${scatterHoverRec.lastPx.toFixed(2)} · RS ${scatterHoverRec.rsRank} · 1M ${fmtPct(scatterHoverRec.perf1m)} · ${scatterHoverRec.setupLabel}`
                  : 'Hover or click any point to inspect'}
              </span>
            </div>

            <svg
              viewBox="0 0 920 340"
              role="img"
              aria-label="Scatter plot of RS Rank versus 1 Month Return"
              style={{ width: '100%', height: 'auto', display: 'block' }}
            >
              {/* Grid lines */}
              {[-30, -15, 0, 15, 30, 45].map((yv) => {
                const py = 295 - ((yv + 45) / 110) * 265;
                return (
                  <g key={yv}>
                    <line
                      x1={52}
                      x2={896}
                      y1={py}
                      y2={py}
                      stroke={yv === 0 ? 'var(--f-ink-3)' : 'var(--f-rule)'}
                      strokeDasharray={yv === 0 ? '4 4' : undefined}
                      strokeWidth={yv === 0 ? 1.2 : 0.8}
                    />
                    <text
                      x={44}
                      y={py + 4}
                      textAnchor="end"
                      fill="var(--f-ink-3)"
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {yv > 0 ? `+${yv}%` : `${yv}%`}
                    </text>
                  </g>
                );
              })}

              {[0, 25, 50, 75, 100].map((xv) => {
                const px = 52 + (xv / 100) * 844;
                return (
                  <g key={xv}>
                    <line
                      x1={px}
                      x2={px}
                      y1={24}
                      y2={295}
                      stroke="var(--f-rule)"
                      strokeWidth={xv === 50 ? 1.1 : 0.7}
                      strokeDasharray={xv === 50 ? '4 4' : undefined}
                    />
                    <text
                      x={px}
                      y={314}
                      textAnchor="middle"
                      fill="var(--f-ink-3)"
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      RS {xv}
                    </text>
                  </g>
                );
              })}

              {/* OLS Regression Line */}
              {(() => {
                const y0 = Math.max(-45, Math.min(65, scatterData.intercept));
                const y100 = Math.max(-45, Math.min(65, scatterData.intercept + scatterData.slope * 100));
                const py0 = 295 - ((y0 + 45) / 110) * 265;
                const py100 = 295 - ((y100 + 45) / 110) * 265;
                return (
                  <line
                    x1={52}
                    y1={py0}
                    x2={896}
                    y2={py100}
                    stroke="var(--f-accent-a)"
                    strokeWidth={1.6}
                    strokeDasharray="6 4"
                    opacity={0.75}
                  />
                );
              })()}

              {/* Quadrant label */}
              <text
                x={720}
                y={34}
                textAnchor="middle"
                fill="var(--f-pos)"
                fontSize="10.5"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                HIGH-RS LEADERS
              </text>

              {/* Data points */}
              {(() => {
                const topLabels = new Set(
                  [...scatterData.pts]
                    .filter((d) => d.isEp && d.x >= 82)
                    .sort((a, b) => b.rawY - a.rawY)
                    .filter((d, i, arr) => {
                      if (i === 0) return true;
                      const prev = arr[i - 1];
                      return Math.abs(d.rawY - prev.rawY) >= 4.5 || Math.abs(d.x - prev.x) >= 6;
                    })
                    .slice(0, 5)
                    .map((d) => d.sym),
                );
                return scatterData.pts.map((p) => {
                  const cx = 52 + (p.x / 100) * 844;
                  const cy = 295 - ((p.y + 45) / 110) * 265;
                  const isHov = scatterHover === p.sym;
                  const fill = p.isEp
                    ? 'var(--f-accent-b)'
                    : p.isBull
                      ? 'var(--f-pos)'
                      : p.isLwk
                        ? 'var(--f-neg)'
                        : 'var(--f-accent-a)';
                  const placeLeft = cx > 820;
                  return (
                    <g
                      key={p.sym}
                      style={{ cursor: 'pointer' }}
                      onMouseEnter={() => setScatterHover(p.sym)}
                      onMouseLeave={() => setScatterHover(null)}
                      onClick={() =>
                        onInspectSymbol(
                          p.sym,
                          scatterData.pts.map((d) => d.sym),
                        )
                      }
                    >
                      {p.isEp && (
                        <circle
                          cx={cx}
                          cy={cy}
                          r={isHov ? 10 : 7.5}
                          fill="none"
                          stroke="var(--f-accent-b)"
                          strokeWidth={1.3}
                          opacity={0.7}
                        />
                      )}
                      <circle
                        cx={cx}
                        cy={cy}
                        r={isHov ? 6.5 : p.isFlagged ? 4.8 : 3.7}
                        fill={fill}
                        stroke={p.isFlagged || isHov ? 'var(--f-ink)' : 'none'}
                        strokeWidth={isHov ? 1.8 : 1}
                        opacity={isHov ? 1 : 0.85}
                      />
                      {(isHov || topLabels.has(p.sym)) && (
                        <text
                          x={placeLeft ? cx - 9 : cx + 9}
                          y={cy + 3}
                          textAnchor={placeLeft ? 'end' : 'start'}
                          fill="var(--f-ink)"
                          fontSize="10"
                          fontWeight="700"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {p.sym}
                        </text>
                      )}
                    </g>
                  );
                });
              })()}
            </svg>
          </div>
          ) : (
            <CandleGlanceWall
              key={`scatter-glance-${scatterFilter}`}
              syms={scatterGlanceSyms}
              records={records}
              flaggedSet={flaggedSet}
              ratings={state.ratings}
              config={config}
              dataVersion={dataVersion}
              defaultTf="4h"
              defaultCols={4}
              defaultSize="M"
              defaultBars={56}
              initialLimit={24}
              onToggleFlag={onToggleFlag}
              onInspectSymbol={onInspectSymbol}
            />
          )}
        </section>
        )}

        {/* ================================================================
            SPREAD 05: TOP LEADERS vs BOTTOM LAGGARDS DIVERGING BARS
            ================================================================ */}
        {showSpread('05') && (
        <section id="folio-spread-5" className={spreadClass}>
          <div className="folio-kicker">SPREAD 05 · PERFORMANCE DISPERSION</div>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'flex-end',
              gap: 12,
              marginBottom: 14,
            }}
          >
            <div>
              <h2 className="folio-h2">Top 20 leaders vs. bottom 20 laggards.</h2>
              <p className="folio-lede" style={{ marginBottom: 0 }}>
                Inspect performance dispersion across horizons or switch directly to CandleGlance
                charts for the top 20 or bottom 20 names.
              </p>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <div className="folio-seg" role="group" aria-label="Performance view mode">
                {(
                  [
                    ['bars', 'Ranked Bars'],
                    ['topGlance', 'Top 20 Charts'],
                    ['botGlance', 'Bot 20 Charts'],
                  ] as const
                ).map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    className={`folio-seg-btn${perfView === id ? ' active' : ''}`}
                    onClick={() => setPerfView(id)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <div className="folio-seg">
                {(['1d', '1w', '1m', '3m'] as const).map((h) => (
                  <button
                    key={h}
                    type="button"
                    className={`folio-seg-btn${perfTf === h ? ' active' : ''}`}
                    onClick={() => setPerfTf(h)}
                  >
                    {h.toUpperCase()}
                  </button>
                ))}
              </div>
              <div className="folio-seg">
                {(['stocks', 'etfs', 'all'] as const).map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    className={`folio-seg-btn${perfScope === sc ? ' active' : ''}`}
                    onClick={() => setPerfScope(sc)}
                  >
                    {sc.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {perfView === 'bars' ? (
          <div className="folio-grid-even">
            {[
              { title: `TOP 20 LEADERS (${perfTf.toUpperCase()})`, list: perfPayload.top, positive: true },
              { title: `BOTTOM 20 LAGGARDS (${perfTf.toUpperCase()})`, list: perfPayload.bottom, positive: false },
            ].map((side) => (
              <div key={side.title} className="folio-panel">
                <div className="folio-panel-hdr">
                  <span className="folio-panel-title">{side.title}</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {side.list.map((sym, idx) => {
                    const r = records[sym];
                    if (!r) return null;
                    const val = getPerfVal(r);
                    const pctW = Math.min(100, (Math.abs(val) / maxPerfAbs) * 100);
                    return (
                      <button
                        key={sym}
                        type="button"
                        onClick={() => onInspectSymbol(sym, side.list)}
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '26px 64px 1fr 74px',
                          alignItems: 'center',
                          gap: 8,
                          background: 'transparent',
                          border: 'none',
                          padding: '3px 4px',
                          cursor: 'pointer',
                          textAlign: 'left',
                          color: 'var(--f-ink)',
                        }}
                      >
                        <span style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 11, color: 'var(--f-ink-3)' }}>
                          {idx + 1}.
                        </span>
                        <strong style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 12 }}>
                          {sym}
                        </strong>
                        <div style={{ background: 'var(--f-paper)', height: 12, borderRadius: 2, overflow: 'hidden' }}>
                          <div
                            style={{
                              width: `${Math.max(4, pctW)}%`,
                              height: '100%',
                              background: side.positive ? 'var(--f-pos)' : 'var(--f-neg)',
                            }}
                          />
                        </div>
                        <span
                          style={{
                            textAlign: 'right',
                            fontFamily: '"JetBrains Mono", monospace',
                            fontSize: 11.5,
                            fontWeight: 700,
                            color: val >= 0 ? 'var(--f-pos)' : 'var(--f-neg)',
                          }}
                        >
                          {fmtPct(val)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          ) : (
            <CandleGlanceWall
              key={`perf-${perfView}-${perfTf}-${perfScope}`}
              syms={perfView === 'topGlance' ? perfPayload.top : perfPayload.bottom}
              records={records}
              flaggedSet={flaggedSet}
              ratings={state.ratings}
              config={config}
              dataVersion={dataVersion}
              defaultTf="4h"
              defaultCols={4}
              defaultSize="M"
              defaultBars={56}
              initialLimit={20}
              onToggleFlag={onToggleFlag}
              onInspectSymbol={onInspectSymbol}
            />
          )}
        </section>
        )}

        {/* ================================================================
            SPREAD 06: 10-DAY PERSISTENCE & GRADE HEATMAP
            ================================================================ */}
        {showSpread('06') && (
        <section id="folio-spread-6" className={spreadClass}>
          <div className="folio-kicker">SPREAD 06 · MULTI-DAY PERSISTENCE MATRIX</div>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'flex-end',
              gap: 12,
              marginBottom: 14,
            }}
          >
            <div>
              <h2 className="folio-h2">10-day watchlist survival &amp; grade evolution.</h2>
              <p className="folio-lede" style={{ marginBottom: 0 }}>
                Track which flagged leaders survive across consecutive sessions ({trackerPayload.survivorsCount}{' '}
                multi-day survivors today). Click any ticker or switch to CandleGlance to scan all
                streak leaders.
              </p>
            </div>
            <div className="folio-seg" role="group" aria-label="Streaks view mode">
              <button
                type="button"
                className={`folio-seg-btn${streakView === 'matrix' ? ' active' : ''}`}
                onClick={() => setStreakView('matrix')}
              >
                Persistence Matrix
              </button>
              <button
                type="button"
                className={`folio-seg-btn${streakView === 'glance' ? ' active' : ''}`}
                onClick={() => setStreakView('glance')}
              >
                CandleGlance ({trackerPayload.rows.length})
              </button>
            </div>
          </div>

          {streakView === 'matrix' ? (
          <div className="folio-panel" style={{ overflowX: 'auto' }}>
            <table className="folio-table">
              <thead>
                <tr>
                  <th>Ticker</th>
                  <th>Grade</th>
                  <th>Streak</th>
                  <th>Setup</th>
                  <th style={{ textAlign: 'right' }}>1D %</th>
                  {trackerPayload.dates.map((d) => (
                    <th key={d} style={{ textAlign: 'center' }}>
                      {d.slice(5)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {trackerPayload.rows.slice(0, 18).map((row) => (
                  <tr key={row.sym}>
                    <td>
                      <button
                        type="button"
                        onClick={() =>
                          onInspectSymbol(
                            row.sym,
                            trackerPayload.rows.map((r) => r.sym),
                          )
                        }
                        style={{
                          background: 'transparent',
                          border: 'none',
                          padding: 0,
                          fontFamily: '"JetBrains Mono", monospace',
                          fontWeight: 800,
                          color: 'var(--f-accent-a)',
                          cursor: 'pointer',
                        }}
                      >
                        {row.sym}
                      </button>
                    </td>
                    <td style={{ fontFamily: '"JetBrains Mono", monospace', fontWeight: 700 }}>
                      {row.grade || '—'}
                    </td>
                    <td style={{ fontFamily: '"JetBrains Mono", monospace' }}>{row.streak}d</td>
                    <td style={{ color: 'var(--f-ink-2)' }}>{row.setupLabel}</td>
                    <td
                      style={{
                        textAlign: 'right',
                        fontFamily: '"JetBrains Mono", monospace',
                        fontWeight: 700,
                        color: (row.perf1d ?? 0) >= 0 ? 'var(--f-pos)' : 'var(--f-neg)',
                      }}
                    >
                      {fmtPct(row.perf1d)}
                    </td>
                    {row.cells.map((c) => (
                      <td
                        key={c.date}
                        className="folio-hm-cell"
                        style={{
                          background: c.flagged ? 'var(--f-tint-a)' : 'transparent',
                          color: c.flagged ? 'var(--f-accent-a)' : 'var(--f-ink-3)',
                        }}
                      >
                        {c.flagged ? c.grade || '✓' : '·'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          ) : (
            <CandleGlanceWall
              key="streaks-glance"
              syms={trackerPayload.rows.map((r) => r.sym)}
              records={records}
              flaggedSet={flaggedSet}
              ratings={state.ratings}
              config={config}
              dataVersion={dataVersion}
              defaultTf="4h"
              defaultCols={4}
              defaultSize="M"
              defaultBars={56}
              initialLimit={24}
              onToggleFlag={onToggleFlag}
              onInspectSymbol={onInspectSymbol}
            />
          )}
        </section>
        )}

        {/* ================================================================
            SPREAD 07: CANDLEGLANCE MINI-CHART WALL
            ================================================================ */}
        {showSpread('07') && (
        <section id="folio-spread-7" className={spreadClass}>
          <div className="folio-kicker">SPREAD 07 · VISUAL TAPE WALL</div>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'flex-end',
              gap: 12,
              marginBottom: 14,
            }}
          >
            <div>
              <h2 className="folio-h2">CandleGlance mini-chart gallery.</h2>
              <p className="folio-lede" style={{ marginBottom: 0 }}>
                Rapid visual scan synced to your chosen candle &amp; volume bar colors. Click any
                tile to open the full-width breakout modal.
              </p>
            </div>
            <div className="folio-seg" role="group" aria-label="Dashboard CandleGlance source">
              {(
                [
                  ['flagged', `Flagged (${state.flagged.length})`],
                  ['mag7', 'MAG7 (7)'],
                  ['dia', 'DIA 30 (30)'],
                  ['topgrades', 'A+ / A'],
                  ['ep5', `EP +4% (${epPayload.ep5.length})`],
                  ['top1d', 'Top 20 1D'],
                  ['spdr', 'SPDR 11'],
                  ...watchlists.map((w): [string, string] => [`wl:${w.id}`, `${w.name} (${w.symbols.length})`]),
                ] as Array<[string, string]>
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  className={`folio-seg-btn${glanceSource === id ? ' active' : ''}`}
                  onClick={() => setGlanceSource(id)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <CandleGlanceWall
            syms={glanceSyms}
            records={records}
            flaggedSet={flaggedSet}
            ratings={state.ratings}
            config={config}
            dataVersion={dataVersion}
            defaultTf="4h"
            defaultCols={4}
            defaultSize="M"
            defaultBars={56}
            initialLimit={30}
            onToggleFlag={onToggleFlag}
            onInspectSymbol={onInspectSymbol}
          />
        </section>
        )}
      </div>
    </div>
  );
};
