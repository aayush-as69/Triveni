import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { RequestError } from './desk.js';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.glb': 'model/gltf-binary' };
const MAX_BODY = 10_000;
const THIS_COMPUTER = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

const state = (desk, query) => desk.state({ networkId: query.get('network'), since: cursor(query.get('since')) });
const READS = {
  '/api/state': state,
  '/api/export': (desk) => desk.evidence(),
};
const ACTIONS = {
  '/api/job': (desk, body) => desk.startJob(body),
  '/api/next': (desk) => desk.startNextJob(),
  '/api/stop': (desk) => desk.stop(),
  '/api/hurry': (desk) => desk.hurry(),
  '/api/speed': (desk, body) => desk.setSpeed(body),
  '/api/proceed': (desk, body) => desk.proceed(body),
  '/api/exercise': (desk, body) => desk.startExercise(body),
  '/api/availability': (desk, body) => desk.setAvailable(body),
  '/api/reset': (desk) => desk.reset(),
};

/** On this computer everybody shares one `desk`. Online there are `visitors`, each with a desk of their own. */
export function createApp({ desk, visitors, distFolder, devMiddleware }) {
  const door = visitors ?? onThisComputer(desk);
  const handle = async (req, res) => {
    const url = URL.parse(req.url, 'http://localhost');
    if (!url) throw new RequestError(400, 'That address is not valid.');
    if (url.pathname.startsWith('/api/')) return api(door, req, res, url);
    if (visitors && url.pathname === '/health') return res.end('ok'); // Render asks this every few seconds
    if (devMiddleware) return devMiddleware(req, res);
    return staticFile(distFolder, url.pathname, res);
  };
  // Every error ends here: a readable one for known mistakes, a plain one otherwise.
  return createServer((req, res) => {
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('content-security-policy', "frame-ancestors 'none'"); // no other site may put this page in a frame
    handle(req, res).catch((error) => {
      if (!error.status) console.error(error);
      json(res, error.status ?? 500, { error: error.status ? error.message : 'Something went wrong on the server.' });
    });
  });
}

/** Every tab on this computer shares one desk, and no other computer or page may use it. */
const onThisComputer = (desk) => ({
  allows: ({ host = '', origin }) => THIS_COMPUTER.test(host) && (!origin || origin.replace(/^https?:\/\//, '') === host),
  deskFor: () => desk,
});

async function api(door, req, res, { pathname, searchParams }) {
  const read = READS[pathname];
  const action = ACTIONS[pathname];
  if (!read && !action) throw new RequestError(404, 'Not found');

  if (!door.allows(req.headers)) throw new RequestError(403, 'Only this page itself may use the desk.');

  const method = read ? 'GET' : 'POST';
  if (req.method !== method) {
    res.setHeader('allow', method);
    throw new RequestError(405, `Use ${method} here.`);
  }
  const desk = door.deskFor(req, res);
  if (read) {
    if (pathname === '/api/export') res.setHeader('content-disposition', 'attachment; filename="triveni-evidence.json"');
    return json(res, 200, read(desk, searchParams));
  }
  if (!/^application\/json\s*(;|$)/i.test(req.headers['content-type'] ?? '')) throw new RequestError(415, 'Send JSON.');
  action(desk, await readBody(req));
  return json(res, 200, state(desk, searchParams));
}

const cursor = (text) => (/^\d{1,9}$/.test(text ?? '') ? Number(text) : 0);

async function readBody(req) {
  const tooLarge = new RequestError(413, 'That request is too large.');
  if (Number(req.headers['content-length']) > MAX_BODY) throw tooLarge;
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw tooLarge;
    chunks.push(chunk);
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString() || '{}');
  } catch {
    throw new RequestError(400, 'That is not valid JSON.');
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) throw new RequestError(400, 'Send a JSON object.');
  return body;
}

async function staticFile(folder, pathname, res) {
  const isHome = pathname === '/' || pathname === '/index.html';
  let file;
  try {
    file = normalize(isHome ? '/index.html' : decodeURIComponent(pathname));
  } catch {
    throw new RequestError(400, 'That address is not valid.');
  }
  try {
    const content = await readFile(join(folder, file));
    // The build puts a fingerprint in every name under /assets, so those never change.
    const cache = file.startsWith(`${sep}assets${sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache';
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': cache });
    res.end(content);
  } catch (error) {
    if (!['ENOENT', 'EISDIR', 'ENOTDIR', 'ERR_INVALID_ARG_VALUE'].includes(error.code)) throw error; // a real fault, not a wrong address
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end(isHome ? 'Run "npm run build" first, or use "npm run dev".' : 'Not found');
  }
}

// The page may get two answers out of order. The number says which is newer. It
// starts from the clock, so it also keeps rising after the server is restarted.
let answers = Date.now();

function json(res, status, body) {
  answers += 1;
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-answer': String(answers) });
  res.end(JSON.stringify(body));
}
