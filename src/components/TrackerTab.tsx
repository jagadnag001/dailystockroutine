import React, { useMemo, useState } from 'react';
import { CandlestickChart, ClipboardCopy, Download, Save, Table2 } from 'lucide-react';
import type { ChartVisualConfig, RoutineState, SymbolRecord } from '../types';
import { buildTrackerPayload } from '../engine/streaks';
import { copyTextToClipboard, downloadTextFile, fmtPct, gradePillClass } from '../utils/format';
import { CandleGlanceWall, type GlanceBadge } from './CandleGlanceWall';

interface TrackerTabProps {
  state: RoutineState;
  records: Record<string, SymbolRecord>;
  config: ChartVisualConfig;
  dataVersion: number;
  search: string;
  onSaveSnapshot: () => void;
  onToggleFlag: (sym: string) => void;
  onInspectSymbol: (sym: string, list: string[]) => void;
  onToast: (msg: string) => void;
}

type TrackerFilter = 'all' | 'today' | 'survivors' | 'new' | 'upgraded' | 'topgrades';

export const TrackerTab: React.FC<TrackerTabProps> = ({
  state,
  records,
  config,
  dataVersion,
  search,
  onSaveSnapshot,
  onToggleFlag,
  onInspectSymbol,
  onToast,
}) => {
  const [trFilter, setTrFilter] = useState<TrackerFilter>('all');
  const [viewMode, setViewMode] = useState<'glance' | 'matrix'>('glance');

  const payload = useMemo(() => buildTrackerPayload(state, records), [state, records]);
  const flaggedSet = useMemo(() => new Set(state.flagged), [state.flagged]);

  const rows = useMemo(() => {
    const q = search.trim().toUpperCase();
    return payload.rows.filter((r) => {
      if (q && !r.sym.includes(q)) return false;
      if (trFilter === 'today') return r.inToday;
      if (trFilter === 'survivors') return r.inToday && r.streak >= 2;
      if (trFilter === 'new') return r.isNewToday;
      if (trFilter === 'upgraded') return r.upgraded;
      if (trFilter === 'topgrades') return r.grade === 'A+' || r.grade === 'A';
      return true;
    });
  }, [payload.rows, trFilter, search]);

  const rowSyms = useMemo(() => rows.map((r) => r.sym), [rows]);
  const rowBySym = useMemo(() => {
    const m = new Map<string, (typeof rows)[number]>();
    for (const r of rows) m.set(r.sym, r);
    return m;
  }, [rows]);

  const handleCopySurvivors = async () => {
    const surv = payload.rows.filter((r) => r.inToday && r.streak >= 2).map((r) => r.sym);
    const ok = await copyTextToClipboard(surv.join(','));
    onToast(ok ? `Copied ${surv.length} streak survivors` : 'Copy failed');
  };

  const handleCopyTopGrades = async () => {
    const topG = payload.rows
      .filter((r) => r.inToday && (r.grade === 'A+' || r.grade === 'A'))
      .map((r) => r.sym);
    const ok = await copyTextToClipboard(topG.join(','));
    onToast(ok ? `Copied ${topG.length} A+/A symbols` : 'Copy failed');
  };

  const handleDownloadCsv = () => {
    const hdr = ['Symbol', 'InToday', 'Grade', 'Streak', 'DaysIn10', 'Setup', 'Last', '1D%', '1W%', '1M%', ...payload.dates];
    const lines = [hdr.join(',')];
    for (const r of rows) {
      lines.push(
        [
          r.sym,
          r.inToday ? 'YES' : 'NO',
          r.grade || '',
          String(r.streak),
          String(r.daysShown),
          `"${r.setupLabel}"`,
          r.lastPx !== null ? r.lastPx.toFixed(2) : '',
          r.perf1d !== null ? r.perf1d.toFixed(2) : '',
          r.perf1w !== null ? r.perf1w.toFixed(2) : '',
          r.perf1m !== null ? r.perf1m.toFixed(2) : '',
          ...r.cells.map((c) => (c.flagged ? c.grade || '✓' : '')),
        ].join(','),
      );
    }
    downloadTextFile(`routine_tracker_${payload.today}.csv`, lines.join('\n'));
    onToast(`Downloaded routine_tracker_${payload.today}.csv`);
  };

  return (
    <div>
      {/* 4 KPI Cards */}
      <div className="kpi-row">
        <div className="kpi-card">
          <div className="kpi-lbl">Today&apos;s Flagged</div>
          <div className="kpi-val">{state.flagged.length}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-lbl">2+ Day Survivors</div>
          <div className="kpi-val" style={{ color: '#047857' }}>
            {payload.survivorsCount}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-lbl">New Today</div>
          <div className="kpi-val" style={{ color: '#0284C7' }}>
            {payload.newTodayCount}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-lbl">Grade Upgrades</div>
          <div className="kpi-val" style={{ color: '#16A34A' }}>
            {payload.upgradedCount}
          </div>
        </div>
      </div>

      {/* Action Bar & Filters */}
      <div className="sub-bar">
        <div className="ctrl-grp">
          {(
            [
              ['all', `All (${payload.rows.length})`],
              ['today', `Today (${state.flagged.length})`],
              ['survivors', `2+ Day Survivors (${payload.survivorsCount})`],
              ['new', `New Today (${payload.newTodayCount})`],
              ['upgraded', `Upgraded (${payload.upgradedCount})`],
              ['topgrades', 'A+ / A Only'],
            ] as Array<[TrackerFilter, string]>
          ).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              className={`btn${trFilter === id ? ' dark-active' : ''}`}
              onClick={() => setTrFilter(id)}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="ctrl-grp">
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
            className={`btn${viewMode === 'matrix' ? ' active' : ''}`}
            onClick={() => setViewMode('matrix')}
          >
            <Table2 size={12} />
            <span>10-Day Matrix</span>
          </button>

          <button type="button" className="btn active" onClick={onSaveSnapshot}>
            <Save size={12} />
            <span>Save Today Snapshot</span>
          </button>
          <button type="button" className="btn btn-emerald" onClick={handleCopySurvivors}>
            <ClipboardCopy size={12} />
            <span>Copy Survivors</span>
          </button>
          <button type="button" className="btn btn-amber" onClick={handleCopyTopGrades}>
            <ClipboardCopy size={12} />
            <span>Copy A+/A</span>
          </button>
          <button type="button" className="btn" onClick={handleDownloadCsv}>
            <Download size={12} />
            <span>Download .csv</span>
          </button>
        </div>
      </div>

      {viewMode === 'glance' ? (
        <CandleGlanceWall
          syms={rowSyms}
          records={records}
          flaggedSet={flaggedSet}
          ratings={state.ratings}
          config={config}
          dataVersion={dataVersion}
          defaultTf="4h"
          defaultCols={4}
          defaultSize="M"
          defaultBars={56}
          initialLimit={32}
          extraBadges={(sym) => {
            const tr = rowBySym.get(sym);
            if (!tr) return [];
            const out: GlanceBadge[] = [];
            if (tr.streak >= 2) {
              out.push({ label: `${tr.streak}d`, bg: '#047857' });
            }
            if (tr.isNewToday) {
              out.push({ label: 'NEW', bg: '#0284C7' });
            }
            if (tr.upgraded && tr.prevGrade && tr.grade) {
              out.push({ label: `${tr.prevGrade}→${tr.grade}`, bg: '#16A34A' });
            }
            return out;
          }}
          onToggleFlag={onToggleFlag}
          onInspectSymbol={onInspectSymbol}
        />
      ) : (
        /* 10-Day Persistence Matrix Table */
        <div className="ssga-card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="tbl-wrap">
            <table className="dr-table">
              <thead>
                <tr>
                  <th className="c-ctr">Today</th>
                  <th>Ticker</th>
                  <th>Grade</th>
                  <th className="c-ctr">Streak</th>
                  <th className="c-ctr">Days</th>
                  <th>Setup</th>
                  <th className="c-num">Last</th>
                  <th className="c-num">1D %</th>
                  <th className="c-num">1W %</th>
                  {payload.dates.map((d) => (
                    <th key={d} className="c-ctr">
                      {d.slice(5)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.sym} className={r.inToday ? 'row-flagged' : ''}>
                    <td className="c-ctr">
                      <input
                        type="checkbox"
                        className="tbl-chk"
                        checked={r.inToday}
                        aria-label={`Flag ${r.sym}`}
                        onChange={() => onToggleFlag(r.sym)}
                      />
                    </td>
                    <td>
                      <button
                        type="button"
                        className="sym-link-btn"
                        onClick={() => onInspectSymbol(r.sym, rowSyms)}
                      >
                        {r.sym}
                      </button>
                      {r.isNewToday && (
                        <span className="mpill mp-new" style={{ marginLeft: 5 }}>
                          NEW
                        </span>
                      )}
                      {r.upgraded && (
                        <span className="mpill mp-up" style={{ marginLeft: 5 }}>
                          {r.prevGrade}→{r.grade}
                        </span>
                      )}
                    </td>
                    <td>
                      <span className={`g-pill ${gradePillClass(r.grade)}`}>{r.grade || '—'}</span>
                    </td>
                    <td className="c-ctr">
                      {r.streak >= 2 ? (
                        <span className="mpill mp-streak">{r.streak}d</span>
                      ) : (
                        <span>{r.streak}d</span>
                      )}
                    </td>
                    <td className="c-ctr">
                      {r.daysShown}/{payload.dates.length}
                    </td>
                    <td>{r.setupLabel}</td>
                    <td className="c-num">{r.lastPx !== null ? `$${r.lastPx.toFixed(2)}` : '—'}</td>
                    <td
                      className="c-num"
                      style={{
                        color: (r.perf1d ?? 0) >= 0 ? '#15803D' : '#DC2626',
                        fontWeight: 700,
                      }}
                    >
                      {fmtPct(r.perf1d)}
                    </td>
                    <td
                      className="c-num"
                      style={{
                        color: (r.perf1w ?? 0) >= 0 ? '#15803D' : '#DC2626',
                        fontWeight: 700,
                      }}
                    >
                      {fmtPct(r.perf1w)}
                    </td>
                    {r.cells.map((c) => (
                      <td
                        key={c.date}
                        className={c.flagged ? 'tr-cell-yes' : 'tr-cell-no'}
                      >
                        {c.flagged ? c.grade || '✓' : '·'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
