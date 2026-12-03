import { defineConfig, loadEnv } from 'vite';
import { scanApi } from './server/scan.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const visualsRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../visuals');
const TYPES = {
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.md': 'text/plain',
};

// The Blender session owns ../visuals; serve its exports, drafts and source
// images at /visuals/* so the app can load them without copying.
function serveVisuals() {
  const handler = (req, res, next) => {
    const url = decodeURIComponent((req.url || '').split('?')[0]);
    if (!url.startsWith('/visuals/')) return next();
    const file = path.resolve(visualsRoot, '.' + url.slice('/visuals'.length));
    const type = TYPES[path.extname(file)];
    const allowed = ['exports', 'build', 'source'].some((d) =>
      file.startsWith(path.join(visualsRoot, d) + path.sep),
    );
    if (!allowed || !type || !fs.existsSync(file)) {
      res.statusCode = 404;
      return res.end('not found');
    }
    res.setHeader('Content-Type', type);
    res.setHeader('Cache-Control', 'no-cache');
    fs.createReadStream(file).pipe(res);
  };
  return {
    name: 'serve-visuals',
    configureServer(server) { server.middlewares.use(handler); },
    configurePreviewServer(server) { server.middlewares.use(handler); },
  };
}

export default defineConfig(({ mode }) => ({
  // Keys in .env are read here, on the server side only; nothing is exposed to the page.
  plugins: [serveVisuals(), scanApi(loadEnv(mode, process.cwd(), ''))],
  server: { port: 5173 },
}));
