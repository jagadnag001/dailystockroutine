import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, CandlestickChart, ClipboardCopy, Table2 } from 'lucide-react';
import type { ChartVisualConfig, Grade, SymbolRecord } from '../types';
import { buildEpMoversPayload, buildScreenerCsv } from '../engine/treemap';
import { copyTextToClipboard, fmtPct, gradePillClass } from '../utils/format';
import { CandleGlanceWall, type GlanceBadge } from './CandleGlanceWall';

interface EpMoversTabProps {
  records: Record<string, SymbolRecord>;
  flaggedSet: Set<string>;
  ratings: Record<string, Grade>;
  config: ChartVisualConfig;
  dataVersion: number;
  search: string;
  onToggleFlag: (sym: string) => void;
  onInspectSymbol: (sym: string, list: string[]) => void;
  onToast: (msg: string) => void;
}

type EpTabId = 'ep5' | 'ep10' | 'm25' | 'bear';
type EpSortKey =
  | 'default'
  | 'sym'
  | 'lastPx'
  | 'epMax'
  | 'epRvol'
  | 'epAgo'
  | 'chgFromOpen'
  | 'perf1d'
  | 'volumeM'
  | 'closingRange'
  | 'volBuzz'
  | 'perf1m'
  | 'run4wFromLow'
  | 'rsRank';

export const EpMoversTab: React.FC<EpMoversTabProps> = ({
  records,
  flaggedSet,
  ratings,
  config,
  dataVersion,
  search,
  onToggleFlag,
  onInspectSymbol,
  onToast,
}) => {
  const [epTab, setEpTab] = useState<EpTabId>('ep5');
  const [epScope, setEpScope] = useState<'stocks' | 'etfs' | 'all'>('stocks');
  const [minM1, setMinM1] = useState<25 | 20 | 15>(25);
  const [viewMode, setViewMode] = useState<'glance' | 'table'>('glance');
  const [sortCol, setSortCol] = useState<EpSortKey>('default');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');

  const payload = useMemo(
    () => buildEpMoversPayload(records, epScope, 4.0, minM1),
    [records, epScope, minM1],
  );

  const rawList =
    epTab === 'ep5'
      ? payload.ep5
      : epTab === 'ep10'
        ? payload.ep10
        : epTab === 'm25'
          ? payload.m25
          : payload.bear;

  const syms = useMemo(() => {
    const q = search.trim().toUpperCase();
    if (!q) return rawList;
    return rawList.filter((s) => s.includes(q) || (records[s]?.name.toUpperCase().includes(q) ?? false));
  }, [rawList, search, records]);

  const sortedTableSyms = useMemo(() => {
    if (sortCol === 'default') return syms;
    const list = [...syms];
    const mul = sortDir === 'desc' ? -1 : 1;
    const getVal = (sym: string): number => {
      const r = records[sym];
      if (!r) return -999999;
      if (sortCol === 'epMax') {
        const v =
          epTab === 'bear' ? r.epDn10dMin : epTab === 'ep5' ? r.epUp5dMax : r.epUp10dMax;
        return v ?? -999999;
      }
      if (sortCol === 'epRvol') {
        const v = epTab === 'ep5' ? r.epUp5dRvol : r.epUp10dRvol;
        return v ?? -999999;
      }
      if (sortCol === 'epAgo') {
        const v =
          epTab === 'bear' ? r.epDn10dAgo : epTab === 'ep5' ? r.epUp5dAgo : r.epUp10dAgo;
        return v ?? 999999;
      }
      if (sortCol === 'sym') return 0;
      return r[sortCol];
    };
    list.sort((a, b) => {
      if (sortCol === 'sym') return a.localeCompare(b) * -mul;
      return (getVal(a) - getVal(b)) * mul || a.localeCompare(b);
    });
    return list;
  }, [syms, sortCol, sortDir, records, epTab]);

  const handleSort = (col: EpSortKey) => {
    if (sortCol === col) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortCol(col);
      setSortDir(col === 'sym' || col === 'epAgo' ? 'asc' : 'desc');
    }
  };

  const sortIcon = (col: EpSortKey) => {
    if (sortCol !== col) return null;
    return sortDir === 'desc' ? (
      <ArrowDown size={11} style={{ display: 'inline', marginLeft: 2 }} />
    ) : (
      <ArrowUp size={11} style={{ display: 'inline', marginLeft: 2 }} />
    );
  };

  const tabMeta: Record<EpTabId, { title: string; sub: string }> = {
    ep5: {
      title: `EP +4% Surge — Last 5 Sessions (${syms.length})`,
      sub: 'Fresh episodic pivot / institutional volume expansion days within the past 5 trading sessions',
    },
    ep10: {
      title: `EP +4% Surge — Last 10 Sessions (${syms.length})`,
      sub: 'Multi-session episodic pivot leaders holding gains over the last 10 trading sessions',
    },
    m25: {
      title: `+${minM1}% 1-Month Power Movers (${syms.length})`,
      sub: `Strong momentum runners up >= ${minM1}% over the past month or off their 4-week low`,
    },
    bear: {
      title: `Bear EP / Breakdown Candidates (${syms.length})`,
      sub: 'Heavy distribution (-4% down days or -25% 1M breakdowns) for short watchlists or risk avoidance',
    },
  };

  return (
    <div>
      <div className="sub-bar">
        <div className="step-tabs">
          <button
            type="button"
            className={`st-tab${epTab === 'ep5' ? ' active' : ''}`}
            onClick={() => setEpTab('ep5')}
          >
            <span>EP +4% (5D)</span>
            <span className="st-cnt">({payload.ep5.length})</span>
          </button>
          <button
            type="button"
            className={`st-tab${epTab === 'ep10' ? ' active' : ''}`}
            onClick={() => setEpTab('ep10')}
          >
            <span>EP +4% (10D)</span>
            <span className="st-cnt">({payload.ep10.length})</span>
          </button>
          <button
            type="button"
            className={`st-tab${epTab === 'm25' ? ' active' : ''}`}
            onClick={() => setEpTab('m25')}
          >
            <span>+{minM1}% 1M Power</span>
            <span className="st-cnt">({payload.m25.length})</span>
          </button>
          <button
            type="button"
            className={`st-tab${epTab === 'bear' ? ' active' : ''}`}
            onClick={() => setEpTab('bear')}
          >
            <span>Bear EP / Breakdown</span>
            <span className="st-cnt">({payload.bear.length})</span>
          </button>
        </div>

        <div className="ctrl-grp">
          {epTab === 'm25' && (
            <>
              <span className="ctrl-lbl">Threshold:</span>
              {([25, 20, 15] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`btn${minM1 === t ? ' active' : ''}`}
                  onClick={() => setMinM1(t)}
                >
                  ≥{t}%
                </button>
              ))}
            </>
          )}

          <span className="ctrl-lbl">Universe:</span>
          {(
            [
              ['stocks', 'Stocks'],
              ['etfs', 'ETFs'],
              ['all', 'All'],
            ] as const
          ).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              className={`btn${epScope === id ? ' active' : ''}`}
              onClick={() => setEpScope(id)}
            >
              {lbl}
            </button>
          ))}

          <span className="ctrl-lbl">Display:</span>
          <button
            type="button"
            className={`btn${viewMode === 'glance' ? ' active' : ''}`}
            onClick={() => setViewMode('glance')}
          >
            <CandlestickChart size={12} />
            <span>CandleGlance</span>
          </button>
          <button
            type="button"
            className={`btn${viewMode === 'table' ? ' active' : ''}`}
            onClick={() => setViewMode('table')}
          >
            <Table2 size={12} />
            <span>Table</span>
          </button>
        </div>
      </div>

      <div className="section-banner sb-ep">
        <div>
          <div className="sb-title">{tabMeta[epTab].title}</div>
          <div className="sb-sub">{tabMeta[epTab].sub}</div>
        </div>
        <div className="ctrl-grp">
          <button
            type="button"
            className="btn btn-emerald"
            onClick={async () => {
              const ok = await copyTextToClipboard(syms.join(','));
              onToast(ok ? `Copied ${syms.length} symbols` : 'Copy failed');
            }}
          >
            <ClipboardCopy size={12} />
            <span>Copy Tickers</span>
          </button>
          <button
            type="button"
            className="btn"
            onClick={async () => {
              const csv = buildScreenerCsv(syms, records, flaggedSet, ratings);
              const ok = await copyTextToClipboard(csv);
              onToast(ok ? `Copied ${syms.length}-row CSV` : 'Copy failed');
            }}
          >
            <span>Copy CSV</span>
          </button>
        </div>
      </div>

      {syms.length > 0 && (
        <input
          type="text"
          readOnly
          className="csv-box"
          style={{ marginBottom: 10 }}
          aria-label="EP and 25% movers ticker list"
          value={syms.join(', ')}
          onFocus={(e) => e.currentTarget.select()}
        />
      )}

      {syms.length === 0 ? (
        <div className="empty-box">No symbols currently meet this EP / power mover filter.</div>
      ) : viewMode === 'glance' ? (
        <CandleGlanceWall
          syms={syms}
          records={records}
          flaggedSet={flaggedSet}
          ratings={ratings}
          config={config}
          dataVersion={dataVersion}
          defaultTf="1d"
          defaultCols={4}
          defaultSize="M"
          defaultBars={56}
          initialLimit={32}
          metricValue={(_, r) => {
            if (epTab === 'm25') {
              return { text: `${fmtPct(r.perf1m)} 1M`, positive: r.perf1m >= 0 };
            }
            const epMax =
              epTab === 'bear'
                ? r.epDn10dMin
                : epTab === 'ep5'
                  ? r.epUp5dMax
                  : r.epUp10dMax;
            if (epMax !== null) {
              return { text: `EP ${fmtPct(epMax)}`, positive: epMax >= 0 };
            }
            return { text: fmtPct(r.perf1d), positive: r.perf1d >= 0 };
          }}
          extraBadges={(_, r) => {
            const out: GlanceBadge[] = [];
            if (epTab === 'm25') {
              out.push({ label: `+${r.run4wFromLow.toFixed(0)}% 4W`, bg: '#6B21A8' });
            } else if (epTab === 'bear') {
              if (r.epDn10dAgo !== null) {
                out.push({ label: `BD ${r.epDn10dAgo}d`, bg: '#B91C1C' });
              }
            } else {
              const rvol = epTab === 'ep5' ? r.epUp5dRvol : r.epUp10dRvol;
              const ago = epTab === 'ep5' ? r.epUp5dAgo : r.epUp10dAgo;
              if (ago !== null) {
                out.push({ label: `EP ${ago}d`, bg: '#D97706' });
              }
              if (rvol !== null && rvol >= 1.2) {
                out.push({ label: `${rvol.toFixed(1)}xV`, bg: '#475569' });
              }
            }
            return out;
          }}
          onToggleFlag={onToggleFlag}
          onInspectSymbol={onInspectSymbol}
        />
      ) : (
        <div className="ssga-card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="tbl-wrap">
            <table className="dr-table">
              <thead>
                <tr>
                  <th className="c-ctr">Flag</th>
                  <th className="th-sort" onClick={() => handleSort('sym')}>
                    Ticker{sortIcon('sym')}
                  </th>
                  <th>Name</th>
                  <th>Grade</th>
                  <th>Setup</th>
                  <th className="c-num th-sort" onClick={() => handleSort('lastPx')}>
                    Last{sortIcon('lastPx')}
                  </th>
                  <th className="c-num th-sort" onClick={() => handleSort('epMax')}>
                    EP Max %{sortIcon('epMax')}
                  </th>
                  <th className="c-num th-sort" onClick={() => handleSort('epRvol')}>
                    EP RVol{sortIcon('epRvol')}
                  </th>
                  <th className="c-ctr th-sort" onClick={() => handleSort('epAgo')}>
                    Days Ago{sortIcon('epAgo')}
                  </th>
                  <th className="c-num th-sort" onClick={() => handleSort('chgFromOpen')}>
                    Open %{sortIcon('chgFromOpen')}
                  </th>
                  <th className="c-num th-sort" onClick={() => handleSort('perf1d')}>
                    1D %{sortIcon('perf1d')}
                  </th>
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
                  <th className="c-num th-sort" onClick={() => handleSort('run4wFromLow')}>
                    4W Run{sortIcon('run4wFromLow')}
                  </th>
                  <th className="c-num th-sort" onClick={() => handleSort('rsRank')}>
                    RS{sortIcon('rsRank')}
                  </th>
                  <th className="c-ctr">Chart</th>
                </tr>
              </thead>
              <tbody>
                {sortedTableSyms.map((sym) => {
                  const r = records[sym];
                  if (!r) return null;
                  const isFl = flaggedSet.has(sym);
                  const gr = ratings[sym] || '';
                  const epMax =
                    epTab === 'bear'
                      ? r.epDn10dMin
                      : epTab === 'ep5'
                        ? r.epUp5dMax
                        : r.epUp10dMax;
                  const epRvol = epTab === 'ep5' ? r.epUp5dRvol : r.epUp10dRvol;
                  const epAgo =
                    epTab === 'bear'
                      ? r.epDn10dAgo
                      : epTab === 'ep5'
                        ? r.epUp5dAgo
                        : r.epUp10dAgo;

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
                          onClick={() => onInspectSymbol(sym, sortedTableSyms)}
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
                        style={{
                          fontWeight: 800,
                          color: (epMax ?? 0) >= 0 ? '#15803D' : '#DC2626',
                        }}
                      >
                        {fmtPct(epMax)}
                      </td>
                      <td className="c-num">
                        {epRvol !== null ? `${epRvol.toFixed(1)}x` : '—'}
                      </td>
                      <td className="c-ctr">{epAgo !== null ? `${epAgo}d` : '—'}</td>
                      <td
                        className="c-num"
                        style={{ color: r.chgFromOpen >= 0 ? '#15803D' : '#DC2626', fontWeight: 800 }}
                      >
                        {fmtPct(r.chgFromOpen)}
                      </td>
                      <td
                        className="c-num"
                        style={{ color: r.perf1d >= 0 ? '#15803D' : '#DC2626', fontWeight: 700 }}
                      >
                        {fmtPct(r.perf1d)}
                      </td>
                      <td className="c-num">{r.volumeM.toFixed(2)}M</td>
                      <td
                        className="c-num"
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
                      <td
                        className="c-num"
                        style={{ color: r.perf1m >= 0 ? '#15803D' : '#DC2626', fontWeight: 800 }}
                      >
                        {fmtPct(r.perf1m)}
                      </td>
                      <td className="c-num" style={{ fontWeight: 700, color: '#6B21A8' }}>
                        +{r.run4wFromLow.toFixed(1)}%
                      </td>
                      <td className="c-num">{r.rsRank}</td>
                      <td className="c-ctr">
                        <button
                          type="button"
                          className="btn"
                          onClick={() => onInspectSymbol(sym, sortedTableSyms)}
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
        </div>
      )}
    </div>
  );
};
