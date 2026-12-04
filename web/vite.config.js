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
    // For a hosted copy: put the scene and image files the app can ask for into the build.
    closeBundle() {
      const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'dist/visuals');
      const copy = (rel) => {
        const from = path.join(visualsRoot, rel);
        if (!fs.existsSync(from)) return;
        fs.mkdirSync(path.dirname(path.join(out, rel)), { recursive: true });
        fs.copyFileSync(from, path.join(out, rel));
      };
      // Only what the app refers to is published: every /visuals/... address written in src/. A model
      // or picture that is in the visuals folder but not lit in the app stays out of the build.
      const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'src'), wanted = new Set();
      const read = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          if (entry.isDirectory()) read(path.join(dir, entry.name));
          else if (/\.(js|json)$/.test(entry.name)) for (const m of fs.readFileSync(path.join(dir, entry.name), 'utf8').matchAll(/\/visuals\/([A-Za-z0-9_\-\/.]+\.(?:glb|jpg))/g)) wanted.add(m[1]);
        }
      };
      read(src);
      for (const rel of wanted) copy(rel);
    },
  };
}

export default defineConfig(({ mode }) => ({
  // A hosted copy may live in a folder of a site, e.g. /sound-collector/.
  base: process.env.SITE_BASE ?? '/',
  // Keys in .env are read here, on the server side only; nothing is exposed to the page.
  plugins: [serveVisuals(), scanApi(loadEnv(mode, process.cwd(), ''))],
  server: { port: 5173 },
}));
