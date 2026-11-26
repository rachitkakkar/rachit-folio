import { useEffect, useRef, useState } from 'react';
import { Button, Input, Box } from '@chakra-ui/react';
import { X } from 'lucide-react';
import { calculatePortfolio, localDate, tickerPattern } from './portfolio.js';

function Field({ label, hint, children }) {
  return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}

export function Editor({ editor, data, save, close, activeAccount }) {
  const dialog = useRef(null);
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState(false);
  const account = editor.account;
  const existing = editor.trade;
  const editingAccount = editor.type === 'account';
  const [side, setSide] = useState(existing?.side ?? (editor.type === 'opening' ? 'opening' : 'buy'));
  const opening = side === 'opening';
  const title = editingAccount ? (account ? 'Edit brokerage' : 'Add brokerage')
    : (existing ? 'Edit transaction' : opening ? 'Add holding' : 'Record trade');

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  function submit(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const read = (name) => String(fields.get(name) ?? '').trim();
    try {
      if (editingAccount) {
        const name = read('name');
        const cash = Number(read('cash'));
        if (!name || !Number.isFinite(cash)) throw new Error('Enter a brokerage name and a valid cash balance.');
        const next = { id: account?.id ?? crypto.randomUUID(), name, cash };
        const accounts = account ? data.accounts.map((item) => item.id === account.id ? next : item)
          : [...data.accounts, next];
        save({ ...data, accounts });
        return;
      }

      const symbol = read('symbol').toUpperCase();
      const date = read('date');
      const shares = Number(read('shares'));
      if (!tickerPattern.test(symbol)) throw new Error('Enter a ticker such as VOO, AAPL, or BRK-B.');
      if (!date || date > localDate()) throw new Error('Enter a date on or before today.');
      if (!/^\d+(\.\d{1,8})?$/.test(read('shares')) && !/^\.\d{1,8}$/.test(read('shares'))) {
        throw new Error('Enter a share quantity with up to eight decimal places.');
      }
      const next = { id: existing?.id ?? crypto.randomUUID(), accountId: read('account'),
        symbol, date, shares, side, price: Number(read('price')), fees: Number(read('fees')) };
      const trades = existing ? data.trades.map((item) => item.id === existing.id ? next : item)
        : [...data.trades, next];
      calculatePortfolio(data.accounts, trades);
      save({ ...data, trades });
    } catch (failure) {
      setError(failure.message);
    }
  }

  function remove() {
    try {
      if (editingAccount) {
        save({ ...data, accounts: data.accounts.filter((item) => item.id !== account.id) });
        return;
      }
      const trades = data.trades.filter((item) => item.id !== existing.id);
      calculatePortfolio(data.accounts, trades);
      save({ ...data, trades });
    } catch (failure) {
      setRemoving(false);
      setError(failure.message);
    }
  }

  return (
    <dialog className="editor" ref={dialog} onCancel={(event) => { event.preventDefault(); close(); }}
      onClick={(event) => { if (event.target === dialog.current) close(); }} aria-labelledby="editor-title">
      <Box className="editor-body">
        <div className="editor-heading">
          <div><h2 id="editor-title">{title}</h2><p>{editingAccount ? 'Track an account and its current cash balance.'
            : opening ? 'Enter a starting position and its cost basis.' : 'Log an executed buy or sell for this account.'}</p></div>
          <button type="button" className="icon-button" aria-label="Close" onClick={close}><X size={20} /></button>
        </div>
        {removing ? (
          <div className="delete-confirm">
            <p>Remove this {editingAccount ? 'brokerage' : 'transaction'} from your portfolio?</p>
            <div className="editor-actions">
              <Button className="button secondary" onClick={() => setRemoving(false)}>Keep it</Button>
              <Button className="button danger" onClick={remove}>Remove</Button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit}>
            {editingAccount ? (
              <>
                <Field label="Brokerage or account name"><Input name="name" maxLength={60} required defaultValue={account?.name} placeholder="e.g. Fidelity Roth IRA" /></Field>
                <Field label="Current cash balance (USD)" hint="Update this balance separately after trades or transfers.">
                  <Input name="cash" type="number" step="0.01" required defaultValue={account?.cash ?? 0} />
                </Field>
              </>
            ) : (
              <>
                <div className="form-grid">
                  <Field label="Brokerage"><select required name="account" defaultValue={existing?.accountId ?? activeAccount ?? data.accounts[0]?.id}>
                    {data.accounts.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select></Field>
                  <Field label="Transaction type"><select value={side} onChange={(event) => setSide(event.target.value)}>
                    <option value="opening">Opening holding</option><option value="buy">Buy</option><option value="sell">Sell</option>
                  </select></Field>
                  <Field label="Ticker"><Input name="symbol" required maxLength={20} defaultValue={existing?.symbol} placeholder="e.g. AAPL" className="ticker-input" /></Field>
                  <Field label="Date"><Input name="date" type="date" max={localDate()} defaultValue={existing?.date ?? localDate()} required /></Field>
                  <Field label="Shares"><Input name="shares" type="number" step="any" min="0.00000001" defaultValue={existing?.shares} required placeholder="0" /></Field>
                  <Field label={opening ? 'Average cost per share (USD)' : 'Execution price per share (USD)'}>
                    <Input name="price" type="number" step="any" min={opening ? '0' : '0.00000001'} defaultValue={existing?.price} required placeholder="0.00" />
                  </Field>
                </div>
                {!opening && <Field label="Fees (USD)"><Input name="fees" type="number" step="0.01" min="0" defaultValue={existing?.fees ?? 0} /></Field>}
                {opening && <p className="field-hint">Enter separate opening holdings for each original lot when you need exact FIFO cost basis.</p>}
              </>
            )}
            {error && <p className="form-error" role="alert">{error}</p>}
            <div className="editor-actions">
              {(existing || (account && !data.trades.some((trade) => trade.accountId === account.id))) &&
                <Button type="button" className="button text-danger" onClick={() => setRemoving(true)}>Remove</Button>}
              <Button type="button" className="button secondary" onClick={close}>Cancel</Button>
              <Button type="submit" className="button primary">{editingAccount ? 'Save brokerage' : 'Save transaction'}</Button>
            </div>
          </form>
        )}
      </Box>
    </dialog>
  );
}
