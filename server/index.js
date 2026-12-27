// npm run dev   → the app from source. Changes in web/ appear at once,
//                 changes in engine/ or server/ need a restart.
// npm start     → the production build from dist/
import { fileURLToPath } from 'node:url';
import { Desk } from './desk.js';
import { createApp } from './app.js';

const port = Number(process.env.PORT) || 5173;
const dev = process.argv.includes('--dev');
let vite;

const app = createApp({
  desk: new Desk(),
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
app.listen(port, '127.0.0.1', () => console.log(`Triveni is running at http://localhost:${port}`));
