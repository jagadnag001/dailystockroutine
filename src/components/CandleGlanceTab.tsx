import React, { useEffect, useMemo, useState } from 'react';
import type {
  ChartVisualConfig,
  CustomWatchlist,
  Grade,
  ShortTfKey,
  SymbolRecord,
  TimeframeKey,
} from '../types';
import { BASE_ROUTINE_STEPS, ETF_HOLDINGS_MAP } from '../data/universe';
import { buildEpMoversPayload, buildPerformancePayload } from '../engine/treemap';
import { MINI_TFS, fmtPct, gradePillClass } from '../utils/format';
import { filterGlanceSymbols, toggleGlanceFilter } from '../engine/glanceFilters';
import { CandlestickCanvas } from './CandlestickCanvas';
import { CandleGlanceFilterBar } from './CandleGlanceFilterBar';
import {
  loadStickyGlancePrefs,
  saveStickyGlancePrefs,
  type StickyGlancePrefs,
} from './CandleGlanceWall';

interface CandleGlanceTabProps {
  records: Record<string, SymbolRecord>;
  flaggedList: string[];
  flaggedSet: Set<string>;
  ratings: Record<string, Grade>;
  coreSymbols: string[];
  watchlists: CustomWatchlist[];
  config: ChartVisualConfig;
  dataVersion: number;
  search: string;
  onToggleFlag: (sym: string) => void;
  onInspectSymbol: (sym: string, list: string[]) => void;
}

const BASKETS: Array<{ id: string; label: string }> = [
  { id: 'step_index', label: '1. Index' },
  { id: 'step_spdr', label: '2. SPDR' },
  { id: 'step_rsp', label: '3. RSP' },
  { id: 'step_tech', label: '4. Tech & AI' },
  { id: 'step_qqq', label: '5. QQQ' },
  { id: 'step_oef', label: '6. OEF' },
  { id: 'step_dia', label: '7. DIA 30' },
  { id: 'step_mag7', label: '8. MAG7' },
  { id: 'step_core', label: '9. Core' },
  { id: 'flagged', label: '★ Flagged' },
  { id: 'top20_1d', label: 'Top 20 1D' },
  { id: 'top20_1w', label: 'Top 20 1W' },
  { id: 'ep5', label: 'EP +4% 5D' },
  { id: 'm25', label: '+25% 1M' },
];

const QUICK_ETFS = [
  'SPY', 'RSP', 'DIA', 'MAGS',
  'XLC', 'XLK', 'XLY', 'XLP', 'XLF', 'XLV', 'XLI', 'XLE', 'XLU', 'XLB', 'XLRE',
  'RSPC', 'RSPT', 'RSPD', 'RSPS', 'RSPF', 'RSPH', 'RSPN', 'RSPG', 'RSPU', 'RSPM', 'RSPR',
  'SMH', 'CIBR', 'XBI', 'IGV',
];

const TILE_HEIGHTS: Record<'S' | 'M' | 'L' | 'XL', number> = {
  S: 145,
  M: 185,
  L: 235,
  XL: 295,
};

export const CandleGlanceTab: React.FC<CandleGlanceTabProps> = ({
  records,
  flaggedList,
  flaggedSet,
  ratings,
  coreSymbols,
  watchlists,
  config,
  dataVersion,
  search,
  onToggleFlag,
  onInspectSymbol,
}) => {
  const [basket, setBasket] = useState<string>('step_spdr');
  const [prefs, setPrefs] = useState<StickyGlancePrefs>(() =>
    loadStickyGlancePrefs({ tf: '4h', cols: 4, size: 'M', bars: 56, showVol: true }),
  );
  const [cgSort, setCgSort] = useState<'default' | 'perf' | 'leaders' | 'alpha'>('default');
  const [showAll, setShowAll] = useState<boolean>(false);

  const updatePrefs = (patch: Partial<StickyGlancePrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveStickyGlancePrefs(next);
      return next;
    });
  };

  useEffect(() => {
    const onSync = (ev: Event) => {
      const detail = (ev as CustomEvent<StickyGlancePrefs>).detail;
      if (detail) setPrefs(detail);
    };
    window.addEventListener('folio:cg-prefs-updated', onSync);
    return () => window.removeEventListener('folio:cg-prefs-updated', onSync);
  }, []);

  const tfShort = prefs.tf;
  const cols = prefs.cols;
  const tileSize = prefs.size;
  const barZoom = prefs.bars;
  const showVol = prefs.showVol;
  const activeFilters = prefs.filters;
  const filterMode = prefs.filterMode;

  const tfKey: TimeframeKey = useMemo(() => {
    const found = MINI_TFS.find((m) => m[0] === tfShort);
    return found ? found[2] : '4h';
  }, [tfShort]);

  const rawSyms = useMemo(() => {
    if (basket === 'flagged') return flaggedList;
    if (basket === 'step_core') return coreSymbols.filter((s) => s in records);
    if (basket.startsWith('wl:')) {
      const id = basket.slice(3);
      const wl = watchlists.find((w) => w.id === id);
      return wl ? wl.symbols.filter((s) => s in records) : [];
    }
    if (basket === 'top20_1d') return buildPerformancePayload(records, '1d', 'stocks', 20).top;
    if (basket === 'top20_1w') return buildPerformancePayload(records, '1w', 'stocks', 20).top;
    if (basket === 'ep5') return buildEpMoversPayload(records, 'stocks').ep5;
    if (basket === 'm25') return buildEpMoversPayload(records, 'stocks').m25;
    if (basket.startsWith('etf:')) {
      const etf = basket.slice(4);
      return (ETF_HOLDINGS_MAP[etf] || []).filter((s) => s in records);
    }
    const step = BASE_ROUTINE_STEPS.find((s) => s.id === basket);
    return step ? step.symbols : [];
  }, [basket, flaggedList, coreSymbols, watchlists, records]);

  const searchedSyms = useMemo(() => {
    const q = search.trim().toUpperCase();
    let list = [...rawSyms];
    if (q) {
      list = list.filter((s) => {
        const r = records[s];
        return s.includes(q) || (r && r.name.toUpperCase().includes(q));
      });
    }
    if (cgSort === 'perf') {
      list.sort((a, b) => (records[b]?.perf1d ?? -999) - (records[a]?.perf1d ?? -999));
    } else if (cgSort === 'leaders') {
      list.sort((a, b) => (records[b]?.tapeScore ?? -999) - (records[a]?.tapeScore ?? -999));
    } else if (cgSort === 'alpha') {
      list.sort((a, b) => a.localeCompare(b));
    }
    return list;
  }, [rawSyms, search, cgSort, records]);

  const { filtered: syms, counts: filterCounts } = useMemo(
    () => filterGlanceSymbols(searchedSyms, records, tfKey, activeFilters, filterMode),
    [searchedSyms, records, tfKey, activeFilters, filterMode, dataVersion],
  );

  const initialLimit =
    basket.startsWith('etf:') && basket !== 'etf:SPY' && basket !== 'etf:RSP' ? 90 : 30;
  const displayedSyms = showAll ? syms : syms.slice(0, initialLimit);
  const effectiveConfig = useMemo<ChartVisualConfig>(
    () => ({ ...config, showVolume: showVol }),
    [config, showVol],
  );

  return (
    <div>
      {/* CandleGlance Sub-bar */}
      <div className="sub-bar">
        <div className="step-tabs">
          {BASKETS.map((b) => (
            <button
              key={b.id}
              type="button"
              className={`st-tab${basket === b.id ? ' active' : ''}`}
              onClick={() => {
                setBasket(b.id);
                setShowAll(false);
              }}
            >
              {b.label}
            </button>
          ))}
          {watchlists.map((wl) => (
            <button
              key={wl.id}
              type="button"
              className={`st-tab${basket === `wl:${wl.id}` ? ' active' : ''}`}
              onClick={() => {
                setBasket(`wl:${wl.id}`);
                setShowAll(false);
              }}
            >
              {wl.name} ({wl.symbols.length})
            </button>
          ))}
        </div>

        <div className="drill-strip">
          <span className="ctrl-lbl">ETF Holdings:</span>
          {QUICK_ETFS.map((e) => (
            <button
              key={e}
              type="button"
              className={`etf-chip${basket === `etf:${e}` ? ' selected' : ''}`}
              onClick={() => {
                setBasket(`etf:${e}`);
                setShowAll(false);
              }}
            >
              {e}
            </button>
          ))}

          <span className="ctrl-lbl">TF:</span>
          {MINI_TFS.map(([shortKey, lbl]) => (
            <button
              key={shortKey}
              type="button"
              className={`btn${tfShort === shortKey ? ' active' : ''}`}
              onClick={() => updatePrefs({ tf: shortKey })}
            >
              {lbl}
            </button>
          ))}

          <span className="ctrl-lbl">Bars:</span>
          {[32, 56, 84, 120].map((b) => (
            <button
              key={b}
              type="button"
              className={`btn${barZoom === b ? ' active' : ''}`}
              onClick={() => updatePrefs({ bars: b })}
            >
              {b}b
            </button>
          ))}

          <span className="ctrl-lbl">Cols:</span>
          {([2, 3, 4, 5, 6] as const).map((c) => (
            <button
              key={c}
              type="button"
              className={`btn${cols === c ? ' dark-active' : ''}`}
              onClick={() => updatePrefs({ cols: c })}
            >
              {c}
            </button>
          ))}

          <span className="ctrl-lbl">Size:</span>
          {(['S', 'M', 'L', 'XL'] as const).map((sz) => (
            <button
              key={sz}
              type="button"
              className={`btn${tileSize === sz ? ' dark-active' : ''}`}
              onClick={() => updatePrefs({ size: sz })}
            >
              {sz}
            </button>
          ))}

          <select
            className="sel-mini"
            aria-label="Sort CandleGlance tiles"
            value={cgSort}
            onChange={(e) => setCgSort(e.target.value as typeof cgSort)}
          >
            <option value="default">Sort: Basket</option>
            <option value="perf">Sort: 1D %</option>
            <option value="leaders">Sort: Leaders</option>
            <option value="alpha">Sort: A-Z</option>
          </select>

          <button
            type="button"
            className={`btn${showVol ? ' btn-emerald' : ''}`}
            onClick={() => updatePrefs({ showVol: !showVol })}
          >
            Vol {showVol ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="drill-strip">
          <CandleGlanceFilterBar
            activeFilters={activeFilters}
            filterMode={filterMode}
            counts={filterCounts}
            totalCount={searchedSyms.length}
            matchedCount={syms.length}
            onToggleFilter={(key) => {
              updatePrefs({ filters: toggleGlanceFilter(activeFilters, key) });
              setShowAll(false);
            }}
            onChangeMode={(mode) => {
              updatePrefs({ filterMode: mode });
              setShowAll(false);
            }}
          />
        </div>
      </div>

      {/* Section Banner */}
      <div className="section-banner sb-etf">
        <div>
          <div className="sb-title">
            CandleGlance Rapid Scanner — {displayedSyms.length} / {syms.length} charts ({tfShort.toUpperCase()})
          </div>
          <div className="sb-sub">
            Click any tile to launch the full-width interactive chart lightbox · Use the checkbox on any tile to flag immediately.
          </div>
        </div>
      </div>

      {/* Mini-Chart Wall */}
      {displayedSyms.length === 0 ? (
        <div className="empty-box">
          {activeFilters.length > 0 && searchedSyms.length > 0 ? (
            <>
              <div style={{ marginBottom: 8, fontWeight: 700 }}>
                No symbols in this basket match the selected filters ({activeFilters.length} active).
              </div>
              <button
                type="button"
                className="btn active"
                onClick={() => updatePrefs({ filters: [] })}
              >
                Clear Filters (Show All {searchedSyms.length})
              </button>
            </>
          ) : (
            'No symbols found in this basket.'
          )}
        </div>
      ) : (
        <>
          <div className={`cg-grid cg-cols-${cols}`}>
            {displayedSyms.map((sym) => {
              const r = records[sym];
              if (!r) return null;
              const isFl = flaggedSet.has(sym);
              const gr = ratings[sym] || '';
              return (
                <div
                  key={sym}
                  data-cgsym={sym}
                  className={`cg-tile${isFl ? ' is-flagged' : ''}`}
                  onClick={() => onInspectSymbol(sym, syms)}
                >
                  <div className="cg-hdr">
                    <div className="cg-hdr-l">
                      <button
                        type="button"
                        className={`cg-chk${isFl ? ' checked' : ''}`}
                        aria-label={`${isFl ? 'Unflag' : 'Flag'} ${sym}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFlag(sym);
                        }}
                      >
                        {isFl ? '✓' : ''}
                      </button>
                      <span className="cg-sym">{sym}</span>
                      <span className="cg-px">${r.lastPx.toFixed(2)}</span>
                      <span
                        className="cg-chg"
                        style={{ color: r.perf1d >= 0 ? '#15803D' : '#DC2626' }}
                      >
                        {fmtPct(r.perf1d)}
                      </span>
                    </div>
                    <div className="cg-hdr-r">
                      {r.isLrs && (
                        <span className="cg-tag" style={{ background: '#047857' }}>
                          LRS
                        </span>
                      )}
                      {!r.isLrs && r.isTrs && (
                        <span className="cg-tag" style={{ background: '#1D4ED8' }}>
                          TRS
                        </span>
                      )}
                      {!r.isLrs && !r.isTrs && r.isLwk && (
                        <span className="cg-tag" style={{ background: '#B91C1C' }}>
                          LWK
                        </span>
                      )}
                      {gr && <span className={`g-pill ${gradePillClass(gr)}`}>{gr}</span>}
                    </div>
                  </div>
                  <CandlestickCanvas
                    sym={sym}
                    tf={tfKey}
                    config={effectiveConfig}
                    dataVersion={dataVersion}
                    height={TILE_HEIGHTS[tileSize]}
                    maxBars={barZoom}
                    compact
                    interactive={false}
                  />
                </div>
              );
            })}
          </div>

          {!showAll && syms.length > initialLimit && (
            <div style={{ textAlign: 'center', marginTop: 12 }}>
              <button
                type="button"
                className="btn active"
                onClick={() => setShowAll(true)}
              >
                Show All {syms.length} Tiles
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};
