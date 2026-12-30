import test from 'node:test';
import assert from 'node:assert/strict';
import { SP500_ALL_SYMS, SP500_SECTORS } from '../data/sp500';
import { ETF_HOLDINGS_MAP } from '../data/universe';
import { generateDailyBars, loadTapeBars, resampleDailyToWeekly } from './ohlcv';
import {
  analyzeTapeBars,
  applyLiveDailyBarsToRecord,
  buildSingleSymbolRecord,
  buildUniverseRecords,
  EP_TF_RULES,
  formatVolShort,
} from './indicators';
import {
  addSymbolsToWatchlist,
  createWatchlist,
  deleteWatchlist,
  parseTickersInput,
  removeSymbolFromWatchlist,
  renameWatchlist,
  replaceWatchlistSymbols,
} from './watchlists';
import {
  evaluateGlanceSignals,
  filterGlanceSymbols,
  GLANCE_FILTER_OPTIONS,
  toggleGlanceFilter,
} from './glanceFilters';
import {
  addCoreSymbolsInState,
  buildTrackerPayload,
  computeStreakMeta,
  createSeedRoutineState,
  removeCoreSymbolInState,
  replaceCoreSymbolsInState,
  setNoteInState,
  setRatingInState,
  toggleFlagInState,
} from './streaks';
import {
  buildEpMoversPayload,
  buildPerformancePayload,
  buildScreenerCsv,
  buildSectorHoldings,
  buildSectorOverview,
  computeTreemapRects,
  detectAutoLeaders,
} from './treemap';
import { computeBubbleLayout, resolveBreadthUniverse } from './breadth';
import type { OhlcvBar, TimeframeKey } from '../types';

test('deterministic OHLCV bars maintain valid OHLC invariants across all 8 timeframes', () => {
  const tfs: TimeframeKey[] = ['Weekly', 'Daily', '4h', '1h', '30min', '15min', '5min', '2min'];
  for (const tf of tfs) {
    const bars = loadTapeBars('NVDA', tf);
    assert.ok(bars.length >= 20, `Expected >= 20 bars for ${tf}, got ${bars.length}`);
    for (const b of bars) {
      assert.ok(b.high >= b.open && b.high >= b.close, `${tf}: high must be >= open & close`);
      assert.ok(b.low <= b.open && b.low <= b.close, `${tf}: low must be <= open & close`);
      assert.ok(b.low > 0, `${tf}: low must be positive`);
      assert.ok(b.volume > 0, `${tf}: volume must be positive`);
    }
  }
  const daily = generateDailyBars('SPY', 265);
  const weekly = resampleDailyToWeekly(daily);
  assert.ok(weekly.length >= 45 && weekly.length <= 60);
  assert.equal(weekly[weekly.length - 1].close, daily[daily.length - 1].close);
});

test('formatVolShort formats B/M/K cleanly', () => {
  assert.equal(formatVolShort(14_200_000), '14.2M');
  assert.equal(formatVolShort(640_000), '640K');
  assert.equal(formatVolShort(1_550_000_000), '1.6B');
});

test('EP4/EP9 and HVE detection obeys timeframe rules', () => {
  assert.equal(EP_TF_RULES.Daily.ep4Pct, 4.0);
  assert.equal(EP_TF_RULES.Daily.ep9Pct, 9.0);
  assert.equal(EP_TF_RULES['4h'].ep4Pct, 3.0);
  assert.equal(EP_TF_RULES['5min'].ep4Pct, 0.8);
  assert.equal(EP_TF_RULES['2min'].ep4Pct, 0.5);

  const synth: OhlcvBar[] = [];
  let px = 100;
  for (let i = 0; i < 65; i++) {
    const isEp9 = i === 60;
    const next = isEp9 ? px * 1.11 : px * 1.001;
    const vol = isEp9 ? 14_500_000 : 1_200_000;
    synth.push({
      time: 1700000000000 + i * 86400000,
      label: `D${i}`,
      open: px,
      high: Math.max(px, next) * 1.005,
      low: Math.min(px, next) * 0.995,
      close: next,
      volume: vol,
    });
    px = next;
  }
  const an = analyzeTapeBars(synth, 'Daily', 20);
  const ep9 = an.epEvents.find((e) => e.index === 60);
  assert.ok(ep9, 'Expected EP9 event on index 60');
  assert.equal(ep9?.code, 9);
  assert.equal(an.hveIndex, 60);
  const hveEv = an.volEvents.find((v) => v.isHve);
  assert.ok(hveEv?.label.startsWith('HVE 14.5M'));
});

test('routine streak tracker tracks flags, new-today, and grade upgrades', () => {
  let state = createSeedRoutineState();
  assert.equal(state.flagged.length, 34);
  assert.equal(state.ratings.XLC, 'A+');

  // Toggle an unflagged symbol on today -> should be marked isNewToday with streak=1
  state = toggleFlagInState(state, 'AXON', '2026-12-28');
  assert.ok(state.flagged.includes('AXON'));

  // Upgrade AMD from C -> A+
  state = setRatingInState(state, 'AMD', 'A+', '2026-12-28');

  const streaks = computeStreakMeta(state, '2026-12-28');
  assert.equal(streaks.AXON.isNewToday, true);
  assert.equal(streaks.AXON.streak, 1);
  assert.equal(streaks.AMZN.streak, 3); // 12-25, 12-27, 12-28
  assert.equal(streaks.AMD.upgraded, true);
  assert.equal(streaks.AMD.prevGrade, 'C');

  const recs = buildUniverseRecords();
  const payload = buildTrackerPayload(state, recs, '2026-12-28');
  assert.ok(payload.survivorsCount >= 30);
  assert.equal(payload.newTodayCount, 1);
  assert.equal(payload.upgradedCount, 1);
});

test('squarified treemap partitions area without overlap and sector/perf scanners work', () => {
  const items = [
    { weight: 4.0, payload: 'META' },
    { weight: 3.1, payload: 'GOOG' },
    { weight: 2.2, payload: 'NFLX' },
    { weight: 1.5, payload: 'DIS' },
    { weight: 1.1, payload: 'TMUS' },
  ];
  const W = 800;
  const H = 400;
  const rects = computeTreemapRects(items, 0, 0, W, H);
  assert.equal(rects.length, items.length);
  const areaSum = rects.reduce((s, r) => s + r.w * r.h, 0);
  assert.ok(Math.abs(areaSum - W * H) < 1e-3, `Treemap area ${areaSum} should equal ${W * H}`);
  for (const r of rects) {
    assert.ok(r.w > 0 && r.h > 0);
  }

  const recs = buildUniverseRecords();
  assert.ok(Object.keys(recs).length >= 220);

  const ov = buildSectorOverview(recs, 'spdr', '5d');
  assert.ok(ov.rows.length >= 11);
  assert.equal(ov.benchmark?.sym, 'SPY');

  const hd = buildSectorHoldings(recs, 'XLC', '5d');
  assert.ok(hd.holdings.length >= 6);

  const leaders = detectAutoLeaders(recs, 4);
  assert.equal(leaders.length, 4);

  const perf = buildPerformancePayload(recs, '1d', 'stocks', 20);
  assert.equal(perf.top.length, 20);
  assert.equal(perf.bottom.length, 20);

  const ep = buildEpMoversPayload(recs, 'stocks', 4.0, 25.0);
  assert.ok(ep.ep5.length + ep.ep10.length + ep.m25.length > 0);

  const csv = buildScreenerCsv(['SPY', 'NVDA'], recs, new Set(['SPY']), { SPY: 'A', NVDA: 'D' });
  assert.ok(csv.includes('Symbol,Flagged,Grade'));
  assert.ok(csv.includes('SPY,YES,A'));
});

test('custom watchlist CRUD, ticker parsing, and dynamic custom symbol records work cleanly', () => {
  assert.deepEqual(
    parseTickersInput(' $nvda, aapl  tsla\nsofi; NVDA, brk.b '),
    ['NVDA', 'AAPL', 'TSLA', 'SOFI', 'BRK.B'],
  );

  let { lists, created } = createWatchlist([], 'Swing Ideas', 'nvda, sofi');
  assert.equal(lists.length, 1);
  assert.equal(created.name, 'Swing Ideas');
  assert.deepEqual(created.symbols, ['NVDA', 'SOFI']);

  const addedRes = addSymbolsToWatchlist(lists, created.id, 'sofi, hood, pltr');
  lists = addedRes.lists;
  assert.deepEqual(addedRes.added, ['HOOD', 'PLTR']);
  assert.deepEqual(lists[0].symbols, ['NVDA', 'SOFI', 'HOOD', 'PLTR']);

  lists = removeSymbolFromWatchlist(lists, created.id, 'SOFI');
  assert.deepEqual(lists[0].symbols, ['NVDA', 'HOOD', 'PLTR']);

  lists = renameWatchlist(lists, created.id, 'Breakout Focus');
  assert.equal(lists[0].name, 'Breakout Focus');

  lists = replaceWatchlistSymbols(lists, created.id, 'AMD, MSFT');
  assert.deepEqual(lists[0].symbols, ['AMD', 'MSFT']);

  const customRec = buildSingleSymbolRecord('SOFI');
  assert.equal(customRec.sym, 'SOFI');
  assert.ok(customRec.lastPx > 0);

  lists = deleteWatchlist(lists, created.id);
  assert.equal(lists.length, 0);
});

test('CandleGlance filter engine covers All, DC BO/BD, RS Lead/Lag, RSNH, LRS, TRS, LWK, EP4, +RS, -RS', () => {
  const recs = buildUniverseRecords();
  const allSyms = Object.keys(recs);
  const spy = recs['SPY'];
  assert.ok(spy, 'SPY benchmark record must exist');
  assert.equal(GLANCE_FILTER_OPTIONS.length, 11);

  // Toggle helper: checking specific filters adds/removes them; checking All clears all
  let f = toggleGlanceFilter([], 'dc_bo');
  assert.deepEqual(f, ['dc_bo']);
  f = toggleGlanceFilter(f, 'rs_pos');
  assert.deepEqual(f, ['dc_bo', 'rs_pos']);
  f = toggleGlanceFilter(f, 'dc_bo');
  assert.deepEqual(f, ['rs_pos']);
  f = toggleGlanceFilter(f, 'all');
  assert.deepEqual(f, []);

  // All filter returns entire basket and populates non-negative counts for all 11 signals
  const allRes = filterGlanceSymbols(allSyms, recs, '4h', [], 'any');
  assert.equal(allRes.filtered.length, allSyms.length);
  for (const opt of GLANCE_FILTER_OPTIONS) {
    assert.ok(allRes.counts[opt.key] > 0, `Expected at least 1 universe hit for ${opt.key}, got ${allRes.counts[opt.key]}`);
  }

  // +RS and -RS must partition non-SPY symbols strictly by benchmark 1M performance
  const posRes = filterGlanceSymbols(allSyms, recs, '4h', ['rs_pos'], 'any');
  const negRes = filterGlanceSymbols(allSyms, recs, '4h', ['rs_neg'], 'any');
  assert.ok(!posRes.filtered.includes('SPY'), 'SPY benchmark itself should not match +RS');
  assert.ok(!negRes.filtered.includes('SPY'), 'SPY benchmark itself should not match -RS');
  for (const s of posRes.filtered) {
    assert.ok(recs[s].perf1m > spy.perf1m, `${s} in +RS must outperform SPY`);
  }
  for (const s of negRes.filtered) {
    assert.ok(recs[s].perf1m < spy.perf1m, `${s} in -RS must underperform SPY`);
  }

  // Union (any) vs Intersection (all): LRS + TRS in 'any' gives union; in 'all' gives empty (mutually exclusive)
  const lrsOnly = filterGlanceSymbols(allSyms, recs, '4h', ['lrs'], 'any').filtered;
  const trsOnly = filterGlanceSymbols(allSyms, recs, '4h', ['trs'], 'any').filtered;
  const lrsOrTrs = filterGlanceSymbols(allSyms, recs, '4h', ['lrs', 'trs'], 'any').filtered;
  const lrsAndTrs = filterGlanceSymbols(allSyms, recs, '4h', ['lrs', 'trs'], 'all').filtered;
  assert.equal(lrsOrTrs.length, lrsOnly.length + trsOnly.length);
  assert.equal(lrsAndTrs.length, 0);

  // Intersection (all) on compatible signals (LRS + +RS) narrows cleanly
  const lrsAndPos = filterGlanceSymbols(allSyms, recs, '4h', ['lrs', 'rs_pos'], 'all').filtered;
  assert.ok(lrsAndPos.length > 0 && lrsAndPos.length <= lrsOnly.length);
  for (const s of lrsAndPos) {
    const sig = evaluateGlanceSignals(recs[s], null, spy.perf1m, spy.perf3m);
    assert.equal(sig.lrs, true);
    assert.equal(sig.rs_pos, true);
  }
});

test('all 500+ S&P 500 stocks are mapped across SPY, RSP, all 11 SPDR and all 11 Equal-Weight RSP ETFs', () => {
  const recs = buildUniverseRecords();
  assert.equal(SP500_SECTORS.length, 11);
  assert.ok(SP500_ALL_SYMS.length >= 500, `Expected >= 500 S&P 500 stocks, got ${SP500_ALL_SYMS.length}`);

  // SPY and RSP must contain all S&P 500 constituents
  assert.deepEqual(ETF_HOLDINGS_MAP.SPY, SP500_ALL_SYMS);
  assert.deepEqual(ETF_HOLDINGS_MAP.RSP, SP500_ALL_SYMS);

  // Every stock appears in exactly one GICS sector, both SPDR and RSP twin match 1:1, and every stock has a full SymbolRecord
  const seen = new Set<string>();
  let totalAcrossSectors = 0;
  for (const sec of SP500_SECTORS) {
    const spdrList = ETF_HOLDINGS_MAP[sec.spdr];
    const rspList = ETF_HOLDINGS_MAP[sec.rsp];
    assert.ok(spdrList && spdrList.length >= 20, `${sec.spdr} should have >= 20 stocks, got ${spdrList?.length}`);
    assert.deepEqual(spdrList, rspList, `${sec.spdr} and ${sec.rsp} must hold identical constituents`);
    for (const sym of spdrList) {
      assert.ok(!seen.has(sym), `Duplicate S&P 500 stock across sectors: ${sym}`);
      seen.add(sym);
      assert.ok(recs[sym], `Missing SymbolRecord for S&P 500 constituent ${sym}`);
    }
    totalAcrossSectors += spdrList.length;
  }
  assert.equal(totalAcrossSectors, SP500_ALL_SYMS.length);
});

test('intraday metrics (Open %, Vol M, Closing Range, Vol Buzz) are computed and updated on live bars', () => {
  const recs = buildUniverseRecords();
  const nvda = recs.NVDA;
  assert.ok(nvda, 'NVDA record must exist');
  assert.ok(Number.isFinite(nvda.chgFromOpen));
  assert.ok(nvda.volumeM > 0);
  assert.ok(nvda.closingRange >= 0 && nvda.closingRange <= 100);
  assert.ok(Number.isFinite(nvda.volBuzz));
  assert.ok(nvda.relVol > 0);
  assert.ok(nvda.marketCapB > 0);
  assert.equal(nvda.sectorName, 'Technology');

  // Verify exact math when applying live daily bars
  const copy = { ...nvda };
  const bars: OhlcvBar[] = Array.from({ length: 25 }, (_, i) => ({
    time: 1700000000000 + i * 86400000,
    label: `2026-12-${String(i + 1).padStart(2, '0')}`,
    open: 100,
    high: 102,
    low: 98,
    close: 100,
    volume: 10_000_000,
  }));
  // Last bar: open 100, low 98, high 108, close 106 -> Open% = +6.0%, CloseRng = 80%, Vol = 15M vs 10M avg -> Buzz = +50%
  bars.push({
    time: 1700000000000 + 25 * 86400000,
    label: '2026-12-26',
    open: 100,
    high: 108,
    low: 98,
    close: 106,
    volume: 15_000_000,
  });
  applyLiveDailyBarsToRecord(copy, bars);
  assert.equal(copy.chgFromOpen, 6);
  assert.equal(copy.closingRange, 80);
  assert.equal(copy.volumeM, 15);
  assert.equal(copy.volBuzz, 50);
  assert.equal(copy.relVol, 1.5);

  // Verify Top/Bot 20 Open % horizon & Sector Holdings expose intraday metrics
  const openPerf = buildPerformancePayload(recs, 'open', 'stocks', 20);
  assert.equal(openPerf.top.length, 20);
  assert.ok(recs[openPerf.top[0]].chgFromOpen >= recs[openPerf.top[19]].chgFromOpen);

  const hd = buildSectorHoldings(recs, 'XLK', '5d');
  assert.ok(hd.holdings.length > 0);
  assert.ok(Number.isFinite(hd.holdings[0].chgFromOpen));
  assert.ok(hd.holdings[0].volumeM > 0);
  assert.ok(hd.holdings[0].closingRange >= 0 && hd.holdings[0].closingRange <= 100);
});

test('quick notes and Step 9 Core watchlist state helpers preserve immutability and clean up values', () => {
  let state = createSeedRoutineState();
  assert.ok(Array.isArray(state.coreSymbols) && state.coreSymbols.length >= 10);

  state = setNoteInState(state, 'NVDA', 'Tight 4H shelf above 21EMA');
  assert.equal(state.notes?.NVDA, 'Tight 4H shelf above 21EMA');
  state = setNoteInState(state, 'NVDA', '   ');
  assert.equal(state.notes?.NVDA, undefined);

  const addedRes = addCoreSymbolsInState(state, 'crwv, NBIS, NVDA');
  state = addedRes.state;
  assert.ok(state.coreSymbols?.includes('CRWV'));
  assert.ok(state.coreSymbols?.includes('NBIS'));
  const uniq = new Set(state.coreSymbols);
  assert.equal(uniq.size, state.coreSymbols?.length);

  state = removeCoreSymbolInState(state, 'CRWV');
  assert.ok(!state.coreSymbols?.includes('CRWV'));

  state = replaceCoreSymbolsInState(state, 'RDDT, HOOD, RDDT');
  assert.deepEqual(state.coreSymbols, ['RDDT', 'HOOD']);
});

test('Breadth Tracker resolves universes and computes Finviz bubble chart coordinates & color scales', () => {
  const recs = buildUniverseRecords();
  const qqqSyms = resolveBreadthUniverse('step_qqq', recs, ['NVDA'], ['RDDT', 'HOOD'], []);
  assert.ok(qqqSyms.length >= 50, `Expected >= 50 QQQ symbols, got ${qqqSyms.length}`);

  const coreSyms = resolveBreadthUniverse('step_core', recs, [], ['RDDT', 'HOOD'], []);
  assert.deepEqual(coreSyms, ['HOOD', 'RDDT']);

  const allEtfs = resolveBreadthUniverse('all_etfs', recs, [], [], []);
  assert.ok(allEtfs.length >= 25);
  assert.ok(allEtfs.every((s) => recs[s].isEtf));

  const layoutSector = computeBubbleLayout({
    syms: qqqSyms,
    records: recs,
    ratings: { NVDA: 'A+' },
    xAxis: 'ticker',
    yAxis: 'chgFromOpen',
    sizeBy: 'marketCapB',
    colorBy: 'sector',
    width: 1000,
    height: 560,
  });
  assert.equal(layoutSector.points.length, qqqSyms.length);
  assert.equal(layoutSector.summary.total, qqqSyms.length);
  assert.ok(layoutSector.summary.topLeader !== null);
  assert.ok(layoutSector.summary.topLaggard !== null);
  for (const pt of layoutSector.points) {
    assert.ok(Number.isFinite(pt.cx) && Number.isFinite(pt.cy) && pt.r >= 2.5);
    assert.ok(pt.fill.startsWith('#') || pt.fill.startsWith('rgb'));
  }

  // Diverging performance heat scale (e.g. 1W performance color, RelVol size, 1D Y)
  const layoutHeat = computeBubbleLayout({
    syms: qqqSyms,
    records: recs,
    ratings: {},
    xAxis: 'closingRange',
    yAxis: 'perf1d',
    sizeBy: 'relVol',
    colorBy: 'perf1w',
    width: 1000,
    height: 560,
    clampOutliers: true,
  });
  assert.equal(layoutHeat.points.length, qqqSyms.length);
  assert.ok(layoutHeat.colorScaleMaxAbs >= 1.5);
});



