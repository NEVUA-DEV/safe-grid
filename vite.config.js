import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const BASE_ENV_SYMBOL = Symbol.for('safegrid.localVercelApi.baseEnv')

function getEnvFileKeys(mode, envDir) {
  const keys = new Set()
  for (const file of ['.env', '.env.local', `.env.${mode}`, `.env.${mode}.local`]) {
    const fullPath = resolve(envDir, file)
    if (!existsSync(fullPath)) continue
    for (const line of readFileSync(fullPath, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/)
      if (m) keys.add(m[1])
    }
  }
  return keys
}

function getBaseProcessEnv(mode, envDir) {
  if (!globalThis[BASE_ENV_SYMBOL]) {
    // Clear empty-string .env* keys left in process.env by prior reloads
    for (const key of getEnvFileKeys(mode, envDir)) {
      if (process.env[key] === '') delete process.env[key]
    }
    globalThis[BASE_ENV_SYMBOL] = { ...process.env }
  }
  return globalThis[BASE_ENV_SYMBOL]
}

function restoreProcessEnv(baseEnv) {
  for (const key of Object.keys(process.env)) {
    if (!(key in baseEnv)) delete process.env[key]
  }
  for (const [key, val] of Object.entries(baseEnv)) {
    process.env[key] = val
  }
}

/**
 * Plugin kecil agar `/api/*` (Vercel Serverless Functions)
 * juga bisa jalan saat `npm run dev` tanpa perlu `vercel dev`.
 * Di production, file `api/*.js` dijalankan langsung oleh Vercel.
 */
function localVercelApi(mode) {
  const envDir = process.cwd()
  const baseEnv = getBaseProcessEnv(mode, envDir)
  let activeRequests = 0

  return {
    name: 'local-vercel-api',
    configureServer(server) {
      for (const route of [
        '/api/verify-turnstile',
        '/api/create-report',
        '/api/admin-login',
        '/api/admin-accounts',
        '/api/admin-write',
      ]) {
        server.middlewares.use(route, async (req, res) => {
          if (activeRequests === 0) {
            const freshEnv = loadEnv(mode, envDir, '')
            for (const [k, v] of Object.entries(freshEnv)) {
              if (!(k in baseEnv) || (baseEnv[k] === '' && v !== '')) {
                process.env[k] = v
              }
            }
          }
          activeRequests++
          try {
            try {
              const parsedUrl = new URL(req.url || '', 'http://localhost')
              req.query = Object.fromEntries(parsedUrl.searchParams.entries())
            } catch {
              req.query = {}
            }
            let raw = ''
            for await (const chunk of req) raw += chunk
            try {
              req.body = raw ? JSON.parse(raw) : {}
            } catch {
              req.body = {}
            }
            const shim = {
              statusCode: 200,
              status(code) {
                this.statusCode = code
                return this
              },
              setHeader(k, v) {
                res.setHeader(k, v)
                return this
              },
              json(data) {
                res.statusCode = this.statusCode
                res.setHeader('Content-Type', 'application/json')
                res.end(JSON.stringify(data))
              },
              send(body) {
                res.statusCode = this.statusCode
                res.end(body)
              },
            }
            try {
              const mod = await server.ssrLoadModule(`${route}.js`)
              await mod.default(req, shim)
            } catch (err) {
              res.statusCode = 500
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ success: false, error: String(err?.message || err) }))
            }
          } finally {
            activeRequests--
            if (activeRequests === 0) {
              restoreProcessEnv(baseEnv)
            }
          }
        })
      }
    },
  }
}

function offlinePwaServiceWorker() {
  let outDir = 'dist'
  return {
    name: 'safegrid-offline-pwa',
    configResolved(cfg) {
      outDir = resolve(cfg.root, cfg.build.outDir || 'dist')
    },
    closeBundle() {
      if (!existsSync(outDir)) return
      const assetsDir = resolve(outDir, 'assets')
      const precache = [
        '/',
        '/index.html',
        '/manifest.webmanifest',
        '/favicon.svg',
        '/pwa-192x192.png',
        '/pwa-512x512.png',
        '/apple-touch-icon.png',
      ]
      if (existsSync(assetsDir)) {
        for (const file of readdirSync(assetsDir)) {
          if (/\.(js|css)$/i.test(file)) {
            precache.push(`/assets/${file}`)
          }
        }
      }
      const versionHash = Buffer.from(precache.join('|')).toString('base64url').slice(0, 14)
      const swSource = `/* SafeGrid Offline PWA Service Worker (${versionHash}) */
const SHELL_CACHE = 'sg-shell-${versionHash}';
const RUNTIME_CACHE = 'sg-runtime-v1';
const PRECACHE_URLS = ${JSON.stringify(precache)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(PRECACHE_URLS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('sg-shell-') && k !== SHELL_CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith('/api/')) return;
    if (req.mode === 'navigate') {
      event.respondWith(
        fetch(req).catch(() => caches.match('/index.html'))
      );
      return;
    }
    event.respondWith(
      caches.match(req).then((cached) => cached || fetch(req))
    );
    return;
  }

  const isCacheableRuntime =
    url.hostname.includes('basemaps.cartocdn.com') ||
    url.hostname.includes('tile.openstreetmap.org') ||
    url.hostname.includes('fonts.googleapis.com') ||
    url.hostname.includes('fonts.gstatic.com');

  if (isCacheableRuntime) {
    event.respondWith(
      caches.open(RUNTIME_CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          const network = fetch(req)
            .then((res) => {
              if (res && res.status === 200) cache.put(req, res.clone());
              return res;
            })
            .catch(() => cached);
          return cached || network;
        })
      )
    );
  }
});
`
      writeFileSync(resolve(outDir, 'sw.js'), swSource, 'utf8')
    },
  }
}

export default defineConfig(({ mode }) => ({
  plugins: [vue(), tailwindcss(), localVercelApi(mode), offlinePwaServiceWorker()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('firestore')) return 'vendor-firestore'
            if (id.includes('firebase') || id.includes('@firebase')) return 'vendor-firebase'
            if (id.includes('leaflet')) return 'vendor-map'
            if (id.includes('chart.js') || id.includes('vue-chartjs')) return 'vendor-chart'
            if (id.includes('lucide-vue-next')) return 'vendor-icons'
            if (id.includes('vue')) return 'vendor-vue'
          }
          if (id.includes('depokFacilities.json')) return 'depok-facilities'
        },
      },
    },
  },
}))
