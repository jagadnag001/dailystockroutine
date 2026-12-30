import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Calendar,
  CandlestickChart,
  ChevronDown,
  ClipboardCopy,
  Flame,
  KeyRound,
  LayoutList,
  LogOut,
  Moon,
  PieChart,
  RefreshCw,
  RotateCcw,
  Shield,
  Star,
  Sun,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react';
import type { AuthUser } from '../engine/authApi';
import type {
  AppTheme,
  CandleColorPair,
  CanvasTheme,
  LayoutMode,
  PageId,
  RoutineFilter,
  SortKey,
  SymbolRecord,
  ThemeCandleColors,
  TimeframeKey,
  ViewMode,
} from '../types';
import {
  DARK_CANDLE_PRESETS,
  LIGHT_CANDLE_PRESETS,
  PAIR_LABELS,
  PAIR_ORDER,
  PAIR_TFS,
  QUAD_PRESETS,
  SINGLE_TFS,
  fmtPct,
} from '../utils/format';

interface TopBarProps {
  page: PageId;
  onPageChange: (p: PageId) => void;
  records: Record<string, SymbolRecord>;
  liveYahooCount: number;
  syncBusy: boolean;
  syncMessage: string;
  onRefreshYahoo: () => void;
  autoRefreshMin: number;
  onAutoRefreshChange: (mins: number) => void;
  flaggedCount: number;
  onOpenFlagged: () => void;
  onCopyFlaggedCsv: () => void;
  onInspectSymbol: (sym: string, list: string[]) => void;

  // Row 2 controls
  search: string;
  onSearchChange: (v: string) => void;
  filter: RoutineFilter;
  onFilterChange: (f: RoutineFilter) => void;
  sortKey: SortKey;
  onSortChange: (s: SortKey) => void;
  theme: AppTheme;
  onThemeChange: (t: AppTheme) => void;
  layoutMode: LayoutMode;
  onLayoutModeChange: (m: LayoutMode) => void;
  singleTf: TimeframeKey;
  onSingleTfChange: (tf: TimeframeKey) => void;
  pairTfs: [TimeframeKey, TimeframeKey];
  onPairTfsChange: (next: [TimeframeKey, TimeframeKey]) => void;
  quadTfs: [TimeframeKey, TimeframeKey, TimeframeKey, TimeframeKey];
  onQuadTfsChange: (next: [TimeframeKey, TimeframeKey, TimeframeKey, TimeframeKey]) => void;
  showEpHve: boolean;
  onToggleEpHve: () => void;
  viewMode: ViewMode;
  onViewModeChange: (v: ViewMode) => void;
  height: number;
  onHeightChange: (h: number) => void;
  candleColors: ThemeCandleColors;
  onUpdateCandleColor: (which: CanvasTheme, patch: Partial<CandleColorPair>) => void;
  onResetCandleColors: (which: CanvasTheme) => void;

  // Auth & admin controls
  currentUser: AuthUser;
  onOpenAdminUsers: () => void;
  onOpenChangePassword: () => void;
  onSignOut: () => void;
}

const INDEX_SYMS = ['SPY', 'QQQ', 'DIA', 'IWM'];

const PAGE_ITEMS: Array<{ id: PageId; label: string; icon: React.ReactNode }> = [
  { id: 'routine', label: 'Routine', icon: <LayoutList size={13} /> },
  { id: 'sector', label: 'Sector Tracker', icon: <PieChart size={13} /> },
  { id: 'glance', label: 'CandleGlance', icon: <CandlestickChart size={13} /> },
  { id: 'perf', label: 'Top/Bot 20', icon: <Trophy size={13} /> },
  { id: 'ep', label: 'EP & 25%', icon: <Zap size={13} /> },
  { id: 'breadth', label: 'Breadth', icon: <Activity size={13} /> },
  { id: 'tracker', label: 'Tracker', icon: <Calendar size={13} /> },
];

const FILTER_ITEMS: Array<{ id: RoutineFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'lrs', label: 'LRS' },
  { id: 'trs', label: 'TRS' },
  { id: 'lwk', label: 'LWK' },
  { id: 'rslead', label: 'RS Lead' },
  { id: 'flagged', label: 'Flagged' },
  { id: 'rated', label: 'Rated' },
];

export const TopBar: React.FC<TopBarProps> = ({
  page,
  onPageChange,
  records,
  liveYahooCount,
  syncBusy,
  syncMessage,
  onRefreshYahoo,
  autoRefreshMin,
  onAutoRefreshChange,
  flaggedCount,
  onOpenFlagged,
  onCopyFlaggedCsv,
  onInspectSymbol,
  search,
  onSearchChange,
  filter,
  onFilterChange,
  sortKey,
  onSortChange,
  theme,
  onThemeChange,
  layoutMode,
  onLayoutModeChange,
  singleTf,
  onSingleTfChange,
  pairTfs,
  onPairTfsChange,
  quadTfs,
  onQuadTfsChange,
  showEpHve,
  onToggleEpHve,
  viewMode,
  onViewModeChange,
  height,
  onHeightChange,
  candleColors,
  onUpdateCandleColor,
  onResetCandleColors,
  currentUser,
  onOpenAdminUsers,
  onOpenChangePassword,
  onSignOut,
}) => {
  const [popOpen, setPopOpen] = useState(false);
  const popRef = useRef<HTMLDivElement | null>(null);
  const isFinviz = theme === 'finviz';
  const canvasTheme: CanvasTheme = isFinviz ? 'light' : theme;
  const isDark = theme === 'tv_dark' || theme === 'tv_hollow';
  const activeCfg = candleColors[canvasTheme];
  const presets = isDark ? DARK_CANDLE_PRESETS : LIGHT_CANDLE_PRESETS;
  const hollowFillBg = isDark ? '#131722' : '#FFFFFF';
  const themeTitle =
    canvasTheme === 'light'
      ? 'Light Mode Candles'
      : canvasTheme === 'tv_hollow'
        ? 'TV Hollow Candles'
        : 'TV Dark Candles';

  useEffect(() => {
    if (!popOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) {
        setPopOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [popOpen]);

  return (
    <header className="sticky-hdr">
      <div className="topbar">
        {/* ROW 1: Brand, 6 Page Tabs, Index 4H Chips, Sync/Actions */}
        <div className="nav-row">
          <div className="nav-left">
            <span className="brand">
              <Sun size={16} className="text-amber-500" />
              <span>Daily Routine Light</span>
            </span>

            <nav className="page-tabs" aria-label="Primary sections">
              {PAGE_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`pg-btn${page === item.id ? ' active' : ''}`}
                  aria-current={page === item.id ? 'page' : undefined}
                  onClick={() => onPageChange(item.id)}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </nav>

            <div className="ix-row" aria-label="Headline index snapshot">
              {INDEX_SYMS.map((ix) => {
                const r = records[ix];
                if (!r) return null;
                const cls = r.isLrs || r.isTrs ? 'ix-bo' : r.isLwk ? 'ix-bd' : 'ix-mid';
                const tag = r.isLrs ? '4h BO' : r.isLwk ? '4h BD' : r.isTrs ? 'TRS' : `${r.rsRank}%`;
                return (
                  <button
                    key={ix}
                    type="button"
                    className={`ix-chip ${cls}`}
                    title={`Inspect ${ix} chart (${r.setupLabel})`}
                    onClick={() => onInspectSymbol(ix, INDEX_SYMS)}
                  >
                    <strong>{ix}</strong> ${r.lastPx.toFixed(2)} {fmtPct(r.perf1d)} · {tag}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="nav-right">
            <span className="sync-pill" title="Yahoo Finance live feed status">
              <span className={`sync-dot${syncBusy ? ' busy' : ''}`} />
              <span>
                {syncBusy
                  ? syncMessage
                  : liveYahooCount > 0
                    ? `Live YF (${liveYahooCount})`
                    : 'Cache Ready'}
              </span>
            </span>

            <button
              type="button"
              className="btn"
              onClick={onRefreshYahoo}
              disabled={syncBusy}
              title="Pull fresh live OHLCV bars from Yahoo Finance"
            >
              <RefreshCw size={12} className={syncBusy ? 'animate-spin' : ''} />
              <span>Refresh YF</span>
            </button>

            <select
              className="sel-mini"
              aria-label="Auto refresh interval"
              value={autoRefreshMin}
              onChange={(e) => onAutoRefreshChange(Number(e.target.value))}
              title="Rate-limit-safe auto-refresh timer"
            >
              <option value={0}>Auto: Off</option>
              <option value={15}>Auto: 15m</option>
              <option value={30}>Auto: 30m</option>
              <option value={60}>Auto: 60m</option>
            </select>

            <button
              type="button"
              className="btn btn-amber"
              onClick={onOpenFlagged}
              title="Open Flagged review step"
            >
              <Star size={12} />
              <span>Flagged ({flaggedCount})</span>
            </button>

            <button
              type="button"
              className="btn btn-emerald"
              onClick={onCopyFlaggedCsv}
              title="Copy flagged tickers CSV to clipboard"
            >
              <ClipboardCopy size={12} />
              <span>Copy CSV</span>
            </button>

            <span className="user-chip" title={`Signed in as ${currentUser.displayName} (@${currentUser.username})`}>
              {currentUser.role === 'admin' && <Shield size={11} className="user-chip-shield" />}
              <span>@{currentUser.username}</span>
            </span>

            {currentUser.role === 'admin' && (
              <button
                type="button"
                className="btn btn-admin"
                onClick={onOpenAdminUsers}
                title="Manage user accounts, deny/restore access, and reset passwords"
              >
                <Users size={12} />
                <span>Users</span>
              </button>
            )}

            {!currentUser.isEnvAdmin && (
              <button
                type="button"
                className="btn"
                onClick={onOpenChangePassword}
                title="Change your password"
                aria-label="Change password"
              >
                <KeyRound size={12} />
              </button>
            )}

            <button
              type="button"
              className="btn"
              onClick={onSignOut}
              title="Sign out of your account"
            >
              <LogOut size={12} />
              <span>Sign Out</span>
            </button>
          </div>
        </div>

        {/* ROW 2: Search, Setup Filters, Theme, 1x/2x Timeframes, EP/HVE, View, Height, Universal Candles Popover */}
        <div className="ctrl-row">
          <div className="ctrl-grp">
            <input
              type="text"
              className="sym-search"
              placeholder="Find ticker..."
              aria-label="Find ticker"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
            />

            {FILTER_ITEMS.map((fi) => (
              <button
                key={fi.id}
                type="button"
                className={`btn${filter === fi.id ? ' dark-active' : ''}`}
                onClick={() => onFilterChange(fi.id)}
              >
                {fi.label}
              </button>
            ))}

            <select
              className="sel-mini"
              aria-label="Sort routine cards"
              value={sortKey}
              onChange={(e) => onSortChange(e.target.value as SortKey)}
              title="Sort cards"
            >
              <option value="default">Sort: Step</option>
              <option value="perf1d">Sort: 1D %</option>
              <option value="perf1w">Sort: 1W %</option>
              <option value="perf1m">Sort: 1M %</option>
              <option value="rs">Sort: RS Rank</option>
              <option value="score">Sort: Tape Score</option>
              <option value="alpha">Sort: A-Z</option>
            </select>

            <span className="kbd-hint">J/K card · F flag · 1–6 A+..E · P pair · V focus · T theme</span>
          </div>

          <div className="ctrl-grp">
            <span className="ctrl-lbl">Theme:</span>
            <button
              type="button"
              className={`btn${theme === 'light' ? ' active' : ''}`}
              onClick={() => onThemeChange('light')}
              title="Pure-White TC2000 Light Theme"
            >
              <Sun size={12} />
              <span>Light</span>
            </button>
            <button
              type="button"
              className={`btn${theme === 'tv_dark' ? ' active' : ''}`}
              onClick={() => onThemeChange('tv_dark')}
              title="TradingView Dark — Solid Candles"
            >
              <Moon size={12} />
              <span>TV Dark</span>
            </button>
            <button
              type="button"
              className={`btn${theme === 'tv_hollow' ? ' active' : ''}`}
              onClick={() => onThemeChange('tv_hollow')}
              title="TradingView Dark — Crisp Hollow-Up / Filled-Down Candles"
            >
              <Flame size={12} />
              <span>TV Hollow</span>
            </button>
            <button
              type="button"
              className={`btn${theme === 'finviz' ? ' active' : ''}`}
              onClick={() => onThemeChange('finviz')}
              title="Finviz Live Charts (SMA 50 · EMA 10 · EMA 21) in selected timeframe"
            >
              <CandlestickChart size={12} />
              <span>Finviz</span>
            </button>

            <span className="ctrl-lbl">Layout:</span>
            <button
              type="button"
              className={`btn${layoutMode === 'single' ? ' active' : ''}`}
              onClick={() => onLayoutModeChange('single')}
              title="Single full-width timeframe chart"
            >
              1x
            </button>
            <button
              type="button"
              className={`btn${layoutMode === 'multi' ? ' active' : ''}`}
              onClick={() => onLayoutModeChange('multi')}
              title="Side-by-side 2-timeframe comparison (custom Primary & Secondary)"
            >
              2x
            </button>
            <button
              type="button"
              className={`btn${layoutMode === 'quad' ? ' active' : ''}`}
              onClick={() => onLayoutModeChange('quad')}
              title="2x2 quad grid — 4 timeframes of each stock for multi-timeframe analysis"
            >
              2x2
            </button>

            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, flexWrap: 'wrap' }}>
              {layoutMode === 'single' ? (
                SINGLE_TFS.map(([tfKey, lbl]) => (
                  <button
                    key={tfKey}
                    type="button"
                    className={`btn${singleTf === tfKey ? ' active' : ''}`}
                    onClick={() => onSingleTfChange(tfKey)}
                  >
                    {lbl}
                  </button>
                ))
              ) : layoutMode === 'multi' ? (
                <>
                  <span className="tf-pick-grp">
                    <span className="tf-pick-lbl">P:</span>
                    <select
                      className="sel-mini"
                      aria-label="Primary timeframe"
                      value={pairTfs[0]}
                      onChange={(e) => onPairTfsChange([e.target.value as TimeframeKey, pairTfs[1]])}
                      title="Primary (left) chart timeframe"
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
                      aria-label="Secondary timeframe"
                      value={pairTfs[1]}
                      onChange={(e) => onPairTfsChange([pairTfs[0], e.target.value as TimeframeKey])}
                      title="Secondary (right) chart timeframe"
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
                      pairTfs[0] === PAIR_TFS[pk][0] && pairTfs[1] === PAIR_TFS[pk][1];
                    return (
                      <button
                        key={pk}
                        type="button"
                        className={`btn${isMatch ? ' active' : ''}`}
                        onClick={() => onPairTfsChange([...PAIR_TFS[pk]])}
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
                          aria-label={`Quad timeframe ${slot + 1}`}
                          value={quadTfs[slot]}
                          onChange={(e) => {
                            const next: [TimeframeKey, TimeframeKey, TimeframeKey, TimeframeKey] = [
                              ...quadTfs,
                            ];
                            next[slot] = e.target.value as TimeframeKey;
                            onQuadTfsChange(next);
                          }}
                          title={`2x2 pane ${slot + 1} timeframe`}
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
                    const isMatch = qp.tfs.every((t, i) => quadTfs[i] === t);
                    return (
                      <button
                        key={qp.id}
                        type="button"
                        className={`btn${isMatch ? ' active' : ''}`}
                        onClick={() => onQuadTfsChange([...qp.tfs])}
                      >
                        {qp.label}
                      </button>
                    );
                  })}
                </>
              )}
            </span>

            <button
              type="button"
              className={`btn${showEpHve ? ' btn-emerald' : ''}`}
              onClick={onToggleEpHve}
              title="Toggle EP4 / EP9 candle arrows & HVE volume labels"
            >
              <Zap size={12} />
              <span>EP/HVE</span>
            </button>

            <span className="ctrl-lbl">View:</span>
            <button
              type="button"
              className={`btn${viewMode === 'scroll' ? ' dark-active' : ''}`}
              onClick={() => onViewModeChange('scroll')}
            >
              Scroll
            </button>
            <button
              type="button"
              className={`btn${viewMode === 'focus' ? ' dark-active' : ''}`}
              onClick={() => onViewModeChange('focus')}
            >
              Focus
            </button>

            <span className="ctrl-lbl">H:</span>
            {[380, 460, 560, 660].map((hVal) => (
              <button
                key={hVal}
                type="button"
                className={`btn${height === hVal ? ' active' : ''}`}
                onClick={() => onHeightChange(hVal)}
              >
                {hVal}
              </button>
            ))}

            {/* Universal Candles & Volume Color Settings Popover (works in Light, TV Dark, and TV Hollow) */}
            {!isFinviz && (
            <div className="tv-col-wrap" ref={popRef}>
              <button
                type="button"
                className="btn tv-col-btn"
                aria-expanded={popOpen}
                aria-haspopup="dialog"
                onClick={() => setPopOpen((o) => !o)}
                title="Customize Up/Down candle & matching volume bar colors for any theme"
              >
                <span className="tv-sw-pair">
                  <span
                    className="tv-sw"
                    style={{
                      borderColor: activeCfg.up,
                      background: activeCfg.hollowUp ? hollowFillBg : activeCfg.up,
                    }}
                  />
                  <span
                    className="tv-sw"
                    style={{
                      borderColor: activeCfg.dn,
                      background: activeCfg.dn,
                    }}
                  />
                </span>
                <span>Candles</span>
                <ChevronDown size={11} />
              </button>

              {popOpen && (
                <div className="tv-col-pop" role="dialog" aria-label="Customize candle and volume colors">
                  <div className="tv-pop-hdr">
                    <span className="tv-pop-title">{themeTitle}</span>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: '2px 7px', fontSize: '10.5px' }}
                        onClick={() => onResetCandleColors(canvasTheme)}
                      >
                        <RotateCcw size={10} />
                        <span>Reset</span>
                      </button>
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: '2px 6px', fontSize: '10.5px' }}
                        aria-label="Close candle color settings"
                        onClick={() => setPopOpen(false)}
                      >
                        <X size={11} />
                      </button>
                    </div>
                  </div>

                  <div className="tv-pick-row">
                    <div className="tv-pick-card">
                      <div className="tv-pick-lbl">Up Candle</div>
                      <div className="tv-pick-sub">
                        {activeCfg.hollowUp ? 'Hollow outline & wick' : 'Filled body & wick'}
                      </div>
                      <div className="tv-pick-ctrl">
                        <input
                          type="color"
                          className="tv-pick-inp"
                          aria-label="Up candle color"
                          value={activeCfg.up}
                          onChange={(e) =>
                            onUpdateCandleColor(canvasTheme, { up: e.target.value.toUpperCase() })
                          }
                        />
                        <span className="tv-pick-hex">{activeCfg.up}</span>
                      </div>
                    </div>

                    <div className="tv-pick-card">
                      <div className="tv-pick-lbl">Down Candle</div>
                      <div className="tv-pick-sub">Filled body &amp; wick</div>
                      <div className="tv-pick-ctrl">
                        <input
                          type="color"
                          className="tv-pick-inp"
                          aria-label="Down candle color"
                          value={activeCfg.dn}
                          onChange={(e) =>
                            onUpdateCandleColor(canvasTheme, { dn: e.target.value.toUpperCase() })
                          }
                        />
                        <span className="tv-pick-hex">{activeCfg.dn}</span>
                      </div>
                    </div>
                  </div>

                  <div className="tv-pre-lbl">Quick Presets</div>
                  <div className="tv-pre-grid">
                    {presets.map((pre) => {
                      const isAct =
                        activeCfg.up.toUpperCase() === pre.up.toUpperCase() &&
                        activeCfg.dn.toUpperCase() === pre.dn.toUpperCase();
                      return (
                        <button
                          key={pre.name}
                          type="button"
                          className={`tv-pre-btn${isAct ? ' active' : ''}`}
                          onClick={() => onUpdateCandleColor(canvasTheme, { up: pre.up, dn: pre.dn })}
                        >
                          <span className="tv-sw-pair">
                            <span
                              className="tv-sw"
                              style={{
                                borderColor: pre.up,
                                background: activeCfg.hollowUp ? hollowFillBg : pre.up,
                              }}
                            />
                            <span
                              className="tv-sw"
                              style={{
                                borderColor: pre.dn,
                                background: pre.dn,
                              }}
                            />
                          </span>
                          <span>{pre.name}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="tv-pop-foot">
                    <label className="tv-vol-chk">
                      <input
                        type="checkbox"
                        checked={activeCfg.matchVol}
                        onChange={(e) =>
                          onUpdateCandleColor(canvasTheme, { matchVol: e.target.checked })
                        }
                      />
                      <span>Match Volume Bars to Candle Colors</span>
                    </label>
                    <label className="tv-vol-chk">
                      <input
                        type="checkbox"
                        checked={activeCfg.hollowUp}
                        onChange={(e) =>
                          onUpdateCandleColor(canvasTheme, { hollowUp: e.target.checked })
                        }
                      />
                      <span>Hollow Up Candles (Uncheck for Solid)</span>
                    </label>
                    <span>
                      Saved per theme ({themeTitle}) · Volume bars auto-sync with Up/Down candle colors
                    </span>
                  </div>
                </div>
              )}
            </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
