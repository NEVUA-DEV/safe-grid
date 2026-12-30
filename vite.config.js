import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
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
        '/api/forum-post',
        '/api/crowd-pulse',
        '/api/map-snapshot',
        '/api/ciliwung-tma',
        '/api/og-page',
        '/api/photo',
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
            const MAX_DEV_BODY_BYTES = 1024 * 1024
            let raw = ''
            let bodyBytes = 0
            let bodyTooLarge = false
            for await (const chunk of req) {
              const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk
              bodyBytes += buf.length
              if (bodyBytes > MAX_DEV_BODY_BYTES) {
                bodyTooLarge = true
                break
              }
              raw += buf.toString('utf8')
            }
            if (bodyTooLarge) {
              res.statusCode = 413
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ success: false, error: 'payload-too-large' }))
              return
            }
            try {
              req.body = raw ? JSON.parse(raw) : {}
            } catch {
              res.statusCode = 400
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ success: false, error: 'invalid-json' }))
              return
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
              console.error(`[local-vercel-api] ${route}:`, err)
              res.statusCode = 500
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ success: false, error: 'server-error' }))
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
      const precacheSet = new Set([
        '/',
        '/index.html',
        '/theme-init.js',
        '/manifest.webmanifest',
        '/favicon.svg',
        '/logo.png',
        '/pwa-192x192.png',
        '/pwa-512x512.png',
        '/apple-touch-icon.png',
      ])
      const indexHtmlPath = resolve(outDir, 'index.html')
      if (existsSync(indexHtmlPath)) {
        const html = readFileSync(indexHtmlPath, 'utf8')
        for (const m of html.matchAll(/(?:src|href)=["'](\/assets\/[^"'\s>]+)["']/g)) {
          if (m[1]) precacheSet.add(m[1])
        }
      }
      const lazyChunkPattern =
        /^(Admin|vendor-chart|vendor-firestore|vendor-firebase|depok-facilities|ForumView|EventsView|DashboardView|StatsView|AboutView|OnboardingModal|GuidedTour|en-)/i
      const manifestEntries = []
      if (existsSync(assetsDir)) {
        for (const file of readdirSync(assetsDir).sort()) {
          const fullPath = resolve(assetsDir, file)
          manifestEntries.push(`${file}:${statSync(fullPath).size}`)
          if (/\.(js|css)$/i.test(file) && !lazyChunkPattern.test(file)) {
            precacheSet.add(`/assets/${file}`)
          }
        }
      }
      const precache = Array.from(precacheSet)
      const hashInput = manifestEntries.length > 0 ? manifestEntries.join('|') : precache.join('|')
      const versionHash = createHash('sha256').update(hashInput).digest('base64url').slice(0, 16)
      const swSource = `/* SafeGrid Offline PWA Service Worker (${versionHash}) */
const SHELL_CACHE = 'sg-shell-${versionHash}';
const ASSET_CACHE = 'sg-assets-${versionHash}';
const RUNTIME_CACHE = 'sg-runtime-v2';
const MAX_RUNTIME_ENTRIES = 180;
const PRECACHE_URLS = ${JSON.stringify(precache)};

async function trimCache(cacheName, maxItems) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length <= maxItems) return;
  const excess = keys.slice(0, keys.length - maxItems);
  await Promise.all(excess.map((key) => cache.delete(key)));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(PRECACHE_URLS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter(
            (k) =>
              (k.startsWith('sg-shell-') && k !== SHELL_CACHE) ||
              (k.startsWith('sg-assets-') && k !== ASSET_CACHE) ||
              k === 'sg-runtime-v1'
          )
          .map((k) => caches.delete(k))
      )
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
    if (url.pathname.startsWith('/assets/')) {
      event.respondWith(
        caches.match(req).then((cached) => {
          if (cached) return cached;
          return fetch(req).then((res) => {
            if (res && res.status === 200) {
              const copy = res.clone();
              caches.open(ASSET_CACHE).then((cache) => cache.put(req, copy));
            }
            return res;
          });
        })
      );
      return;
    }
    event.respondWith(
      caches.match(req).then((cached) => cached || fetch(req))
    );
    return;
  }

  const isCacheableRuntime =
    /(^|\\.)tile\\.openstreetmap\\.org$/.test(url.hostname) ||
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com';

  if (isCacheableRuntime) {
    event.respondWith(
      caches.open(RUNTIME_CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          if (cached) return cached;
          return fetch(req).then((res) => {
            if (res && (res.status === 200 || res.type === 'opaque')) {
              cache.put(req, res.clone()).then(() => trimCache(RUNTIME_CACHE, MAX_RUNTIME_ENTRIES));
            }
            return res;
          });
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

const DEFAULT_SITE_ORIGIN = 'https://safe-grid-depok.vercel.app'

function resolveSiteOrigin(env = {}) {
  const raw =
    env.VITE_APP_ORIGIN ||
    env.VERCEL_PROJECT_PRODUCTION_URL ||
    env.VERCEL_URL ||
    DEFAULT_SITE_ORIGIN
  const trimmed = String(raw || DEFAULT_SITE_ORIGIN).trim().replace(/\/+$/, '')
  if (!trimmed) return DEFAULT_SITE_ORIGIN
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
}

/**
 * Menyelaraskan domain produksi (safe-grid-depok.vercel.app / sg-depok.vercel.app / VITE_APP_ORIGIN)
 * secara otomatis ke index.html, dist/robots.txt, dan dist/sitemap.xml saat build.
 */
function injectSiteOrigin(mode) {
  let outDir = 'dist'
  let siteOrigin = DEFAULT_SITE_ORIGIN
  return {
    name: 'safegrid-site-origin',
    configResolved(cfg) {
      outDir = resolve(cfg.root, cfg.build.outDir || 'dist')
      const loaded = loadEnv(mode, cfg.root, '')
      siteOrigin = resolveSiteOrigin({ ...loaded, ...process.env })
    },
    transformIndexHtml(html) {
      return html.replaceAll(DEFAULT_SITE_ORIGIN, siteOrigin)
    },
    closeBundle() {
      if (!existsSync(outDir) || siteOrigin === DEFAULT_SITE_ORIGIN) return
      for (const fname of ['robots.txt', 'sitemap.xml']) {
        const target = resolve(outDir, fname)
        if (existsSync(target)) {
          const updated = readFileSync(target, 'utf8').replaceAll(DEFAULT_SITE_ORIGIN, siteOrigin)
          writeFileSync(target, updated, 'utf8')
        }
      }
    },
  }
}

export function resolveManualChunk(id) {
  const norm = String(id || '').replaceAll('\\', '/')
  if (norm.includes('/node_modules/')) {
    if (/\/node_modules\/(vue|@vue|vue-router)\//.test(norm)) return 'vendor-vue'
    if (/\/node_modules\/(chart\.js|@kurkle)\//.test(norm)) return 'vendor-chart'
    if (/\/node_modules\/@?firebase\/firestore/.test(norm)) return 'vendor-firestore'
    if (/\/node_modules\/@?firebase\//.test(norm)) return 'vendor-firebase'
    if (/\/node_modules\/leaflet(\.markercluster)?\//.test(norm)) return 'vendor-map'
  }
  if (norm.includes('depokFacilities.json')) return 'depok-facilities'
}

export default defineConfig(({ mode }) => ({
  plugins: [vue(), tailwindcss(), injectSiteOrigin(mode), localVercelApi(mode), offlinePwaServiceWorker()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    modulePreload: {
      resolveDependencies(_filename, deps) {
        return deps.filter(
          (dep) => !/(vendor-firestore|vendor-firebase|vendor-chart|depok-facilities)/i.test(dep),
        )
      },
    },
    rollupOptions: {
      output: {
        manualChunks: resolveManualChunk,
      },
    },
  },
}))
