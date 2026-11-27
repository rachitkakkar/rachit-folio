export const tickerPattern = /^[A-Z0-9][A-Z0-9.\-^=]{0,19}$/;
export const sharePrecision = 100_000_000;

export function localDate(date = new Date()) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

export function orderedTrades(trades) {
  return [...trades].sort((a, b) => a.date.localeCompare(b.date));
}

const byMarketValue = (a, b) => (b.value ?? -1) - (a.value ?? -1);

export function combinePositionsByTicker(positions) {
  const combined = new Map();
  for (const position of positions) {
    const { symbol, name, price, accountName, shares, value, unrealized } = position;
    const group = combined.get(symbol) ?? {
      key: symbol, symbol, name, price, accountName, brokerages: 0, shareUnits: 0,
      value: null, unrealized: null,
    };
    group.brokerages += 1;
    group.shareUnits += Math.round(shares * sharePrecision);
    if (value != null) group.value = (group.value ?? 0) + value;
    if (unrealized != null) group.unrealized = (group.unrealized ?? 0) + unrealized;
    combined.set(symbol, group);
  }

  return [...combined.values()].map(({ shareUnits, brokerages, ...group }) => ({
    ...group,
    shares: shareUnits / sharePrecision,
    accountName: brokerages === 1 ? group.accountName : `${brokerages} brokerages`,
  })).sort(byMarketValue);
}

export function calculatePortfolio(accounts, trades, quotes = {}) {
  const accountMap = new Map(accounts.map((account) => [account.id, {
    ...account, positions: [], invested: 0, cost: 0, unrealized: 0, realized: 0,
    dividends: 0, missingPrices: 0, missingDividends: 0, dayChange: 0, missingChanges: 0,
  }]));
  const books = new Map();
  const executions = new Map();

  for (const trade of orderedTrades(trades)) {
    const account = accountMap.get(trade.accountId);
    if (!account) throw new Error('Choose an existing brokerage.');
    const key = JSON.stringify([trade.accountId, trade.symbol]);
    const book = books.get(key) ?? { account, symbol: trade.symbol, lots: [], units: 0 };
    books.set(key, book);
    const units = Math.round(trade.shares * sharePrecision);
    const fees = trade.fees ?? 0;
    if (!Number.isSafeInteger(units) || units <= 0 || !Number.isFinite(trade.price) ||
        trade.price < 0 || !Number.isFinite(fees) || fees < 0 ||
        (trade.side !== 'opening' && trade.price === 0)) {
      throw new Error('Enter a valid quantity, price, and fee.');
    }
    const amount = trade.shares * trade.price;
    if (!Number.isFinite(amount + fees)) throw new Error('The transaction amount is too large.');
    if (trade.side !== 'sell') {
      if (!Number.isSafeInteger(book.units + units)) throw new Error('The resulting share quantity is too large.');
      book.lots.push({ units, unitCost: (amount + fees) / units });
      book.units += units;
      executions.set(trade.id, { amount: amount + fees, realized: null });
      continue;
    }
    if (units > book.units) {
      throw new Error(`The ${trade.symbol} sale on ${trade.date} exceeds the shares held at ${account.name} on that date.`);
    }

    let remaining = units;
    let basis = 0;
    while (remaining > 0) {
      const lot = book.lots[0];
      const consumed = Math.min(remaining, lot.units);
      basis += consumed * lot.unitCost;
      lot.units -= consumed;
      remaining -= consumed;
      if (lot.units === 0) book.lots.shift();
    }
    book.units -= units;
    const realized = amount - fees - basis;
    account.realized += realized;
    executions.set(trade.id, { amount: amount - fees, realized });
  }

  const positions = [];
  for (const book of books.values()) {
    if (!book.units) continue;
    const { account, symbol } = book;
    const quote = quotes[symbol];
    const shares = book.units / sharePrecision;
    const cost = book.lots.reduce((total, lot) => total + lot.units * lot.unitCost, 0);
    const price = quote?.price ?? null;
    const value = price == null ? null : price * shares;
    const unrealized = value == null ? null : value - cost;
    const annualDividend = quote?.annualDividend ?? null;
    const dividends = annualDividend == null ? null : annualDividend * shares;
    const position = {
      key: JSON.stringify([account.id, symbol]), symbol, accountId: account.id,
      accountName: account.name, name: quote?.name ?? symbol, shares, cost, price, value,
      unrealized, annualDividend, dividends,
    };
    positions.push(position);
    account.positions.push(position);
    account.cost += cost;
    account.invested += value ?? 0;
    account.unrealized += unrealized ?? 0;
    account.dividends += dividends ?? 0;
    account.missingPrices += Number(value == null);
    account.missingDividends += Number(dividends == null);
    account.dayChange += (quote?.change ?? 0) * shares;
    account.missingChanges += Number(quote?.change == null);
  }

  const totals = { cash: 0, invested: 0, cost: 0, unrealized: 0, realized: 0, dividends: 0,
    missingPrices: 0, missingDividends: 0, dayChange: 0, missingChanges: 0 };
  for (const account of accountMap.values()) {
    account.value = account.invested + account.cash;
    for (const field of Object.keys(totals)) totals[field] += account[field];
  }
  return {
    accounts: [...accountMap.values()],
    positions: positions.sort(byMarketValue),
    executions,
    ...totals,
    value: totals.invested + totals.cash,
  };
}

export const ranges = { '1W': 7, '1M': 30, '3M': 90, '6M': 180, '1Y': 365 };

export function portfolioHistory(trades, quotes, range, now = new Date()) {
  const today = localDate(now);
  const cutoff = localDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - ranges[range]));
  const ledger = orderedTrades(trades);
  const balances = new Map();
  const closes = new Map();
  const events = new Map();
  const symbols = [...new Set(ledger.map((trade) => trade.symbol))];

  for (const symbol of symbols) {
    const eventsByDate = new Map(quotes[symbol]?.history ?? []);
    if (quotes[symbol]?.price != null && quotes[symbol]?.date <= today) {
      eventsByDate.set(quotes[symbol].date, quotes[symbol].price);
    }
    for (const [date, close] of eventsByDate) {
      if (!events.has(date)) events.set(date, []);
      events.get(date).push([symbol, close]);
    }
  }

  let tradeIndex = 0;
  const points = [];
  for (const [date, updates] of [...events].sort(([a], [b]) => a.localeCompare(b))) {
    if (date > today) break;
    for (const [symbol, close] of updates) closes.set(symbol, close);
    while (tradeIndex < ledger.length && ledger[tradeIndex].date <= date) {
      const trade = ledger[tradeIndex++];
      const delta = Math.round(trade.shares * sharePrecision) * (trade.side === 'sell' ? -1 : 1);
      balances.set(trade.symbol, (balances.get(trade.symbol) ?? 0) + delta);
    }
    if (date < cutoff || date < (ledger[0]?.date ?? today)) continue;
    const holdings = [...balances].filter(([, units]) => units > 0);
    if (holdings.some(([symbol]) => !closes.has(symbol))) continue;
    const value = holdings.reduce((sum, [symbol, units]) => sum + units / sharePrecision * closes.get(symbol), 0);
    points.push({ date, value });
  }
  return points;
}
