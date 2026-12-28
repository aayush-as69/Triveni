// npm run dev   → the app from source. Changes in web/ appear at once,
//                 changes in engine/ or server/ need a restart.
// npm start     → the production build from dist/
// Both serve this computer only. On Render, which sets RENDER_EXTERNAL_HOSTNAME, the server
// is open to the public, and every visitor gets a desk of their own.
import { fileURLToPath } from 'node:url';
import { Desk } from './desk.js';
import { createApp } from './app.js';
import { Visitors } from './visitors.js';

const host = process.env.RENDER_EXTERNAL_HOSTNAME;
const port = Number(process.env.PORT) || (host ? 10000 : 5173);
const dev = process.argv.includes('--dev');
let vite;

const app = createApp({
  ...(host ? { visitors: new Visitors({ host }) } : { desk: new Desk() }),
  distFolder: fileURLToPath(new URL('../dist/', import.meta.url)),
  devMiddleware: dev && ((req, res) => vite.middlewares(req, res)),
});
if (dev) {
  const { createServer } = await import('vite');
  vite = await createServer({ server: { middlewareMode: true, hmr: { server: app } } }); // live reload on the same port
}

app.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE' ? `Port ${port} is busy. Set PORT to another number.` : error);
  process.exit(1);
});
if (host) {
  // Render asks before it stops the server. Whatever still runs has nobody left to show it to.
  process.on('SIGTERM', () => {
    app.close(() => process.exit());
    app.closeAllConnections();
  });
  app.listen(port, '0.0.0.0', () => console.log(`Triveni is running at https://${host}`));
} else {
  app.listen(port, '127.0.0.1', () => console.log(`Triveni is running at http://localhost:${port}`));
}
