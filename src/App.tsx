import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppTheme,
  CandleColorPair,
  CanvasTheme,
  ChartVisualConfig,
  CustomWatchlist,
  Grade,
  LayoutMode,
  PageId,
  PairKey,
  RoutineFilter,
  RoutineState,
  SortKey,
  SymbolRecord,
  ThemeCandleColors,
  TimeframeKey,
  ViewMode,
} from './types';
import { GRADES, INITIAL_CORE_SYMS } from './data/universe';
import {
  applyLiveDailyBarsToRecord,
  buildSingleSymbolRecord,
  buildUniverseRecords,
} from './engine/indicators';
import {
  addCoreSymbolsInState,
  computeStreakMeta,
  loadRoutineState,
  recordTodaySnapshot,
  removeCoreSymbolInState,
  replaceCoreSymbolsInState,
  saveRoutineState,
  setNoteInState,
  setRatingInState,
  toggleFlagInState,
} from './engine/streaks';
import {
  loadWatchlists,
  parseTickersInput,
} from './engine/watchlists';
import {
  fetchLiveYahooBatch,
  fetchLiveYahooForSymbol,
  fetchServerState,
  filterStaleSymbols,
  getLiveYahooCount,
  onLiveBarsLoaded,
  shouldAutoFetchYahoo,
  syncStateToServer,
} from './engine/marketApi';
import {
  DEFAULT_PAIR_TFS,
  DEFAULT_QUAD_TFS,
  PAIR_ORDER,
  PAIR_TFS,
  THEME_CANDLE_DEFAULTS,
  VALID_TIMEFRAME_SET,
  copyTextToClipboard,
} from './utils/format';
import { TopBar } from './components/TopBar';
import { RoutineTab } from './components/RoutineTab';
import { SectorTrackerTab } from './components/SectorTrackerTab';
import { CandleGlanceTab } from './components/CandleGlanceTab';
import { PerfTab } from './components/PerfTab';
import { EpMoversTab } from './components/EpMoversTab';
import { BreadthTrackerTab } from './components/BreadthTrackerTab';
import { TrackerTab } from './components/TrackerTab';
import { ChartModal } from './components/ChartModal';
import { AuthGate } from './components/AuthGate';
import { AdminUsersModal } from './components/AdminUsersModal';
import { ChangePasswordModal } from './components/ChangePasswordModal';
import type { AuthUser } from './engine/authApi';
import {
  fetchAuthStatus,
  logoutApi,
  setSessionInvalidatedHandler,
} from './engine/authApi';

const PREFS_KEY = 'daily_routine_light.prefs.v1';

interface StoredPrefs {
  theme: AppTheme;
  candleColors: ThemeCandleColors;
  layoutMode: LayoutMode;
  singleTf: TimeframeKey;
  pair: PairKey;
  pairTfs: [TimeframeKey, TimeframeKey];
  quadTfs: [TimeframeKey, TimeframeKey, TimeframeKey, TimeframeKey];
  showEpHve: boolean;
  viewMode: ViewMode;
  height: number;
  autoRefreshMin: number;
}

function sanitizeTf(v: unknown, fallback: TimeframeKey): TimeframeKey {
  return typeof v === 'string' && VALID_TIMEFRAME_SET.has(v as TimeframeKey)
    ? (v as TimeframeKey)
    : fallback;
}

function loadPrefs(): StoredPrefs {
  const def: StoredPrefs = {
    theme: 'light',
    candleColors: {
      light: { ...THEME_CANDLE_DEFAULTS.light },
      tv_dark: { ...THEME_CANDLE_DEFAULTS.tv_dark },
      tv_hollow: { ...THEME_CANDLE_DEFAULTS.tv_hollow },
    },
    layoutMode: 'multi',
    singleTf: 'Daily',
    pair: '4h1h',
    pairTfs: [...DEFAULT_PAIR_TFS],
    quadTfs: [...DEFAULT_QUAD_TFS],
    showEpHve: true,
    viewMode: 'scroll',
    height: 460,
    autoRefreshMin: 15,
  };
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return def;
    const p = JSON.parse(raw) as Partial<StoredPrefs> & {
      tvColors?: {
        tv_dark?: Partial<CandleColorPair>;
        tv_hollow?: Partial<CandleColorPair>;
      };
    };
    const saved = p.candleColors;
    const fallbackPair: [TimeframeKey, TimeframeKey] =
      p.pair && PAIR_TFS[p.pair] ? [...PAIR_TFS[p.pair]] : [...DEFAULT_PAIR_TFS];
    const parsedPairTfs: [TimeframeKey, TimeframeKey] = Array.isArray(p.pairTfs) && p.pairTfs.length === 2
      ? [sanitizeTf(p.pairTfs[0], fallbackPair[0]), sanitizeTf(p.pairTfs[1], fallbackPair[1])]
      : fallbackPair;
    const parsedQuadTfs: [TimeframeKey, TimeframeKey, TimeframeKey, TimeframeKey] =
      Array.isArray(p.quadTfs) && p.quadTfs.length === 4
        ? [
            sanitizeTf(p.quadTfs[0], DEFAULT_QUAD_TFS[0]),
            sanitizeTf(p.quadTfs[1], DEFAULT_QUAD_TFS[1]),
            sanitizeTf(p.quadTfs[2], DEFAULT_QUAD_TFS[2]),
            sanitizeTf(p.quadTfs[3], DEFAULT_QUAD_TFS[3]),
          ]
        : [...DEFAULT_QUAD_TFS];
    const layoutMode: LayoutMode =
      p.layoutMode === 'single' || p.layoutMode === 'multi' || p.layoutMode === 'quad'
        ? p.layoutMode
        : def.layoutMode;
    return {
      ...def,
      ...p,
      layoutMode,
      singleTf: sanitizeTf(p.singleTf, def.singleTf),
      pairTfs: parsedPairTfs,
      quadTfs: parsedQuadTfs,
      autoRefreshMin:
        typeof p.autoRefreshMin === 'number' && [0, 15, 30, 60].includes(p.autoRefreshMin)
          ? p.autoRefreshMin
          : def.autoRefreshMin,
      candleColors: {
        light: { ...def.candleColors.light, ...(saved?.light || {}) },
        tv_dark: {
          ...def.candleColors.tv_dark,
          ...(p.tvColors?.tv_dark || {}),
          ...(saved?.tv_dark || {}),
        },
        tv_hollow: {
          ...def.candleColors.tv_hollow,
          ...(p.tvColors?.tv_hollow || {}),
          ...(saved?.tv_hollow || {}),
        },
      },
    };
  } catch {
    return def;
  }
}

export const App: React.FC = () => {
  const initialPrefs = useMemo(() => loadPrefs(), []);

  // Core data & persistent routine state
  const [watchlists] = useState<CustomWatchlist[]>(() => loadWatchlists());
  const [records, setRecords] = useState<Record<string, SymbolRecord>>(() => {
    const base = buildUniverseRecords();
    const out: Record<string, SymbolRecord> = { ...base };
    for (const wl of loadWatchlists()) {
      for (const s of wl.symbols) {
        if (!out[s]) out[s] = buildSingleSymbolRecord(s);
      }
    }
    return out;
  });
  const [routineState, setRoutineState] = useState<RoutineState>({
    flagged: [],
    ratings: {},
    days: {},
    notes: {},
    coreSymbols: [...INITIAL_CORE_SYMS],
  });
  const [dataVersion, setDataVersion] = useState<number>(0);

  // Authentication & user management state
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [needsSetup, setNeedsSetup] = useState<boolean>(false);
  const [envAdminConfigured, setEnvAdminConfigured] = useState<boolean>(false);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [authNotice, setAuthNotice] = useState<string>('');
  const [adminModalOpen, setAdminModalOpen] = useState<boolean>(false);
  const [pwModalOpen, setPwModalOpen] = useState<boolean>(false);

  // Navigation & filters
  const [page, setPage] = useState<PageId>('routine');
  const [stepId, setStepId] = useState<string>('step_index');
  const [drillEtfs, setDrillEtfs] = useState<string[]>([]);
  const [search, setSearch] = useState<string>('');
  const [filter, setFilter] = useState<RoutineFilter>('all');
  const [sortKey, setSortKey] = useState<SortKey>('default');
  const [focusIdx, setFocusIdx] = useState<number>(0);
  const visibleSymsRef = useRef<string[]>([]);

  // Visual preferences
  const [theme, setTheme] = useState<AppTheme>(initialPrefs.theme);
  const [candleColors, setCandleColors] = useState<ThemeCandleColors>(initialPrefs.candleColors);
  const [layoutMode, setLayoutMode] = useState<LayoutMode>(initialPrefs.layoutMode);
  const [singleTf, setSingleTf] = useState<TimeframeKey>(initialPrefs.singleTf);
  const [pair, setPair] = useState<PairKey>(initialPrefs.pair);
  const [pairTfs, setPairTfs] = useState<[TimeframeKey, TimeframeKey]>(initialPrefs.pairTfs);
  const [quadTfs, setQuadTfs] = useState<[TimeframeKey, TimeframeKey, TimeframeKey, TimeframeKey]>(
    initialPrefs.quadTfs,
  );
  const [showEpHve, setShowEpHve] = useState<boolean>(initialPrefs.showEpHve);
  const [viewMode, setViewMode] = useState<ViewMode>(initialPrefs.viewMode);
  const [height, setHeight] = useState<number>(initialPrefs.height);

  // Live Yahoo Finance sync state
  const [syncBusy, setSyncBusy] = useState<boolean>(false);
  const [syncMessage, setSyncMessage] = useState<string>('Syncing...');
  const [liveYahooCount, setLiveYahooCount] = useState<number>(0);
  const [autoRefreshMin, setAutoRefreshMin] = useState<number>(initialPrefs.autoRefreshMin);

  // Full-width Chart Lightbox Modal
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [modalSyms, setModalSyms] = useState<string[]>([]);
  const [modalIdx, setModalIdx] = useState<number>(0);

  // Toast feedback
  const [toastMsg, setToastMsg] = useState<string>('');
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(''), 2200);
  }, []);

  // Apply body theme classes matching original Daily Routine Light CSS
  useEffect(() => {
    const body = document.body;
    body.classList.remove('theme-light', 'theme-tv_dark', 'theme-tv_hollow', 'theme-finviz', 'is-dark');
    body.classList.add(`theme-${theme}`);
    if (theme === 'tv_dark' || theme === 'tv_hollow') {
      body.classList.add('is-dark');
    }
  }, [theme]);

  // Persist visual preferences
  useEffect(() => {
    try {
      const payload: StoredPrefs = {
        theme,
        candleColors,
        layoutMode,
        singleTf,
        pair,
        pairTfs,
        quadTfs,
        showEpHve,
        viewMode,
        height,
        autoRefreshMin,
      };
      localStorage.setItem(PREFS_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [theme, candleColors, layoutMode, singleTf, pair, pairTfs, quadTfs, showEpHve, viewMode, height, autoRefreshMin]);

  // Subscribe to live Yahoo Finance bars to keep record prices & % returns in sync
  useEffect(() => {
    onLiveBarsLoaded((sym, tf, bars) => {
      if (tf === 'Daily') {
        setRecords((prev) => {
          const rec = prev[sym];
          if (!rec) return prev;
          const updated = { ...rec };
          applyLiveDailyBarsToRecord(updated, bars);
          return { ...prev, [sym]: updated };
        });
      }
      setLiveYahooCount(getLiveYahooCount());
      setDataVersion((v) => v + 1);
    });
  }, []);

  // Check initial auth status and listen for session revocation / access denial
  useEffect(() => {
    setSessionInvalidatedHandler((reason) => {
      setCurrentUser(null);
      setAdminModalOpen(false);
      setPwModalOpen(false);
      setModalOpen(false);
      setRoutineState({ flagged: [], ratings: {}, days: {} });
      setAuthNotice(reason);
    });
    let alive = true;
    (async () => {
      try {
        const status = await fetchAuthStatus();
        if (alive) {
          setNeedsSetup(status.needsSetup);
          setEnvAdminConfigured(status.envAdminConfigured);
        }
      } catch {
        if (alive) {
          setAuthNotice('Could not reach the authentication server. Please refresh.');
        }
      } finally {
        if (alive) setAuthLoading(false);
      }
    })();
    return () => {
      alive = false;
      setSessionInvalidatedHandler(null);
    };
  }, []);

  // Hydrate per-user state from server & warm up Yahoo Finance Daily + 4h bars once authenticated
  useEffect(() => {
    if (!currentUser || currentUser.mustChangePassword) return;
    let alive = true;
    (async () => {
      const serverState = await fetchServerState();
      if (alive) {
        const hydrated: RoutineState =
          serverState && Array.isArray(serverState.flagged)
            ? {
                ...serverState,
                notes: serverState.notes || {},
                coreSymbols: Array.isArray(serverState.coreSymbols)
                  ? serverState.coreSymbols
                  : [...INITIAL_CORE_SYMS],
              }
            : loadRoutineState();
        setRoutineState(hydrated);
        saveRoutineState(hydrated);
        if (hydrated.coreSymbols?.length) {
          ensureSymbolsLoaded(hydrated.coreSymbols);
        }
      }
      const warmSyms = ['SPY', 'QQQ', 'DIA', 'IWM', 'XLK', 'XLC', 'SMH', 'NVDA'];
      if (alive) {
        setSyncBusy(true);
        setSyncMessage('Warming Live YF...');
      }
      await Promise.all([
        fetchLiveYahooBatch(warmSyms, 'Daily', false),
        fetchLiveYahooBatch(warmSyms.slice(0, 6), '1h', false),
      ]);
      if (alive) {
        setSyncBusy(false);
        setLiveYahooCount(getLiveYahooCount());
      }
    })();
    return () => {
      alive = false;
    };
  }, [currentUser?.id, currentUser?.mustChangePassword]);

  const handleAuthenticated = useCallback(
    (user: AuthUser, setupCompleted?: boolean) => {
      if (setupCompleted) setNeedsSetup(false);
      setAuthNotice('');
      setCurrentUser(user);
      if (!user.mustChangePassword) {
        showToast(`Signed in as @${user.username}`);
      }
    },
    [showToast],
  );

  const handleSignOut = useCallback(async () => {
    await logoutApi();
    setCurrentUser(null);
    setAdminModalOpen(false);
    setPwModalOpen(false);
    setModalOpen(false);
    setRoutineState({ flagged: [], ratings: {}, days: {} });
    setAuthNotice('');
  }, []);

  const persistState = useCallback((next: RoutineState) => {
    setRoutineState(next);
    saveRoutineState(next);
    void syncStateToServer(next);
  }, []);

  const ensureSymbolsLoaded = useCallback((syms: string[]) => {
    const clean = Array.from(new Set(syms.map((s) => s.trim().toUpperCase()).filter(Boolean)));
    if (!clean.length) return;
    const newlyAdded: string[] = [];
    setRecords((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const s of clean) {
        if (!next[s]) {
          next[s] = buildSingleSymbolRecord(s);
          newlyAdded.push(s);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    if (newlyAdded.length) {
      void Promise.all([
        fetchLiveYahooBatch(newlyAdded, 'Daily', false),
        fetchLiveYahooBatch(newlyAdded, '1h', false),
      ]);
    }
  }, []);

  const handleSetNote = useCallback((sym: string, note: string) => {
    setRoutineState((prev) => {
      const next = setNoteInState(prev, sym, note);
      saveRoutineState(next);
      void syncStateToServer(next);
      return next;
    });
  }, []);

  const handleAddCoreSymbols = useCallback(
    (raw: string) => {
      const parsed = parseTickersInput(raw);
      if (!parsed.length) {
        showToast('Enter at least one valid ticker symbol');
        return;
      }
      setRoutineState((prev) => {
        const res = addCoreSymbolsInState(prev, raw);
        saveRoutineState(res.state);
        void syncStateToServer(res.state);
        return res.state;
      });
      ensureSymbolsLoaded(parsed);
      showToast(`Added ${parsed.join(', ')} to 9. Core`);
    },
    [ensureSymbolsLoaded, showToast],
  );

  const handleRemoveCoreSymbol = useCallback(
    (sym: string) => {
      setRoutineState((prev) => {
        const next = removeCoreSymbolInState(prev, sym);
        saveRoutineState(next);
        void syncStateToServer(next);
        return next;
      });
      showToast(`Removed ${sym} from 9. Core`);
    },
    [showToast],
  );

  const handleReplaceCoreSymbols = useCallback(
    (raw: string) => {
      const parsed = parseTickersInput(raw);
      setRoutineState((prev) => {
        const next = replaceCoreSymbolsInState(prev, raw);
        saveRoutineState(next);
        void syncStateToServer(next);
        return next;
      });
      ensureSymbolsLoaded(parsed);
      showToast(`Saved 9. Core watchlist (${parsed.length} tickers)`);
    },
    [ensureSymbolsLoaded, showToast],
  );

  const handleResetCoreSymbols = useCallback(() => {
    setRoutineState((prev) => {
      const next = replaceCoreSymbolsInState(prev, INITIAL_CORE_SYMS.join(','));
      saveRoutineState(next);
      void syncStateToServer(next);
      return next;
    });
    ensureSymbolsLoaded(INITIAL_CORE_SYMS);
    showToast(`Reset 9. Core to ${INITIAL_CORE_SYMS.length} default leaders`);
  }, [ensureSymbolsLoaded, showToast]);

  const handleToggleFlag = useCallback(
    (sym: string) => {
      setRoutineState((prev) => {
        const wasFlagged = prev.flagged.includes(sym);
        const next = toggleFlagInState(prev, sym);
        saveRoutineState(next);
        void syncStateToServer(next);
        showToast(
          wasFlagged
            ? `Unflagged ${sym} (${next.flagged.length} total)`
            : `Flagged ${sym} (${next.flagged.length} total · saved)`,
        );
        return next;
      });
    },
    [showToast],
  );

  const handleSetRating = useCallback(
    (sym: string, grade: Grade) => {
      setRoutineState((prev) => {
        const cur = prev.ratings[sym] || '';
        const next = setRatingInState(prev, sym, grade);
        saveRoutineState(next);
        void syncStateToServer(next);
        showToast(
          !grade || cur === grade
            ? `Cleared grade for ${sym}`
            : `Rated ${sym} → ${grade} (saved)`,
        );
        return next;
      });
    },
    [showToast],
  );

  const handleClearAllFlags = useCallback(() => {
    if (!routineState.flagged.length) {
      showToast('No flagged tickers to clear');
      return;
    }
    const next = recordTodaySnapshot({ ...routineState, flagged: [] });
    persistState(next);
    showToast('Cleared all flagged symbols');
  }, [routineState, persistState, showToast]);

  const handleSaveSnapshot = useCallback(() => {
    const next = recordTodaySnapshot(routineState);
    persistState(next);
    showToast(`Saved today's snapshot (${next.flagged.length} flagged)`);
  }, [routineState, persistState, showToast]);

  const handlePullLiveYahoo = useCallback(
    async (sym: string, tfs: TimeframeKey[]) => {
      setSyncBusy(true);
      setSyncMessage(`Pulling ${sym}...`);
      const uniqueTfs = Array.from(new Set<TimeframeKey>(['Daily', ...tfs]));
      let loaded = 0;
      for (const tf of uniqueTfs) {
        const res = await fetchLiveYahooForSymbol(sym, tf, true);
        if (res.ok) loaded++;
      }
      setSyncBusy(false);
      setLiveYahooCount(getLiveYahooCount());
      showToast(
        loaded > 0
          ? `Live Yahoo updated ${sym} (${uniqueTfs.join(', ')})`
          : `Yahoo rate-limited/cached for ${sym}`,
      );
    },
    [showToast],
  );

  const activeChartTfs = useMemo<TimeframeKey[]>(() => {
    const raw =
      layoutMode === 'single' ? [singleTf] : layoutMode === 'quad' ? quadTfs : pairTfs;
    return Array.from(new Set<TimeframeKey>(['Daily', ...raw]));
  }, [layoutMode, singleTf, pairTfs, quadTfs]);

  // Background & periodic syncs strictly pull 1D (also populates 1W) and 1h (also populates 4H) to prevent rate limits
  const runYahooRefresh = useCallback(
    async (includeActiveSubHourly: boolean) => {
      const targets = visibleSymsRef.current.length
        ? visibleSymsRef.current.slice(0, 10)
        : ['SPY', 'QQQ', 'DIA', 'IWM', 'XLK', 'XLC'];
      const tfsToPull: TimeframeKey[] = ['Daily', '1h'];
      if (includeActiveSubHourly) {
        for (const tf of activeChartTfs) {
          if (!tfsToPull.includes(tf)) tfsToPull.push(tf);
        }
      }
      setSyncBusy(true);
      setSyncMessage(`Syncing ${targets.length} tickers (${tfsToPull.join(', ')})...`);
      const results = await Promise.all(
        tfsToPull.map((tf) =>
          fetchLiveYahooBatch(tf === 'Daily' ? targets : targets.slice(0, 8), tf, true),
        ),
      );
      setSyncBusy(false);
      setLiveYahooCount(getLiveYahooCount());
      const anyRateLimited = results.some((r) => r.rateLimited);
      const maxLive = results.reduce((acc, r) => Math.max(acc, r.liveCount), 0);
      showToast(
        anyRateLimited
          ? 'Yahoo Finance rate-limit guard active — using cached bars'
          : `Refreshed ${maxLive} live Yahoo charts (${tfsToPull.join(', ')})`,
      );
    },
    [activeChartTfs, showToast],
  );

  const handleRefreshYahoo = useCallback(() => {
    void runYahooRefresh(true);
  }, [runYahooRefresh]);

  // Periodic auto-refresh (defaults to every 15m; pulls only 1D + 1h base feeds to avoid rate limits)
  useEffect(() => {
    if (!currentUser || currentUser.mustChangePassword || autoRefreshMin <= 0) return;
    const id = window.setInterval(() => {
      void runYahooRefresh(false);
    }, autoRefreshMin * 60 * 1000);
    return () => window.clearInterval(id);
  }, [currentUser, autoRefreshMin, runYahooRefresh]);

  // Smart per-page freshness sync: pull stale/unfetched (>15m) priority tickers on 1D + 1h only (1W & 4H derived automatically)
  useEffect(() => {
    if (!currentUser || currentUser.mustChangePassword) return;
    let alive = true;
    const timer = window.setTimeout(async () => {
      if (!alive) return;
      const freshMs = (autoRefreshMin > 0 ? autoRefreshMin : 15) * 60_000;
      let candidates: string[] = [];
      if (page === 'routine') {
        candidates = visibleSymsRef.current.length
          ? visibleSymsRef.current.slice(0, 10)
          : ['SPY', 'QQQ', 'DIA', 'IWM', 'XLK', 'XLC', 'SMH', 'NVDA'];
      } else if (page === 'sector') {
        candidates = ['SPY', 'XLK', 'XLC', 'XLF', 'XLI', 'XLV', 'XLE', 'XLY', 'XLP', 'XLU'];
      } else if (page === 'breadth') {
        candidates = ['QQQ', 'NVDA', 'AAPL', 'MSFT', 'META', 'AMZN', 'PLTR', 'MRNA', 'AVGO', 'TSLA'];
      } else if (page === 'tracker') {
        candidates = routineState.flagged.length
          ? routineState.flagged.slice(0, 10)
          : ['SPY', 'QQQ', 'NVDA', 'PLTR', 'META', 'MSFT'];
      } else {
        candidates = [
          ...(routineState.coreSymbols || []).slice(0, 5),
          'SPY',
          'QQQ',
          'NVDA',
          'PLTR',
          'META',
        ];
      }

      const staleDaily = filterStaleSymbols(candidates, 'Daily', freshMs).slice(0, 10);
      const stale1h = filterStaleSymbols(candidates, '1h', freshMs).slice(0, 8);
      if (!staleDaily.length && !stale1h.length) return;

      if (alive) {
        setSyncBusy(true);
        setSyncMessage(`Syncing ${Math.max(staleDaily.length, stale1h.length)} tickers...`);
      }
      await Promise.all([
        staleDaily.length ? fetchLiveYahooBatch(staleDaily, 'Daily', false) : Promise.resolve(),
        stale1h.length ? fetchLiveYahooBatch(stale1h, '1h', false) : Promise.resolve(),
      ]);
      if (alive) {
        setSyncBusy(false);
        setLiveYahooCount(getLiveYahooCount());
      }
    }, 350);

    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [currentUser?.id, currentUser?.mustChangePassword, page, stepId, autoRefreshMin]);

  const handleInspectSymbol = useCallback(
    (sym: string, list: string[]) => {
      const syms = list.length ? list : [sym];
      const idx = Math.max(0, syms.indexOf(sym));
      setModalSyms(syms);
      setModalIdx(idx);
      setModalOpen(true);

      // Pull only the 2 base feeds (Daily -> Daily+Weekly, 1h -> 1h+4h) on inspect; sub-hourly pulls on demand when viewed
      for (const tf of ['Daily', '1h'] as TimeframeKey[]) {
        if (shouldAutoFetchYahoo(sym, tf)) {
          void fetchLiveYahooForSymbol(sym, tf, false);
        }
      }
    },
    [],
  );

  const handleUpdateCandleColor = useCallback(
    (which: CanvasTheme, patch: Partial<CandleColorPair>) => {
      setCandleColors((prev) => ({
        ...prev,
        [which]: { ...prev[which], ...patch },
      }));
    },
    [],
  );

  const handleResetCandleColors = useCallback(
    (which: CanvasTheme) => {
      setCandleColors((prev) => ({
        ...prev,
        [which]: { ...THEME_CANDLE_DEFAULTS[which] },
      }));
      const label =
        which === 'light' ? 'Light Mode' : which === 'tv_dark' ? 'TV Dark' : 'TV Hollow';
      showToast(`Reset ${label} candle & volume colors`);
    },
    [showToast],
  );

  const handleToggleDrillEtf = useCallback((etf: string) => {
    setDrillEtfs((prev) =>
      prev.includes(etf) ? prev.filter((x) => x !== etf) : [...prev, etf],
    );
  }, []);

  const handleDrillEtfToRoutine = useCallback((etf: string) => {
    setDrillEtfs((prev) => (prev.includes(etf) ? prev : [...prev, etf]));
    setPage('routine');
    setStepId(`drill_${etf}`);
    setFocusIdx(0);
    showToast(`Opened ${etf} holdings in Routine`);
  }, [showToast]);

  const handleVisibleSymsChange = useCallback((syms: string[]) => {
    visibleSymsRef.current = syms;
  }, []);

  // Keyboard shortcuts matching Daily Routine Light (J/K, F, 1-6, 0, P, V, T)
  useEffect(() => {
    if (!currentUser || currentUser.mustChangePassword || adminModalOpen || pwModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const k = e.key.toLowerCase();
      const syms = visibleSymsRef.current;
      const activeSym = modalOpen
        ? modalSyms[modalIdx]
        : syms[Math.max(0, Math.min(syms.length - 1, focusIdx))];

      if (k === 't') {
        e.preventDefault();
        setTheme((prev) =>
          prev === 'light'
            ? 'tv_dark'
            : prev === 'tv_dark'
              ? 'tv_hollow'
              : prev === 'tv_hollow'
                ? 'finviz'
                : 'light',
        );
      } else if (k === 'v' && !modalOpen) {
        e.preventDefault();
        setViewMode((prev) => (prev === 'scroll' ? 'focus' : 'scroll'));
      } else if (k === 'p') {
        e.preventDefault();
        setLayoutMode('multi');
        setPair((prev) => {
          const next = PAIR_ORDER[(PAIR_ORDER.indexOf(prev) + 1) % PAIR_ORDER.length];
          setPairTfs([...PAIR_TFS[next]]);
          return next;
        });
      } else if (k === 'j' && !modalOpen && syms.length > 0) {
        e.preventDefault();
        setFocusIdx((prev) => {
          const next = (prev + 1) % syms.length;
          document.getElementById(`card-${syms[next]}`)?.scrollIntoView({
            behavior: 'smooth',
            block: 'nearest',
          });
          return next;
        });
      } else if (k === 'k' && !modalOpen && syms.length > 0) {
        e.preventDefault();
        setFocusIdx((prev) => {
          const next = (prev - 1 + syms.length) % syms.length;
          document.getElementById(`card-${syms[next]}`)?.scrollIntoView({
            behavior: 'smooth',
            block: 'nearest',
          });
          return next;
        });
      } else if (k === 'f' && activeSym) {
        e.preventDefault();
        handleToggleFlag(activeSym);
      } else if (['1', '2', '3', '4', '5', '6'].includes(k) && activeSym) {
        e.preventDefault();
        const g = GRADES[Number(k) - 1];
        if (g) handleSetRating(activeSym, g);
      } else if (k === '0' && activeSym) {
        e.preventDefault();
        handleSetRating(activeSym, '');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    currentUser,
    adminModalOpen,
    pwModalOpen,
    modalOpen,
    modalSyms,
    modalIdx,
    focusIdx,
    handleToggleFlag,
    handleSetRating,
  ]);

  const flaggedSet = useMemo(() => new Set(routineState.flagged), [routineState.flagged]);
  const streaks = useMemo(() => computeStreakMeta(routineState), [routineState]);
  const notesMap = useMemo(() => routineState.notes || {}, [routineState.notes]);
  const coreSymbols = useMemo(
    () => routineState.coreSymbols ?? INITIAL_CORE_SYMS,
    [routineState.coreSymbols],
  );

  const chartConfig = useMemo<ChartVisualConfig>(
    () => ({
      theme,
      candleColors,
      showEpHve,
      showDonchian: true,
      showStructure: true,
      showVolume: true,
    }),
    [theme, candleColors, showEpHve],
  );

  if (authLoading || !currentUser || currentUser.mustChangePassword) {
    return (
      <AuthGate
        loading={authLoading}
        needsSetup={needsSetup}
        envAdminConfigured={envAdminConfigured}
        currentUser={currentUser}
        notice={authNotice}
        onAuthenticated={handleAuthenticated}
        onSignOut={() => void handleSignOut()}
        onClearNotice={() => setAuthNotice('')}
      />
    );
  }

  return (
    <div>
      <TopBar
        page={page}
        onPageChange={setPage}
        records={records}
        liveYahooCount={liveYahooCount}
        syncBusy={syncBusy}
        syncMessage={syncMessage}
        onRefreshYahoo={handleRefreshYahoo}
        autoRefreshMin={autoRefreshMin}
        onAutoRefreshChange={setAutoRefreshMin}
        flaggedCount={routineState.flagged.length}
        onOpenFlagged={() => {
          setPage('routine');
          setStepId('flagged');
          setFocusIdx(0);
        }}
        onCopyFlaggedCsv={async () => {
          const ok = await copyTextToClipboard(routineState.flagged.join(','));
          showToast(
            ok
              ? `Copied ${routineState.flagged.length} flagged symbols to clipboard`
              : 'Copy failed',
          );
        }}
        onInspectSymbol={handleInspectSymbol}
        search={search}
        onSearchChange={setSearch}
        filter={filter}
        onFilterChange={setFilter}
        sortKey={sortKey}
        onSortChange={setSortKey}
        theme={theme}
        onThemeChange={setTheme}
        layoutMode={layoutMode}
        onLayoutModeChange={setLayoutMode}
        singleTf={singleTf}
        onSingleTfChange={setSingleTf}
        pairTfs={pairTfs}
        onPairTfsChange={(next) => {
          setPairTfs(next);
          const matched = PAIR_ORDER.find(
            (pk) => PAIR_TFS[pk][0] === next[0] && PAIR_TFS[pk][1] === next[1],
          );
          if (matched) setPair(matched);
        }}
        quadTfs={quadTfs}
        onQuadTfsChange={setQuadTfs}
        showEpHve={showEpHve}
        onToggleEpHve={() => setShowEpHve((v) => !v)}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        height={height}
        onHeightChange={setHeight}
        candleColors={candleColors}
        onUpdateCandleColor={handleUpdateCandleColor}
        onResetCandleColors={handleResetCandleColors}
        currentUser={currentUser}
        onOpenAdminUsers={() => setAdminModalOpen(true)}
        onOpenChangePassword={() => setPwModalOpen(true)}
        onSignOut={() => void handleSignOut()}
      />

      <main>
        {page === 'routine' && (
          <RoutineTab
            records={records}
            flaggedList={routineState.flagged}
            flaggedSet={flaggedSet}
            ratings={routineState.ratings}
            notes={notesMap}
            coreSymbols={coreSymbols}
            streaks={streaks}
            stepId={stepId}
            onStepChange={setStepId}
            drillEtfs={drillEtfs}
            onToggleDrillEtf={handleToggleDrillEtf}
            onSetDrillEtfs={setDrillEtfs}
            search={search}
            filter={filter}
            sortKey={sortKey}
            layoutMode={layoutMode}
            singleTf={singleTf}
            pairTfs={pairTfs}
            quadTfs={quadTfs}
            viewMode={viewMode}
            height={height}
            config={chartConfig}
            dataVersion={dataVersion}
            focusIdx={focusIdx}
            onFocusIdxChange={setFocusIdx}
            onVisibleSymsChange={handleVisibleSymsChange}
            onToggleFlag={handleToggleFlag}
            onClearAllFlags={handleClearAllFlags}
            onSetRating={handleSetRating}
            onSetNote={handleSetNote}
            onAddCoreSymbols={handleAddCoreSymbols}
            onRemoveCoreSymbol={handleRemoveCoreSymbol}
            onReplaceCoreSymbols={handleReplaceCoreSymbols}
            onResetCoreSymbols={handleResetCoreSymbols}
            onInspectSymbol={handleInspectSymbol}
            onPullLiveYahoo={handlePullLiveYahoo}
            onToast={showToast}
          />
        )}

        {page === 'sector' && (
          <SectorTrackerTab
            records={records}
            flaggedSet={flaggedSet}
            ratings={routineState.ratings}
            config={chartConfig}
            dataVersion={dataVersion}
            onToggleFlag={handleToggleFlag}
            onInspectSymbol={handleInspectSymbol}
            onDrillEtfToRoutine={handleDrillEtfToRoutine}
            onPullLiveYahoo={handlePullLiveYahoo}
          />
        )}

        {page === 'glance' && (
          <CandleGlanceTab
            records={records}
            flaggedList={routineState.flagged}
            flaggedSet={flaggedSet}
            ratings={routineState.ratings}
            coreSymbols={coreSymbols}
            watchlists={watchlists}
            config={chartConfig}
            dataVersion={dataVersion}
            search={search}
            onToggleFlag={handleToggleFlag}
            onInspectSymbol={handleInspectSymbol}
          />
        )}

        {page === 'perf' && (
          <PerfTab
            records={records}
            flaggedSet={flaggedSet}
            ratings={routineState.ratings}
            config={chartConfig}
            dataVersion={dataVersion}
            search={search}
            onToggleFlag={handleToggleFlag}
            onInspectSymbol={handleInspectSymbol}
            onToast={showToast}
          />
        )}

        {page === 'ep' && (
          <EpMoversTab
            records={records}
            flaggedSet={flaggedSet}
            ratings={routineState.ratings}
            config={chartConfig}
            dataVersion={dataVersion}
            search={search}
            onToggleFlag={handleToggleFlag}
            onInspectSymbol={handleInspectSymbol}
            onToast={showToast}
          />
        )}

        {page === 'breadth' && (
          <BreadthTrackerTab
            records={records}
            flaggedList={routineState.flagged}
            flaggedSet={flaggedSet}
            ratings={routineState.ratings}
            notes={notesMap}
            coreSymbols={coreSymbols}
            watchlists={watchlists}
            config={chartConfig}
            dataVersion={dataVersion}
            globalSearch={search}
            onToggleFlag={handleToggleFlag}
            onInspectSymbol={handleInspectSymbol}
            onToast={showToast}
          />
        )}

        {page === 'tracker' && (
          <TrackerTab
            state={routineState}
            records={records}
            config={chartConfig}
            dataVersion={dataVersion}
            search={search}
            onSaveSnapshot={handleSaveSnapshot}
            onToggleFlag={handleToggleFlag}
            onInspectSymbol={handleInspectSymbol}
            onToast={showToast}
          />
        )}
      </main>

      <ChartModal
        open={modalOpen}
        symbols={modalSyms}
        index={modalIdx}
        records={records}
        flaggedSet={flaggedSet}
        ratings={routineState.ratings}
        notes={notesMap}
        config={chartConfig}
        dataVersion={dataVersion}
        initialLayout={layoutMode}
        initialSingleTf={singleTf}
        initialPairTfs={pairTfs}
        initialQuadTfs={quadTfs}
        onClose={() => setModalOpen(false)}
        onNavigate={setModalIdx}
        onToggleFlag={handleToggleFlag}
        onSetRating={handleSetRating}
        onSetNote={handleSetNote}
        onPullLiveYahoo={handlePullLiveYahoo}
      />

      {currentUser.role === 'admin' && (
        <AdminUsersModal
          open={adminModalOpen}
          currentUser={currentUser}
          onClose={() => setAdminModalOpen(false)}
          onToast={showToast}
        />
      )}

      {!currentUser.isEnvAdmin && (
        <ChangePasswordModal
          open={pwModalOpen}
          currentUser={currentUser}
          onClose={() => setPwModalOpen(false)}
          onUpdated={(updatedUser) => {
            setCurrentUser(updatedUser);
            showToast('Password updated successfully');
          }}
        />
      )}

      <div className={`toast${toastMsg ? ' show' : ''}`} role="status" aria-live="polite">
        {toastMsg}
      </div>
    </div>
  );
};

export default App;
