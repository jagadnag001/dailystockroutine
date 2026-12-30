import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, CandlestickChart, Grid2X2, LayoutList, Maximize2, Plus, RefreshCw } from 'lucide-react';
import type {
  ChartVisualConfig,
  Grade,
  PeriodKey,
  SymbolRecord,
  TimeframeKey,
} from '../types';
import { buildSectorHoldings, buildSectorOverview, computeTreemapRects, type HoldingRow } from '../engine/treemap';
import { PERIOD_TFS, fmtPct, gradePillClass, heatColor } from '../utils/format';
import { CandlestickCanvas } from './CandlestickCanvas';
import { CandleGlanceWall } from './CandleGlanceWall';

interface SectorTrackerTabProps {
  records: Record<string, SymbolRecord>;
  flaggedSet: Set<string>;
  ratings: Record<string, Grade>;
  config: ChartVisualConfig;
  dataVersion: number;
  onToggleFlag: (sym: string) => void;
  onInspectSymbol: (sym: string, list: string[]) => void;
  onDrillEtfToRoutine: (etf: string) => void;
  onPullLiveYahoo: (sym: string, tfs: TimeframeKey[]) => void;
}

type SecGroup = 'spdr' | 'rsp' | 'tech' | 'all';
type SecView = 'list' | 'heatmap' | 'glance';
type IntradayColMode = 'both' | 'open' | '1d';
type HoldingSortKey =
  | 'sym'
  | 'lastPx'
  | 'chgPct'
  | 'alphaVsEtf'
  | 'chgFromOpen'
  | 'perf1d'
  | 'volumeM'
  | 'closingRange'
  | 'volBuzz'
  | 'perf1m'
  | 'perfYtd'
  | 'rsRank';

export const SectorTrackerTab: React.FC<SectorTrackerTabProps> = ({
  records,
  flaggedSet,
  ratings,
  config,
  dataVersion,
  onToggleFlag,
  onInspectSymbol,
  onDrillEtfToRoutine,
  onPullLiveYahoo,
}) => {
  const [group, setGroup] = useState<SecGroup>('spdr');
  const [period, setPeriod] = useState<PeriodKey>('5d');
  const [selectedEtf, setSelectedEtf] = useState<string>('');
  const [secView, setSecView] = useState<SecView>('list');
  const [miniTf, setMiniTf] = useState<TimeframeKey>('4h');
  const [holdSearch, setHoldSearch] = useState('');
  const [intradayMode, setIntradayMode] = useState<IntradayColMode>('both');
  const [sortCol, setSortCol] = useState<HoldingSortKey>('chgPct');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');

  // Treemap container dimensions & floating hover tooltip
  const hmRef = useRef<HTMLDivElement | null>(null);
  const [hmSize, setHmSize] = useState<{ w: number; h: number }>({ w: 960, h: 480 });
  const [hoverHolding, setHoverHolding] = useState<{
    row: HoldingRow;
    x: number;
    y: number;
  } | null>(null);

  const overview = useMemo(() => buildSectorOverview(records, group, period), [records, group, period]);

  const activeEtf = useMemo(() => {
    if (selectedEtf === 'SPY') return 'SPY';
    if (selectedEtf && overview.rows.some((r) => r.sym === selectedEtf)) return selectedEtf;
    return overview.rows[0]?.sym || 'XLC';
  }, [selectedEtf, overview.rows]);

  const holdingsData = useMemo(
    () => buildSectorHoldings(records, activeEtf, period),
    [records, activeEtf, period],
  );

  const filteredHoldings = useMemo(() => {
    const q = holdSearch.trim().toUpperCase();
    const base = !q
      ? [...holdingsData.holdings]
      : holdingsData.holdings.filter(
          (h) => h.sym.includes(q) || h.name.toUpperCase().includes(q),
        );
    const mul = sortDir === 'desc' ? -1 : 1;
    base.sort((a, b) => {
      if (sortCol === 'sym') return a.sym.localeCompare(b.sym) * -mul;
      const va = a[sortCol] ?? -999999;
      const vb = b[sortCol] ?? -999999;
      return (va - vb) * mul || a.sym.localeCompare(b.sym);
    });
    return base;
  }, [holdingsData.holdings, holdSearch, sortCol, sortDir]);

  const handleSort = (col: HoldingSortKey) => {
    if (sortCol === col) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortCol(col);
      setSortDir(col === 'sym' ? 'asc' : 'desc');
    }
  };

  const sortIcon = (col: HoldingSortKey) => {
    if (sortCol !== col) return null;
    return sortDir === 'desc' ? (
      <ArrowDown size={11} style={{ display: 'inline', marginLeft: 2 }} />
    ) : (
      <ArrowUp size={11} style={{ display: 'inline', marginLeft: 2 }} />
    );
  };

  useEffect(() => {
    if (secView !== 'heatmap' || !hmRef.current) return;
    const measure = () => {
      if (!hmRef.current) return;
      const rect = hmRef.current.getBoundingClientRect();
      if (rect.width > 80) setHmSize({ w: rect.width, h: rect.height || 480 });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(hmRef.current);
    return () => ro.disconnect();
  }, [secView]);

  const treemapRects = useMemo(() => {
    if (secView !== 'heatmap' || !filteredHoldings.length) return [];
    return computeTreemapRects(
      filteredHoldings.map((h) => ({ weight: h.tileWeight, payload: h })),
      0,
      0,
      hmSize.w,
      hmSize.h,
    );
  }, [secView, filteredHoldings, hmSize]);

  const holdingSymList = useMemo(() => filteredHoldings.map((h) => h.sym), [filteredHoldings]);

  const renderPerfBar = (pct: number | null, maxAbs: number) => {
    if (pct == null) return '—';
    const wPct = Math.min(100, Math.round((Math.abs(pct) / Math.max(1, maxAbs)) * 100));
    const isPos = pct >= 0;
    return (
      <div className="bar-wrap">
        <span style={{ fontWeight: 800, color: isPos ? '#15803D' : '#DC2626' }}>{fmtPct(pct)}</span>
        <div className="bar-track">
          <div className={isPos ? 'bar-fill-pos' : 'bar-fill-neg'} style={{ width: `${wPct}%` }} />
        </div>
      </div>
    );
  };

  return (
    <div>
      {/* Card 1: SSGA-Style Sector Performance Overview Table */}
      <section className="ssga-card">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            marginBottom: 8,
          }}
        >
          <div>
            <h2 className="ssga-h2">Sector &amp; Theme Performance Tracker</h2>
            <div className="sb-sub">
              Click any sector row to inspect constituent holdings, squarified heat map, or CandleGlance grid.
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <div className="ssga-pills" role="group" aria-label="Sector ETF group">
              {(
                [
                  ['spdr', 'SPDR'],
                  ['rsp', 'RSP Eq-Wt'],
                  ['tech', 'Tech & AI'],
                  ['all', 'All'],
                ] as Array<[SecGroup, string]>
              ).map(([gKey, lbl]) => (
                <button
                  key={gKey}
                  type="button"
                  className={`ssga-pill${group === gKey ? ' active' : ''}`}
                  onClick={() => setGroup(gKey)}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div className="ssga-pills" role="group" aria-label="Performance period">
              {PERIOD_TFS.map(([pKey, lbl]) => (
                <button
                  key={pKey}
                  type="button"
                  className={`ssga-pill${period === pKey ? ' active' : ''}`}
                  onClick={() => setPeriod(pKey)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="tbl-wrap">
          <table className="ssga-tbl">
            <thead>
              <tr>
                <th>ETF</th>
                <th>Sector / Theme Name</th>
                <th>Setup</th>
                <th className="c-num">Last</th>
                <th className="c-num">Start Px</th>
                <th className="c-num">Chg $</th>
                <th className="c-num bar-cell">{period.toUpperCase()} Return</th>
                <th className="c-num">RS</th>
                <th className="c-ctr">Holdings</th>
              </tr>
            </thead>
            <tbody>
              {overview.rows.map((row) => {
                const isSel = row.sym === activeEtf;
                return (
                  <tr
                    key={row.sym}
                    className={`sec-row${isSel ? ' selected' : ''}`}
                    onClick={() => setSelectedEtf(row.sym)}
                  >
                    <td>
                      <span className="etf-badge">{row.sym}</span>
                    </td>
                    <td style={{ fontWeight: 700 }}>{row.name}</td>
                    <td>
                      {row.isLrs ? (
                        <span className="mpill mp-lrs">LRS</span>
                      ) : row.isTrs ? (
                        <span className="mpill mp-trs">TRS</span>
                      ) : (
                        <span className="mpill">{row.setupLabel}</span>
                      )}
                    </td>
                    <td className="c-num">${row.lastPx.toFixed(2)}</td>
                    <td className="c-num">
                      {row.startPx !== null ? `$${row.startPx.toFixed(2)}` : '—'}
                    </td>
                    <td
                      className="c-num"
                      style={{
                        color: (row.chgPx ?? 0) >= 0 ? '#15803D' : '#DC2626',
                        fontWeight: 700,
                      }}
                    >
                      {row.chgPx !== null
                        ? `${row.chgPx >= 0 ? '+' : ''}${row.chgPx.toFixed(2)}`
                        : '—'}
                    </td>
                    <td className="c-num bar-cell">
                      {renderPerfBar(row.chgPct, overview.maxAbsPct)}
                    </td>
                    <td className="c-num">{row.rsRank}</td>
                    <td className="c-ctr">{row.holdingsCount}</td>
                  </tr>
                );
              })}

              {overview.benchmark && (
                <tr
                  className={`bench-row${activeEtf === 'SPY' ? ' selected' : ''}`}
                  onClick={() => setSelectedEtf('SPY')}
                  style={{ cursor: 'pointer' }}
                >
                  <td>
                    <span className="etf-badge">SPY</span>
                  </td>
                  <td>S&amp;P 500 Benchmark ETF</td>
                  <td>
                    <span className="mpill">{overview.benchmark.setupLabel}</span>
                  </td>
                  <td className="c-num">${overview.benchmark.lastPx.toFixed(2)}</td>
                  <td className="c-num">
                    {overview.benchmark.startPx !== null
                      ? `$${overview.benchmark.startPx.toFixed(2)}`
                      : '—'}
                  </td>
                  <td className="c-num">
                    {overview.benchmark.chgPx !== null
                      ? `${overview.benchmark.chgPx >= 0 ? '+' : ''}${overview.benchmark.chgPx.toFixed(2)}`
                      : '—'}
                  </td>
                  <td className="c-num bar-cell">
                    {renderPerfBar(overview.benchmark.chgPct, overview.maxAbsPct)}
                  </td>
                  <td className="c-num">{overview.benchmark.rsRank}</td>
                  <td className="c-ctr">{overview.benchmark.holdingsCount}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Dark-Navy Selected ETF Hero Banner */}
      <section className="ssga-hero">
        <div>
          <div className="hero-sym">{holdingsData.etf}</div>
          <div className="hero-name">
            {holdingsData.name} · {holdingsData.holdings.length} tracked constituents
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 18 }}>
          <div>
            <div className="hero-px">${holdingsData.lastPx.toFixed(2)}</div>
            <div className="hero-sub">
              1D {fmtPct(holdingsData.perf1d)} · As of {holdingsData.lastDate}
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <button
              type="button"
              className="btn btn-emerald"
              onClick={() => onInspectSymbol(holdingsData.etf, [holdingsData.etf, ...holdingSymList])}
            >
              <Maximize2 size={12} />
              <span>Inspect {holdingsData.etf} Chart</span>
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => onDrillEtfToRoutine(holdingsData.etf)}
            >
              <Plus size={12} />
              <span>Drill into Routine</span>
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => onPullLiveYahoo(holdingsData.etf, ['Daily', '4h'])}
            >
              <RefreshCw size={12} />
              <span>Pull Live YF</span>
            </button>
          </div>
        </div>
      </section>

      {/* 2-Column SSGA KPI Cards */}
      <div className="ssga-kpi-grid">
        <div className="ssga-kpi">
          <div
            className="ssga-kpi-val"
            style={{
              color:
                holdingsData.periodPct != null && holdingsData.periodPct < 0
                  ? '#DC2626'
                  : undefined,
            }}
          >
            {fmtPct(holdingsData.periodPct)}
          </div>
          <div className="ssga-kpi-lbl">
            {holdingsData.etf} {period.toUpperCase()} Total Return
          </div>
        </div>

        <div className="ssga-kpi">
          <div
            className="ssga-kpi-val"
            style={{
              color:
                holdingsData.vsSpy != null && holdingsData.vsSpy >= 0
                  ? '#15803D'
                  : '#DC2626',
            }}
          >
            {holdingsData.vsSpy !== null
              ? `${holdingsData.vsSpy >= 0 ? '+' : ''}${holdingsData.vsSpy.toFixed(2)}%`
              : '—'}
          </div>
          <div className="ssga-kpi-lbl">
            Relative Alpha vs SPY ({period.toUpperCase()})
          </div>
        </div>
      </div>

      {/* Holdings Inspector Card: List View | Heat Map | CandleGlance */}
      <section className="ssga-card">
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
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <h3 className="ssga-h2" style={{ margin: 0, fontSize: 15 }}>
              {holdingsData.etf} Constituents ({filteredHoldings.length})
            </h3>
            <div className="ssga-pills" role="group" aria-label="Holdings view mode">
              <button
                type="button"
                className={`ssga-pill${secView === 'list' ? ' active' : ''}`}
                onClick={() => setSecView('list')}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <LayoutList size={12} />
                  List View
                </span>
              </button>
              <button
                type="button"
                className={`ssga-pill${secView === 'heatmap' ? ' active' : ''}`}
                onClick={() => setSecView('heatmap')}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Grid2X2 size={12} />
                  Heat Map
                </span>
              </button>
              <button
                type="button"
                className={`ssga-pill${secView === 'glance' ? ' active' : ''}`}
                onClick={() => setSecView('glance')}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <CandlestickChart size={12} />
                  CandleGlance
                </span>
              </button>
            </div>
          </div>

          <div className="ctrl-grp">
            {secView === 'list' && (
              <div className="ssga-pills" role="group" aria-label="Intraday change display mode">
                {(
                  [
                    ['both', '1D + Open %'],
                    ['open', 'Open %'],
                    ['1d', '1D %'],
                  ] as Array<[IntradayColMode, string]>
                ).map(([mKey, lbl]) => (
                  <button
                    key={mKey}
                    type="button"
                    className={`ssga-pill${intradayMode === mKey ? ' active' : ''}`}
                    onClick={() => {
                      setIntradayMode(mKey);
                      if (mKey === 'open') {
                        setSortCol('chgFromOpen');
                        setSortDir('desc');
                      } else if (mKey === '1d') {
                        setSortCol('perf1d');
                        setSortDir('desc');
                      }
                    }}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            )}
            <input
              type="text"
              className="sym-search"
              placeholder="Filter holdings..."
              aria-label="Filter sector holdings"
              value={holdSearch}
              onChange={(e) => setHoldSearch(e.target.value)}
            />
            {secView === 'heatmap' && (
              <>
                <span className="ctrl-lbl">Mini TF:</span>
                {(['4h', 'Daily', '1h'] as TimeframeKey[]).map((tf) => (
                  <button
                    key={tf}
                    type="button"
                    className={`btn${miniTf === tf ? ' active' : ''}`}
                    onClick={() => setMiniTf(tf)}
                  >
                    {tf === 'Daily' ? '1D' : tf.toUpperCase()}
                  </button>
                ))}
              </>
            )}
          </div>
        </div>

        {/* LIST VIEW */}
        {secView === 'list' && (
          <div className="tbl-wrap">
            <table className="dr-table">
              <thead>
                <tr>
                  <th className="c-ctr">Flag</th>
                  <th className="th-sort" onClick={() => handleSort('sym')}>
                    Ticker{sortIcon('sym')}
                  </th>
                  <th>Grade</th>
                  <th>Setup</th>
                  <th className="c-num th-sort" onClick={() => handleSort('lastPx')}>
                    Last{sortIcon('lastPx')}
                  </th>
                  <th className="c-num th-sort" onClick={() => handleSort('chgPct')}>
                    {period.toUpperCase()} %{sortIcon('chgPct')}
                  </th>
                  <th className="c-num th-sort" onClick={() => handleSort('alphaVsEtf')}>
                    vs {holdingsData.etf}{sortIcon('alphaVsEtf')}
                  </th>
                  {(intradayMode === 'both' || intradayMode === 'open') && (
                    <th className="c-num th-sort" onClick={() => handleSort('chgFromOpen')}>
                      Open %{sortIcon('chgFromOpen')}
                    </th>
                  )}
                  {(intradayMode === 'both' || intradayMode === '1d') && period !== '1d' && (
                    <th className="c-num th-sort" onClick={() => handleSort('perf1d')}>
                      1D %{sortIcon('perf1d')}
                    </th>
                  )}
                  <th className="c-num th-sort" onClick={() => handleSort('volumeM')}>
                    Vol (M){sortIcon('volumeM')}
                  </th>
                  <th className="c-num th-sort" onClick={() => handleSort('closingRange')}>
                    Close Rng{sortIcon('closingRange')}
                  </th>
                  <th className="c-num th-sort" onClick={() => handleSort('volBuzz')}>
                    Vol Buzz{sortIcon('volBuzz')}
                  </th>
                  <th className="c-num th-sort" onClick={() => handleSort('perf1m')}>
                    1M %{sortIcon('perf1m')}
                  </th>
                  <th className="c-num th-sort" onClick={() => handleSort('perfYtd')}>
                    YTD %{sortIcon('perfYtd')}
                  </th>
                  <th className="c-num th-sort" onClick={() => handleSort('rsRank')}>
                    RS{sortIcon('rsRank')}
                  </th>
                  <th className="c-ctr">Chart</th>
                </tr>
              </thead>
              <tbody>
                {filteredHoldings.map((h) => {
                  const isFl = flaggedSet.has(h.sym);
                  const gr = ratings[h.sym] || '';
                  return (
                    <tr key={h.sym} className={isFl ? 'row-flagged' : ''}>
                      <td className="c-ctr">
                        <input
                          type="checkbox"
                          className="tbl-chk"
                          checked={isFl}
                          aria-label={`Flag ${h.sym}`}
                          onChange={() => onToggleFlag(h.sym)}
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="sym-link-btn"
                          onClick={() => onInspectSymbol(h.sym, holdingSymList)}
                        >
                          {h.sym}
                        </button>
                      </td>
                      <td>
                        <span className={`g-pill ${gradePillClass(gr)}`}>{gr || '—'}</span>
                      </td>
                      <td>{h.setupLabel}</td>
                      <td className="c-num">${h.lastPx.toFixed(2)}</td>
                      <td
                        className="c-num"
                        style={{
                          fontWeight: 800,
                          color: (h.chgPct ?? 0) >= 0 ? '#15803D' : '#DC2626',
                        }}
                      >
                        {fmtPct(h.chgPct)}
                      </td>
                      <td
                        className="c-num"
                        style={{
                          fontWeight: 700,
                          color: (h.alphaVsEtf ?? 0) >= 0 ? '#15803D' : '#DC2626',
                        }}
                      >
                        {fmtPct(h.alphaVsEtf)}
                      </td>
                      {(intradayMode === 'both' || intradayMode === 'open') && (
                        <td
                          className="c-num"
                          style={{
                            fontWeight: 800,
                            color: h.chgFromOpen >= 0 ? '#15803D' : '#DC2626',
                          }}
                        >
                          {fmtPct(h.chgFromOpen)}
                        </td>
                      )}
                      {(intradayMode === 'both' || intradayMode === '1d') && period !== '1d' && (
                        <td
                          className="c-num"
                          style={{
                            fontWeight: 700,
                            color: h.perf1d >= 0 ? '#15803D' : '#DC2626',
                          }}
                        >
                          {fmtPct(h.perf1d)}
                        </td>
                      )}
                      <td className="c-num">{h.volumeM.toFixed(2)}M</td>
                      <td
                        className="c-num"
                        style={{
                          fontWeight: 700,
                          color:
                            h.closingRange >= 70
                              ? '#15803D'
                              : h.closingRange <= 30
                                ? '#DC2626'
                                : undefined,
                        }}
                      >
                        {h.closingRange.toFixed(0)}%
                      </td>
                      <td
                        className="c-num"
                        style={{
                          fontWeight: 700,
                          color:
                            h.volBuzz >= 25
                              ? '#15803D'
                              : h.volBuzz <= -20
                                ? '#64748B'
                                : undefined,
                        }}
                      >
                        {h.volBuzz >= 0 ? '+' : ''}
                        {h.volBuzz.toFixed(0)}%
                      </td>
                      <td className="c-num">{fmtPct(h.perf1m)}</td>
                      <td className="c-num">{fmtPct(h.perfYtd)}</td>
                      <td className="c-num">{h.rsRank}</td>
                      <td className="c-ctr">
                        <button
                          type="button"
                          className="btn"
                          onClick={() => onInspectSymbol(h.sym, holdingSymList)}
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

        {/* HEAT MAP SQUARIFIED TREEMAP VIEW */}
        {secView === 'heatmap' && (
          <div>
            <div
              ref={hmRef}
              className="hm-container"
              data-testid="sector-treemap"
              onMouseLeave={() => setHoverHolding(null)}
            >
              {treemapRects.map((rect) => {
                const h = rect.item.payload;
                const col = heatColor(h.chgPct, holdingsData.maxAbsPct);
                const isFl = flaggedSet.has(h.sym);
                const showPct = rect.w >= 48 && rect.h >= 34;
                return (
                  <button
                    key={h.sym}
                    type="button"
                    className={`hm-tile${isFl ? ' is-fl' : ''}`}
                    style={{
                      left: rect.x,
                      top: rect.y,
                      width: rect.w,
                      height: rect.h,
                      background: col.bg,
                      color: col.fg,
                    }}
                    onClick={() => onInspectSymbol(h.sym, holdingSymList)}
                    onMouseMove={(e) => {
                      setHoverHolding({ row: h, x: e.clientX, y: e.clientY });
                    }}
                    onMouseEnter={(e) => {
                      setHoverHolding({ row: h, x: e.clientX, y: e.clientY });
                    }}
                  >
                    <span className="hm-sym">{h.sym}</span>
                    {showPct && <span className="hm-pct">{fmtPct(h.chgPct)}</span>}
                    {isFl && <span className="hm-flag-dot">✓</span>}
                  </button>
                );
              })}
            </div>

            <div className="hm-legend">
              <span>-{holdingsData.maxAbsPct.toFixed(1)}%</span>
              <div className="hm-grad" />
              <span>+{holdingsData.maxAbsPct.toFixed(1)}%</span>
              <span>· Hover tile for live mini-chart · Click tile for full-width chart modal</span>
            </div>

            {hoverHolding && (
              <div
                className="hm-tooltip"
                style={{
                  left: Math.min(window.innerWidth - 365, hoverHolding.x + 16),
                  top: Math.max(12, Math.min(window.innerHeight - 270, hoverHolding.y - 40)),
                }}
              >
                <div className="hm-tt-hdr">
                  <span className="hm-tt-sym">
                    {hoverHolding.row.sym}{' '}
                    <span style={{ fontWeight: 700, fontSize: 13 }}>
                      ${hoverHolding.row.lastPx.toFixed(2)}
                    </span>
                  </span>
                  <span
                    className={`mpill ${(hoverHolding.row.chgPct ?? 0) >= 0 ? 'mp-pos' : 'mp-neg'}`}
                  >
                    {period.toUpperCase()} {fmtPct(hoverHolding.row.chgPct)}
                  </span>
                </div>
                <div className="hm-tt-meta">
                  <span className={`mpill ${hoverHolding.row.chgFromOpen >= 0 ? 'mp-pos' : 'mp-neg'}`}>
                    Open {fmtPct(hoverHolding.row.chgFromOpen)}
                  </span>
                  <span className="mpill">Vol {hoverHolding.row.volumeM.toFixed(1)}M</span>
                  <span className="mpill">CR {hoverHolding.row.closingRange.toFixed(0)}%</span>
                  <span className="mpill">
                    Buzz {hoverHolding.row.volBuzz >= 0 ? '+' : ''}
                    {hoverHolding.row.volBuzz.toFixed(0)}%
                  </span>
                  <span className="mpill">RS {hoverHolding.row.rsRank}</span>
                </div>
                <CandlestickCanvas
                  sym={hoverHolding.row.sym}
                  tf={miniTf}
                  config={config}
                  dataVersion={dataVersion}
                  height={162}
                  maxBars={46}
                  compact
                  interactive={false}
                />
                <div className="hm-tt-foot">
                  <span>{miniTf} Breakout Tape</span>
                  <span>Click tile to expand</span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* SECTOR CANDLEGLANCE MINI-CHART VIEW */}
        {secView === 'glance' && (
          <CandleGlanceWall
            syms={holdingSymList}
            records={records}
            flaggedSet={flaggedSet}
            ratings={ratings}
            config={config}
            dataVersion={dataVersion}
            defaultTf="4h"
            defaultCols={4}
            defaultSize="M"
            defaultBars={56}
            initialLimit={activeEtf === 'SPY' || activeEtf === 'RSP' ? 36 : 90}
            metricValue={(sym) => {
              const row = filteredHoldings.find((h) => h.sym === sym);
              if (!row || row.chgPct === null) return null;
              return { text: fmtPct(row.chgPct), positive: row.chgPct >= 0 };
            }}
            onToggleFlag={onToggleFlag}
            onInspectSymbol={onInspectSymbol}
          />
        )}
      </section>
    </div>
  );
};
