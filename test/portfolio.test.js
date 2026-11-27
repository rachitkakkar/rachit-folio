import assert from 'node:assert/strict';
import test from 'node:test';
import { calculatePortfolio, combinePositionsByTicker, portfolioHistory } from '../src/portfolio.js';

const accounts = [{ id: 'a', name: 'First', cash: 20 }, { id: 'b', name: 'Second', cash: 50 }];
const trade = (id, accountId, side, date, shares, price, fees = 0) => ({
  id, accountId, symbol: 'VOO', side, date, shares, price, fees,
});

test('FIFO uses chronological lots within each brokerage and includes both fees', () => {
  const trades = [
    trade('s', 'a', 'sell', '2025-01-03', 1.5, 20, 1),
    trade('b2', 'a', 'buy', '2025-01-02', 1, 14, 2),
    trade('b1', 'a', 'opening', '2025-01-01', 1, 10, 1),
    trade('outside', 'b', 'buy', '2025-01-01', 3, 2),
  ];
  const result = calculatePortfolio(accounts, trades, { VOO: { price: 25, annualDividend: 4, change: 1 } });
  assert.equal(result.executions.get('s').realized, 10);
  assert.equal(result.realized, 10);
  assert.equal(result.cost, 14);
  assert.equal(result.unrealized, 73.5);
  assert.equal(result.value, 157.5);
  assert.equal(result.dividends, 14);
  assert.equal(result.dayChange, 3.5);
});

test('refuses a sale that would overdraw holdings at its execution date', () => {
  const trades = [
    trade('later', 'a', 'buy', '2025-01-03', 2, 10),
    trade('other', 'b', 'buy', '2025-01-01', 2, 10),
    trade('sale', 'a', 'sell', '2025-01-02', 1, 20),
  ];
  assert.throws(() => calculatePortfolio(accounts, trades), /exceeds the shares held at First/);
});

test('fractional lots close cleanly and missing quotes do not become zero-valued positions', () => {
  const trades = [
    trade('first', 'a', 'buy', '2025-01-01', 0.1, 10),
    trade('second', 'a', 'buy', '2025-01-01', 0.2, 10),
    trade('sale', 'a', 'sell', '2025-01-02', 0.3, 20),
    trade('missing', 'b', 'buy', '2025-01-03', 0.5, 4),
  ];
  const result = calculatePortfolio(accounts, trades);
  assert.equal(result.positions.length, 1);
  assert.equal(result.positions[0].value, null);
  assert.equal(result.missingPrices, 1);
  assert.equal(result.missingDividends, 1);
  assert.equal(result.value, 70);
});

test('history uses the shares held on each quote date and excludes cash', () => {
  const trades = [
    trade('buy', 'a', 'opening', '2025-03-01', 3, 8),
    trade('sell', 'a', 'sell', '2025-03-03', 1, 12),
  ];
  const quotes = { VOO: { history: [
    ['2025-02-28', 8], ['2025-03-01', 10], ['2025-03-02', 11], ['2025-03-03', 12],
  ], date: '2025-03-03', price: 13 } };
  assert.deepEqual(portfolioHistory(trades, quotes, '1W', new Date(2025, 2, 3, 12)), [
    { date: '2025-03-01', value: 30 }, { date: '2025-03-02', value: 33 },
    { date: '2025-03-03', value: 26 },
  ]);
});

test('combines cross-brokerage ticker totals before market-value ranking', () => {
  const trades = [
    trade('first', 'a', 'opening', '2025-01-01', 0.1, 10),
    trade('second', 'b', 'opening', '2025-01-01', 0.2, 20),
    { ...trade('other', 'b', 'opening', '2025-01-01', 1, 20), symbol: 'AAPL' },
    { ...trade('missing', 'a', 'opening', '2025-01-01', 2, 10), symbol: 'XYZ' },
  ];
  const { positions } = calculatePortfolio(accounts, trades, { VOO: { price: 100 }, AAPL: { price: 25 } });
  const combined = combinePositionsByTicker(positions);
  assert.deepEqual(combined.map(({ symbol }) => symbol), ['VOO', 'AAPL', 'XYZ']);
  assert.equal(combined[0].shares, 0.3);
  assert.equal(combined[0].value, 30);
  assert.equal(combined[0].unrealized, 25);
  assert.equal(combined[0].accountName, '2 brokerages');
  assert.equal(combined[1].accountName, 'Second');
  assert.equal(combined[2].value, null);
  assert.equal(combined[2].unrealized, null);
  assert.equal(positions.length, 4);
});
