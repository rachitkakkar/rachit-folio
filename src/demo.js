import { localDate } from './portfolio.js';

const daysAgo = (days) => {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return localDate(date);
};

export const demo = {
  accounts: [
    { id: 'fidelity', name: 'Fidelity', cash: 1250 },
    { id: 'schwab', name: 'Charles Schwab', cash: 690 },
    { id: 'robinhood', name: 'Robinhood', cash: 315.42 },
  ],
  trades: [
    { id: '1', accountId: 'fidelity', symbol: 'VOO', shares: 48, price: 481.32 },
    { id: '2', accountId: 'fidelity', symbol: 'AAPL', shares: 56, price: 192.76 },
    { id: '3', accountId: 'schwab', symbol: 'MSFT', shares: 32, price: 381.45 },
    { id: '4', accountId: 'schwab', symbol: 'SCHD', shares: 280, price: 25.46 },
    { id: '5', accountId: 'robinhood', symbol: 'NVDA', shares: 70, price: 109.54 },
    { id: '6', accountId: 'robinhood', symbol: 'NVDA', shares: 20, price: 148.64, side: 'sell', date: daysAgo(45) },
    { id: '7', accountId: 'schwab', symbol: 'VOO', shares: 16, price: 481.32 },
  ].map((trade) => ({ date: daysAgo(500), side: 'opening', fees: 0, ...trade })),
};

const profile = {
  VOO: ['Vanguard S&P 500 ETF', 541.03, 2.95, 6.71],
  AAPL: ['Apple Inc.', 228.84, 1.42, 1.04],
  MSFT: ['Microsoft Corp.', 426.58, 3.06, 3.32],
  SCHD: ['Schwab U.S. Dividend Equity ETF', 28.46, 0.11, 1.05],
  NVDA: ['NVIDIA Corp.', 153.62, -0.44, 0.04],
};

const anchors = [0.095, 0.075, 0.081, 0.045, 0.065, 0.041, 0.052, 0.012, 0.025, 0];
export const demoQuotes = Object.fromEntries(Object.entries(profile).map(([symbol, details], index) => {
  const [name, price, change, annualDividend] = details;
  const history = Array.from({ length: 381 }, (_, day) => {
    const left = 380 - day;
    const position = day * 9 / 380;
    const anchor = Math.floor(position);
    const longTerm = anchors[anchor] + ((anchors[anchor + 1] ?? 0) - anchors[anchor]) * (position - anchor);
    const drift = Math.min(1, left / 4) * (
      Math.sin(day * 0.72) * 0.005 + Math.cos(day * 1.93) * 0.003 +
      Math.sin(day * 0.11 + index) * 0.004 + Math.cos(day * 0.5) * 0.006
    );
    return [daysAgo(left), price * (1 - longTerm + drift)];
  });
  return [symbol, { symbol, name, price, change, annualDividend, history, date: daysAgo(0) }];
}));
