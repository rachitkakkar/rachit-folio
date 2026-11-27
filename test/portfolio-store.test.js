import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openPortfolioStore } from '../server/portfolio-store.js';
import { calculatePortfolio } from '../src/portfolio.js';

const accounts = [{ id: 'a', name: 'Fidelity', cash: 1250 }];
const opening = {
  id: 'open', accountId: 'a', symbol: 'VOO', side: 'opening', date: '2024-02-02',
  shares: 1.23456789, price: 100, fees: 0,
};
const sale = {
  id: 'sale', accountId: 'a', symbol: 'VOO', side: 'sell', date: '2024-02-02',
  shares: 1, price: 150, fees: 2,
};

test('shares, accounts, and same-day transaction order persist across SQLite connections', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'folio-sqlite-'));
  const filename = join(directory, 'portfolio.sqlite');
  const writer = openPortfolioStore(filename);
  let reader;
  t.after(() => {
    writer.close();
    reader?.close();
    rmSync(directory, { recursive: true, force: true });
  });

  const empty = writer.read();
  assert.deepEqual(empty, { revision: 0, accounts: [], trades: [] });
  const saved = writer.save({ ...empty, accounts, trades: [opening, sale] });
  reader = openPortfolioStore(filename);
  assert.deepEqual(saved, { revision: 1, accounts, trades: [opening, sale] });
  assert.deepEqual(reader.read(), saved);
  assert.equal(calculatePortfolio(saved.accounts, saved.trades).realized, 48);

  const removed = reader.save({ revision: saved.revision, accounts: [], trades: [] });
  assert.equal(removed.revision, 2);
  assert.deepEqual(writer.read(), removed);
});

test('a stale revision or ledger-breaking deletion cannot replace a newer portfolio', (t) => {
  const store = openPortfolioStore(':memory:');
  t.after(store.close);
  const saved = store.save({ revision: 0, accounts, trades: [opening, sale] });

  assert.throws(() => store.save({ revision: 0, accounts: [], trades: [] }), { status: 409 });
  assert.throws(() => store.save({ ...saved, trades: [sale] }), { status: 422 });
  assert.deepEqual(store.read(), saved);
  const corrected = store.save({ ...saved, trades: [opening] });
  assert.deepEqual(corrected.trades, [opening]);
});

test('browser imports are idempotent and do not restore a previously deleted position', (t) => {
  const store = openPortfolioStore(':memory:');
  t.after(store.close);
  const browser = { revision: 0, accounts, trades: [opening, sale] };
  const migrated = store.importBrowser(browser, true);
  assert.deepEqual(migrated.trades, browser.trades);
  const deleted = store.save({ ...migrated, trades: [] });
  assert.deepEqual(store.importBrowser(browser, true), deleted);
});

test('a populated database requires confirmation for a new browser import and rejects conflicting records', (t) => {
  const store = openPortfolioStore(':memory:');
  t.after(store.close);
  const existing = store.save({ revision: 0, accounts, trades: [opening] });
  const other = { revision: 1, accounts: [{ id: 'b', name: 'Schwab', cash: 20 }], trades: [] };

  assert.throws(() => store.importBrowser(other, true), { status: 409 });
  const combined = store.importBrowser(other, false);
  assert.deepEqual(combined.accounts, [...accounts, ...other.accounts]);
  assert.deepEqual(combined.trades, [opening]);
  assert.throws(() => store.importBrowser({
    revision: combined.revision, accounts: [{ ...accounts[0], cash: 10 }], trades: [],
  }, false), { status: 409 });
  assert.deepEqual(store.read(), combined);
});
