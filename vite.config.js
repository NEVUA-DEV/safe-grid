import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'
import { existsSync, readFileSync } from 'node:fs'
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

export default defineConfig(({ mode }) => ({
  plugins: [vue(), tailwindcss(), localVercelApi(mode)],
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
