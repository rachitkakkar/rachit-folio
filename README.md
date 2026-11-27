# Folio

Folio is a local investment dashboard for USD stocks and ETFs. Enter positions you already own, record trades as you make them, and see your holdings and cash across brokerages in one place. Personal portfolio records are saved to SQLite so different browsers and profiles on the same computer open the same ledger.

![Light-mode Folio dashboard with demo portfolio value, cash, FIFO gains, dividend estimates, a history chart, and the interactive ticker allocation](docs/screenshots/overview.png)

## Run locally

Use Node.js 22.13 or newer on the Node 22 line, or Node.js 24 or newer.

```sh
npm ci
npm run dev
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173). On a clean installation Folio opens with a sample portfolio. Select **Open my portfolio** in the sidebar when you’re ready to enter your accounts. A fresh browser opens an existing SQLite portfolio automatically. Each browser remembers which workspace you last selected, so use **Open my portfolio** if you previously chose the demo in that browser.

For the built version, stop the dev server and run the following commands. Both server modes use the same database and port by default.

```sh
npm run build
npm run preview
```

## Using Folio

1. Select **Add brokerage** and name the account. You can track several accounts at the same institution by giving them distinct names, such as “Fidelity Roth IRA” and “Fidelity taxable.” Enter the account’s current cash balance in USD.
2. Open **Holdings** and choose **Add holding** to enter a ticker, quantity, date, and average cost. Enter each original lot separately with its acquisition date and per-share cost if you want FIFO to distinguish those lots.
3. Select **Record trade** to enter an executed buy or sell. Pick the brokerage and enter the execution date, ticker, shares, price per share, and any fees. Update the brokerage’s cash balance separately when it changes after trades, transfers, or distributions.
4. Use **All brokerages** or select an individual account from the sidebar. The selection applies to the overview, positions, trades, and dividend estimates. Open **Edit brokerage** from the account summary to change its name or cash balance.
5. Use the moon or sun in the header to switch theme. On smaller screens, open the sidebar with the menu button in the header.

### Dashboard and holdings

| View | What it shows |
| --- | --- |
| **Overview** | Combined portfolio value, cash, unrealized and realized P/L, annual dividend estimate, holdings history, allocation by ticker or brokerage, and the largest open positions. |
| **Holdings** | Open positions by account and ticker, fractional shares, recent quoted price, remaining FIFO cost basis, market value, and unrealized P/L. |
| **Transactions** | Opening lots, buys, and sells, including fees, net amount, and realized P/L for each sale. |
| **Dividends** | Annual and monthly estimates for current holdings, plus the annual dividend rate per share and expected income by position. |

Total portfolio value combines priced positions with the latest entered cash balances. Unpriced securities are flagged and excluded from market value and unrealized P/L until a quote is available. The daily change compares priced holdings with the previous close and uses invested value as the percentage base. The allocation chart uses priced holdings and excludes cash. Choose **Ticker** or **Brokerage**, then hover over a slice or its legend row to preview its market value and weight. Click or tap a slice, or activate a legend button with the keyboard, to keep it selected.

Under **Top holdings**, select **Combine tickers** to group shares, market value, and unrealized P/L for each ticker across the selected brokerages. The ranking uses the combined market value, and the **Holdings** page keeps the individual brokerage positions.

The **Holdings value** chart offers 1-week to 1-year views. It reconstructs holdings using the ledger and available daily prices, so buys and sells affect the line. Cash is excluded. The chart measures the value of the securities held on each date. Older data, splits, and other corporate actions can require manual reconciliation.

### FIFO and transaction history

Folio consumes the oldest open lot for the same brokerage and ticker first. Acquisition fees increase cost basis, and sale fees reduce proceeds. If you bought 10 shares at $20 with a $2 fee, then sold 4 shares at $30 with a $1 fee, the sold shares carry $80.80 of cost basis and $119.00 of net proceeds. Folio records **$38.20** in realized P/L and leaves the other six shares open.

Trades replay in execution-date order, with entry order as the tie-breaker on the same date. A save that would leave a sale without enough shares on its execution date is rejected, including when an older lot is edited or removed.

![Transactions in demo mode showing opening lots, an NVDA sale, fees, and realized gain](docs/screenshots/transactions.png)

### Dividend estimates

Folio multiplies the current number of shares by the indicated annual dividend rate when available. The fallback uses the trailing annual rate or the sum of distributions reported over the past 12 months. The monthly equivalent divides the annual estimate by 12. It describes average monthly income, and actual payment amounts and dates can vary. Positions with unavailable rates are identified separately from positions with a zero rate.

![Dark-mode dividend view showing annual income, monthly equivalent, and income by holding](docs/screenshots/dividends-dark.png)

### Editing and deleting records

| Action | Where to find it | Effect |
| --- | --- | --- |
| **Remove a transaction** | **Transactions → Edit → Remove** | Deletes a single opening lot, buy, or sell and recalculates positions and realized P/L. |
| **Remove a holding** | Trash icon on its row under **Holdings** | Deletes the entire transaction history for that ticker at that brokerage, including its realized P/L. The same ticker at other brokerages is preserved. |
| **Remove a brokerage** | Select the account, then **Edit brokerage → Remove** | Deletes the account, its cash balance, and all of its transactions. |

Each action asks for confirmation. Use **Record trade → Sell** when shares were actually sold and you want the transaction and realized gain or loss to remain in the history.

![Confirmation dialog for removing an Apple holding and its transaction history from the demo Fidelity account](docs/screenshots/remove-holding.png)

## Storage, migration, and backups

- The server creates **`.folio/portfolio.sqlite`** in the checkout when the portfolio API is first used. Git ignores the entire `.folio/` directory. The database lives on the computer that runs Folio, so different browsers share it when they connect to that server. Folio has a single personal portfolio per database and runs on the loopback interface.
- If you used the earlier browser-only version, open Folio at the **same address and port in the original browser profile**. A new database imports that browser’s old personal portfolio automatically. When a database already has records, select **Import browser portfolio** in the personal view to merge compatible entries. Entries with the same ID and different details are flagged, and the original browser data remains available. Repeat in each profile that has a separate old portfolio.
- Demo edits, the workspace selection, the theme, and the last available quote cache remain browser-local. The SQLite database contains brokerage and trade records, plus the metadata used for saves and migration. Clearing browser storage after migration leaves the SQLite portfolio intact.
- To back up the database, stop any Folio servers using it and copy `.folio/portfolio.sqlite` to a private location. To restore a copy, stop the servers, back up the current file, put the saved file in its place, then restart and reload Folio. Set `FOLIO_DB_PATH` in the shell if you want a different database file. Place it outside served folders and version control.

For example, this launches a separate workspace for trying changes against an empty database.

```sh
FOLIO_DB_PATH=/tmp/folio-example.sqlite npm run dev -- --port 4193
```

## Technical architecture

```mermaid
flowchart LR
    Browser["React / Chakra UI"] <-->|"Portfolio JSON"| Server["Vite + local Node middleware"]
    Browser <-->|"Theme, demo, quote cache"| Local["Browser storage"]
    Browser <-->|"Quotes and daily closes"| Server
    Server <-->|"Prepared statements and transactions"| SQLite[("SQLite")]
    Server <-->|"Ticker requests"| Yahoo["Yahoo Finance"]
```

### Frontend and calculation model

React renders the four portfolio views and owns the editor state. Chakra UI provides buttons, inputs, and layout primitives. CSS defines the responsive layout and theme tokens, Lucide supplies icons, and the history chart draws on Canvas. The app uses native modal dialogs for editing and deletion confirmation.

[`src/portfolio.js`](src/portfolio.js) is the shared calculation module. The browser derives positions, available market values, lot basis, realized gains, and dividend estimates from the ledger and quotes. The server runs the same FIFO validation before committing edits so a malformed or stale client cannot leave a ledger with negative positions. Share quantities are represented as integer units of one hundred-millionth of a share for lot consumption and storage. Dollar calculations use floating-point values and the UI rounds displayed dollar amounts to cents.

### Local server and API

Vite serves the frontend and installs the same Node middleware in dev and preview. The frontend uses same-origin JSON requests. Portfolio responses carry `Cache-Control: no-store`. The portfolio API checks the loopback host and browser origin, and Vite excludes the database from its served files.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/portfolio` | Return `{ revision, accounts, trades }` from a consistent database read. |
| `PUT` | `/api/portfolio` | Validate and save the edited snapshot with its current revision. Creates, edits, and deletes all use this operation. |
| `POST` | `/api/portfolio/import` | Import legacy browser records by stable ID using the same revision check. Automatic imports additionally require a fresh database. |
| `GET` | `/api/market?symbols=VOO,AAPL` | Return recent quotes, dividend rates, daily closes, and per-symbol errors. Requests accept up to 12 tickers. |

A personal workspace reloads from the server on startup and when its browser regains focus. A visible tab also checks every 15 seconds while its editor is closed. The revision attached to each edit guards against overwriting a newer save. If another browser saves first, the editor keeps the entered fields and shows a conflict. Close and reopen it to work from the new snapshot.

### SQLite schema and transaction boundaries

The storage layer uses Node’s built-in `node:sqlite` driver with prepared statements, foreign keys enabled, and a short busy timeout. SQLite runs inside the same Node process as the middleware.

| Table | Fields and role |
| --- | --- |
| `accounts` | Stable ID, display sequence, name, and current cash balance. |
| `trades` | Stable ID, entry sequence, account foreign key, ticker, side, execution date, integer share units, price, and fees. |
| `portfolio_state` | A single row stores the revision of the ledger. |
| `browser_imports` | A fingerprint identifies a completed import so retrying an old browser copy cannot restore rows deleted after that import. |

[`server/portfolio-store.js`](server/portfolio-store.js) validates the submitted records before replacement. An immediate SQLite transaction checks the expected revision, replaces the ledger and accounts, and increments the revision together. Readers see a complete revision, and a failed save leaves the previous one intact. Positions, chart points, and P/L are computed from the inputs when needed.

### Quotes and history

The Node middleware calls Yahoo Finance through the unofficial `yahoo-finance2` client. It requests only ticker symbols from the ledger, so brokerage names, trading activity, costs, and balances stay local. The browser polls for prices every minute while visible and offers a manual refresh. The server deduplicates in-flight requests for the same ticker and caches fresh quotes for one minute and historical data for one hour. If a request fails, Folio can reuse the last available value and show a failed-update status. Quotes can be delayed, especially outside regular market hours.

### Source map

| Path | Responsibility |
| --- | --- |
| [`src/main.jsx`](src/main.jsx) | Dashboard, brokerage filter, overview metrics, and the holdings, transactions, and dividends views. |
| [`src/Editor.jsx`](src/Editor.jsx) | Brokerage and transaction entry, validation feedback, and deletion dialogs. |
| [`src/Chart.jsx`](src/Chart.jsx) | Holdings history canvas, date ranges, and hover values. |
| [`src/AllocationChart.jsx`](src/AllocationChart.jsx) | Interactive allocation by ticker or brokerage. |
| [`src/usePersonalPortfolio.js`](src/usePersonalPortfolio.js) | SQLite API client, refresh lifecycle, and browser migration. |
| [`src/usePortfolio.js`](src/usePortfolio.js) | Demo and theme storage, quote polling, and browser quote cache. |
| [`server/portfolio-api.js`](server/portfolio-api.js) and [`server/portfolio-store.js`](server/portfolio-store.js) | Request handlers, migrations from browser storage, and transactional SQLite persistence. |
| [`server/market.js`](server/market.js) | Quote and history retrieval, server-side cache, and per-symbol error handling. |

### Testing

```sh
npm test
npm run build
```

The Node test runner covers FIFO, fees and fractional shares, missing quote handling, chart reconstruction, SQLite round-trips, stale-write rejection, deletion validation, and migration retries and conflicts. The screenshots show Folio’s built-in demo portfolio with illustrative data.

### Stack references

- [React documentation](https://react.dev/)
- [Chakra UI with Vite](https://chakra-ui.com/docs/get-started/frameworks/vite)
- [Vite plugin API](https://vite.dev/guide/api-plugin.html)
- [Node.js SQLite API](https://nodejs.org/api/sqlite.html)
- [Yahoo Finance client](https://github.com/gadicc/yahoo-finance2)
