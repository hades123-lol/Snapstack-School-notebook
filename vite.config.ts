import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['logo.svg', 'icon.svg'],
      manifest: {
        id: './',
        name: 'Snapstack',
        short_name: 'Snapstack',
        description: 'Class notes, scans, and PDFs in one notebook.',
        start_url: './',
        scope: './',
        display: 'standalone',
        share_target: {
          action: './share-in',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: { files: [{ name: 'photos', accept: ['image/*'] }] },
        },
        background_color: '#e8edff',
        theme_color: '#e8edff',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        importScripts: ['share-target.js'],
        globIgnores: [
          '**/share-target.js', '**/paddle/**',
          '**/assets/worker-entry-*.js', '**/assets/ort-wasm-*.wasm', '**/assets/dist-*.js',
        ],
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,woff,woff2,ttf,wasm,gz,webmanifest}'],
        runtimeCaching: [{
          urlPattern: ({ url, sameOrigin }) => sameOrigin &&
            (url.pathname.includes('/paddle/v1/') || /\/assets\/dist-[\w-]+\.js$/.test(url.pathname)),
          handler: 'CacheFirst',
          options: { cacheName: 'snapstack-paddle-v1', matchOptions: { ignoreVary: true }, cacheableResponse: { statuses: [200] } },
        }],
        maximumFileSizeToCacheInBytes: 7 * 1024 * 1024,
      },
    }),
  ],
})



