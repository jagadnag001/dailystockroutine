import React, { useEffect, useMemo, useState } from 'react';
import type {
  ChartVisualConfig,
  GlanceFilterKey,
  GlanceFilterMode,
  Grade,
  ShortTfKey,
  SymbolRecord,
  TimeframeKey,
} from '../types';
import {
  filterGlanceSymbols,
  toggleGlanceFilter,
  VALID_GLANCE_FILTERS,
} from '../engine/glanceFilters';
import { MINI_TFS, fmtPct, gradePillClass } from '../utils/format';
import { CandlestickCanvas } from './CandlestickCanvas';
import { CandleGlanceFilterBar } from './CandleGlanceFilterBar';

export interface GlanceBadge {
  label: string;
  bg: string;
  fg?: string;
}

export interface StickyGlancePrefs {
  tf: ShortTfKey;
  cols: 2 | 3 | 4 | 5 | 6;
  size: 'S' | 'M' | 'L' | 'XL';
  bars: number;
  showVol: boolean;
  filters: GlanceFilterKey[];
  filterMode: GlanceFilterMode;
}

const CG_PREFS_KEY = 'folio.cg.prefs.v1';
const CG_PREFS_EVENT = 'folio:cg-prefs-updated';

const VALID_TFS = new Set<ShortTfKey>(['1w', '1d', '4h', '1h', '30m', '15m', '5m', '2m']);
const VALID_COLS = new Set<number>([2, 3, 4, 5, 6]);
const VALID_SIZES = new Set<string>(['S', 'M', 'L', 'XL']);
const VALID_BARS = new Set<number>([32, 56, 84, 120]);

export function loadStickyGlancePrefs(
  fallback: Omit<StickyGlancePrefs, 'filters' | 'filterMode'> &
    Partial<Pick<StickyGlancePrefs, 'filters' | 'filterMode'>>,
): StickyGlancePrefs {
  const base: StickyGlancePrefs = {
    ...fallback,
    filters: fallback.filters ?? [],
    filterMode: fallback.filterMode ?? 'any',
  };
  if (typeof window === 'undefined' || !window.localStorage) return base;
  try {
    const raw = window.localStorage.getItem(CG_PREFS_KEY);
    if (!raw) return base;
    const p = JSON.parse(raw) as Partial<StickyGlancePrefs>;
    const parsedFilters = Array.isArray(p.filters)
      ? p.filters.filter((f): f is GlanceFilterKey => VALID_GLANCE_FILTERS.has(f as GlanceFilterKey))
      : base.filters;
    return {
      tf: p.tf && VALID_TFS.has(p.tf) ? p.tf : base.tf,
      cols: p.cols && VALID_COLS.has(p.cols) ? (p.cols as 2 | 3 | 4 | 5 | 6) : base.cols,
      size: p.size && VALID_SIZES.has(p.size) ? (p.size as 'S' | 'M' | 'L' | 'XL') : base.size,
      bars: p.bars && VALID_BARS.has(p.bars) ? p.bars : base.bars,
      showVol: typeof p.showVol === 'boolean' ? p.showVol : base.showVol,
      filters: parsedFilters,
      filterMode: p.filterMode === 'all' || p.filterMode === 'any' ? p.filterMode : base.filterMode,
    };
  } catch {
    return base;
  }
}

export function saveStickyGlancePrefs(next: StickyGlancePrefs): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(CG_PREFS_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent<StickyGlancePrefs>(CG_PREFS_EVENT, { detail: next }));
  } catch {
    // ignore storage errors
  }
}

interface CandleGlanceWallProps {
  syms: string[];
  records: Record<string, SymbolRecord>;
  flaggedSet: Set<string>;
  ratings: Record<string, Grade>;
  config: ChartVisualConfig;
  dataVersion: number;
  defaultTf?: ShortTfKey;
  defaultCols?: 2 | 3 | 4 | 5 | 6;
  defaultSize?: 'S' | 'M' | 'L' | 'XL';
  defaultBars?: number;
  initialLimit?: number;
  showToolbar?: boolean;
  tfShortOverride?: ShortTfKey;
  colsOverride?: 2 | 3 | 4 | 5 | 6;
  sizeOverride?: 'S' | 'M' | 'L' | 'XL';
  barsOverride?: number;
  showVolOverride?: boolean;
  metricValue?: (sym: string, rec: SymbolRecord) => { text: string; positive: boolean } | null;
  extraBadges?: (sym: string, rec: SymbolRecord) => GlanceBadge[];
  onToggleFlag: (sym: string) => void;
  onInspectSymbol: (sym: string, list: string[]) => void;
  onRemoveSymbol?: (sym: string) => void;
  onTfChange?: (tf: ShortTfKey) => void;
}

const TILE_HEIGHTS: Record<'S' | 'M' | 'L' | 'XL', number> = {
  S: 145,
  M: 185,
  L: 235,
  XL: 295,
};

export const CandleGlanceWall: React.FC<CandleGlanceWallProps> = ({
  syms,
  records,
  flaggedSet,
  ratings,
  config,
  dataVersion,
  defaultTf = '4h',
  defaultCols = 4,
  defaultSize = 'M',
  defaultBars = 56,
  initialLimit = 24,
  showToolbar = true,
  tfShortOverride,
  colsOverride,
  sizeOverride,
  barsOverride,
  showVolOverride,
  metricValue,
  extraBadges,
  onToggleFlag,
  onInspectSymbol,
  onRemoveSymbol,
  onTfChange,
}) => {
  const [prefs, setPrefs] = useState<StickyGlancePrefs>(() =>
    loadStickyGlancePrefs({
      tf: defaultTf,
      cols: defaultCols,
      size: defaultSize,
      bars: defaultBars,
      showVol: true,
      filters: [],
      filterMode: 'any',
    }),
  );
  const [showAll, setShowAll] = useState<boolean>(false);

  // Sync sticky prefs across multiple mounted CandleGlanceWall instances (e.g. All Spreads mode)
  useEffect(() => {
    const onSync = (ev: Event) => {
      const detail = (ev as CustomEvent<StickyGlancePrefs>).detail;
      if (detail) setPrefs(detail);
    };
    window.addEventListener(CG_PREFS_EVENT, onSync);
    return () => window.removeEventListener(CG_PREFS_EVENT, onSync);
  }, []);

  // Reset only pagination fold when the active basket changes, keeping TF/Cols/Size/Bars/Vol/Filters sticky
  const symsSignature = syms.join(',');
  useEffect(() => {
    setShowAll(false);
  }, [symsSignature]);

  const updatePrefs = (patch: Partial<StickyGlancePrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveStickyGlancePrefs(next);
      return next;
    });
  };

  const tfShort = tfShortOverride ?? prefs.tf;
  const cols = colsOverride ?? prefs.cols;
  const tileSize = sizeOverride ?? prefs.size;
  const barZoom = barsOverride ?? prefs.bars;
  const showVol = showVolOverride ?? prefs.showVol;
  const activeFilters = prefs.filters;
  const filterMode = prefs.filterMode;

  const tfKey: TimeframeKey = useMemo(() => {
    const found = MINI_TFS.find((m) => m[0] === tfShort);
    return found ? found[2] : '4h';
  }, [tfShort]);

  const effectiveConfig = useMemo<ChartVisualConfig>(
    () => ({ ...config, showVolume: showVol }),
    [config, showVol],
  );

  const { filtered: filteredSyms, counts: filterCounts } = useMemo(
    () =>
      filterGlanceSymbols(
        syms,
        records,
        tfKey,
        showToolbar ? activeFilters : [],
        filterMode,
      ),
    [syms, records, tfKey, showToolbar, activeFilters, filterMode, dataVersion],
  );

  const displayedSyms = showAll ? filteredSyms : filteredSyms.slice(0, initialLimit);

  if (!syms.length) {
    return <div className="empty-box">No symbols match the current selection.</div>;
  }

  return (
    <div>
      {showToolbar && (
        <div
          className="sub-bar cg-toolbar"
          style={{ padding: '6px 10px', marginBottom: 8 }}
        >
          <div className="ctrl-grp">
            <span className="ctrl-lbl">TF:</span>
            {MINI_TFS.map(([shortKey, lbl]) => (
              <button
                key={shortKey}
                type="button"
                className={`btn${tfShort === shortKey ? ' active' : ''}`}
                onClick={() => {
                  updatePrefs({ tf: shortKey });
                  if (onTfChange) onTfChange(shortKey);
                }}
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
          </div>

          <CandleGlanceFilterBar
            activeFilters={activeFilters}
            filterMode={filterMode}
            counts={filterCounts}
            totalCount={syms.length}
            matchedCount={filteredSyms.length}
            onToggleFilter={(key) => {
              updatePrefs({ filters: toggleGlanceFilter(activeFilters, key) });
              setShowAll(false);
            }}
            onChangeMode={(mode) => {
              updatePrefs({ filterMode: mode });
              setShowAll(false);
            }}
          />

          <div className="ctrl-grp">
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

            <button
              type="button"
              className={`btn${showVol ? ' btn-emerald' : ''}`}
              onClick={() => updatePrefs({ showVol: !showVol })}
            >
              Vol {showVol ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>
      )}

      {filteredSyms.length === 0 ? (
        <div className="empty-box" data-testid="cg-filter-empty">
          <div style={{ marginBottom: 8, fontWeight: 700 }}>
            No symbols in this basket match the selected filters ({activeFilters.length} active).
          </div>
          <button
            type="button"
            className="btn active"
            onClick={() => updatePrefs({ filters: [] })}
          >
            Clear Filters (Show All {syms.length})
          </button>
        </div>
      ) : (
        <div className={`cg-grid cg-cols-${cols}`} data-testid="candleglance-wall">
          {displayedSyms.map((sym) => {
            const r = records[sym];
            if (!r) return null;
            const isFl = flaggedSet.has(sym);
            const gr = ratings[sym] || '';
            const customMetric = metricValue ? metricValue(sym, r) : null;
            const metricText = customMetric ? customMetric.text : fmtPct(r.perf1d);
            const metricPos = customMetric ? customMetric.positive : r.perf1d >= 0;
            const badges = extraBadges ? extraBadges(sym, r) : [];

            return (
              <div
                key={sym}
                data-cgsym={sym}
                className={`cg-tile${isFl ? ' is-flagged' : ''}`}
                onClick={() => onInspectSymbol(sym, filteredSyms)}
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
                    style={{ color: metricPos ? '#15803D' : '#DC2626' }}
                  >
                    {metricText}
                  </span>
                </div>
                <div className="cg-hdr-r">
                  {badges.map((b, i) => (
                    <span
                      key={`${b.label}-${i}`}
                      className="cg-tag"
                      style={{ background: b.bg, color: b.fg || '#FFFFFF' }}
                    >
                      {b.label}
                    </span>
                  ))}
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
                  {onRemoveSymbol && (
                    <button
                      type="button"
                      aria-label={`Remove ${sym} from watchlist`}
                      title={`Remove ${sym} from watchlist`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveSymbol(sym);
                      }}
                      style={{
                        border: '1px solid #CBD5E1',
                        background: '#FEF2F2',
                        color: '#B91C1C',
                        borderRadius: 4,
                        width: 18,
                        height: 18,
                        fontSize: 12,
                        fontWeight: 800,
                        lineHeight: 1,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: 0,
                      }}
                    >
                      ×
                    </button>
                  )}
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
      )}

      {!showAll && filteredSyms.length > initialLimit && (
        <div style={{ textAlign: 'center', marginTop: 10 }}>
          <button
            type="button"
            className="btn active"
            onClick={() => setShowAll(true)}
          >
            Show All {filteredSyms.length} Tiles
          </button>
        </div>
      )}
    </div>
  );
};
