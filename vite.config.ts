import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { loadEnv, type Plugin } from 'vite'
import { configDefaults, defineConfig } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'
import pkg from './package.json' with { type: 'json' }

// Content-Security-Policy nella pagina (GitHub Pages non permette header): il browser carica codice
// solo dal sito stesso e parla solo con i servizi che l'app usa davvero. Se un giorno entrasse
// del codice ostile (XSS), non potrebbe mandare i dati altrove né caricare altri script.
function csp(mode: string): Plugin {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const supabase = env.VITE_SUPABASE_URL ? new URL(env.VITE_SUPABASE_URL) : null
  // transformers.js (abbinamento per significato, facoltativo) scarica il motore onnx da jsDelivr:
  // solo quella versione esatta di quel pacchetto.
  const ortVersion = JSON.parse(readFileSync('node_modules/onnxruntime-web/package.json', 'utf8')).version as string
  const ort = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ortVersion}/dist/`
  const policy = {
    'default-src': ["'self'"],
    'script-src': ["'self'", "'wasm-unsafe-eval'", ort],
    'worker-src': ["'self'", 'blob:'],
    'connect-src': [
      "'self'", 'blob:', 'data:',
      ...(supabase ? [supabase.origin, `wss://${supabase.host}`] : []),
      'https://generativelanguage.googleapis.com', // Gemini, solo se l'utente mette la sua chiave
      'https://data.ssb.no', // la tua inflazione
      'https://huggingface.co', 'https://*.huggingface.co', 'https://*.hf.co', // modello per significato
      ort,
    ],
    'img-src': ["'self'", 'data:', 'blob:'],
    'style-src': ["'self'", "'unsafe-inline'"],
    'font-src': ["'self'", 'data:'],
    'manifest-src': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
  }
  const content = Object.entries(policy).map(([k, v]) => `${k} ${v.join(' ')}`).join('; ')
  return {
    name: 'dispensa-csp',
    apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content }, injectTo: 'head-prepend' }],
  }
}

// base relativo: funziona sia su GitHub Pages (/dispensa/) sia alla radice di un dominio.
export default defineConfig(({ mode }) => ({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [
    react(),
    csp(mode),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src/sw',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      injectRegister: false,
      // I file pesanti dell'OCR (worker, lingue) non vanno nel precache: si scaricano al primo uso.
      injectManifest: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}', '**/pdf.worker*.mjs'], globIgnores: ['**/tesseract/**', '**/transformers*', '**/ort-*'] },
      manifest: {
        name: 'Dispensa',
        short_name: 'Dispensa',
        description: 'Quanto spendi e dove costa meno, dagli scontrini',
        lang: 'it',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#F6EEEA',
        theme_color: '#F6EEEA',
        // Android: "Condividi → Dispensa" da app Trumf/Coop/Rema, PDF e screenshot (gestito in src/sw, modulo scontrini).
        share_target: {
          action: './condividi-scontrino',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            title: 'title',
            text: 'text',
            url: 'url',
            files: [{ name: 'file', accept: ['application/pdf', '.pdf', 'image/*', 'text/plain'] }],
          },
        },
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    exclude: [...configDefaults.exclude, 'e2e/**'],
  },
}))
