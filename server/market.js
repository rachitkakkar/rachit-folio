import YahooFinance from 'yahoo-finance2';
import { tickerPattern } from '../src/portfolio.js';

const yahoo = new YahooFinance({ suppressNotices: ['yahooSurvey'] });
const cache = new Map();
const pending = new Map();
const freshFor = 60_000;
const historyFor = 60 * 60_000;
const dateString = (date) => new Date(date).toISOString().slice(0, 10);
const positive = (value) => Number.isFinite(value) && value > 0;
const nonnegative = (value) => Number.isFinite(value) && value >= 0;

async function refresh(symbol) {
  const now = Date.now();
  const previous = cache.get(symbol);
  const period1 = new Date(now - 380 * 86_400_000);
  const [quoteResult, chartResult] = await Promise.allSettled([
    yahoo.quote(symbol, {}, { fetchOptions: { signal: AbortSignal.timeout(12_000) } }),
    previous?.historyUpdatedAt && now - previous.historyUpdatedAt < historyFor
      ? null
      : yahoo.chart(symbol, { period1, interval: '1d', events: 'div' }, {
          fetchOptions: { signal: AbortSignal.timeout(12_000) },
        }),
  ]);
  const quote = quoteResult.value;
  const chart = chartResult.value;
  const currency = quote?.currency ?? chart?.meta.currency ?? previous?.currency;
  if (currency && currency !== 'USD') throw new Error('This symbol is priced in a currency other than USD.');
  if (!currency) throw new Error('Market data unavailable for this symbol.');

  const history = chart
    ? chart.quotes.filter((row) => positive(row.close)).map((row) => [dateString(row.date), row.close])
    : previous?.history ?? [];
  const rate = quote?.dividendRate;
  const trailingRate = quote?.trailingAnnualDividendRate;
  const cutoff = dateString(now - 365 * 86_400_000);
  const trailingSum = chart?.events?.dividends
    ?.filter((item) => dateString(item.date) >= cutoff)
    .reduce((sum, item) => sum + item.amount, 0) ?? 0;
  const annualDividend = nonnegative(rate) ? rate : nonnegative(trailingRate) ? trailingRate
    : chart ? trailingSum : previous?.annualDividend ?? null;
  const price = quote?.regularMarketPrice ?? chart?.meta.regularMarketPrice;
  const timestamp = quote?.regularMarketTime ?? chart?.meta.regularMarketTime;
  if (!positive(price) || !timestamp) throw new Error('No current USD quote is available.');

  const date = dateString(timestamp);
  const priorClose = history.findLast(([day]) => day < date)?.[1];
  const change = quote?.regularMarketChange ?? (priorClose == null ? null : price - priorClose);
  const result = {
    symbol, currency, name: quote?.shortName ?? chart?.meta.shortName ?? previous?.name ?? symbol,
    price, date, time: new Date(timestamp).toISOString(), change, annualDividend, history,
    fetchedAt: now, historyUpdatedAt: chart ? now : previous?.historyUpdatedAt ?? null,
  };
  cache.set(symbol, result);
  return result;
}

function getQuote(symbol) {
  const previous = cache.get(symbol);
  if (previous && Date.now() - previous.fetchedAt < freshFor) return previous;
  if (!pending.has(symbol)) pending.set(symbol, refresh(symbol).finally(() => pending.delete(symbol)));
  return pending.get(symbol);
}

export async function marketMiddleware(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const symbols = [...new Set((url.searchParams.get('symbols') ?? '').split(',').filter(Boolean))];
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET' || symbols.length > 12 || symbols.some((symbol) => !tickerPattern.test(symbol))) {
    res.statusCode = 400;
    res.end(JSON.stringify({ error: 'Request up to 12 valid symbols at a time.' }));
    return;
  }
  const settled = await Promise.allSettled(symbols.map(getQuote));
  const quotes = Object.create(null);
  const errors = Object.create(null);
  for (const [index, result] of settled.entries()) {
    const symbol = symbols[index];
    if (result.status === 'fulfilled') quotes[symbol] = result.value;
    else {
      if (cache.has(symbol)) quotes[symbol] = cache.get(symbol);
      errors[symbol] = result.reason?.message?.includes('other than USD')
        ? result.reason.message : 'Quote unavailable. Check the ticker or try again.';
    }
  }
  res.end(JSON.stringify({ quotes, errors }));
}
