import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw, StickyNote, X } from 'lucide-react';
import type {
  ChartVisualConfig,
  Grade,
  LayoutMode,
  SymbolRecord,
  TimeframeKey,
} from '../types';
import { GRADES } from '../data/universe';
import {
  PAIR_LABELS,
  PAIR_ORDER,
  PAIR_TFS,
  QUAD_PRESETS,
  SINGLE_TFS,
  fmtPct,
} from '../utils/format';
import { CandlestickCanvas } from './CandlestickCanvas';

interface ChartModalProps {
  open: boolean;
  symbols: string[];
  index: number;
  records: Record<string, SymbolRecord>;
  flaggedSet: Set<string>;
  ratings: Record<string, Grade>;
  notes?: Record<string, string>;
  config: ChartVisualConfig;
  dataVersion: number;
  initialLayout: LayoutMode;
  initialSingleTf: TimeframeKey;
  initialPairTfs: [TimeframeKey, TimeframeKey];
  initialQuadTfs: [TimeframeKey, TimeframeKey, TimeframeKey, TimeframeKey];
  onClose: () => void;
  onNavigate: (nextIdx: number) => void;
  onToggleFlag: (sym: string) => void;
  onSetRating: (sym: string, grade: Grade) => void;
  onSetNote?: (sym: string, note: string) => void;
  onPullLiveYahoo: (sym: string, tfs: TimeframeKey[]) => void;
}

export const ChartModal: React.FC<ChartModalProps> = ({
  open,
  symbols,
  index,
  records,
  flaggedSet,
  ratings,
  notes,
  config,
  dataVersion,
  initialLayout,
  initialSingleTf,
  initialPairTfs,
  initialQuadTfs,
  onClose,
  onNavigate,
  onToggleFlag,
  onSetRating,
  onSetNote,
  onPullLiveYahoo,
}) => {
  const [mLayout, setMLayout] = useState<LayoutMode>(initialLayout);
  const [mTf, setMTf] = useState<TimeframeKey>(initialSingleTf);
  const [mPairTfs, setMPairTfs] = useState<[TimeframeKey, TimeframeKey]>(initialPairTfs);
  const [mQuadTfs, setMQuadTfs] = useState<[TimeframeKey, TimeframeKey, TimeframeKey, TimeframeKey]>(
    initialQuadTfs,
  );

  useEffect(() => {
    if (open) {
      setMLayout(initialLayout);
      setMTf(initialSingleTf);
      setMPairTfs([...initialPairTfs]);
      setMQuadTfs([...initialQuadTfs]);
    }
  }, [open, initialLayout, initialSingleTf, initialPairTfs, initialQuadTfs]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (symbols.length > 1) onNavigate((index - 1 + symbols.length) % symbols.length);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (symbols.length > 1) onNavigate((index + 1) % symbols.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, symbols.length, index, onClose, onNavigate]);

  if (!open || !symbols.length) return null;

  const sym = symbols[Math.max(0, Math.min(symbols.length - 1, index))];
  const rec = records[sym];
  const isFl = flaggedSet.has(sym);
  const gr = ratings[sym] || '';
  const activeTfs: TimeframeKey[] =
    mLayout === 'single' ? [mTf] : mLayout === 'quad' ? mQuadTfs : mPairTfs;

  return (
    <div
      className="cg-modal-bg"
      role="dialog"
      aria-modal="true"
      aria-label={`Full chart view for ${sym}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="cg-modal-box">
        {/* Top Row: Ticker info, Prev/Next, Flag, Grades, Close */}
        <div className="card-hdr" style={{ flexShrink: 0 }}>
          <div className="card-left">
            <button
              type="button"
              className={`flag-btn${isFl ? ' checked' : ''}`}
              onClick={() => onToggleFlag(sym)}
            >
              <span className="flag-box">{isFl ? '✓' : ''}</span>
              <span>{isFl ? 'Flagged' : 'Flag'}</span>
            </button>

            <span className="sym-title" style={{ fontSize: '18px' }}>
              {sym}
            </span>
            {rec && (
              <>
                <span className="sym-px" style={{ fontSize: '14.5px' }}>
                  ${rec.lastPx.toFixed(2)}
                </span>
                <span className={`mpill ${rec.perf1d >= 0 ? 'mp-pos' : 'mp-neg'}`}>
                  1D {fmtPct(rec.perf1d)}
                </span>
                <span className={`mpill ${rec.perf1w >= 0 ? 'mp-pos' : 'mp-neg'}`}>
                  1W {fmtPct(rec.perf1w)}
                </span>
                <span className={`mpill ${rec.perf1m >= 0 ? 'mp-pos' : 'mp-neg'}`}>
                  1M {fmtPct(rec.perf1m)}
                </span>
                <span className="mpill">{rec.name}</span>
                {rec.isLrs && <span className="mpill mp-lrs">LRS</span>}
                {rec.isTrs && <span className="mpill mp-trs">TRS</span>}
                {rec.isLwk && <span className="mpill mp-lwk">LWK</span>}
                <span className="mpill">RS {rec.rsRank}</span>
                {rec.midStop1h !== null && (
                  <span className="mpill">
                    1H Stop ${rec.midStop1h.toFixed(2)} ({rec.riskPct?.toFixed(1)}%)
                  </span>
                )}
              </>
            )}
          </div>

          {onSetNote && (
            <div className="card-note-wrap">
              <StickyNote size={12} className="card-note-ico" aria-hidden="true" />
              <input
                type="text"
                className="card-note-inp"
                aria-label={`Quick note for ${sym}`}
                placeholder="Note..."
                value={notes?.[sym] || ''}
                onChange={(e) => onSetNote(sym, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === 'Escape') {
                    e.currentTarget.blur();
                  }
                }}
              />
            </div>
          )}

          <div className="card-right">
            {symbols.length > 1 && (
              <>
                <button
                  type="button"
                  className="btn"
                  onClick={() => onNavigate((index - 1 + symbols.length) % symbols.length)}
                  aria-label="Previous symbol"
                >
                  <ChevronLeft size={13} />
                  <span>Prev</span>
                </button>
                <span className="card-idx">
                  {index + 1} / {symbols.length}
                </span>
                <button
                  type="button"
                  className="btn"
                  onClick={() => onNavigate((index + 1) % symbols.length)}
                  aria-label="Next symbol"
                >
                  <span>Next</span>
                  <ChevronRight size={13} />
                </button>
              </>
            )}

            <div className="grade-grp" role="group" aria-label={`Grade ${sym}`}>
              {GRADES.map((g) => (
                <button
                  key={g}
                  type="button"
                  data-g={g}
                  className={`g-btn${gr === g ? ' active' : ''}`}
                  onClick={() => onSetRating(sym, g)}
                >
                  {g}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="btn btn-red"
              onClick={onClose}
              aria-label="Close chart modal"
            >
              <X size={13} />
              <span>Close (Esc)</span>
            </button>
          </div>
        </div>

        {/* Control Row: 1x/2x + TFs + Pull Live Yahoo */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 6,
            marginBottom: 8,
            flexShrink: 0,
          }}
        >
          <div className="ctrl-grp">
            <button
              type="button"
              className={`btn${mLayout === 'single' ? ' active' : ''}`}
              onClick={() => setMLayout('single')}
            >
              1x Single
            </button>
            <button
              type="button"
              className={`btn${mLayout === 'multi' ? ' active' : ''}`}
              onClick={() => setMLayout('multi')}
            >
              2x Multi
            </button>
            <button
              type="button"
              className={`btn${mLayout === 'quad' ? ' active' : ''}`}
              onClick={() => setMLayout('quad')}
            >
              2x2 Quad
            </button>

            {mLayout === 'single' ? (
              SINGLE_TFS.map(([tfKey, lbl]) => (
                <button
                  key={tfKey}
                  type="button"
                  className={`btn${mTf === tfKey ? ' active' : ''}`}
                  onClick={() => setMTf(tfKey)}
                >
                  {lbl}
                </button>
              ))
            ) : mLayout === 'multi' ? (
              <>
                <span className="tf-pick-grp">
                  <span className="tf-pick-lbl">P:</span>
                  <select
                    className="sel-mini"
                    aria-label="Modal primary timeframe"
                    value={mPairTfs[0]}
                    onChange={(e) => setMPairTfs([e.target.value as TimeframeKey, mPairTfs[1]])}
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
                    aria-label="Modal secondary timeframe"
                    value={mPairTfs[1]}
                    onChange={(e) => setMPairTfs([mPairTfs[0], e.target.value as TimeframeKey])}
                  >
                    {SINGLE_TFS.map(([tfKey, lbl]) => (
                      <option key={tfKey} value={tfKey}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </span>
                {PAIR_ORDER.map((pk) => {
                  const isMatch =
                    mPairTfs[0] === PAIR_TFS[pk][0] && mPairTfs[1] === PAIR_TFS[pk][1];
                  return (
                    <button
                      key={pk}
                      type="button"
                      className={`btn${isMatch ? ' active' : ''}`}
                      onClick={() => setMPairTfs([...PAIR_TFS[pk]])}
                    >
                      {PAIR_LABELS[pk]}
                    </button>
                  );
                })}
              </>
            ) : (
              <>
                <span className="tf-pick-grp">
                  {([0, 1, 2, 3] as const).map((slot) => (
                    <React.Fragment key={slot}>
                      <span className="tf-pick-lbl">{slot + 1}:</span>
                      <select
                        className="sel-mini"
                        aria-label={`Modal quad timeframe ${slot + 1}`}
                        value={mQuadTfs[slot]}
                        onChange={(e) => {
                          const next: [TimeframeKey, TimeframeKey, TimeframeKey, TimeframeKey] = [
                            ...mQuadTfs,
                          ];
                          next[slot] = e.target.value as TimeframeKey;
                          setMQuadTfs(next);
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
                {QUAD_PRESETS.map((qp) => {
                  const isMatch = qp.tfs.every((t, i) => mQuadTfs[i] === t);
                  return (
                    <button
                      key={qp.id}
                      type="button"
                      className={`btn${isMatch ? ' active' : ''}`}
                      onClick={() => setMQuadTfs([...qp.tfs])}
                    >
                      {qp.label}
                    </button>
                  );
                })}
              </>
            )}
          </div>

          <button
            type="button"
            className="btn btn-emerald"
            onClick={() => onPullLiveYahoo(sym, activeTfs)}
          >
            <RefreshCw size={12} />
            <span>Pull Live Yahoo ({activeTfs.join(' + ')})</span>
          </button>
        </div>

        {/* Full-Width / Full-Height Flexing Chart Panes */}
        <div
          className={`chart-pair${mLayout === 'single' ? ' single' : mLayout === 'quad' ? ' quad' : ''}`}
          style={{ flex: 1, minHeight: 0 }}
        >
          {activeTfs.map((tf, tfIdx) => (
            <div
              key={`${sym}-${tfIdx}-${tf}`}
              className="chart-pane"
              style={{ height: '100%', minHeight: mLayout === 'quad' ? 240 : 420 }}
            >
              <CandlestickCanvas
                sym={sym}
                tf={tf}
                config={config}
                dataVersion={dataVersion}
                height="100%"
                maxBars={mLayout === 'single' ? 120 : mLayout === 'quad' ? 72 : 96}
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
