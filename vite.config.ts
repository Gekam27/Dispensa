import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'
import pkg from './package.json' with { type: 'json' }

// base relativo: funziona sia su GitHub Pages (/dispensa/) sia alla radice di un dominio.
export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [
    react(),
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
        background_color: '#F7F7F2',
        theme_color: '#1F6F4A',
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
})
