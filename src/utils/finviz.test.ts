import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getFinvizChartUrl,
  getFinvizChartUrls,
  getFinvizProxyUrl,
  getFinvizTfCode,
  normalizeFinvizSymbol,
} from './finviz';

const EXPECTED_TAIL =
  '&s=linear&ct=candle_stick&tm=d' +
  '&o[0][ot]=sma&o[0][op]=50&o[0][oc]=FF8F33C6' +
  '&o[1][ot]=ema&o[1][op]=10&o[1][oc]=DCB3326D' +
  '&o[2][ot]=ema&o[2][op]=21&o[2][oc]=DC32B363';

test('normalizeFinvizSymbol converts class shares and trims whitespace', () => {
  assert.equal(normalizeFinvizSymbol(' brk.b '), 'BRK-B');
  assert.equal(normalizeFinvizSymbol('BF.B'), 'BF-B');
  assert.equal(normalizeFinvizSymbol('spy'), 'SPY');
});

test('getFinvizTfCode maps all long and short timeframe keys accurately', () => {
  assert.equal(getFinvizTfCode('Monthly'), 'm');
  assert.equal(getFinvizTfCode('Weekly'), 'w');
  assert.equal(getFinvizTfCode('1w'), 'w');
  assert.equal(getFinvizTfCode('Daily'), 'd');
  assert.equal(getFinvizTfCode('1d'), 'd');
  assert.equal(getFinvizTfCode('4h'), 'h4');
  assert.equal(getFinvizTfCode('2h'), 'h2');
  assert.equal(getFinvizTfCode('1h'), 'h');
  assert.equal(getFinvizTfCode('30min'), 'i30');
  assert.equal(getFinvizTfCode('30m'), 'i30');
  assert.equal(getFinvizTfCode('15min'), 'i15');
  assert.equal(getFinvizTfCode('15m'), 'i15');
  assert.equal(getFinvizTfCode('5min'), 'i5');
  assert.equal(getFinvizTfCode('5m'), 'i5');
  assert.equal(getFinvizTfCode('2min'), 'i2');
  // Idempotent on canonical Finviz codes (used by /api/finviz proxy)
  assert.equal(getFinvizTfCode('m'), 'm');
  assert.equal(getFinvizTfCode('w'), 'w');
  assert.equal(getFinvizTfCode('d'), 'd');
  assert.equal(getFinvizTfCode('h4'), 'h4');
  assert.equal(getFinvizTfCode('h'), 'h');
  assert.equal(getFinvizTfCode('i30'), 'i30');
  assert.equal(getFinvizTfCode('i15'), 'i15');
  assert.equal(getFinvizTfCode('i5'), 'i5');
  assert.equal(getFinvizTfCode('unknown'), 'd');
});

test('getFinvizChartUrl generates exact Finviz URL with SMA50, EMA10, EMA21 overlays', () => {
  const url = getFinvizChartUrl('NVDA', '4h');
  assert.equal(
    url,
    `https://charts-node.finviz.com/chart.ashx?cs=l&t=NVDA&tf=h4${EXPECTED_TAIL}`,
  );
  assert.equal(getFinvizProxyUrl('BRK.B', '15min'), '/api/finviz?sym=BRK-B&tf=i15');
});

test('getFinvizChartUrls supports Single, Multi (W/D/H), and Custom timeframe lists', () => {
  const single = getFinvizChartUrls('SPY', 'Daily');
  assert.equal(single.length, 1);
  assert.ok(single[0].includes('t=SPY&tf=d&'));

  const multi = getFinvizChartUrls('AAPL', 'Multi');
  assert.deepEqual(
    multi.map((u) => new URL(u).searchParams.get('tf')),
    ['w', 'd', 'h'],
  );

  const custom = getFinvizChartUrls('BRK.B', 'Custom', ['Weekly', '4h', '15min']);
  assert.equal(custom.length, 3);
  assert.ok(custom[0].includes('t=BRK-B&tf=w&'));
  assert.ok(custom[1].includes('t=BRK-B&tf=h4&'));
  assert.ok(custom[2].includes('t=BRK-B&tf=i15&'));
});
