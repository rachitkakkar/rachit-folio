import { openPortfolioStore, PortfolioError } from './portfolio-store.js';

const allowedHosts = new Set(['127.0.0.1', 'localhost', '[::1]']);
const bodyLimit = 8 * 1024 * 1024;

async function readJSON(request) {
  const type = request.headers['content-type']?.split(';')[0]?.trim();
  if (type !== 'application/json') throw new PortfolioError(415, 'Send an application/json request.');
  if (Number(request.headers['content-length']) > bodyLimit) {
    request.resume();
    throw new PortfolioError(413, 'This portfolio is too large to save in one request.');
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > bodyLimit) {
      request.resume();
      throw new PortfolioError(413, 'This portfolio is too large to save in one request.');
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new PortfolioError(400, 'Send a valid JSON request.');
  }
}

export function registerPortfolioApi(server, filename) {
  let store;
  server.httpServer?.once('close', () => store?.close());
  server.middlewares.use('/api/portfolio', async (request, response) => {
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    response.setHeader('Cache-Control', 'no-store');
    const send = (status, body) => {
      response.statusCode = status;
      response.end(JSON.stringify(body));
    };

    try {
      const origin = `http://${request.headers.host}`;
      const host = new URL(origin).hostname;
      if (!allowedHosts.has(host) ||
          (request.headers.origin && request.headers.origin !== origin) ||
          request.headers['sec-fetch-site'] === 'cross-site') {
        throw new PortfolioError(403, 'Open Folio directly on the local server.');
      }
      const path = new URL(request.url, origin).pathname;
      const resource = path === '/';
      const isImport = path === '/import';
      if (!resource && !isImport) throw new PortfolioError(404, 'Portfolio route not found.');
      const allowed = resource ? ['GET', 'PUT'] : ['POST'];
      if (!allowed.includes(request.method)) {
        response.setHeader('Allow', allowed.join(', '));
        throw new PortfolioError(405, 'This method is unavailable for the portfolio route.');
      }

      store ??= openPortfolioStore(filename);
      if (request.method === 'GET') return send(200, store.read());
      const body = await readJSON(request);
      const next = isImport ? store.importBrowser(body, body?.requireEmpty === true) : store.save(body);
      return send(200, next);
    } catch (error) {
      if (error instanceof PortfolioError) return send(error.status, { error: error.message });
      console.error('Portfolio SQLite request failed:', error.message);
      return send(500, { error: 'The local database could not complete this request. Check the server and try again.' });
    }
  });
}
