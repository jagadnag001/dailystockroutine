import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CandlestickChart,
  ClipboardCopy,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Table2,
} from 'lucide-react';
import type {
  ChartVisualConfig,
  CustomWatchlist,
  Grade,
  ShortTfKey,
  SymbolRecord,
  TimeframeKey,
} from '../types';
import {
  BREADTH_AXIS_OPTIONS,
  BREADTH_COLOR_OPTIONS,
  BREADTH_PRESETS,
  BREADTH_SIZE_OPTIONS,
  BREADTH_Y_AXIS_OPTIONS,
  FINVIZ_SECTOR_COLORS,
  GRADE_COLORS,
  RS_MODE_COLORS,
  buildBreadthUniverseOptions,
  computeBubbleLayout,
  formatMetricValue,
  resolveBreadthUniverse,
  type BreadthAxisKey,
  type BreadthColorKey,
  type BreadthSizeKey,
  type BubblePoint,
} from '../engine/breadth';
import { buildScreenerCsv } from '../engine/treemap';
import { MINI_TFS, copyTextToClipboard, fmtPct, gradePillClass } from '../utils/format';
import { CandlestickCanvas } from './CandlestickCanvas';
import { CandleGlanceWall } from './CandleGlanceWall';

interface BreadthTrackerTabProps {
  records: Record<string, SymbolRecord>;
  flaggedList: string[];
  flaggedSet: Set<string>;
  ratings: Record<string, Grade>;
  notes: Record<string, string>;
  coreSymbols: string[];
  watchlists: CustomWatchlist[];
  config: ChartVisualConfig;
  dataVersion: number;
  globalSearch: string;
  onToggleFlag: (sym: string) => void;
  onInspectSymbol: (sym: string, list: string[]) => void;
  onToast: (msg: string) => void;
}

type SliceFilter = 'all' | 'lrs' | 'trs' | 'lwk' | 'flagged' | 'strong_cr' | 'high_buzz';
type LeaderSortKey =
  | 'yVal'
  | 'sym'
  | 'lastPx'
  | 'chgFromOpen'
  | 'perf1d'
  | 'perf1w'
  | 'perf1m'
  | 'perf1y'
  | 'volumeM'
  | 'closingRange'
  | 'volBuzz'
  | 'relVol'
  | 'rsRank';

const QUICK_UNIVERSES: Array<{ id: string; label: string }> = [
  { id: 'step_qqq', label: 'QQQ' },
  { id: 'all_stocks', label: 'All Stocks' },
  { id: 'all_etfs', label: 'All ETFs' },
  { id: 'step_index', label: 'Index' },
  { id: 'step_spdr', label: 'SPDR' },
  { id: 'step_rsp', label: 'RSP' },
  { id: 'step_tech', label: 'Tech & AI' },
  { id: 'step_core', label: '9. Core' },
  { id: 'flagged', label: '★ Flagged' },
];

const QUICK_Y_METRICS: Array<{ key: BreadthAxisKey; label: string }> = [
  { key: 'chgFromOpen', label: 'Open %' },
  { key: 'perf1d', label: '1D %' },
  { key: 'perf1w', label: '1W %' },
  { key: 'perf1m', label: '1M %' },
  { key: 'perf3m', label: '3M %' },
  { key: 'perfYtd', label: 'YTD %' },
  { key: 'perf1y', label: '1Y %' },
  { key: 'closingRange', label: 'Close Rng' },
  { key: 'volBuzz', label: 'Vol Buzz' },
  { key: 'rsRank', label: 'RS' },
];

export const BreadthTrackerTab: React.FC<BreadthTrackerTabProps> = ({
  records,
  flaggedList,
  flaggedSet,
  ratings,
  notes,
  coreSymbols,
  watchlists,
  config,
  dataVersion,
  globalSearch,
  onToggleFlag,
  onInspectSymbol,
  onToast,
}) => {
  const [universeId, setUniverseId] = useState<string>('step_qqq');
  const [xAxis, setXAxis] = useState<BreadthAxisKey>('ticker');
  const [yAxis, setYAxis] = useState<BreadthAxisKey>('chgFromOpen');
  const [sizeBy, setSizeBy] = useState<BreadthSizeKey>('marketCapB');
  const [colorBy, setColorBy] = useState<BreadthColorKey>('sector');
  const [activePreset, setActivePreset] = useState<string>('open_leaders');
  const [clampOutliers, setClampOutliers] = useState<boolean>(false);
  const [sliceFilter, setSliceFilter] = useState<SliceFilter>('all');
  const [selectedSector, setSelectedSector] = useState<string>('');
  const [sideSearch, setSideSearch] = useState<string>('');
  const [hoverTfShort, setHoverTfShort] = useState<ShortTfKey>('4h');
  const [belowView, setBelowView] = useState<'glance' | 'table'>('glance');

  // Table sort state (defaults to active Y-axis descending)
  const [tblSort, setTblSort] = useState<LeaderSortKey>('yVal');
  const [tblDir, setTblDir] = useState<'desc' | 'asc'>('desc');

  // Canvas dimensions & hover state
  const plotWrapRef = useRef<HTMLDivElement | null>(null);
  const [plotSize, setPlotSize] = useState<{ w: number; h: number }>({ w: 1080, h: 590 });
  const [hovered, setHovered] = useState<{
    pt: BubblePoint;
    clientX: number;
    clientY: number;
  } | null>(null);
  const [listHoverSym, setListHoverSym] = useState<string | null>(null);

  useEffect(() => {
    const el = plotWrapRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 120) {
        setPlotSize({
          w: Math.round(rect.width),
          h: Math.max(520, Math.min(680, Math.round(rect.width * 0.52))),
        });
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const universeOptions = useMemo(
    () => buildBreadthUniverseOptions(watchlists, coreSymbols.length, flaggedList.length),
    [watchlists, coreSymbols.length, flaggedList.length],
  );

  const hoverTfKey: TimeframeKey = useMemo(() => {
    const found = MINI_TFS.find((m) => m[0] === hoverTfShort);
    return found ? found[2] : '4h';
  }, [hoverTfShort]);

  const baseSyms = useMemo(
    () => resolveBreadthUniverse(universeId, records, flaggedList, coreSymbols, watchlists),
    [universeId, records, flaggedList, coreSymbols, watchlists],
  );

  const filteredSyms = useMemo(() => {
    const q = (globalSearch || '').trim().toUpperCase();
    return baseSyms.filter((sym) => {
      const r = records[sym];
      if (!r) return false;
      if (q && !sym.includes(q) && !r.name.toUpperCase().includes(q)) return false;
      if (selectedSector && r.sectorName !== selectedSector) return false;
      if (sliceFilter === 'lrs') return r.isLrs;
      if (sliceFilter === 'trs') return r.isTrs;
      if (sliceFilter === 'lwk') return r.isLwk;
      if (sliceFilter === 'flagged') return flaggedSet.has(sym);
      if (sliceFilter === 'strong_cr') return r.closingRange >= 70;
      if (sliceFilter === 'high_buzz') return r.volBuzz >= 25;
      return true;
    });
  }, [baseSyms, records, globalSearch, selectedSector, sliceFilter, flaggedSet]);

  const layout = useMemo(
    () =>
      computeBubbleLayout({
        syms: filteredSyms,
        records,
        ratings,
        xAxis,
        yAxis,
        sizeBy,
        colorBy,
        width: plotSize.w,
        height: plotSize.h,
        clampOutliers,
      }),
    [filteredSyms, records, ratings, xAxis, yAxis, sizeBy, colorBy, plotSize.w, plotSize.h, clampOutliers, dataVersion],
  );

  // Leader-ordered symbols (leading from the front by Y-axis descending)
  const leaderPoints = useMemo(() => {
    const copy = [...layout.points];
    copy.sort((a, b) => b.yVal - a.yVal || a.sym.localeCompare(b.sym));
    return copy;
  }, [layout.points]);

  const leaderSyms = useMemo(() => leaderPoints.map((p) => p.sym), [leaderPoints]);

  // Left sidebar ticker list (filtered by sidebar search, alphabetical like Finviz)
  const sidebarList = useMemo(() => {
    const q = sideSearch.trim().toUpperCase();
    const bySym = [...layout.points].sort((a, b) => a.sym.localeCompare(b.sym));
    if (!q) return bySym;
    return bySym.filter(
      (p) => p.sym.includes(q) || p.rec.name.toUpperCase().includes(q),
    );
  }, [layout.points, sideSearch]);

  // Table rows sorted by user's selected column
  const sortedTablePoints = useMemo(() => {
    const list = [...layout.points];
    const mul = tblDir === 'desc' ? -1 : 1;
    list.sort((a, b) => {
      if (tblSort === 'sym') return a.sym.localeCompare(b.sym) * -mul;
      const va = tblSort === 'yVal' ? a.yVal : a.rec[tblSort];
      const vb = tblSort === 'yVal' ? b.yVal : b.rec[tblSort];
      return (va - vb) * mul || a.sym.localeCompare(b.sym);
    });
    return list;
  }, [layout.points, tblSort, tblDir]);

  const handleTableSort = (key: LeaderSortKey) => {
    if (tblSort === key) {
      setTblDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setTblSort(key);
      setTblDir(key === 'sym' ? 'asc' : 'desc');
    }
  };

  const applyPreset = (presetId: string) => {
    const p = BREADTH_PRESETS.find((x) => x.id === presetId);
    if (!p) return;
    setActivePreset(p.id);
    setXAxis(p.xAxis);
    setYAxis(p.yAxis);
    setSizeBy(p.sizeBy);
    setColorBy(p.colorBy);
    setTblSort('yVal');
    setTblDir('desc');
  };

  const handleReset = () => {
    applyPreset('open_leaders');
    setSelectedSector('');
    setSliceFilter('all');
    setSideSearch('');
    setClampOutliers(false);
  };

  const handleSwapAxes = () => {
    if (xAxis === 'ticker') {
      // Swap ticker out for closingRange so Y doesn't become ticker
      setXAxis(yAxis);
      setYAxis('perf1d');
      setActivePreset('');
      return;
    }
    setXAxis(yAxis);
    setYAxis(xAxis);
    setActivePreset('');
  };

  const xLabel = BREADTH_AXIS_OPTIONS.find((o) => o.key === xAxis)?.label || xAxis;
  const yMeta = BREADTH_AXIS_OPTIONS.find((o) => o.key === yAxis);
  const yLabel = yMeta?.label || yAxis;
  const yShort = yMeta?.shortLabel || yAxis;
  const sizeLabel = BREADTH_SIZE_OPTIONS.find((o) => o.key === sizeBy)?.label || sizeBy;
  const colorMeta = BREADTH_COLOR_OPTIONS.find((o) => o.key === colorBy);

  // Zero reference line coordinates
  const { plotRect, xDomain, yDomain } = layout;
  const zeroY =
    yDomain[0] <= 0 && yDomain[1] >= 0
      ? plotRect.top + (1 - (0 - yDomain[0]) / Math.max(1e-6, yDomain[1] - yDomain[0])) * plotRect.height
      : null;
  const zeroX =
    xAxis !== 'ticker' && xDomain[0] <= 0 && xDomain[1] >= 0
      ? plotRect.left + ((0 - xDomain[0]) / Math.max(1e-6, xDomain[1] - xDomain[0])) * plotRect.width
      : null;

  // Determine which sectors exist in the current universe for the bottom legend
  const presentSectors = useMemo(() => {
    const s = new Set<string>();
    for (const sym of baseSyms) {
      const r = records[sym];
      if (r) s.add(r.sectorName);
    }
    return Object.keys(FINVIZ_SECTOR_COLORS).filter((sec) => s.has(sec));
  }, [baseSyms, records]);

  // Continuous diverging color stops (matching Finviz 7-stop bar)
  const divergingStops = useMemo(() => {
    const m = layout.colorScaleMaxAbs;
    return [-m, -(m * 2) / 3, -m / 3, 0, m / 3, (m * 2) / 3, m];
  }, [layout.colorScaleMaxAbs]);

  const sortIcon = (k: LeaderSortKey) => {
    if (tblSort !== k) return null;
    return tblDir === 'desc' ? (
      <ArrowDown size={11} style={{ display: 'inline', marginLeft: 2 }} />
    ) : (
      <ArrowUp size={11} style={{ display: 'inline', marginLeft: 2 }} />
    );
  };

  // Show labels cleanly: top movers, large bubbles, hovered, or if universe <= 125
  const labelEligibleSet = useMemo(() => {
    const set = new Set<string>();
    if (layout.points.length <= 125) {
      layout.points.forEach((p) => set.add(p.sym));
      return set;
    }
    // For 500+ stocks, label top 25 leaders, bottom 15 laggards, and largest 30 bubbles
    leaderPoints.slice(0, 25).forEach((p) => set.add(p.sym));
    leaderPoints.slice(-15).forEach((p) => set.add(p.sym));
    layout.points.slice(0, 30).forEach((p) => set.add(p.sym));
    return set;
  }, [layout.points, leaderPoints]);

  return (
    <div className="breadth-page">
      {/* Top Universe + Quick Y-Axis + Hover TF Bar */}
      <div className="sub-bar" style={{ gap: 8 }}>
        <div className="ctrl-grp">
          <span className="ctrl-lbl">Universe:</span>
          {QUICK_UNIVERSES.map((u) => (
            <button
              key={u.id}
              type="button"
              className={`btn${universeId === u.id ? ' dark-active' : ''}`}
              onClick={() => {
                setUniverseId(u.id);
                setSelectedSector('');
              }}
            >
              {u.label}
            </button>
          ))}

          <select
            className="sel-mini"
            aria-label="Select ETF or custom universe for bubble chart"
            value={universeId}
            onChange={(e) => {
              setUniverseId(e.target.value);
              setSelectedSector('');
            }}
            style={{ maxWidth: 230 }}
          >
            {(['Broad', 'Routine Steps', 'Individual ETFs', 'Watchlists'] as const).map((grp) => {
              const items = universeOptions.filter((o) => o.group === grp);
              if (!items.length) return null;
              return (
                <optgroup key={grp} label={grp}>
                  {items.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </optgroup>
              );
            })}
          </select>
        </div>

        <div className="ctrl-grp">
          <span className="ctrl-lbl">Y-Axis:</span>
          {QUICK_Y_METRICS.map((m) => (
            <button
              key={m.key}
              type="button"
              className={`btn${yAxis === m.key ? ' active' : ''}`}
              onClick={() => {
                setYAxis(m.key);
                setActivePreset('');
                setTblSort('yVal');
                setTblDir('desc');
              }}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="drill-strip">
          <span className="ctrl-lbl">
            <SlidersHorizontal size={11} style={{ display: 'inline', marginRight: 3 }} />
            Slice:
          </span>
          {(
            [
              ['all', 'All'],
              ['lrs', 'LRS'],
              ['trs', 'TRS'],
              ['lwk', 'LWK'],
              ['flagged', 'Flagged'],
              ['strong_cr', 'Close Rng ≥ 70%'],
              ['high_buzz', 'Vol Buzz ≥ +25%'],
            ] as Array<[SliceFilter, string]>
          ).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              className={`btn${sliceFilter === id ? ' dark-active' : ''}`}
              onClick={() => setSliceFilter(id)}
            >
              {lbl}
            </button>
          ))}

          <span className="ctrl-lbl" style={{ marginLeft: 8 }}>
            Hover &amp; Glance TF:
          </span>
          {MINI_TFS.map(([shortKey, lbl]) => (
            <button
              key={shortKey}
              type="button"
              className={`btn${hoverTfShort === shortKey ? ' active' : ''}`}
              onClick={() => setHoverTfShort(shortKey)}
            >
              {lbl}
            </button>
          ))}

          <label className="cg-fchk" style={{ marginLeft: 'auto' }}>
            <input
              type="checkbox"
              checked={clampOutliers}
              onChange={(e) => setClampOutliers(e.target.checked)}
            />
            <span>Clamp Outliers</span>
          </label>
        </div>
      </div>

      {/* Live Breadth KPI Strip */}
      <div className="kpi-row">
        <div className="kpi-card">
          <div className="kpi-lbl">Plotted Symbols</div>
          <div className="kpi-val">{layout.summary.total}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-lbl">Advancing / Declining</div>
          <div className="kpi-val" style={{ fontSize: 17 }}>
            <span style={{ color: '#15803D' }}>{layout.summary.advancing}</span>
            {' / '}
            <span style={{ color: '#DC2626' }}>{layout.summary.declining}</span>{' '}
            <span style={{ fontSize: 12, color: '#64748B' }}>({layout.summary.advPct}%)</span>
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-lbl">Green From Open</div>
          <div
            className="kpi-val"
            style={{
              fontSize: 17,
              color: layout.summary.posFromOpenPct >= 50 ? '#15803D' : '#DC2626',
            }}
          >
            {layout.summary.posFromOpenPct}%{' '}
            <span style={{ fontSize: 12, color: '#64748B' }}>
              ({layout.summary.posFromOpen}/{layout.summary.total})
            </span>
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-lbl">Avg Closing Range</div>
          <div className="kpi-val" style={{ fontSize: 17 }}>
            {layout.summary.avgClosingRange}%
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-lbl">Top Leader ({yShort})</div>
          <div className="kpi-val" style={{ fontSize: 17, color: '#15803D' }}>
            {layout.summary.topLeader ? (
              <button
                type="button"
                className="sym-link-btn"
                style={{ fontSize: 16, color: '#15803D' }}
                onClick={() => onInspectSymbol(layout.summary.topLeader!.sym, leaderSyms)}
              >
                {layout.summary.topLeader.sym}{' '}
                {formatMetricValue(layout.summary.topLeader.val, yAxis)}
              </button>
            ) : (
              '—'
            )}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-lbl">Biggest Laggard ({yShort})</div>
          <div className="kpi-val" style={{ fontSize: 17, color: '#DC2626' }}>
            {layout.summary.topLaggard ? (
              <button
                type="button"
                className="sym-link-btn"
                style={{ fontSize: 16, color: '#DC2626' }}
                onClick={() => onInspectSymbol(layout.summary.topLaggard!.sym, leaderSyms)}
              >
                {layout.summary.topLaggard.sym}{' '}
                {formatMetricValue(layout.summary.topLaggard.val, yAxis)}
              </button>
            ) : (
              '—'
            )}
          </div>
        </div>
      </div>

      {/* Main Finviz-Style Dark Bubble Workspace */}
      <div className="bv-shell">
        {/* Left Sidebar Controls + Ticker List */}
        <aside className="bv-sidebar" aria-label="Bubble chart axis controls">
          <div className="bv-side-top">
            <select
              className="bv-preset-sel"
              aria-label="Load bubble chart preset"
              value={activePreset}
              onChange={(e) => applyPreset(e.target.value)}
            >
              <option value="">Load Preset…</option>
              {BREADTH_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="bv-reset-btn"
              onClick={handleReset}
              title="Reset axes, filters, and sector selection"
            >
              <RotateCcw size={12} />
              <span>Reset</span>
            </button>
          </div>

          <div className="bv-ctrl-stack">
            <label className="bv-field">
              <span className="bv-field-lbl">X AXIS</span>
              <select
                className="bv-select"
                aria-label="Bubble chart X axis"
                value={xAxis}
                onChange={(e) => {
                  setXAxis(e.target.value as BreadthAxisKey);
                  setActivePreset('');
                }}
              >
                {BREADTH_AXIS_OPTIONS.map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="bv-swap-row">
              <span className="bv-field-lbl">Y AXIS</span>
              <button
                type="button"
                className="bv-swap-btn"
                onClick={handleSwapAxes}
                title="Swap X and Y axes"
                aria-label="Swap X and Y axes"
              >
                <ArrowUpDown size={12} />
              </button>
            </div>
            <select
              className="bv-select"
              aria-label="Bubble chart Y axis"
              value={yAxis}
              onChange={(e) => {
                setYAxis(e.target.value as BreadthAxisKey);
                setActivePreset('');
                setTblSort('yVal');
                setTblDir('desc');
              }}
            >
              {BREADTH_Y_AXIS_OPTIONS.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
            </select>

            <label className="bv-field">
              <span className="bv-field-lbl">BUBBLE SIZE</span>
              <select
                className="bv-select"
                aria-label="Bubble size metric"
                value={sizeBy}
                onChange={(e) => {
                  setSizeBy(e.target.value as BreadthSizeKey);
                  setActivePreset('');
                }}
              >
                {BREADTH_SIZE_OPTIONS.map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="bv-field">
              <span className="bv-field-lbl">BUBBLE COLOR</span>
              <select
                className="bv-select"
                aria-label="Bubble color metric"
                value={colorBy}
                onChange={(e) => {
                  setColorBy(e.target.value as BreadthColorKey);
                  setActivePreset('');
                }}
              >
                {BREADTH_COLOR_OPTIONS.map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="bv-search-wrap">
            <Search size={12} className="bv-search-ico" />
            <input
              type="text"
              className="bv-search-inp"
              placeholder="Search ticker..."
              aria-label="Search ticker in bubble list"
              value={sideSearch}
              onChange={(e) => setSideSearch(e.target.value)}
            />
          </div>

          <div className="bv-ticker-list" role="list" aria-label="Plotted symbols">
            {sidebarList.map((pt) => {
              const isAct = listHoverSym === pt.sym || hovered?.pt.sym === pt.sym;
              return (
                <button
                  key={pt.sym}
                  type="button"
                  className={`bv-ticker-row${isAct ? ' active' : ''}`}
                  onMouseEnter={() => setListHoverSym(pt.sym)}
                  onMouseLeave={() => setListHoverSym(null)}
                  onClick={() => onInspectSymbol(pt.sym, leaderSyms)}
                >
                  <span
                    className="bv-dot-sw"
                    style={{ background: pt.fill }}
                    aria-hidden="true"
                  />
                  <span className="bv-t-sym">{pt.sym}</span>
                  <span className="bv-t-name">{pt.rec.name}</span>
                  <span
                    className="bv-t-val"
                    style={{
                      color:
                        yMeta?.zeroCentered
                          ? pt.yVal >= 0
                            ? '#4ADE80'
                            : '#F87171'
                          : '#CBD5E1',
                    }}
                  >
                    {formatMetricValue(pt.yVal, yAxis)}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Right Interactive Bubble Plot Area */}
        <div className="bv-main">
          <div className="bv-info-bar">
            <span>
              <strong>{universeOptions.find((u) => u.id === universeId)?.label || universeId}</strong>
              {' · '}Bubble size: {sizeLabel} · Color: {colorMeta?.label || colorBy}
              {selectedSector && (
                <>
                  {' · '}
                  <button
                    type="button"
                    className="bv-clear-sec"
                    onClick={() => setSelectedSector('')}
                  >
                    Sector: {selectedSector} ×
                  </button>
                </>
              )}
            </span>
            <span className="bv-info-hint">
              Hover any bubble for live {hoverTfShort.toUpperCase()} CandleGlance · Click to open full chart
            </span>
          </div>

          <div
            ref={plotWrapRef}
            className="bv-canvas-wrap"
            data-testid="breadth-bubble-chart"
            onMouseLeave={() => setHovered(null)}
          >
            <svg
              width={plotSize.w}
              height={plotSize.h}
              className="bv-svg"
              role="img"
              aria-label={`Bubble chart plotting ${xLabel} vs ${yLabel}`}
            >
              {/* Plot background */}
              <rect
                x={plotRect.left}
                y={plotRect.top}
                width={plotRect.width}
                height={plotRect.height}
                fill="#161A23"
                stroke="#2D3342"
                strokeWidth={1}
              />

              {/* Vertical Gridlines & X Axis Ticks */}
              {layout.xTicks.map((t) => {
                const x =
                  plotRect.left +
                  ((t - xDomain[0]) / Math.max(1e-6, xDomain[1] - xDomain[0])) * plotRect.width;
                if (x < plotRect.left - 1 || x > plotRect.left + plotRect.width + 1) return null;
                return (
                  <g key={`x-${t}`}>
                    <line
                      x1={x}
                      y1={plotRect.top}
                      x2={x}
                      y2={plotRect.top + plotRect.height}
                      stroke="#232938"
                      strokeWidth={1}
                    />
                    <text
                      x={x}
                      y={plotRect.top + plotRect.height + 16}
                      textAnchor="middle"
                      fill="#8B95A8"
                      fontSize={10.5}
                      fontFamily="Inter, sans-serif"
                    >
                      {xAxis === 'ticker'
                        ? String(Math.round(t))
                        : formatMetricValue(t, xAxis)}
                    </text>
                  </g>
                );
              })}

              {/* Horizontal Gridlines & Y Axis Ticks */}
              {layout.yTicks.map((t) => {
                const y =
                  plotRect.top +
                  (1 - (t - yDomain[0]) / Math.max(1e-6, yDomain[1] - yDomain[0])) *
                    plotRect.height;
                if (y < plotRect.top - 1 || y > plotRect.top + plotRect.height + 1) return null;
                const isZero = Math.abs(t) < 1e-6;
                return (
                  <g key={`y-${t}`}>
                    <line
                      x1={plotRect.left}
                      y1={y}
                      x2={plotRect.left + plotRect.width}
                      y2={y}
                      stroke={isZero ? '#475569' : '#232938'}
                      strokeWidth={isZero ? 1.25 : 1}
                    />
                    <text
                      x={plotRect.left - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      fill={isZero ? '#E2E8F0' : '#8B95A8'}
                      fontWeight={isZero ? 700 : 500}
                      fontSize={10.5}
                      fontFamily="Inter, sans-serif"
                    >
                      {formatMetricValue(t, yAxis)}
                    </text>
                  </g>
                );
              })}

              {/* Highlighted Zero Vertical Line */}
              {zeroX !== null && (
                <line
                  x1={zeroX}
                  y1={plotRect.top}
                  x2={zeroX}
                  y2={plotRect.top + plotRect.height}
                  stroke="#475569"
                  strokeWidth={1.2}
                  strokeDasharray="3 3"
                />
              )}

              {/* Subtle shaded negative zone below 0% */}
              {zeroY !== null && yMeta?.zeroCentered && (
                <rect
                  x={plotRect.left}
                  y={zeroY}
                  width={plotRect.width}
                  height={Math.max(0, plotRect.top + plotRect.height - zeroY)}
                  fill="rgba(15, 23, 42, 0.24)"
                  pointerEvents="none"
                />
              )}

              {/* Marginal density rug ticks (Finviz top & right edge markers) */}
              {layout.points.map((pt) => (
                <React.Fragment key={`rug-${pt.sym}`}>
                  <line
                    x1={pt.cx}
                    y1={plotRect.top - 5}
                    x2={pt.cx}
                    y2={plotRect.top - 1}
                    stroke="#64748B"
                    strokeWidth={1}
                    opacity={0.55}
                  />
                  <line
                    x1={plotRect.left + plotRect.width + 1}
                    y1={pt.cy}
                    x2={plotRect.left + plotRect.width + 5}
                    y2={pt.cy}
                    stroke="#64748B"
                    strokeWidth={1}
                    opacity={0.55}
                  />
                </React.Fragment>
              ))}

              {/* Axis Titles */}
              <text
                x={plotRect.left + 12}
                y={plotRect.top + 14}
                fill="#94A3B8"
                fontSize={11}
                fontWeight={700}
              >
                {yLabel}
              </text>
              <text
                x={plotRect.left + plotRect.width - 8}
                y={plotRect.top + plotRect.height - 8}
                textAnchor="end"
                fill="#94A3B8"
                fontSize={11}
                fontWeight={700}
              >
                {xLabel}
              </text>

              {/* Bubbles */}
              {layout.points.map((pt) => {
                const isHov = hovered?.pt.sym === pt.sym || listHoverSym === pt.sym;
                const isFlagged = flaggedSet.has(pt.sym);
                const showLabel = isHov || labelEligibleSet.has(pt.sym);
                const insideLabel = pt.r >= 15;
                return (
                  <g
                    key={pt.sym}
                    className="bv-bubble-g"
                    data-bubble-sym={pt.sym}
                    style={{ cursor: 'pointer' }}
                    onMouseEnter={(e) =>
                      setHovered({ pt, clientX: e.clientX, clientY: e.clientY })
                    }
                    onMouseMove={(e) =>
                      setHovered({ pt, clientX: e.clientX, clientY: e.clientY })
                    }
                    onClick={() => onInspectSymbol(pt.sym, leaderSyms)}
                  >
                    {isHov && (
                      <circle
                        cx={pt.cx}
                        cy={pt.cy}
                        r={pt.r + 4.5}
                        fill="none"
                        stroke="#38BDF8"
                        strokeWidth={2}
                      />
                    )}
                    <circle
                      cx={pt.cx}
                      cy={pt.cy}
                      r={pt.r}
                      fill={pt.fill}
                      fillOpacity={isHov ? 0.96 : 0.78}
                      stroke={isFlagged ? '#FACC15' : isHov ? '#FFFFFF' : pt.stroke}
                      strokeWidth={isFlagged ? 2 : isHov ? 2 : 1}
                    />
                    {showLabel && (
                      <text
                        x={pt.cx}
                        y={insideLabel ? pt.cy + 3.5 : pt.cy + pt.r + 11}
                        textAnchor="middle"
                        fill={insideLabel ? '#FFFFFF' : '#CBD5E1'}
                        fontSize={insideLabel ? Math.min(12.5, Math.max(9.5, pt.r * 0.45)) : 9.5}
                        fontWeight={insideLabel ? 800 : 700}
                        pointerEvents="none"
                        style={{
                          textShadow: '0 1px 2px rgba(0,0,0,0.85)',
                        }}
                      >
                        {pt.sym}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>

            {/* Floating Live CandleGlance Hover Popover */}
            {hovered && (
              <div
                className="hm-tooltip bv-hover-card"
                data-testid="breadth-hover-popover"
                style={{
                  left: Math.max(
                    12,
                    Math.min(
                      (typeof window !== 'undefined' ? window.innerWidth : 1440) - 385,
                      hovered.clientX + 18,
                    ),
                  ),
                  top: Math.max(
                    12,
                    Math.min(
                      (typeof window !== 'undefined' ? window.innerHeight : 900) - 325,
                      hovered.clientY - 56,
                    ),
                  ),
                }}
              >
                <div className="hm-tt-hdr">
                  <span className="hm-tt-sym">
                    {hovered.pt.sym}{' '}
                    <span style={{ fontWeight: 700, fontSize: 13 }}>
                      ${hovered.pt.rec.lastPx.toFixed(2)}
                    </span>
                  </span>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <span
                      className={`mpill ${hovered.pt.rec.chgFromOpen >= 0 ? 'mp-pos' : 'mp-neg'}`}
                    >
                      Open {fmtPct(hovered.pt.rec.chgFromOpen)}
                    </span>
                    <span
                      className={`mpill ${hovered.pt.rec.perf1d >= 0 ? 'mp-pos' : 'mp-neg'}`}
                    >
                      1D {fmtPct(hovered.pt.rec.perf1d)}
                    </span>
                  </div>
                </div>
                <div className="bv-tt-sub">
                  {hovered.pt.rec.name} · {hovered.pt.rec.sectorName}
                </div>
                <div className="hm-tt-meta">
                  <span className="mpill">Vol {hovered.pt.rec.volumeM.toFixed(1)}M</span>
                  <span className="mpill">CR {hovered.pt.rec.closingRange.toFixed(0)}%</span>
                  <span className="mpill">
                    Buzz {hovered.pt.rec.volBuzz >= 0 ? '+' : ''}
                    {hovered.pt.rec.volBuzz.toFixed(0)}%
                  </span>
                  <span className="mpill">RS {hovered.pt.rec.rsRank}</span>
                  <span className="mpill">{hovered.pt.rec.setupLabel}</span>
                </div>
                {notes[hovered.pt.sym] && (
                  <div className="bv-tt-note">Note: {notes[hovered.pt.sym]}</div>
                )}
                <CandlestickCanvas
                  sym={hovered.pt.sym}
                  tf={hoverTfKey}
                  config={config}
                  dataVersion={dataVersion}
                  height={165}
                  maxBars={48}
                  compact
                  interactive={false}
                />
                <div className="hm-tt-foot">
                  <span>
                    {hoverTfShort.toUpperCase()} CandleGlance · {yShort}:{' '}
                    {formatMetricValue(hovered.pt.yVal, yAxis)}
                  </span>
                  <span>Click bubble to expand</span>
                </div>
              </div>
            )}
          </div>

          {/* Bottom Finviz Color Legend */}
          <div className="bv-legend-bar">
            {colorBy === 'sector' ? (
              <div className="bv-sec-legend">
                {presentSectors.map((sec) => {
                  const isSel = selectedSector === sec;
                  return (
                    <button
                      key={sec}
                      type="button"
                      className={`bv-sec-chip${isSel ? ' active' : ''}`}
                      style={{
                        background: FINVIZ_SECTOR_COLORS[sec] || '#475569',
                        opacity: selectedSector && !isSel ? 0.35 : 1,
                      }}
                      onClick={() => setSelectedSector(isSel ? '' : sec)}
                      title={`Click to filter by ${sec}`}
                    >
                      {sec}
                    </button>
                  );
                })}
              </div>
            ) : colorBy === 'rsMode' ? (
              <div className="bv-sec-legend">
                {Object.entries(RS_MODE_COLORS).map(([k, col]) => (
                  <span key={k} className="bv-sec-chip" style={{ background: col }}>
                    {k}
                  </span>
                ))}
              </div>
            ) : colorBy === 'grade' ? (
              <div className="bv-sec-legend">
                {Object.entries(GRADE_COLORS).map(([k, col]) => (
                  <span key={k || 'none'} className="bv-sec-chip" style={{ background: col }}>
                    {k || 'Unrated'}
                  </span>
                ))}
              </div>
            ) : colorMeta?.kind === 'diverging' ? (
              <div className="bv-heat-legend">
                {divergingStops.map((val, idx) => {
                  const bg =
                    idx === 3
                      ? '#4B5563'
                      : idx < 3
                        ? ['#DC2626', '#B94A48', '#7C4D52'][idx]
                        : ['#4B7C5E', '#2EA056', '#22C55E'][idx - 4];
                  return (
                    <span key={idx} className="bv-heat-stop" style={{ background: bg }}>
                      {val === 0 ? '0%' : `${val > 0 ? '+' : ''}${val.toFixed(1)}%`}
                    </span>
                  );
                })}
              </div>
            ) : (
              <div className="bv-heat-legend">
                <span className="bv-heat-stop" style={{ background: '#DC2626' }}>
                  Low ({layout.colorScaleRange[0].toFixed(0)})
                </span>
                <span className="bv-heat-stop" style={{ background: '#4B5563' }}>
                  Mid
                </span>
                <span className="bv-heat-stop" style={{ background: '#22C55E' }}>
                  High ({layout.colorScaleRange[1].toFixed(0)})
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Below the Bubble Chart: Leading From The Front (CandleGlance & Sortable Table) */}
      <section className="ssga-card" style={{ marginTop: 14 }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            marginBottom: 10,
          }}
        >
          <div>
            <h3 className="ssga-h2" style={{ margin: 0, fontSize: 15 }}>
              Leading From The Front — Ranked by {yLabel} ({leaderSyms.length})
            </h3>
            <div className="sb-sub">
              Instant CandleGlance &amp; sortable intraday table synced with your active bubble chart selection.
            </div>
          </div>

          <div className="ctrl-grp">
            <div className="ssga-pills" role="group" aria-label="Breadth leaders display mode">
              <button
                type="button"
                className={`ssga-pill${belowView === 'glance' ? ' active' : ''}`}
                onClick={() => setBelowView('glance')}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <CandlestickChart size={12} />
                  CandleGlance
                </span>
              </button>
              <button
                type="button"
                className={`ssga-pill${belowView === 'table' ? ' active' : ''}`}
                onClick={() => setBelowView('table')}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Table2 size={12} />
                  Table View
                </span>
              </button>
            </div>

            <button
              type="button"
              className="btn btn-emerald"
              onClick={async () => {
                const ok = await copyTextToClipboard(leaderSyms.slice(0, 50).join(','));
                onToast(ok ? `Copied top ${Math.min(50, leaderSyms.length)} leaders` : 'Copy failed');
              }}
            >
              <ClipboardCopy size={12} />
              <span>Copy Top Tickers</span>
            </button>
            <button
              type="button"
              className="btn"
              onClick={async () => {
                const csv = buildScreenerCsv(leaderSyms, records, flaggedSet, ratings);
                const ok = await copyTextToClipboard(csv);
                onToast(ok ? `Copied ${leaderSyms.length}-row CSV` : 'Copy failed');
              }}
            >
              <span>Copy CSV</span>
            </button>
          </div>
        </div>

        {belowView === 'glance' ? (
          <CandleGlanceWall
            syms={leaderSyms}
            records={records}
            flaggedSet={flaggedSet}
            ratings={ratings}
            config={config}
            dataVersion={dataVersion}
            defaultTf={hoverTfShort}
            tfShortOverride={hoverTfShort}
            onTfChange={setHoverTfShort}
            defaultCols={4}
            defaultSize="M"
            defaultBars={56}
            initialLimit={24}
            metricValue={(sym) => {
              const pt = leaderPoints.find((p) => p.sym === sym);
              if (!pt) return null;
              return {
                text: `${formatMetricValue(pt.yVal, yAxis)} ${yShort}`,
                positive: yMeta?.zeroCentered ? pt.yVal >= 0 : pt.rec.chgFromOpen >= 0,
              };
            }}
            extraBadges={(sym) => {
              const rk = leaderSyms.indexOf(sym);
              return rk >= 0 && rk < 20
                ? [{ label: `#${rk + 1}`, bg: '#047857' }]
                : [];
            }}
            onToggleFlag={onToggleFlag}
            onInspectSymbol={onInspectSymbol}
          />
        ) : (
          <div className="tbl-wrap">
            <table className="dr-table">
              <thead>
                <tr>
                  <th className="c-ctr">#</th>
                  <th className="c-ctr">Flag</th>
                  <th className="th-sort" onClick={() => handleTableSort('sym')}>
                    Ticker{sortIcon('sym')}
                  </th>
                  <th>Name</th>
                  <th>Sector</th>
                  <th>Grade</th>
                  <th>Setup</th>
                  <th className="c-num th-sort" onClick={() => handleTableSort('lastPx')}>
                    Last{sortIcon('lastPx')}
                  </th>
                  <th className="c-num th-sort" onClick={() => handleTableSort('chgFromOpen')}>
                    Open %{sortIcon('chgFromOpen')}
                  </th>
                  <th className="c-num th-sort" onClick={() => handleTableSort('perf1d')}>
                    1D %{sortIcon('perf1d')}
                  </th>
                  <th className="c-num th-sort" onClick={() => handleTableSort('perf1w')}>
                    1W %{sortIcon('perf1w')}
                  </th>
                  <th className="c-num th-sort" onClick={() => handleTableSort('perf1m')}>
                    1M %{sortIcon('perf1m')}
                  </th>
                  <th className="c-num th-sort" onClick={() => handleTableSort('perf1y')}>
                    1Y %{sortIcon('perf1y')}
                  </th>
                  <th className="c-num th-sort" onClick={() => handleTableSort('volumeM')}>
                    Vol (M){sortIcon('volumeM')}
                  </th>
                  <th className="c-num th-sort" onClick={() => handleTableSort('closingRange')}>
                    Close Rng{sortIcon('closingRange')}
                  </th>
                  <th className="c-num th-sort" onClick={() => handleTableSort('volBuzz')}>
                    Vol Buzz{sortIcon('volBuzz')}
                  </th>
                  <th className="c-num th-sort" onClick={() => handleTableSort('rsRank')}>
                    RS{sortIcon('rsRank')}
                  </th>
                  <th className="c-ctr">Chart</th>
                </tr>
              </thead>
              <tbody>
                {sortedTablePoints.slice(0, 120).map((pt, idx) => {
                  const r = pt.rec;
                  const isFl = flaggedSet.has(r.sym);
                  const gr = ratings[r.sym] || '';
                  return (
                    <tr key={r.sym} className={isFl ? 'row-flagged' : ''}>
                      <td className="c-ctr" style={{ fontWeight: 700 }}>
                        {idx + 1}
                      </td>
                      <td className="c-ctr">
                        <input
                          type="checkbox"
                          className="tbl-chk"
                          checked={isFl}
                          aria-label={`Flag ${r.sym}`}
                          onChange={() => onToggleFlag(r.sym)}
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="sym-link-btn"
                          onClick={() => onInspectSymbol(r.sym, leaderSyms)}
                        >
                          {r.sym}
                        </button>
                      </td>
                      <td>{r.name}</td>
                      <td>{r.sectorName}</td>
                      <td>
                        <span className={`g-pill ${gradePillClass(gr)}`}>{gr || '—'}</span>
                      </td>
                      <td>{r.setupLabel}</td>
                      <td className="c-num">${r.lastPx.toFixed(2)}</td>
                      <td
                        className="c-num"
                        style={{
                          fontWeight: 800,
                          color: r.chgFromOpen >= 0 ? '#15803D' : '#DC2626',
                        }}
                      >
                        {fmtPct(r.chgFromOpen)}
                      </td>
                      <td
                        className="c-num"
                        style={{
                          fontWeight: 700,
                          color: r.perf1d >= 0 ? '#15803D' : '#DC2626',
                        }}
                      >
                        {fmtPct(r.perf1d)}
                      </td>
                      <td
                        className="c-num"
                        style={{
                          color: r.perf1w >= 0 ? '#15803D' : '#DC2626',
                        }}
                      >
                        {fmtPct(r.perf1w)}
                      </td>
                      <td
                        className="c-num"
                        style={{
                          color: r.perf1m >= 0 ? '#15803D' : '#DC2626',
                        }}
                      >
                        {fmtPct(r.perf1m)}
                      </td>
                      <td
                        className="c-num"
                        style={{
                          color: r.perf1y >= 0 ? '#15803D' : '#DC2626',
                        }}
                      >
                        {fmtPct(r.perf1y)}
                      </td>
                      <td className="c-num">{r.volumeM.toFixed(2)}M</td>
                      <td className="c-num">
                        <span
                          style={{
                            fontWeight: 700,
                            color:
                              r.closingRange >= 70
                                ? '#15803D'
                                : r.closingRange <= 30
                                  ? '#DC2626'
                                  : undefined,
                          }}
                        >
                          {r.closingRange.toFixed(0)}%
                        </span>
                      </td>
                      <td
                        className="c-num"
                        style={{
                          fontWeight: 700,
                          color:
                            r.volBuzz >= 25
                              ? '#15803D'
                              : r.volBuzz <= -20
                                ? '#64748B'
                                : undefined,
                        }}
                      >
                        {r.volBuzz >= 0 ? '+' : ''}
                        {r.volBuzz.toFixed(0)}%
                      </td>
                      <td className="c-num">{r.rsRank}</td>
                      <td className="c-ctr">
                        <button
                          type="button"
                          className="btn"
                          onClick={() => onInspectSymbol(r.sym, leaderSyms)}
                        >
                          Chart
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
