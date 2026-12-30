import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, CandlestickChart, ClipboardCopy, Table2 } from 'lucide-react';
import type { ChartVisualConfig, Grade, ShortTfKey, SymbolRecord } from '../types';
import { buildPerformancePayload, buildScreenerCsv } from '../engine/treemap';
import { MINI_TFS, copyTextToClipboard, fmtPct, gradePillClass } from '../utils/format';
import { CandleGlanceWall } from './CandleGlanceWall';

interface PerfTabProps {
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

type PerfHorizon = 'open' | '1d' | '1w' | '1m' | '3m';
type PerfSortKey =
  | 'rank'
  | 'sym'
  | 'lastPx'
  | 'chgFromOpen'
  | 'perf1d'
  | 'perf1w'
  | 'perf1m'
  | 'perf3m'
  | 'volumeM'
  | 'closingRange'
  | 'volBuzz'
  | 'rsRank';

export const PerfTab: React.FC<PerfTabProps> = ({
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
  const [perfTf, setPerfTf] = useState<PerfHorizon>('1d');
  const [perfSide, setPerfSide] = useState<'both' | 'top' | 'bottom'>('both');
  const [perfScope, setPerfScope] = useState<'stocks' | 'etfs' | 'all'>('stocks');
  const [viewMode, setViewMode] = useState<'glance' | 'table'>('glance');
  const [sortCol, setSortCol] = useState<PerfSortKey>('rank');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('asc');

  // Shared CandleGlance controls so Top 20 & Bottom 20 walls stay aligned
  const [cgTf, setCgTf] = useState<ShortTfKey>('4h');
  const [cgBars, setCgBars] = useState<number>(56);
  const [cgCols, setCgCols] = useState<2 | 3 | 4 | 5>(4);
  const [cgSize, setCgSize] = useState<'S' | 'M' | 'L' | 'XL'>('M');
  const [cgVol, setCgVol] = useState<boolean>(true);

  const payload = useMemo(
    () => buildPerformancePayload(records, perfTf, perfScope, 20),
    [records, perfTf, perfScope],
  );

  const filterQ = (list: string[]) => {
    const q = search.trim().toUpperCase();
    if (!q) return list;
    return list.filter((s) => s.includes(q) || (records[s]?.name.toUpperCase().includes(q) ?? false));
  };

  const topList = useMemo(() => filterQ(payload.top), [payload.top, search, records]);
  const botList = useMemo(() => filterQ(payload.bottom), [payload.bottom, search, records]);

  const getActiveReturn = (r: SymbolRecord): number => {
    if (perfTf === 'open') return r.chgFromOpen;
    if (perfTf === '1w') return r.perf1w;
    if (perfTf === '1m') return r.perf1m;
    if (perfTf === '3m') return r.perf3m;
    return r.perf1d;
  };

  const handleSort = (col: PerfSortKey) => {
    if (sortCol === col) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortCol(col);
      setSortDir(col === 'rank' || col === 'sym' ? 'asc' : 'desc');
    }
  };

  const sortIcon = (col: PerfSortKey) => {
    if (sortCol !== col) return null;
    return sortDir === 'desc' ? (
      <ArrowDown size={11} style={{ display: 'inline', marginLeft: 2 }} />
    ) : (
      <ArrowUp size={11} style={{ display: 'inline', marginLeft: 2 }} />
    );
  };

  const horizonLabel = perfTf === 'open' ? 'Open %' : perfTf.toUpperCase();

  const renderSection = (kind: 'top' | 'bottom', syms: string[]) => {
    const isTop = kind === 'top';
    const rankMap = new Map<string, number>();
    syms.forEach((s, idx) => rankMap.set(s, idx + 1));

    const tableSyms = [...syms];
    if (sortCol !== 'rank') {
      const mul = sortDir === 'desc' ? -1 : 1;
      tableSyms.sort((a, b) => {
        if (sortCol === 'sym') return a.localeCompare(b) * -mul;
        const ra = records[a];
        const rb = records[b];
        if (!ra || !rb) return a.localeCompare(b);
        return (ra[sortCol] - rb[sortCol]) * mul || a.localeCompare(b);
      });
    } else if (sortDir === 'desc') {
      tableSyms.reverse();
    }

    return (
      <div style={{ marginBottom: 14 }}>
        <div className={`section-banner ${isTop ? 'sb-perf-top' : 'sb-perf-bot'}`}>
          <div>
            <div className="sb-title">
              {isTop ? 'Top 20 Leaders' : 'Bottom 20 Laggards'} — {horizonLabel} ({perfScope.toUpperCase()})
            </div>
            <div className="sb-sub">
              Ranked across all {payload.poolSize} tracked universe {perfScope} by {horizonLabel} · Click any {viewMode === 'glance' ? 'chart tile' : 'ticker or column header'}
            </div>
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
              <span>Copy Table CSV</span>
            </button>
          </div>
        </div>

        <input
          type="text"
          readOnly
          className="csv-box"
          style={{ marginBottom: 8 }}
          aria-label={`${isTop ? 'Top 20' : 'Bottom 20'} comma separated tickers`}
          value={syms.join(', ')}
          onFocus={(e) => e.currentTarget.select()}
        />

        {viewMode === 'glance' ? (
          <CandleGlanceWall
            syms={syms}
            records={records}
            flaggedSet={flaggedSet}
            ratings={ratings}
            config={config}
            dataVersion={dataVersion}
            initialLimit={20}
            showToolbar={false}
            tfShortOverride={cgTf}
            colsOverride={cgCols}
            sizeOverride={cgSize}
            barsOverride={cgBars}
            showVolOverride={cgVol}
            metricValue={(_, r) => {
              const v = getActiveReturn(r);
              return { text: `${fmtPct(v)} ${horizonLabel}`, positive: v >= 0 };
            }}
            extraBadges={(sym) => {
              const rk = rankMap.get(sym);
              return rk
                ? [
                    {
                      label: `#${rk}`,
                      bg: isTop ? '#047857' : '#B91C1C',
                    },
                  ]
                : [];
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
                    <th className="c-ctr th-sort" onClick={() => handleSort('rank')}>
                      #{sortIcon('rank')}
                    </th>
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
                    <th className="c-num th-sort" onClick={() => handleSort('chgFromOpen')}>
                      Open %{sortIcon('chgFromOpen')}
                    </th>
                    <th className="c-num th-sort" onClick={() => handleSort('perf1d')}>
                      1D %{sortIcon('perf1d')}
                    </th>
                    <th className="c-num th-sort" onClick={() => handleSort('perf1w')}>
                      1W %{sortIcon('perf1w')}
                    </th>
                    <th className="c-num th-sort" onClick={() => handleSort('perf1m')}>
                      1M %{sortIcon('perf1m')}
                    </th>
                    <th className="c-num th-sort" onClick={() => handleSort('perf3m')}>
                      3M %{sortIcon('perf3m')}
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
                    <th className="c-num th-sort" onClick={() => handleSort('rsRank')}>
                      RS{sortIcon('rsRank')}
                    </th>
                    <th className="c-ctr">Chart</th>
                  </tr>
                </thead>
                <tbody>
                  {tableSyms.map((sym) => {
                    const r = records[sym];
                    if (!r) return null;
                    const isFl = flaggedSet.has(sym);
                    const gr = ratings[sym] || '';
                    const rk = rankMap.get(sym) ?? 0;
                    return (
                      <tr key={sym} className={isFl ? 'row-flagged' : ''}>
                        <td className="c-ctr" style={{ fontWeight: 700 }}>
                          {rk}
                        </td>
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
                            onClick={() => onInspectSymbol(sym, tableSyms)}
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
                            fontWeight: perfTf === 'open' ? 900 : 700,
                            color: r.chgFromOpen >= 0 ? '#15803D' : '#DC2626',
                          }}
                        >
                          {fmtPct(r.chgFromOpen)}
                        </td>
                        <td
                          className="c-num"
                          style={{
                            fontWeight: perfTf === '1d' ? 900 : 700,
                            color: r.perf1d >= 0 ? '#15803D' : '#DC2626',
                          }}
                        >
                          {fmtPct(r.perf1d)}
                        </td>
                        <td
                          className="c-num"
                          style={{
                            fontWeight: perfTf === '1w' ? 900 : 700,
                            color: r.perf1w >= 0 ? '#15803D' : '#DC2626',
                          }}
                        >
                          {fmtPct(r.perf1w)}
                        </td>
                        <td
                          className="c-num"
                          style={{
                            fontWeight: perfTf === '1m' ? 900 : 700,
                            color: r.perf1m >= 0 ? '#15803D' : '#DC2626',
                          }}
                        >
                          {fmtPct(r.perf1m)}
                        </td>
                        <td
                          className="c-num"
                          style={{
                            fontWeight: perfTf === '3m' ? 900 : 700,
                            color: r.perf3m >= 0 ? '#15803D' : '#DC2626',
                          }}
                        >
                          {fmtPct(r.perf3m)}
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
                        <td className="c-num">{r.rsRank}</td>
                        <td className="c-ctr">
                          <button
                            type="button"
                            className="btn"
                            onClick={() => onInspectSymbol(sym, tableSyms)}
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

  return (
    <div>
      <div className="sub-bar">
        <div className="ctrl-grp">
          <span className="ctrl-lbl">Horizon:</span>
          {(
            [
              ['open', 'Open %'],
              ['1d', '1D'],
              ['1w', '1W'],
              ['1m', '1M'],
              ['3m', '3M'],
            ] as Array<[PerfHorizon, string]>
          ).map(([tf, lbl]) => (
            <button
              key={tf}
              type="button"
              className={`btn${perfTf === tf ? ' active' : ''}`}
              onClick={() => {
                setPerfTf(tf);
                setSortCol('rank');
                setSortDir('asc');
              }}
            >
              {lbl}
            </button>
          ))}

          <span className="ctrl-lbl">Side:</span>
          {(
            [
              ['both', 'Top & Bottom'],
              ['top', 'Top 20'],
              ['bottom', 'Bottom 20'],
            ] as const
          ).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              className={`btn${perfSide === id ? ' dark-active' : ''}`}
              onClick={() => setPerfSide(id)}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="ctrl-grp">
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
              className={`btn${perfScope === id ? ' active' : ''}`}
              onClick={() => setPerfScope(id)}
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

      {viewMode === 'glance' && (
        <div className="sub-bar" style={{ padding: '6px 10px', marginBottom: 10 }}>
          <div className="ctrl-grp">
            <span className="ctrl-lbl">TF:</span>
            {MINI_TFS.map(([shortKey, lbl]) => (
              <button
                key={shortKey}
                type="button"
                className={`btn${cgTf === shortKey ? ' active' : ''}`}
                onClick={() => setCgTf(shortKey)}
              >
                {lbl}
              </button>
            ))}

            <span className="ctrl-lbl">Bars:</span>
            {[32, 56, 84, 120].map((b) => (
              <button
                key={b}
                type="button"
                className={`btn${cgBars === b ? ' active' : ''}`}
                onClick={() => setCgBars(b)}
              >
                {b}b
              </button>
            ))}
          </div>

          <div className="ctrl-grp">
            <span className="ctrl-lbl">Cols:</span>
            {([2, 3, 4, 5] as const).map((c) => (
              <button
                key={c}
                type="button"
                className={`btn${cgCols === c ? ' dark-active' : ''}`}
                onClick={() => setCgCols(c)}
              >
                {c}
              </button>
            ))}

            <span className="ctrl-lbl">Size:</span>
            {(['S', 'M', 'L', 'XL'] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                className={`btn${cgSize === sz ? ' dark-active' : ''}`}
                onClick={() => setCgSize(sz)}
              >
                {sz}
              </button>
            ))}

            <button
              type="button"
              className={`btn${cgVol ? ' btn-emerald' : ''}`}
              onClick={() => setCgVol((v) => !v)}
            >
              Vol {cgVol ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>
      )}

      {(perfSide === 'both' || perfSide === 'top') && renderSection('top', topList)}
      {(perfSide === 'both' || perfSide === 'bottom') && renderSection('bottom', botList)}
    </div>
  );
};
