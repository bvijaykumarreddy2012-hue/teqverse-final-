import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ command }) => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'favicon.ico',
          'apple-touch-icon.png',
          'logo-white.png',
          'logo.png',
          'School_ERP.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png'
        ],
        manifest: {
          id: '/',
          name: 'TEQVERSE School Management ERP',
          short_name: 'TeqverseERP',
          description:
            'Standalone enterprise school management ERP with offline desktop support, attendance, fees, exams, ID card generator, hall tickets, and licensing.',
          theme_color: '#020b18',
          background_color: '#020b18',
          display: 'standalone',
          orientation: 'any',
          start_url: '/',
          scope: '/',
          categories: ['education', 'productivity', 'utilities'],
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any'
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any'
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable'
            }
          ]
        },
        devOptions: {
          enabled: false
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,webp,woff2}']
        }
      }),
      // Custom rollup plugin to explicitly strip any imports matching 'vite/client' or 'react-refresh' from dependency graph during build
      command === 'build' && {
        name: 'strip-hmr-runtime-modules',
        resolveId(source) {
          if (
            source.includes('vite/client') ||
            source.includes('react-refresh') ||
            source.includes('@vite/client') ||
            source.includes('@react-refresh')
          ) {
            return '\0virtual:empty-hmr-module';
          }
          return null;
        },
        load(id) {
          if (id === '\0virtual:empty-hmr-module') {
            return 'export default {};';
          }
          return null;
        }
      }
    ].filter(Boolean),
    resolve: {
      alias: {
        '@': path.resolve(process.cwd(), 'src'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR === 'true' || process.env.K_SERVICE ? false : {},
      // Disable file watching when DISABLE_HMR or K_SERVICE is true to save CPU.
      watch: process.env.DISABLE_HMR === 'true' || process.env.K_SERVICE ? null : {},
    },
  };
});
