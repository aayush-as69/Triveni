import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { InputError } from './desk.js';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml' };
const MAX_BODY = 10_000;

const ACTIONS = {
  '/api/job': (desk, body) => desk.startJob(body),
  '/api/stop': (desk) => desk.stop(),
  '/api/proceed': (desk) => desk.network.job?.proceed(),
  '/api/exercise': (desk, body) => desk.startExercise(body.id),
  '/api/availability': (desk, body) => desk.setAvailable(body.id, body.available),
  '/api/reset': (desk) => desk.reset(),
};

export function createApp({ desk, distFolder, devMiddleware }) {
  return createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname.startsWith('/api/')) return await api(desk, req, res, url);
      if (devMiddleware) return devMiddleware(req, res);
      return await staticFile(distFolder, url.pathname, res);
    } catch (error) {
      const known = error instanceof InputError || error instanceof SyntaxError;
      if (!known) console.error(error);
      return json(res, known ? 400 : 500, { error: known ? error.message : 'Something went wrong on the local server.' });
    }
  });
}

async function api(desk, req, res, url) {
  if (req.method === 'GET' && url.pathname === '/api/state') {
    return json(res, 200, desk.state({ networkId: url.searchParams.get('network'), since: Number(url.searchParams.get('since')) || 0 }));
  }
  if (req.method === 'GET' && url.pathname === '/api/export') {
    res.setHeader('content-disposition', 'attachment; filename="triveni-evidence.json"');
    return json(res, 200, { reports: desk.reports, ...desk.network.snapshot() });
  }
  const action = ACTIONS[url.pathname];
  if (req.method !== 'POST' || !action) return json(res, 404, { error: 'Not found' });
  // Only this page may press the buttons: other sites cannot send JSON here.
  const { origin, host } = req.headers;
  if (origin && new URL(origin).host !== host) return json(res, 403, { error: 'Requests must come from this page.' });
  if (!req.headers['content-type']?.startsWith('application/json')) return json(res, 415, { error: 'Send JSON.' });
  action(desk, await readBody(req));
  return json(res, 200, desk.state());
}

async function readBody(req) {
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > MAX_BODY) throw new InputError('That request is too large.');
  }
  const body = JSON.parse(text || '{}');
  if (!body || typeof body !== 'object') throw new InputError('Send a JSON object.');
  return body;
}

async function staticFile(folder, pathname, res) {
  const file = normalize(pathname === '/' ? '/index.html' : decodeURIComponent(pathname));
  try {
    const content = await readFile(join(folder, file));
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(content);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end(file === normalize('/index.html') ? 'Run "npm run build" first, or use "npm run dev".' : 'Not found');
  }
}

function json(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}
