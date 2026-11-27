import { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Box, Button, ChakraProvider, defaultSystem } from '@chakra-ui/react';
import {
  Activity, ArrowDownLeft, ArrowUpRight, BadgeDollarSign, Building2, ChevronDown,
  CircleHelp, Coins, Layers3, LayoutDashboard, List, Moon, Plus, RefreshCw, Sun, Trash2, TrendingUp, Wallet, X,
} from 'lucide-react';
import { HistoryChart } from './Chart.jsx';
import { Editor } from './Editor.jsx';
import { displayDate, money, percent, quantity, signedMoney } from './format.js';
import { calculatePortfolio, orderedTrades, portfolioHistory } from './portfolio.js';
import { useLocalStorage, useMarket, usePortfolios } from './usePortfolio.js';
import './style.css';

const navigation = [
  ['Overview', LayoutDashboard], ['Holdings', Layers3], ['Transactions', List], ['Dividends', Coins],
];
const accountColors = ['#20775b', '#78b49a', '#c3d8a5', '#849bb4', '#c3ad85', '#9d89a9'];
const symbolThemes = { VOO: 'maroon', MSFT: 'blue', AAPL: 'black', NVDA: 'leaf', SCHD: 'teal' };
const descriptions = {
  Overview: 'All your investments in one place.',
  Holdings: 'See your positions, cost basis, and unrealized gains.',
  Transactions: 'Review your opening holdings and executed buys and sells.',
  Dividends: 'See estimated annual income based on the shares you hold.',
};

function Sidebar({ page, setPage, accounts, selected, setSelected, isDemo, switchMode, addAccount, ready, close, open }) {
  return (
    <aside className={`sidebar ${open ? 'is-open' : ''}`} aria-label="Portfolio navigation">
      <div className="brand">
        <div className="brand-mark"><Layers3 size={22} strokeWidth={2.4} /></div>
        <div><strong>folio<span>.</span></strong><small>PORTFOLIO TRACKER</small></div>
        <button className="mobile-close icon-button" aria-label="Close navigation" onClick={close}><X size={20} /></button>
      </div>
      <nav aria-label="Portfolio">
        <div className="side-label">Workspace</div>
        {navigation.map(([name, Icon]) => (
          <button key={name} className={`nav-item ${page === name ? 'active' : ''}`}
            aria-current={page === name ? 'page' : undefined} onClick={() => { setPage(name); close(); }}>
            <Icon size={18} strokeWidth={1.8} />{name}
          </button>
        ))}
      </nav>
      <div className="side-accounts">
        <div className="side-label side-label-row">Brokerages
          <button className="side-add" aria-label="Add brokerage" disabled={!ready} onClick={() => { close(); addAccount(); }}><Plus size={17} /></button>
        </div>
        {accounts.map((account, index) => (
          <button key={account.id} className={`nav-item account-nav ${selected === account.id ? 'active' : ''}`}
            aria-pressed={selected === account.id} onClick={() => {
              setSelected(selected === account.id ? '' : account.id);
              close();
            }}><span className="account-dot" style={{ background: accountColors[index % accountColors.length] }} />{account.name}</button>
        ))}
        {accounts.length === 0 && <p className="side-empty">No brokerages yet</p>}
      </div>
      <div className="sidebar-footer">
        <div className="workspace-card">
          <div className="workspace-icon">{isDemo ? <CircleHelp size={18} /> : <Wallet size={18} />}</div>
          <div><strong>{isDemo ? 'Demo portfolio' : 'Personal portfolio'}</strong><p>{isDemo ? 'Explore with sample data' : 'Saved to local SQLite'}</p></div>
        </div>
        <button className="switch-button" onClick={() => { close(); switchMode(); }}>
          {isDemo ? 'Open my portfolio' : 'Open demo portfolio'}
        </button>
      </div>
    </aside>
  );
}

function OverviewBanner({ summary, isDemo }) {
  const change = summary.dayChange;
  const previous = summary.invested - change;
  const hasChange = summary.positions.length > 0 && !summary.missingChanges && !summary.missingPrices;
  const changeRate = previous > 0 ? change / previous * 100 : null;
  return (
    <section className="value-banner" aria-label="Portfolio value">
      <div className="value-content">
        <div className="value-label"><Wallet size={17} strokeWidth={1.9} /> Total portfolio value</div>
        <p className="hero-number">{money(summary.value)}</p>
        <div className="value-note">
          {hasChange && <span className={`change-pill ${change < 0 ? 'negative-pill' : ''}`}>
            {change < 0 ? <ArrowDownLeft size={15} /> : <ArrowUpRight size={15} />}
            {signedMoney(change)}{changeRate != null && ` (${change > 0 ? '+' : ''}${percent(changeRate)})`}
          </span>}
          <span>{summary.missingPrices ? `Excludes ${summary.missingPrices} unpriced ${summary.missingPrices === 1 ? 'position' : 'positions'}`
            : hasChange ? (isDemo ? 'Sample daily change' : 'vs. previous close') : 'Holdings and cash combined'}</span>
        </div>
      </div>
      <div className="value-currency">USD</div>
    </section>
  );
}

function Metric({ label, value, sub, icon: Icon, tone }) {
  return (
    <div className="panel metric">
      <div className="metric-label"><span className={`metric-icon ${tone ?? ''}`}><Icon size={18} strokeWidth={1.8} /></span>{label}</div>
      <div className={`metric-value ${tone === 'gain' ? value < 0 ? 'loss' : 'gain' : ''}`}>{tone === 'gain' ? signedMoney(value) : money(value)}</div>
      <div className="metric-sub">{sub}</div>
    </div>
  );
}

function BrokerageAllocation({ accounts, summary, allAccounts, editAccount }) {
  let offset = 0;
  const segments = [];
  const invested = summary.invested;
  const rows = accounts.map((account) => {
    const color = accountColors[allAccounts.findIndex((item) => item.id === account.id) % accountColors.length];
    const weight = invested > 0 ? account.invested / invested * 100 : 0;
    if (weight > 0) {
      segments.push(`${color} ${offset}% ${offset + weight}%`);
      offset += weight;
    }
    return { ...account, weight, color };
  });
  const gradient = segments.length === 1 ? segments[0].split(' ')[0] : segments.length > 1 ? `conic-gradient(${segments.join(',')})` : undefined;
  return (
    <section className="panel allocation-panel" aria-labelledby="allocation-title">
      <div className="panel-heading"><div><h2 id="allocation-title">Allocation</h2><p>Priced holdings by brokerage</p></div><span className="panel-icon"><Building2 size={17} /></span></div>
      <div className="donut" style={{ background: gradient }}>
        <div><strong>{money(invested)}</strong><span>Invested value</span></div>
      </div>
      <div className="allocation-list">
        {rows.map((account) => (
          <button key={account.id} className="allocation-row" onClick={() => editAccount(account)} title={`Edit ${account.name}`}>
            <span className="account-dot" style={{ background: account.color }} />
            <span className="allocation-name">{account.name}</span>
            <strong>{invested > 0 ? percent(Math.round(account.weight)) : '—'}</strong>
          </button>
        ))}
        {!rows.length && <p className="allocation-empty">Add a brokerage to get started.</p>}
      </div>
    </section>
  );
}

function Symbol({ position }) {
  return <div className="symbol-cell"><span className={`symbol-icon ${symbolThemes[position.symbol] ?? ''}`}>{position.symbol.slice(0, 1)}</span>
    <div><strong>{position.symbol}</strong>{position.name !== position.symbol && <small>{position.name}</small>}</div></div>;
}

function Empty({ title, message, action, onAction }) {
  return <div className="empty-state"><Layers3 size={25} /><strong>{title}</strong><p>{message}</p>
    {action && <Button className="button secondary" onClick={onAction}><Plus size={16} />{action}</Button>}</div>;
}

function HoldingsTable({ positions, overview, addHolding, viewAll, removePosition, errors }) {
  const displayed = overview ? positions.slice(0, 5) : positions;
  return (
    <section className="panel table-panel" aria-labelledby="holdings-title">
      <div className="panel-heading"><div><h2 id="holdings-title">{overview ? 'Top holdings' : 'Positions'}</h2>
        <p>{overview ? 'Largest positions by market value' : `${positions.length} open ${positions.length === 1 ? 'position' : 'positions'}`}</p></div>
        {overview && positions.length > 0 ? <Button className="button secondary compact" onClick={viewAll}>View holdings</Button>
          : !overview && <Button className="button secondary compact" onClick={addHolding}><Plus size={16} />Add holding</Button>}
      </div>
      {displayed.length === 0 ? <Empty title="No holdings yet" message="Add shares you already own or record a buy."
        action="Add holding" onAction={addHolding} /> : (
        <div className={`table-scroll ${overview ? 'overview-table' : ''}`}><table>
          <thead><tr><th scope="col">Asset</th><th scope="col">Brokerage</th><th scope="col" className="numeric">Shares</th>
            <th scope="col" className="numeric">Price</th>{!overview && <th scope="col" className="numeric">Cost basis</th>}
            <th scope="col" className="numeric">Market value</th><th scope="col" className="numeric">Unrealized P/L</th>
            {!overview && <th scope="col"><span className="sr-only">Actions</span></th>}</tr></thead>
          <tbody>{displayed.map((position) => (
            <tr key={position.key}>
              <td><Symbol position={position} /></td><td>{position.accountName}</td>
              <td className="numeric">{quantity(position.shares)}</td>
              <td className="numeric" title={errors[position.symbol] ?? undefined}>{money(position.price)}{position.price == null && <small className="quote-note">{errors[position.symbol] ?? 'Awaiting quote'}</small>}</td>
              {!overview && <td className="numeric">{money(position.cost)}</td>}
              <td className="numeric strong">{money(position.value)}</td>
              <td className={`numeric ${position.unrealized == null ? '' : position.unrealized < 0 ? 'loss' : 'gain'}`}>{signedMoney(position.unrealized)}</td>
              {!overview && <td className="row-actions"><button type="button" className="icon-button remove-position"
                aria-label={`Remove ${position.symbol} holding at ${position.accountName}`} title="Remove holding and its transactions"
                onClick={() => removePosition(position)}><Trash2 size={16} /></button></td>}
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </section>
  );
}

function Transactions({ trades, accounts, executions, edit, add }) {
  return (
    <section className="panel table-panel" aria-labelledby="trades-title">
      <div className="panel-heading"><div><h2 id="trades-title">Activity</h2><p>Realized gains use FIFO for each brokerage.</p></div></div>
      {!trades.length ? <Empty title="No transactions yet" message="Record a trade to begin your activity history." action="Record trade" onAction={add} /> :
        <div className="table-scroll"><table>
          <thead><tr><th scope="col">Date</th><th scope="col">Asset</th><th scope="col">Type</th><th scope="col">Brokerage</th>
            <th scope="col" className="numeric">Shares</th><th scope="col" className="numeric">Price</th>
            <th scope="col" className="numeric">Fees</th><th scope="col" className="numeric">Net amount</th>
            <th scope="col" className="numeric">Realized P/L</th><th scope="col"><span className="sr-only">Edit</span></th></tr></thead>
          <tbody>{orderedTrades(trades).reverse().map((trade) => {
            const execution = executions.get(trade.id);
            return <tr key={trade.id}>
              <td>{displayDate(trade.date)}</td><td className="strong">{trade.symbol}</td>
              <td><span className={`trade-type ${trade.side}`}>{trade.side === 'opening' ? 'Opening' : trade.side === 'buy' ? 'Buy' : 'Sell'}</span></td>
              <td>{accounts.find((account) => account.id === trade.accountId)?.name}</td>
              <td className="numeric">{quantity(trade.shares)}</td><td className="numeric">{money(trade.price)}</td>
              <td className="numeric">{money(trade.fees ?? 0)}</td><td className="numeric">{money(execution.amount)}</td>
              <td className={`numeric ${execution.realized == null ? '' : execution.realized < 0 ? 'loss' : 'gain'}`}>{signedMoney(execution.realized)}</td>
              <td><Button className="button secondary compact" aria-label={`Edit ${trade.symbol} ${trade.side} on ${trade.date}`} onClick={() => edit(trade)}>Edit</Button></td>
            </tr>;
          })}</tbody>
        </table></div>}
    </section>
  );
}

function Dividends({ summary }) {
  const positions = [...summary.positions].sort((a, b) => (b.dividends ?? -1) - (a.dividends ?? -1));
  return (
    <>
      <div className="metric-grid dividend-metrics">
        <Metric label="Expected annual income" value={summary.dividends} sub={summary.missingDividends ? `${summary.missingDividends} positions without dividend data` : 'At current share counts'} icon={Coins} />
        <Metric label="Monthly equivalent" value={summary.dividends / 12} sub="Annual estimate divided by 12" icon={BadgeDollarSign} />
      </div>
      <section className="panel table-panel" aria-labelledby="dividends-title">
        <div className="panel-heading"><div><h2 id="dividends-title">Income by holding</h2>
          <p>Uses the indicated annual rate when available, or the past 12 months of distributions. Future payments may vary.</p></div></div>
        {!positions.length ? <Empty title="No dividend estimates yet" message="Add holdings to see their estimated income." /> :
          <div className="table-scroll"><table>
            <thead><tr><th scope="col">Asset</th><th scope="col">Brokerage</th><th scope="col" className="numeric">Shares</th>
              <th scope="col" className="numeric">Annual rate per share</th><th scope="col" className="numeric">Expected annual income</th></tr></thead>
            <tbody>{positions.map((position) => <tr key={position.key}>
              <td><Symbol position={position} /></td><td>{position.accountName}</td>
              <td className="numeric">{quantity(position.shares)}</td><td className="numeric">{money(position.annualDividend)}</td>
              <td className="numeric strong">{money(position.dividends)}</td>
            </tr>)}</tbody>
          </table></div>}
      </section>
    </>
  );
}

function App() {
  const [editor, setEditor] = useState(null);
  const { isDemo, setMode, data, setData, personal } = usePortfolios(Boolean(editor));
  const ready = isDemo || (personal.loaded && !personal.importing);
  const { quotes, status, refresh } = useMarket(isDemo, data.trades);
  const [page, setPage] = useState('Overview');
  const [theme, setTheme] = useLocalStorage('theme', 'light');
  const dark = theme === 'dark';
  const [selected, setSelected] = useState('');
  const [range, setRange] = useState('3M');
  const [menuOpen, setMenuOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const activeAccount = data.accounts.find((account) => account.id === selected);
  const accounts = useMemo(() => activeAccount ? [activeAccount] : data.accounts, [activeAccount, data.accounts]);
  const trades = useMemo(() => activeAccount ? data.trades.filter((trade) => trade.accountId === activeAccount.id) : data.trades,
    [activeAccount, data.trades]);
  const summary = useMemo(() => calculatePortfolio(accounts, trades, quotes), [accounts, trades, quotes]);
  const points = useMemo(() => page === 'Overview' ? portfolioHistory(trades, quotes, range) : [], [page, trades, quotes, range]);

  const addAccount = () => setEditor({ type: 'account' });
  const editAccount = (account) => setEditor({ type: 'account', account });
  const openTrade = (type) => setEditor(data.accounts.length ? { type } : { type: 'account', then: type });
  const visibleSymbols = new Set(trades.map((trade) => trade.symbol));
  const errorCount = Object.keys(status.errors).filter((symbol) => visibleSymbols.has(symbol)).length;
  const updated = [...visibleSymbols].map((symbol) => quotes[symbol]?.fetchedAt ?? 0).reduce((a, b) => Math.max(a, b), 0);
  const quoteLabel = isDemo ? 'Sample data' : !personal.loaded ? 'Local portfolio' : !trades.length ? 'No market data yet'
    : status.loading ? 'Updating prices' : errorCount ? (updated ? 'Some quotes unavailable' : 'Quotes unavailable')
      : updated ? `Prices checked ${new Date(updated).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : 'Waiting for quotes';

  function switchMode() {
    try {
      setMode(isDemo ? 'personal' : 'demo');
      setPage('Overview');
      setSelected('');
      setNotice('');
    } catch {
      setNotice('Could not save your workspace preference. Check browser storage and try again.');
    }
  }

  return (
    <Box className="app-shell" data-theme={theme}>
      {menuOpen && <button className="mobile-scrim" onClick={() => setMenuOpen(false)} aria-label="Close navigation" />}
      <Sidebar page={page} setPage={setPage} accounts={data.accounts} selected={activeAccount?.id ?? ''}
        setSelected={setSelected} isDemo={isDemo} switchMode={switchMode} addAccount={addAccount} ready={ready}
        open={menuOpen} close={() => setMenuOpen(false)} />
      <div className="main-shell">
        <header className="topbar">
          <div className="topbar-context">
            <button className="mobile-menu icon-button" aria-label="Open navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><List size={22} /></button>
            <span className="topbar-label">Portfolio</span><span className="crumb-divider">/</span><strong>{page}</strong>
          </div>
          <div className="topbar-status">
            <span className={`data-status ${isDemo ? 'sample' : errorCount ? 'degraded' : ''}`} role="status"><span />{quoteLabel}</span>
            {!isDemo && trades.length > 0 && <button className="icon-button refresh" disabled={status.loading} onClick={refresh} aria-label="Refresh market prices"><RefreshCw size={16} /></button>}
            <button className="icon-button theme-toggle" type="button" aria-label="Dark mode" aria-pressed={dark}
              title={dark ? 'Switch to light mode' : 'Switch to dark mode'} onClick={() => {
                try {
                  setTheme(dark ? 'light' : 'dark');
                } catch {
                  setNotice('Could not save your theme preference. Check browser storage and try again.');
                }
              }}>{dark ? <Sun size={17} /> : <Moon size={17} />}</button>
          </div>
        </header>
        <main className="main-content">
          <div className="page-heading">
            <div><h1>{page === 'Overview' ? 'Portfolio overview' : page}</h1><p>{descriptions[page]}</p></div>
            <div className="page-actions">
              <label className="account-select"><Building2 size={17} /><span className="sr-only">Filter brokerages</span>
                <select value={activeAccount?.id ?? ''} onChange={(event) => setSelected(event.target.value)}>
                  <option value="">All brokerages</option>
                  {data.accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
                </select><ChevronDown size={15} className="select-chevron" />
              </label>
              <Button className="button primary" disabled={!ready} onClick={() => openTrade('trade')}><Plus size={18} />Record trade</Button>
            </div>
          </div>

          {notice && <p className="form-error" role="alert">{notice}</p>}
          {!isDemo && personal.problem && (
            <section className="panel onboarding"><div><h2>Local database unavailable</h2>
              <p role="alert">{personal.problem}</p></div>
              <Button className="button secondary" onClick={personal.retry}>Retry connection</Button></section>
          )}
          {!isDemo && !personal.loaded && !personal.problem && <p className="loading-message" role="status">Loading portfolio from SQLite…</p>}
          {!isDemo && personal.loaded && personal.legacy && (
            <section className="panel onboarding">
              <div><h2>Import previous browser data</h2><p>Folio found an older portfolio in this browser. Import it to add compatible records to SQLite.</p>
                {personal.importError && <p className="form-error" role="alert">{personal.importError}</p>}</div>
              <Button className="button secondary" disabled={personal.importing} onClick={personal.importLegacy}>
                {personal.importing ? 'Importing…' : 'Import browser portfolio'}</Button></section>
          )}
          {!isDemo && ready && data.accounts.length === 0 && (
            <section className="panel onboarding"><div><h2>Add your first brokerage</h2><p>Enter the account’s cash balance, then add shares you already own.</p></div>
              <Button className="button secondary" onClick={addAccount}><Plus size={17} />Add brokerage</Button></section>
          )}
          {ready && page === 'Overview' && (
            <>
              <OverviewBanner summary={summary} isDemo={isDemo} />
              <div className="metric-grid">
                <Metric label="Cash balance" value={summary.cash} sub="Across selected accounts" icon={Wallet} />
                <Metric label="Unrealized P/L" value={summary.unrealized} sub={summary.missingPrices ? 'Priced positions only' : 'Open positions'} icon={TrendingUp} tone="gain" />
                <Metric label="Realized P/L" value={summary.realized} sub="Closed shares · FIFO" icon={Activity} tone="gain" />
                <Metric label="Expected dividends" value={summary.dividends} sub={summary.missingDividends ? 'Annual estimate · partial data' : 'Estimated annual income'} icon={Coins} />
              </div>
              <div className="chart-grid">
                <HistoryChart points={points} range={range} setRange={setRange} theme={theme} />
                <BrokerageAllocation accounts={summary.accounts} summary={summary} allAccounts={data.accounts} editAccount={editAccount} />
              </div>
            </>
          )}
          {activeAccount && <div className="account-summary"><span><strong>{activeAccount.name}</strong> · {money(activeAccount.cash)} cash</span>
            <Button className="button secondary compact" onClick={() => editAccount(activeAccount)}>Edit brokerage</Button></div>}
          {ready && (page === 'Overview' || page === 'Holdings') &&
            <HoldingsTable positions={summary.positions} overview={page === 'Overview'} errors={isDemo ? {} : status.errors}
              addHolding={() => openTrade('opening')} viewAll={() => setPage('Holdings')}
              removePosition={(position) => setEditor({ type: 'position', position })} />}
          {ready && page === 'Transactions' && <Transactions trades={trades} accounts={accounts} executions={summary.executions}
            edit={(trade) => setEditor({ type: 'trade', trade })} add={() => openTrade('trade')} />}
          {ready && page === 'Dividends' && <Dividends summary={summary} />}
          <footer className="main-footer">{isDemo ? 'Demo values are illustrative.' : 'Market data from Yahoo Finance. Quotes may be delayed.'}</footer>
        </main>
      </div>
      {editor && <Editor key={editor.type} editor={editor} data={data} activeAccount={activeAccount?.id}
        close={() => setEditor(null)} save={async (next) => {
          await setData(next);
          if (editor.then) setEditor({ type: editor.then });
          else setEditor(null);
        }} />}
    </Box>
  );
}

createRoot(document.getElementById('root')).render(<ChakraProvider value={defaultSystem}><App /></ChakraProvider>);
