import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { calculatePortfolio, localDate, sharePrecision, tickerPattern } from '../src/portfolio.js';

export class PortfolioError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function invalid(message) {
  throw new PortfolioError(422, message);
}

const validId = (id) => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(id);
const validDate = (date) => {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(date);
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === date && date <= localDate();
};

function normalize(snapshot) {
  if (!Array.isArray(snapshot?.accounts) || !Array.isArray(snapshot?.trades)) {
    invalid('Provide a portfolio with accounts and transactions.');
  }
  const accountIds = new Set();
  const accounts = snapshot.accounts.map((account) => {
    const { id, name, cash } = account ?? {};
    const label = typeof name === 'string' ? name.trim() : '';
    if (!validId(id) || accountIds.has(id) || !label || label.length > 60 || !Number.isFinite(cash)) {
      invalid('Each brokerage needs a unique ID, a name, and a valid cash balance.');
    }
    accountIds.add(id);
    return { id, name: label, cash };
  });
  const tradeIds = new Set();
  const trades = snapshot.trades.map((trade) => {
    const { id, accountId, symbol, side, date, shares, price, fees = 0 } = trade ?? {};
    const units = Math.round(shares * sharePrecision);
    if (!validId(id) || tradeIds.has(id) || !accountIds.has(accountId) ||
        typeof symbol !== 'string' || !tickerPattern.test(symbol) || !validDate(date) ||
        !['opening', 'buy', 'sell'].includes(side) || !Number.isSafeInteger(units) || units <= 0 ||
        units / sharePrecision !== shares || !Number.isFinite(price) || !Number.isFinite(fees)) {
      invalid('Each transaction needs a unique ID, an existing brokerage, a valid ticker, date, quantity, price, and fee.');
    }
    tradeIds.add(id);
    return { id, accountId, symbol, side, date, shares, price, fees };
  });
  try {
    calculatePortfolio(accounts, trades);
  } catch (error) {
    invalid(error.message);
  }
  return { accounts, trades };
}

function mergeRecords(current, previous) {
  const records = new Map(current.map((record) => [record.id, record]));
  for (const record of previous) {
    if (records.has(record.id)) {
      const existing = records.get(record.id);
      if (Object.entries(record).some(([key, value]) => existing[key] !== value)) {
        throw new PortfolioError(409, 'A saved brokerage or transaction has different details in this browser. The database and browser copy were both preserved.');
      }
    } else {
      records.set(record.id, record);
    }
  }
  return [...records.values()];
}

export function openPortfolioStore(filename) {
  if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(filename);
  try {
    db.exec(`
      PRAGMA busy_timeout = 3000;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS portfolio_state (
        singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
        revision INTEGER NOT NULL CHECK (revision >= 0)
      ) STRICT;
      INSERT INTO portfolio_state VALUES (1, 0) ON CONFLICT DO NOTHING;
      CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY,
        sequence INTEGER NOT NULL UNIQUE,
        name TEXT NOT NULL,
        cash REAL NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS trades (
        id TEXT PRIMARY KEY,
        sequence INTEGER NOT NULL UNIQUE,
        account_id TEXT NOT NULL REFERENCES accounts(id),
        symbol TEXT NOT NULL,
        side TEXT NOT NULL CHECK (side IN ('opening', 'buy', 'sell')),
        date TEXT NOT NULL,
        share_units INTEGER NOT NULL CHECK (share_units > 0),
        price REAL NOT NULL CHECK (price >= 0),
        fees REAL NOT NULL CHECK (fees >= 0)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS browser_imports (
        fingerprint TEXT PRIMARY KEY
      ) STRICT;
    `);
  } catch (error) {
    db.close();
    throw error;
  }

  const accountRows = db.prepare('SELECT id, name, cash FROM accounts ORDER BY sequence');
  const tradeRows = db.prepare(`
    SELECT id, account_id AS accountId, symbol, side, date, share_units, price, fees
    FROM trades ORDER BY sequence
  `);
  const portfolioState = db.prepare('SELECT revision FROM portfolio_state WHERE singleton = 1');
  const insertAccount = db.prepare('INSERT INTO accounts (id, sequence, name, cash) VALUES (?, ?, ?, ?)');
  const insertTrade = db.prepare(`
    INSERT INTO trades (id, sequence, account_id, symbol, side, date, share_units, price, fees)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const imported = db.prepare('SELECT 1 FROM browser_imports WHERE fingerprint = ?');
  const markImported = db.prepare('INSERT INTO browser_imports (fingerprint) VALUES (?)');

  function transaction(mode, operation) {
    db.exec(mode);
    try {
      const result = operation();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function read() {
    return {
      revision: portfolioState.get().revision,
      accounts: accountRows.all().map((account) => ({ ...account })),
      trades: tradeRows.all().map(({ share_units, ...trade }) => ({
        ...trade, shares: share_units / sharePrecision,
      })),
    };
  }

  function assertRevision(revision, current) {
    if (!Number.isSafeInteger(revision) || revision < 0) invalid('Provide a valid portfolio revision.');
    if (revision !== current.revision) {
      throw new PortfolioError(409, 'Another browser changed this portfolio. Close and reopen the editor to load the latest records.');
    }
  }

  function replace({ accounts, trades }) {
    db.exec('DELETE FROM trades; DELETE FROM accounts;');
    accounts.forEach(({ id, name, cash }, index) => insertAccount.run(id, index, name, cash));
    trades.forEach(({ id, accountId, symbol, side, date, shares, price, fees }, index) => {
      insertTrade.run(id, index, accountId, symbol, side, date, Math.round(shares * sharePrecision), price, fees);
    });
    db.exec('UPDATE portfolio_state SET revision = revision + 1 WHERE singleton = 1;');
    return read();
  }

  return {
    read: () => transaction('BEGIN', read),
    save(snapshot) {
      const portfolio = normalize(snapshot);
      return transaction('BEGIN IMMEDIATE', () => {
        assertRevision(snapshot.revision, portfolioState.get());
        return replace(portfolio);
      });
    },
    importBrowser(snapshot, requireEmpty) {
      const previous = normalize(snapshot);
      const fingerprint = createHash('sha256').update(JSON.stringify(previous)).digest('hex');
      return transaction('BEGIN IMMEDIATE', () => {
        const current = read();
        if (imported.get(fingerprint)) return current;
        assertRevision(snapshot.revision, current);
        if (requireEmpty && current.revision !== 0) {
          throw new PortfolioError(409, 'A portfolio already exists. Review the browser import before merging it.');
        }
        const combined = normalize({
          accounts: mergeRecords(current.accounts, previous.accounts),
          trades: mergeRecords(current.trades, previous.trades),
        });
        const saved = replace(combined);
        markImported.run(fingerprint);
        return saved;
      });
    },
    close: () => db.close(),
  };
}
