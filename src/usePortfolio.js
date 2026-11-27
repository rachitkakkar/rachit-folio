import { useCallback, useEffect, useRef, useState } from 'react';
import { demo, demoQuotes } from './demo.js';
import { usePersonalPortfolio } from './usePersonalPortfolio.js';

export function useLocalStorage(key, initial) {
  const [value, setValue] = useState(() => {
    try {
      const stored = localStorage.getItem(`folio.v1.${key}`);
      if (stored != null) return JSON.parse(stored);
    } catch {
      // Use the initial value if storage cannot be read.
    }
    return initial;
  });
  function update(next) {
    localStorage.setItem(`folio.v1.${key}`, JSON.stringify(next));
    setValue(next);
  }
  return [value, update];
}

export function useMarket(isDemo, trades) {
  const [cached, setCached] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('folio.v1.quotes') ?? '{}');
    } catch {
      return {};
    }
  });
  const [status, setStatus] = useState({ loading: false, errors: {} });
  const [request, setRequest] = useState(0);
  const symbolsKey = [...new Set(trades.map(({ symbol }) => symbol))].sort().join(',');
  const cacheRef = useRef(cached);
  const refresh = useCallback(() => setRequest((count) => count + 1), []);

  useEffect(() => {
    if (isDemo || !symbolsKey) return;
    const symbols = symbolsKey.split(',');
    const controller = new AbortController();
    let busy = false;

    async function load() {
      if (busy) return;
      busy = true;
      setStatus((previous) => ({ ...previous, loading: true }));
      const quotes = {};
      const errors = {};
      for (let index = 0; index < symbols.length; index += 12) {
        const batch = symbols.slice(index, index + 12);
        try {
          const response = await fetch(`/api/market?symbols=${encodeURIComponent(batch.join(','))}`, {
            signal: controller.signal, cache: 'no-store',
          });
          if (!response.ok) throw new Error('Market endpoint unavailable');
          const result = await response.json();
          Object.assign(quotes, result.quotes);
          Object.assign(errors, result.errors);
        } catch {
          if (controller.signal.aborted) return;
          for (const symbol of batch) errors[symbol] = 'Unable to reach market data.';
        }
      }
      if (controller.signal.aborted) return;
      const nextCache = { ...cacheRef.current, ...quotes };
      cacheRef.current = nextCache;
      setCached(nextCache);
      try {
        localStorage.setItem('folio.v1.quotes', JSON.stringify(nextCache));
      } catch {
        // Quotes can still refresh when the optional browser cache is full.
      }
      setStatus({ loading: false, errors });
      busy = false;
    }

    load();
    const timer = setInterval(() => {
      if (!document.hidden) load();
    }, 60_000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [isDemo, symbolsKey, request]);

  return { quotes: isDemo ? demoQuotes : cached, status, refresh };
}

export function usePortfolios(paused) {
  const [mode, setMode] = useLocalStorage('mode', null);
  const [sample, setSample] = useLocalStorage('demo', demo);
  const personal = usePersonalPortfolio(paused);
  const isDemo = mode === 'demo' || (mode == null && personal.loaded && !personal.hasPortfolio && !personal.legacy);
  return {
    isDemo, setMode, personal,
    data: isDemo ? sample : personal.data,
    setData: isDemo ? setSample : personal.save,
  };
}
