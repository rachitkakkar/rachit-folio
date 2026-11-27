import { useEffect, useRef, useState } from 'react';

const browserKey = 'folio.v1.personal';
const importKey = 'folio.v2.browser-imported';
const endpoint = '/api/portfolio';
const emptyPortfolio = { accounts: [], trades: [] };

function previousPortfolio() {
  try {
    if (localStorage.getItem(importKey)) return null;
    const previous = JSON.parse(localStorage.getItem(browserKey) ?? 'null');
    if (Array.isArray(previous?.accounts) && Array.isArray(previous?.trades) &&
        (previous.accounts.length || previous.trades.length)) return previous;
  } catch {
    // An unreadable browser copy stays in local storage.
  }
  return null;
}

async function request(path, { method = 'GET', body, signal } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method, signal, cache: 'no-store',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('Could not reach the local portfolio server.');
  }

  const result = await response.json().catch(() => null);
  if (!response.ok || !Number.isSafeInteger(result?.revision)) {
    throw new Error(result?.error ?? 'The local portfolio server returned an unexpected response.');
  }
  return result;
}

export function usePersonalPortfolio(paused) {
  const [snapshot, setSnapshot] = useState(null);
  const [legacy, setLegacy] = useState(previousPortfolio);
  const [problem, setProblem] = useState('');
  const [importError, setImportError] = useState('');
  const [importing, setImporting] = useState(false);
  const [requestId, setRequestId] = useState(0);
  const attemptedImport = useRef(false);

  function receive(next) {
    setSnapshot((current) => !current || next.revision > current.revision ? next : current);
    setProblem('');
  }

  function markImported() {
    try {
      localStorage.setItem(importKey, 'true');
    } catch {
      // SQLite records the import fingerprint so retrying cannot restore removed data.
    }
    setLegacy(null);
    setImportError('');
  }

  useEffect(() => {
    if (paused || importing) return;
    const controller = new AbortController();
    let busy = false;

    async function refresh() {
      if (busy || controller.signal.aborted) return;
      busy = true;
      try {
        let next = await request(endpoint, { signal: controller.signal });
        if (legacy && next.revision === 0 && !attemptedImport.current && !controller.signal.aborted) {
          attemptedImport.current = true;
          try {
            next = await request(`${endpoint}/import`, {
              method: 'POST', signal: controller.signal, body: { ...legacy, revision: next.revision, requireEmpty: true },
            });
            if (!controller.signal.aborted) markImported();
          } catch (error) {
            if (!controller.signal.aborted) {
              setImportError(error.message);
              next = await request(endpoint, { signal: controller.signal });
            }
          }
        }
        if (!controller.signal.aborted) receive(next);
      } catch (error) {
        if (!controller.signal.aborted) setProblem(error.message);
      } finally {
        busy = false;
      }
    }

    function refreshWhenVisible() {
      if (!document.hidden) refresh();
    }

    refresh();
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    const timer = setInterval(refreshWhenVisible, 15_000);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [paused, importing, legacy, requestId]);

  async function save(data) {
    if (!snapshot) throw new Error('Wait for the local portfolio to load before saving.');
    const next = await request(endpoint, { method: 'PUT', body: { ...data, revision: snapshot.revision } });
    receive(next);
  }

  async function importLegacy() {
    if (!snapshot || !legacy || importing) return;
    setImporting(true);
    setImportError('');
    try {
      const next = await request(`${endpoint}/import`, {
        method: 'POST', body: { ...legacy, revision: snapshot.revision },
      });
      receive(next);
      markImported();
    } catch (error) {
      setImportError(error.message);
    } finally {
      setImporting(false);
    }
  }

  return {
    data: snapshot ?? emptyPortfolio,
    loaded: Boolean(snapshot),
    hasPortfolio: (snapshot?.revision ?? 0) > 0,
    legacy, problem, importError, importing,
    save, importLegacy,
    retry: () => setRequestId((count) => count + 1),
  };
}
