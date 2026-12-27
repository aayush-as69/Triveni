// npm run dev   → app and API on one port, with live reload
// npm start     → serves the production build from dist/
import { fileURLToPath } from 'node:url';
import { Desk } from './desk.js';
import { createApp } from './app.js';

const port = Number(process.env.PORT) || 5173;
let devMiddleware = null;
if (process.argv.includes('--dev')) {
  const { createServer } = await import('vite');
  const vite = await createServer({ server: { middlewareMode: true, ws: false, hmr: false } });
  devMiddleware = vite.middlewares;
}

const app = createApp({ desk: new Desk(), distFolder: fileURLToPath(new URL('../dist/', import.meta.url)), devMiddleware });
app.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE' ? `Port ${port} is busy. Set PORT to another number.` : error);
  process.exit(1);
});
app.listen(port, '127.0.0.1', () => console.log(`Triveni is running at http://localhost:${port}`));
