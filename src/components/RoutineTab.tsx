import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ClipboardCopy,
  Maximize2,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Star,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ChartVisualConfig,
  Grade,
  LayoutMode,
  RoutineFilter,
  RoutineStep,
  SortKey,
  StreakMeta,
  SymbolRecord,
  TimeframeKey,
  ViewMode,
} from '../types';
import {
  BASE_ROUTINE_STEPS,
  ETF_HOLDINGS_MAP,
  GRADES,
  SECTOR_FULL_NAMES,
} from '../data/universe';
import { detectAutoLeaders } from '../engine/treemap';
import { copyTextToClipboard, fmtPct, gradePillClass } from '../utils/format';
import { CandlestickCanvas } from './CandlestickCanvas';

interface RoutineTabProps {
  records: Record<string, SymbolRecord>;
  flaggedList: string[];
  flaggedSet: Set<string>;
  ratings: Record<string, Grade>;
  notes: Record<string, string>;
  coreSymbols: string[];
  streaks: Record<string, StreakMeta>;
  stepId: string;
  onStepChange: (id: string) => void;
  drillEtfs: string[];
  onToggleDrillEtf: (etf: string) => void;
  onSetDrillEtfs: (etfs: string[]) => void;
  search: string;
  filter: RoutineFilter;
  sortKey: SortKey;
  layoutMode: LayoutMode;
  singleTf: TimeframeKey;
  pairTfs: [TimeframeKey, TimeframeKey];
  quadTfs: [TimeframeKey, TimeframeKey, TimeframeKey, TimeframeKey];
  viewMode: ViewMode;
  height: number;
  config: ChartVisualConfig;
  dataVersion: number;
  focusIdx: number;
  onFocusIdxChange: (idx: number) => void;
  onVisibleSymsChange: (syms: string[]) => void;
  onToggleFlag: (sym: string) => void;
  onClearAllFlags: () => void;
  onSetRating: (sym: string, grade: Grade) => void;
  onSetNote: (sym: string, note: string) => void;
  onAddCoreSymbols: (raw: string) => void;
  onRemoveCoreSymbol: (sym: string) => void;
  onReplaceCoreSymbols: (raw: string) => void;
  onResetCoreSymbols: () => void;
  onInspectSymbol: (sym: string, list: string[]) => void;
  onPullLiveYahoo: (sym: string, tfs: TimeframeKey[]) => void;
  onToast: (msg: string) => void;
}

const QUICK_DRILL_CHIPS = ['DIA', 'MAGS', 'XLC', 'XLK', 'SMH', 'CIBR', 'XBI', 'XLI', 'XLF', 'XLV', 'IGV', 'RSPC', 'RSPH', 'XLE'];

export const RoutineTab: React.FC<RoutineTabProps> = ({
  records,
  flaggedList,
  flaggedSet,
  ratings,
  notes,
  coreSymbols,
  streaks,
  stepId,
  onStepChange,
  drillEtfs,
  onToggleDrillEtf,
  onSetDrillEtfs,
  search,
  filter,
  sortKey,
  layoutMode,
  singleTf,
  pairTfs,
  quadTfs,
  viewMode,
  height,
  config,
  dataVersion,
  focusIdx,
  onFocusIdxChange,
  onVisibleSymsChange,
  onToggleFlag,
  onClearAllFlags,
  onSetRating,
  onSetNote,
  onAddCoreSymbols,
  onRemoveCoreSymbol,
  onReplaceCoreSymbols,
  onResetCoreSymbols,
  onInspectSymbol,
  onPullLiveYahoo,
  onToast,
}) => {
  const [flagGradeFilter, setFlagGradeFilter] = useState<'all' | Grade>('all');
  const [customEtf, setCustomEtf] = useState('');
  const [autoAdvSec, setAutoAdvSec] = useState<number>(0);
  const [visibleCap, setVisibleCap] = useState<number>(16);
  const [coreAddInput, setCoreAddInput] = useState('');
  const [coreBulkOpen, setCoreBulkOpen] = useState(false);
  const [coreBulkText, setCoreBulkText] = useState('');

  const autoLeaders = useMemo(() => detectAutoLeaders(records, 4), [records]);

  const coreStep: RoutineStep = useMemo(
    () => ({
      stepNum: 9,
      id: 'step_core',
      shortLabel: '9. Core',
      label: '9. Core Watchlist — IPOs & Focus Leaders',
      hint: 'Track recent IPOs, high-conviction leaders, and personal core setups as part of your daily routine',
      kind: 'stocks',
      symbols: coreSymbols,
    }),
    [coreSymbols],
  );

  const drillSteps: RoutineStep[] = useMemo(() => {
    return drillEtfs
      .map((etf, idx) => {
        const syms = (ETF_HOLDINGS_MAP[etf] || []).filter((s) => s in records);
        return {
          stepNum: 10 + idx,
          id: `drill_${etf}`,
          shortLabel: `Drill: ${etf}`,
          label: `${etf} Holdings Drill-Down — ${SECTOR_FULL_NAMES[etf] || etf}`,
          hint: `Constituents of ${etf} ranked for breakout confirmation`,
          kind: 'stocks' as const,
          symbols: syms,
          parentEtf: etf,
        };
      })
      .filter((s) => s.symbols.length > 0);
  }, [drillEtfs, records]);

  const allSteps: RoutineStep[] = useMemo(() => {
    const flaggedStep: RoutineStep = {
      stepNum: 99,
      id: 'flagged',
      shortLabel: '★ Flagged',
      label: 'Flagged Review Queue',
      hint: 'Your flagged breakout candidates sorted by routine step order & conviction grade',
      kind: 'stocks',
      symbols: flaggedList,
    };
    return [...BASE_ROUTINE_STEPS, coreStep, ...drillSteps, flaggedStep];
  }, [coreStep, drillSteps, flaggedList]);

  const activeStep = useMemo(() => {
    return allSteps.find((s) => s.id === stepId) || BASE_ROUTINE_STEPS[0];
  }, [allSteps, stepId]);

  const activeTfs: TimeframeKey[] = useMemo(() => {
    if (layoutMode === 'single') return [singleTf];
    if (layoutMode === 'quad') return quadTfs;
    return pairTfs;
  }, [layoutMode, singleTf, pairTfs, quadTfs]);

  const filteredSyms = useMemo(() => {
    const q = search.trim().toUpperCase();
    let list = [...activeStep.symbols];

    if (activeStep.id === 'flagged' && flagGradeFilter !== 'all') {
      list = list.filter((s) => (ratings[s] || '') === flagGradeFilter);
    }

    if (q) {
      list = list.filter((s) => {
        const r = records[s];
        return s.includes(q) || (r && r.name.toUpperCase().includes(q));
      });
    }

    if (filter !== 'all') {
      list = list.filter((s) => {
        const r = records[s];
        if (!r) return false;
        if (filter === 'lrs') return r.isLrs;
        if (filter === 'trs') return r.isTrs;
        if (filter === 'lwk') return r.isLwk;
        if (filter === 'rslead') return r.rsLead;
        if (filter === 'flagged') return flaggedSet.has(s);
        if (filter === 'rated') return Boolean(ratings[s]);
        return true;
      });
    }

    if (sortKey !== 'default') {
      list.sort((a, b) => {
        const ra = records[a];
        const rb = records[b];
        if (!ra || !rb) return a.localeCompare(b);
        if (sortKey === 'perf1d') return rb.perf1d - ra.perf1d;
        if (sortKey === 'perf1w') return rb.perf1w - ra.perf1w;
        if (sortKey === 'perf1m') return rb.perf1m - ra.perf1m;
        if (sortKey === 'rs') return rb.rsRank - ra.rsRank;
        if (sortKey === 'score') return rb.tapeScore - ra.tapeScore;
        return a.localeCompare(b);
      });
    }

    return list;
  }, [activeStep, search, filter, sortKey, flagGradeFilter, records, flaggedSet, ratings]);

  useEffect(() => {
    onVisibleSymsChange(filteredSyms);
  }, [filteredSyms, onVisibleSymsChange]);

  useEffect(() => {
    setVisibleCap(16);
  }, [stepId, filter, search, sortKey]);

  // Focus mode auto-advance timer
  useEffect(() => {
    if (viewMode !== 'focus' || autoAdvSec <= 0 || filteredSyms.length <= 1) return;
    const t = window.setInterval(() => {
      onFocusIdxChange((focusIdx + 1) % filteredSyms.length);
    }, autoAdvSec * 1000);
    return () => window.clearInterval(t);
  }, [viewMode, autoAdvSec, filteredSyms.length, focusIdx, onFocusIdxChange]);

  const safeFocusIdx = filteredSyms.length
    ? Math.max(0, Math.min(filteredSyms.length - 1, focusIdx))
    : 0;

  const cardsToRender =
    viewMode === 'focus'
      ? filteredSyms.length
        ? [filteredSyms[safeFocusIdx]]
        : []
      : filteredSyms.slice(0, visibleCap);

  const effChartHeight = viewMode === 'focus' ? Math.min(720, height + 80) : height;

  const bannerCls =
    activeStep.id === 'flagged'
      ? 'sb-flag'
      : activeStep.id === 'step_core'
        ? 'sb-core'
        : activeStep.kind === 'group'
          ? 'sb-etf'
          : 'sb-stk';

  const curStepIdx = allSteps.findIndex((s) => s.id === activeStep.id);
  const prevStep = curStepIdx > 0 ? allSteps[curStepIdx - 1] : null;
  const nextStep = curStepIdx < allSteps.length - 1 ? allSteps[curStepIdx + 1] : null;

  const handleAddCustomDrill = (e: React.FormEvent) => {
    e.preventDefault();
    const sym = customEtf.trim().toUpperCase();
    if (!sym) return;
    if (!ETF_HOLDINGS_MAP[sym]) {
      onToast(`No constituent map for ${sym} — try XLC, XLK, SMH, CIBR, XBI, XLI, XLF, XLV`);
      return;
    }
    if (!drillEtfs.includes(sym)) {
      onToggleDrillEtf(sym);
    }
    onStepChange(`drill_${sym}`);
    setCustomEtf('');
  };

  const handleAutoLeaders = () => {
    const merged = Array.from(new Set([...drillEtfs, ...autoLeaders]));
    onSetDrillEtfs(merged);
    if (autoLeaders[0]) onStepChange(`drill_${autoLeaders[0]}`);
    onToast(`Added Auto-Leaders drill-down: ${autoLeaders.join(', ')}`);
  };

  const renderCard = (sym: string, listIdx: number) => {
    const r = records[sym];
    if (!r) return null;
    const isFl = flaggedSet.has(sym);
    const gr = ratings[sym] || '';
    const sm = streaks[sym];
    const isFocused = listIdx === safeFocusIdx;

    return (
      <section
        key={sym}
        id={`card-${sym}`}
        data-sym={sym}
        className={`card${isFl ? ' is-flagged' : ''}${isFocused ? ' focused' : ''}`}
        onClick={() => {
          if (listIdx !== safeFocusIdx) onFocusIdxChange(listIdx);
        }}
      >
        <div className="card-hdr">
          <div className="card-left">
            <button
              type="button"
              className={`flag-btn${isFl ? ' checked' : ''}`}
              aria-pressed={isFl}
              aria-label={`${isFl ? 'Unflag' : 'Flag'} ${sym}`}
              onClick={(e) => {
                e.stopPropagation();
                onToggleFlag(sym);
              }}
            >
              <span className="flag-box">{isFl ? '✓' : ''}</span>
              <span>{isFl ? 'Flagged' : 'Flag'}</span>
            </button>

            <span className="card-idx">
              #{listIdx + 1}/{filteredSyms.length}
            </span>

            <span className="sym-title">{sym}</span>
            <span className="sym-px">${r.lastPx.toFixed(2)}</span>

            <span className={`mpill ${r.perf1d >= 0 ? 'mp-pos' : 'mp-neg'}`}>
              1D {fmtPct(r.perf1d)}
            </span>
            <span className={`mpill ${r.perf1w >= 0 ? 'mp-pos' : 'mp-neg'}`}>
              1W {fmtPct(r.perf1w)}
            </span>
            <span className={`mpill ${r.perf1m >= 0 ? 'mp-pos' : 'mp-neg'}`}>
              1M {fmtPct(r.perf1m)}
            </span>

            {r.isLrs && <span className="mpill mp-lrs">LRS</span>}
            {!r.isLrs && r.isTrs && <span className="mpill mp-trs">TRS</span>}
            {!r.isLrs && !r.isTrs && r.isLwk && <span className="mpill mp-lwk">LWK</span>}
            {!r.isLrs && !r.isTrs && !r.isLwk && r.isLong && (
              <span className="mpill mp-long">LONG</span>
            )}

            <span className="mpill">{r.setupLabel}</span>
            <span className="mpill">RS {r.rsRank}</span>
            <span className="mpill">Bkt {r.bkt}/8</span>

            {r.epUp5d > 0 && (
              <span className="mpill mp-ep">
                EP4 {r.epUp5dMax !== null ? `+${r.epUp5dMax.toFixed(1)}%` : ''}
              </span>
            )}
            {r.perf1m >= 25 && <span className="mpill mp-pow">+25% 1M</span>}
            {sm && sm.streak >= 2 && (
              <span className="mpill mp-streak">{sm.streak}d Streak</span>
            )}
            {sm && sm.isNewToday && <span className="mpill mp-new">NEW</span>}
            {sm && sm.upgraded && (
              <span className="mpill mp-up">
                {sm.prevGrade}→{gr}
              </span>
            )}
          </div>

          {/* Single-line Quick Note input between ticker pills and grade/action controls */}
          <div
            className="card-note-wrap"
            onClick={(e) => e.stopPropagation()}
          >
            <StickyNote size={12} className="card-note-ico" aria-hidden="true" />
            <input
              type="text"
              className="card-note-inp"
              aria-label={`Quick note for ${sym}`}
              placeholder="Note..."
              value={notes[sym] || ''}
              onChange={(e) => onSetNote(sym, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === 'Escape') {
                  e.currentTarget.blur();
                }
              }}
            />
          </div>

          <div className="card-right">
            <div className="grade-grp" role="group" aria-label={`Grade ${sym}`}>
              {GRADES.map((g) => (
                <button
                  key={g}
                  type="button"
                  data-g={g}
                  className={`g-btn${gr === g ? ' active' : ''}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSetRating(sym, g);
                  }}
                >
                  {g}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="btn"
              title={`Pull live Yahoo Finance bars for ${sym}`}
              onClick={(e) => {
                e.stopPropagation();
                onPullLiveYahoo(sym, activeTfs);
              }}
            >
              <RefreshCw size={11} />
              <span>YF</span>
            </button>

            <button
              type="button"
              className="btn"
              title={`Open full-width chart modal for ${sym}`}
              aria-label={`Expand ${sym} chart`}
              onClick={(e) => {
                e.stopPropagation();
                onInspectSymbol(sym, filteredSyms);
              }}
            >
              <Maximize2 size={11} />
              <span>Expand</span>
            </button>

            {activeStep.id === 'step_core' && (
              <button
                type="button"
                className="btn btn-red"
                title={`Remove ${sym} from Core watchlist`}
                aria-label={`Remove ${sym} from Core watchlist`}
                onClick={(e) => {
                  e.stopPropagation();
                  onRemoveCoreSymbol(sym);
                }}
              >
                <X size={11} />
              </button>
            )}
          </div>
        </div>

        <div
          className={`chart-pair${layoutMode === 'single' ? ' single' : layoutMode === 'quad' ? ' quad' : ''}`}
        >
          {activeTfs.map((tf, tfIdx) => (
            <div key={`${sym}-${tfIdx}-${tf}`} className="chart-pane">
              <CandlestickCanvas
                sym={sym}
                tf={tf}
                config={config}
                dataVersion={dataVersion}
                height={layoutMode === 'quad' ? Math.max(240, Math.round(effChartHeight * 0.72)) : effChartHeight}
                maxBars={layoutMode === 'single' ? 110 : layoutMode === 'quad' ? 72 : 84}
              />
            </div>
          ))}
        </div>
      </section>
    );
  };

  return (
    <div>
      {/* Sub-bar: 7 Routine Step Tabs + Drilled ETF Tabs + Quick ETF Drill-Down Strip */}
      <div className="sub-bar">
        <div className="step-tabs" role="tablist" aria-label="Routine steps">
          {BASE_ROUTINE_STEPS.map((st) => {
            const flCnt = st.symbols.filter((s) => flaggedSet.has(s)).length;
            const isAct = activeStep.id === st.id;
            return (
              <button
                key={st.id}
                type="button"
                role="tab"
                aria-selected={isAct}
                className={`st-tab${isAct ? ' active' : ''}`}
                onClick={() => {
                  onStepChange(st.id);
                  onFocusIdxChange(0);
                }}
              >
                <span>{st.shortLabel}</span>
                <span className="st-cnt">({st.symbols.length})</span>
                {flCnt > 0 && <span className="st-chk">{flCnt}</span>}
              </button>
            );
          })}

          {(() => {
            const flCnt = coreStep.symbols.filter((s) => flaggedSet.has(s)).length;
            const isAct = activeStep.id === 'step_core';
            return (
              <button
                type="button"
                role="tab"
                aria-selected={isAct}
                className={`st-tab core-tab${isAct ? ' active' : ''}`}
                onClick={() => {
                  onStepChange('step_core');
                  onFocusIdxChange(0);
                }}
              >
                <span>{coreStep.shortLabel}</span>
                <span className="st-cnt">({coreStep.symbols.length})</span>
                {flCnt > 0 && <span className="st-chk">{flCnt}</span>}
              </button>
            );
          })()}

          {drillSteps.map((ds) => {
            const flCnt = ds.symbols.filter((s) => flaggedSet.has(s)).length;
            const isAct = activeStep.id === ds.id;
            return (
              <button
                key={ds.id}
                type="button"
                role="tab"
                aria-selected={isAct}
                className={`st-tab drill-tab${isAct ? ' active' : ''}`}
                onClick={() => {
                  onStepChange(ds.id);
                  onFocusIdxChange(0);
                }}
              >
                <span>{ds.shortLabel}</span>
                <span className="st-cnt">({ds.symbols.length})</span>
                {flCnt > 0 && <span className="st-chk">{flCnt}</span>}
                <span
                  role="button"
                  tabIndex={0}
                  aria-label={`Remove ${ds.parentEtf} drill tab`}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (ds.parentEtf) onToggleDrillEtf(ds.parentEtf);
                    if (isAct) onStepChange('step_index');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      e.stopPropagation();
                      if (ds.parentEtf) onToggleDrillEtf(ds.parentEtf);
                      if (isAct) onStepChange('step_index');
                    }
                  }}
                  style={{ display: 'inline-flex', marginLeft: 2 }}
                >
                  <X size={11} />
                </span>
              </button>
            );
          })}

          <button
            type="button"
            role="tab"
            aria-selected={activeStep.id === 'flagged'}
            className={`st-tab flag-tab${activeStep.id === 'flagged' ? ' active' : ''}`}
            onClick={() => {
              onStepChange('flagged');
              onFocusIdxChange(0);
            }}
          >
            <Star size={12} />
            <span>Flagged</span>
            <span className="st-chk">{flaggedList.length}</span>
          </button>
        </div>

        {/* Quick ETF Drill-Down Strip */}
        <div className="drill-strip">
          <button
            type="button"
            className="btn btn-amber"
            onClick={handleAutoLeaders}
            title="Auto-detect top-scoring Sector ETFs and append their holdings as drill-down steps"
          >
            <Sparkles size={12} />
            <span>Auto-Leaders ({autoLeaders.join(', ')})</span>
          </button>

          <span className="ctrl-lbl">Quick Drill ETFs:</span>
          {QUICK_DRILL_CHIPS.map((etf) => {
            const isSel = drillEtfs.includes(etf);
            return (
              <button
                key={etf}
                type="button"
                className={`etf-chip${isSel ? ' selected' : ''}`}
                title={`${SECTOR_FULL_NAMES[etf] || etf} holdings`}
                onClick={() => {
                  if (!isSel) {
                    onToggleDrillEtf(etf);
                    onStepChange(`drill_${etf}`);
                    onFocusIdxChange(0);
                  } else {
                    onStepChange(`drill_${etf}`);
                    onFocusIdxChange(0);
                  }
                }}
              >
                {etf}
              </button>
            );
          })}

          <form
            onSubmit={handleAddCustomDrill}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
          >
            <input
              type="text"
              className="sym-search"
              style={{ width: 92 }}
              placeholder="Add ETF..."
              aria-label="Add ETF drill-down"
              value={customEtf}
              onChange={(e) => setCustomEtf(e.target.value)}
            />
            <button type="submit" className="btn" aria-label="Add ETF drill tab">
              <Plus size={12} />
            </button>
          </form>
        </div>
      </div>

      {/* Colored Left-Accent Section Banner */}
      <div className={`section-banner ${bannerCls}`}>
        <div>
          <div className="sb-title">
            {activeStep.label}
            <span className="dup-pill">
              {filteredSyms.length} / {activeStep.symbols.length} shown
            </span>
          </div>
          <div className="sb-sub">{activeStep.hint}</div>
        </div>

        <div className="ctrl-grp">
          {activeStep.id === 'step_core' && (
            <>
              <button
                type="button"
                className={`btn${coreBulkOpen ? ' active' : ''}`}
                onClick={() => {
                  setCoreBulkText(coreSymbols.join(', '));
                  setCoreBulkOpen((v) => !v);
                }}
              >
                <span>{coreBulkOpen ? 'Close Bulk Edit' : 'Bulk Edit'}</span>
              </button>
              <button
                type="button"
                className="btn btn-emerald"
                onClick={async () => {
                  const ok = await copyTextToClipboard(coreSymbols.join(','));
                  onToast(ok ? `Copied ${coreSymbols.length} Core symbols` : 'Copy failed');
                }}
              >
                <ClipboardCopy size={12} />
                <span>Copy Core</span>
              </button>
              <button
                type="button"
                className="btn"
                title="Restore default Core IPO & leader watchlist"
                onClick={onResetCoreSymbols}
              >
                <RotateCcw size={12} />
                <span>Reset</span>
              </button>
            </>
          )}

          {activeStep.id === 'flagged' && (
            <>
              <button
                type="button"
                className={`btn${flagGradeFilter === 'all' ? ' dark-active' : ''}`}
                onClick={() => setFlagGradeFilter('all')}
              >
                All ({flaggedList.length})
              </button>
              {GRADES.map((g) => {
                const cnt = flaggedList.filter((s) => ratings[s] === g).length;
                return (
                  <button
                    key={g}
                    type="button"
                    className={`btn${flagGradeFilter === g ? ' active' : ''}`}
                    onClick={() => setFlagGradeFilter(g)}
                  >
                    {g} ({cnt})
                  </button>
                );
              })}
              <button
                type="button"
                className="btn btn-emerald"
                onClick={async () => {
                  const ok = await copyTextToClipboard(filteredSyms.join(','));
                  onToast(ok ? `Copied ${filteredSyms.length} symbols` : 'Copy failed');
                }}
              >
                <ClipboardCopy size={12} />
                <span>Copy List</span>
              </button>
              <button type="button" className="btn btn-red" onClick={onClearAllFlags}>
                <Trash2 size={12} />
                <span>Clear All</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Step 9 Core Watchlist Manager Bar */}
      {activeStep.id === 'step_core' && (
        <div className="core-mgr-bar">
          <form
            className="core-add-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!coreAddInput.trim()) return;
              onAddCoreSymbols(coreAddInput);
              setCoreAddInput('');
            }}
          >
            <input
              type="text"
              className="sym-search"
              style={{ width: 220 }}
              placeholder="Add IPOs / leaders (e.g. RDDT, ARM, CRWV)"
              aria-label="Add tickers to Core watchlist"
              value={coreAddInput}
              onChange={(e) => setCoreAddInput(e.target.value)}
            />
            <button type="submit" className="btn active">
              <Plus size={12} />
              <span>Add to Core</span>
            </button>
          </form>

          {coreBulkOpen ? (
            <form
              className="core-bulk-form"
              onSubmit={(e) => {
                e.preventDefault();
                onReplaceCoreSymbols(coreBulkText);
                setCoreBulkOpen(false);
              }}
            >
              <input
                type="text"
                className="csv-box"
                style={{ marginTop: 0, flex: 1 }}
                aria-label="Bulk edit Core watchlist tickers"
                value={coreBulkText}
                onChange={(e) => setCoreBulkText(e.target.value)}
              />
              <button type="submit" className="btn btn-emerald">
                Save Core List
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => setCoreBulkOpen(false)}
              >
                Cancel
              </button>
            </form>
          ) : (
            <div className="core-chips">
              {coreSymbols.map((sym) => (
                <span key={sym} className="core-chip">
                  <button
                    type="button"
                    className="core-chip-sym"
                    onClick={() => {
                      const idx = filteredSyms.indexOf(sym);
                      if (idx >= 0) onFocusIdxChange(idx);
                      onInspectSymbol(sym, filteredSyms);
                    }}
                  >
                    {sym}
                  </button>
                  <button
                    type="button"
                    className="core-chip-rm"
                    aria-label={`Remove ${sym} from Core`}
                    onClick={() => onRemoveCoreSymbol(sym)}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {activeStep.id === 'flagged' && filteredSyms.length > 0 && (
        <div style={{ marginBottom: 10 }}>
          <input
            type="text"
            readOnly
            className="csv-box"
            aria-label="Flagged symbols comma separated list"
            value={filteredSyms.join(', ')}
            onFocus={(e) => e.currentTarget.select()}
          />
        </div>
      )}

      {/* Collapsible Summary Table */}
      {filteredSyms.length > 0 && (
        <details className="tbl-details">
          <summary>
            Summary Table ({filteredSyms.length} symbols — click any ticker to jump or expand)
          </summary>
          <div className="tbl-wrap">
            <table className="dr-table">
              <thead>
                <tr>
                  <th className="c-ctr">Flag</th>
                  <th>Ticker</th>
                  <th>Name</th>
                  <th>Grade</th>
                  <th>Setup</th>
                  <th className="c-num">Last</th>
                  <th className="c-num">Open %</th>
                  <th className="c-num">1D %</th>
                  <th className="c-num">1W %</th>
                  <th className="c-num">1M %</th>
                  <th className="c-num">3M %</th>
                  <th className="c-num">RS</th>
                  <th className="c-ctr">Bkt</th>
                  <th className="c-ctr">Streak</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {filteredSyms.map((sym, idx) => {
                  const r = records[sym];
                  if (!r) return null;
                  const isFl = flaggedSet.has(sym);
                  const gr = ratings[sym] || '';
                  const sm = streaks[sym];
                  return (
                    <tr key={sym} className={isFl ? 'row-flagged' : ''}>
                      <td className="c-ctr">
                        <input
                          type="checkbox"
                          className="tbl-chk"
                          checked={isFl}
                          aria-label={`Flag ${sym}`}
                          onChange={() => onToggleFlag(sym)}
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="sym-link-btn"
                          onClick={() => {
                            onFocusIdxChange(idx);
                            if (viewMode === 'scroll') {
                              if (idx >= visibleCap) setVisibleCap(idx + 6);
                              onInspectSymbol(sym, filteredSyms);
                            }
                          }}
                        >
                          {sym}
                        </button>
                      </td>
                      <td>{r.name}</td>
                      <td>
                        <span className={`g-pill ${gradePillClass(gr)}`}>{gr || '—'}</span>
                      </td>
                      <td>{r.setupLabel}</td>
                      <td className="c-num">${r.lastPx.toFixed(2)}</td>
                      <td
                        className="c-num"
                        style={{ color: r.chgFromOpen >= 0 ? '#15803D' : '#DC2626', fontWeight: 700 }}
                      >
                        {fmtPct(r.chgFromOpen)}
                      </td>
                      <td
                        className="c-num"
                        style={{ color: r.perf1d >= 0 ? '#15803D' : '#DC2626', fontWeight: 700 }}
                      >
                        {fmtPct(r.perf1d)}
                      </td>
                      <td
                        className="c-num"
                        style={{ color: r.perf1w >= 0 ? '#15803D' : '#DC2626', fontWeight: 700 }}
                      >
                        {fmtPct(r.perf1w)}
                      </td>
                      <td
                        className="c-num"
                        style={{ color: r.perf1m >= 0 ? '#15803D' : '#DC2626', fontWeight: 700 }}
                      >
                        {fmtPct(r.perf1m)}
                      </td>
                      <td
                        className="c-num"
                        style={{ color: r.perf3m >= 0 ? '#15803D' : '#DC2626', fontWeight: 700 }}
                      >
                        {fmtPct(r.perf3m)}
                      </td>
                      <td className="c-num">{r.rsRank}</td>
                      <td className="c-ctr">{r.bkt}/8</td>
                      <td className="c-ctr">{sm && sm.streak > 0 ? `${sm.streak}d` : '—'}</td>
                      <td style={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {notes[sym] || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </details>
      )}

      {/* Focus Navigation Bar */}
      {viewMode === 'focus' && filteredSyms.length > 0 && (
        <div className="focus-bar">
          <div className="ctrl-grp">
            <button
              type="button"
              className="btn"
              onClick={() =>
                onFocusIdxChange((safeFocusIdx - 1 + filteredSyms.length) % filteredSyms.length)
              }
            >
              <ChevronLeft size={13} />
              <span>Prev (K)</span>
            </button>
            <strong style={{ fontVariantNumeric: 'tabular-nums', padding: '0 6px' }}>
              {safeFocusIdx + 1} / {filteredSyms.length} — {filteredSyms[safeFocusIdx]}
            </strong>
            <button
              type="button"
              className="btn"
              onClick={() => onFocusIdxChange((safeFocusIdx + 1) % filteredSyms.length)}
            >
              <span>Next (J)</span>
              <ChevronRight size={13} />
            </button>
          </div>

          <div className="ctrl-grp">
            <span className="ctrl-lbl">Auto-Advance:</span>
            <select
              className="sel-mini"
              aria-label="Focus mode auto-advance seconds"
              value={autoAdvSec}
              onChange={(e) => setAutoAdvSec(Number(e.target.value))}
            >
              <option value={0}>Off</option>
              <option value={4}>4s</option>
              <option value={7}>7s</option>
              <option value={12}>12s</option>
            </select>
            <button
              type="button"
              className="btn btn-emerald"
              onClick={() => onInspectSymbol(filteredSyms[safeFocusIdx], filteredSyms)}
            >
              <Maximize2 size={12} />
              <span>Full-Screen Modal</span>
            </button>
          </div>
        </div>
      )}

      {/* Chart Cards */}
      {cardsToRender.length === 0 ? (
        <div className="empty-box">
          No symbols match your current step &amp; filter criteria. Clear search or switch filter to{' '}
          <strong>All</strong>.
        </div>
      ) : (
        <>
          {cardsToRender.map((sym, i) => {
            const actualIdx = viewMode === 'focus' ? safeFocusIdx : i;
            return renderCard(sym, actualIdx);
          })}

          {viewMode === 'scroll' && visibleCap < filteredSyms.length && (
            <div style={{ textAlign: 'center', margin: '12px 0' }}>
              <button
                type="button"
                className="btn active"
                style={{ padding: '7px 16px', fontSize: '12.5px' }}
                onClick={() => setVisibleCap((c) => c + 16)}
              >
                Load More Charts ({filteredSyms.length - visibleCap} remaining)
              </button>
            </div>
          )}
        </>
      )}

      {/* Step Footer */}
      <div className="step-footer">
        <div>
          {prevStep && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                onStepChange(prevStep.id);
                onFocusIdxChange(0);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            >
              <ChevronLeft size={13} />
              <span>Prev: {prevStep.shortLabel}</span>
            </button>
          )}
        </div>
        <span className="ctrl-lbl">
          {activeStep.shortLabel} · {filteredSyms.length} symbols · {flaggedList.length} flagged total
        </span>
        <div>
          {nextStep && (
            <button
              type="button"
              className="btn active"
              onClick={() => {
                onStepChange(nextStep.id);
                onFocusIdxChange(0);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            >
              <span>Next: {nextStep.shortLabel}</span>
              <ChevronRight size={13} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
