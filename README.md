# Folio

Folio is a local portfolio dashboard for tracking USD stocks and ETFs across brokerages.

## Run locally

Requires Node.js 22.12+ and npm.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. Select **Open my portfolio** in the sidebar, add a brokerage, and use **Add holding** to enter shares and their cost basis. Use **Record trade** for executed buys and sells. Select any brokerage from the sidebar or filter to see its figures. Click the moon or sun in the header to change the appearance.

Your holdings, trades, and cash balances live in your browser storage for that URL and browser profile. The demo and personal portfolios have separate records. Keep using the same address and port to access your data. Clearing site storage erases it. The local server sends ticker symbols to Yahoo Finance to request market data.

- **Portfolio value** adds the most recent available prices for open positions and the current cash balance you entered per account. Update cash when it changes after trades or transfers.
- **Realized gain or loss** uses first-in, first-out (FIFO) within each brokerage and ticker, including buy and sell fees. Enter opening lots separately with their acquisition dates for accurate FIFO. Same-day trades are processed in entry order.
- **Holdings history** reconstructs the market value of your holdings using your ledger and daily closing prices. It excludes cash and can move when you buy or sell. Splits and other corporate actions may require manual reconciliation.
- **Dividends** use the indicated annual rate when available, with trailing 12-month distributions as a fallback. The monthly equivalent is the annual estimate divided by 12.
- **Market data** refreshes every minute while the tab is visible. Quotes from the unofficial Yahoo Finance feed may be delayed or unavailable. Folio retains the last available quote and indicates failed updates and unpriced holdings.

```sh
npm test
npm run build
npm run preview
```

The preview command serves the build and the local market-data endpoint.
