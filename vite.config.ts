import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(({ mode }) => ({
  // ścieżki względne: działa pod https://<login>.github.io/licznik-kalorii/
  base: './',
  // telefony ze starszym Android System WebView
  build: mode === 'android' ? { target: 'chrome83' } : undefined,
  plugins: [
    react(),
    VitePWA({
      // aplikacja z APK ma pliki w sobie, service worker jest tylko dla wersji w przeglądarce
      disable: mode === 'android',
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'Licznik kalorii',
        short_name: 'Kalorie',
        description: 'Prosty licznik kalorii i makro',
        lang: 'pl',
        start_url: '.',
        scope: '.',
        display: 'standalone',
        background_color: '#f4f5f2',
        theme_color: '#2f8f5b',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
}))
