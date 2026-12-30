import test from 'node:test';
import assert from 'node:assert/strict';
import type { OhlcvBar } from '../types';
import {
  getYahooBaseSpec,
  resampleDailyToWeekly,
  resample1hTo4h,
  resample5mToMinutes,
} from './resample';

test('getYahooBaseSpec collapses 8 timeframes into 3 primary base feeds plus on-demand 2m', () => {
  assert.equal(getYahooBaseSpec('Daily').feed, 'daily');
  assert.equal(getYahooBaseSpec('Weekly').feed, 'daily');
  assert.equal(getYahooBaseSpec('Daily').interval, '1d');
  assert.equal(getYahooBaseSpec('Weekly').interval, '1d');

  assert.equal(getYahooBaseSpec('1h').feed, 'hourly');
  assert.equal(getYahooBaseSpec('4h').feed, 'hourly');
  assert.equal(getYahooBaseSpec('1h').interval, '60m');
  assert.equal(getYahooBaseSpec('4h').interval, '60m');

  assert.equal(getYahooBaseSpec('5min').feed, 'm5');
  assert.equal(getYahooBaseSpec('15min').feed, 'm5');
  assert.equal(getYahooBaseSpec('30min').feed, 'm5');
  assert.equal(getYahooBaseSpec('30min').interval, '5m');

  assert.equal(getYahooBaseSpec('2min').feed, 'm2');
});

test('resampleDailyToWeekly rolls Mon-Fri daily bars into exact weekly OHLCV candles', () => {
  // Week 1: Mon Dec 15 - Fri Dec 19, 2025; Week 2: Mon Dec 22 - Tue Dec 23, 2025
  const days: OhlcvBar[] = [
    { time: Date.UTC(2025, 11, 15, 14, 30), label: '15 Dec', open: 100, high: 104, low: 99, close: 102, volume: 1000 },
    { time: Date.UTC(2025, 11, 16, 14, 30), label: '16 Dec', open: 102, high: 108, low: 101, close: 107, volume: 1500 },
    { time: Date.UTC(2025, 11, 19, 14, 30), label: '19 Dec', open: 107, high: 109, low: 97, close: 105, volume: 2000 },
    { time: Date.UTC(2025, 11, 22, 14, 30), label: '22 Dec', open: 106, high: 112, low: 105, close: 111, volume: 1200 },
    { time: Date.UTC(2025, 11, 23, 14, 30), label: '23 Dec', open: 111, high: 115, low: 110, close: 114, volume: 1300 },
  ];

  const weekly = resampleDailyToWeekly(days);
  assert.equal(weekly.length, 2);
  assert.equal(weekly[0].open, 100);
  assert.equal(weekly[0].high, 109);
  assert.equal(weekly[0].low, 97);
  assert.equal(weekly[0].close, 105);
  assert.equal(weekly[0].volume, 4500);

  assert.equal(weekly[1].open, 106);
  assert.equal(weekly[1].high, 115);
  assert.equal(weekly[1].low, 105);
  assert.equal(weekly[1].close, 114);
  assert.equal(weekly[1].volume, 2500);
});

test('resample1hTo4h splits regular US trading hours into AM (9:30-13:30 ET) and PM (13:30-16:00 ET) across EST/EDT', () => {
  // Dec 29, 2025 (EST = UTC-5): 9:30 ET = 14:30 UTC, 13:30 ET = 18:30 UTC
  const bars1h: OhlcvBar[] = [
    { time: Date.UTC(2025, 11, 29, 14, 30), label: '', open: 100, high: 102, low: 99, close: 101, volume: 100 },
    { time: Date.UTC(2025, 11, 29, 15, 30), label: '', open: 101, high: 103, low: 100, close: 102, volume: 110 },
    { time: Date.UTC(2025, 11, 29, 16, 30), label: '', open: 102, high: 105, low: 101, close: 104, volume: 120 },
    { time: Date.UTC(2025, 11, 29, 17, 30), label: '', open: 104, high: 106, low: 103, close: 105, volume: 130 },
    // PM 4H bar starts at 13:30 ET (18:30 UTC)
    { time: Date.UTC(2025, 11, 29, 18, 30), label: '', open: 105, high: 107, low: 104, close: 106, volume: 200 },
    { time: Date.UTC(2025, 11, 29, 19, 30), label: '', open: 106, high: 109, low: 105, close: 108, volume: 250 },
    { time: Date.UTC(2025, 11, 29, 20, 30), label: '', open: 108, high: 110, low: 107, close: 109, volume: 300 },
  ];

  const bars4h = resample1hTo4h(bars1h);
  assert.equal(bars4h.length, 2);
  assert.equal(bars4h[0].open, 100);
  assert.equal(bars4h[0].high, 106);
  assert.equal(bars4h[0].low, 99);
  assert.equal(bars4h[0].close, 105);
  assert.equal(bars4h[0].volume, 460);
  assert.match(bars4h[0].label, /09:30$/);

  assert.equal(bars4h[1].open, 105);
  assert.equal(bars4h[1].high, 110);
  assert.equal(bars4h[1].low, 104);
  assert.equal(bars4h[1].close, 109);
  assert.equal(bars4h[1].volume, 750);
  assert.match(bars4h[1].label, /13:30$/);
});

test('resample5mToMinutes builds exact 15min and 30min candles from 5min bars', () => {
  // 6 consecutive 5m bars from 9:30 ET to 9:55 ET (EST = 14:30..14:55 UTC)
  const bars5m: OhlcvBar[] = [0, 5, 10, 15, 20, 25].map((offset, i) => ({
    time: Date.UTC(2025, 11, 29, 14, 30 + offset),
    label: '',
    open: 50 + i,
    high: 51 + i,
    low: 49 + i,
    close: 50.5 + i,
    volume: 1000,
  }));

  const m15 = resample5mToMinutes(bars5m, 15);
  assert.equal(m15.length, 2);
  assert.equal(m15[0].open, 50);
  assert.equal(m15[0].high, 53);
  assert.equal(m15[0].low, 49);
  assert.equal(m15[0].close, 52.5);
  assert.equal(m15[0].volume, 3000);
  assert.match(m15[0].label, /09:30$/);

  assert.equal(m15[1].open, 53);
  assert.equal(m15[1].high, 56);
  assert.equal(m15[1].low, 52);
  assert.equal(m15[1].close, 55.5);
  assert.equal(m15[1].volume, 3000);
  assert.match(m15[1].label, /09:45$/);

  const m30 = resample5mToMinutes(bars5m, 30);
  assert.equal(m30.length, 1);
  assert.equal(m30[0].open, 50);
  assert.equal(m30[0].high, 56);
  assert.equal(m30[0].low, 49);
  assert.equal(m30[0].close, 55.5);
  assert.equal(m30[0].volume, 6000);
  assert.match(m30[0].label, /09:30$/);
});
