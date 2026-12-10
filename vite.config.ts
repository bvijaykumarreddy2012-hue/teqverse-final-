import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ command }) => {
  const isHmrDisabled =
    process.env.DISABLE_HMR === 'true' ||
    Boolean(process.env.K_SERVICE) ||
    process.env.CAPACITOR_DISABLE_HMR === 'true';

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
          maximumFileSizeToCacheInBytes: 2 * 1024 * 1024,
          // Precache only the application shell. The previous wildcard cached every
          // lazy-loaded module (including AI, PDF, chart and spreadsheet engines),
          // forcing a large download during first install and after every release.
          // Optional chunks are cached on demand by the runtime rules below.
          globPatterns: [
            '**/*.html',
            '**/index-*.{js,css}',
            '**/vendor-react-*.js',
            '**/pwa-*.png',
            '**/favicon.ico',
            '**/apple-touch-icon.png'
          ],
          runtimeCaching: [
            {
              urlPattern: ({ request, url }) =>
                url.origin === self.location.origin &&
                (request.destination === 'script' || request.destination === 'style'),
              handler: 'CacheFirst',
              options: {
                cacheName: 'teqverse-versioned-code',
                expiration: {
                  maxEntries: 180,
                  maxAgeSeconds: 30 * 24 * 60 * 60
                },
                cacheableResponse: { statuses: [0, 200] }
              }
            },
            {
              urlPattern: ({ request, url }) =>
                url.origin === self.location.origin && request.destination === 'image',
              handler: 'CacheFirst',
              options: {
                cacheName: 'teqverse-images',
                expiration: {
                  maxEntries: 120,
                  maxAgeSeconds: 30 * 24 * 60 * 60
                },
                cacheableResponse: { statuses: [0, 200] }
              }
            }
          ],
          // API and download URLs must never be answered with the SPA's cached index.html.
          // This is especially important when a user opens /api/health directly in a browser.
          navigateFallbackDenylist: [
            /^\/api(?:\/|$)/,
            /^\/downloads(?:\/|$)/
          ]
        }
      }),
      // Guard HMR WebSocket client so Capacitor WebViews and mobile devices ignore WS connection failures
      {
        name: 'capacitor-hmr-websocket-guard',
        transformIndexHtml: {
          order: 'pre',
          handler(html) {
            if (command !== 'serve') return html;
            const wsGuardScript = `<script id="vite-capacitor-hmr-guard">
(function() {
  if (typeof window === 'undefined' || typeof window.WebSocket === 'undefined') return;
  var NativeWebSocket = window.WebSocket;
  function createNoopSocket(url, protocols) {
    var listeners = {};
    var dummy = {
      url: String(url || ''),
      readyState: 3, // CLOSED
      protocol: Array.isArray(protocols) ? (protocols[0] || '') : (protocols || ''),
      extensions: '',
      bufferedAmount: 0,
      binaryType: 'blob',
      CONNECTING: 0,
      OPEN: 1,
      CLOSING: 2,
      CLOSED: 3,
      send: function() {},
      close: function() {},
      addEventListener: function(type, fn) {
        if (!listeners[type]) listeners[type] = [];
        listeners[type].push(fn);
      },
      removeEventListener: function(type, fn) {
        if (!listeners[type]) return;
        listeners[type] = listeners[type].filter(function(f) { return f !== fn; });
      },
      dispatchEvent: function() { return true; },
      onopen: null,
      onmessage: null,
      onerror: null,
      onclose: null
    };
    return dummy;
  }

  function GuardedWebSocket(url, protocols) {
    var protoStr = Array.isArray(protocols) ? protocols.join(',') : String(protocols || '');
    var isViteHmr = protoStr.indexOf('vite-hmr') !== -1 || protoStr.indexOf('vite-ping') !== -1;
    var isCapacitorNative = Boolean(
      (window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform()) ||
      window.location.protocol === 'capacitor:' ||
      window.location.protocol === 'file:'
    );

    if (isViteHmr && isCapacitorNative) {
      return createNoopSocket(url, protocols);
    }

    try {
      var ws = protocols !== undefined ? new NativeWebSocket(url, protocols) : new NativeWebSocket(url);
      if (isViteHmr) {
        ws.addEventListener('error', function(e) {
          if (e && typeof e.stopImmediatePropagation === 'function') {
            e.stopImmediatePropagation();
          }
        }, true);
      }
      return ws;
    } catch (err) {
      if (isViteHmr) {
        return createNoopSocket(url, protocols);
      }
      throw err;
    }
  }

  GuardedWebSocket.prototype = NativeWebSocket.prototype;
  GuardedWebSocket.CONNECTING = NativeWebSocket.CONNECTING;
  GuardedWebSocket.OPEN = NativeWebSocket.OPEN;
  GuardedWebSocket.CLOSING = NativeWebSocket.CLOSING;
  GuardedWebSocket.CLOSED = NativeWebSocket.CLOSED;
  window.WebSocket = GuardedWebSocket;
})();
</script>`;
            return html.replace('<head>', `<head>\n  ${wsGuardScript}`);
          }
        },
        transform(code, id) {
          if (command === 'serve' && (id.includes('vite/dist/client/client.mjs') || id.includes('@vite/client'))) {
            // Prevent Vite HMR client from triggering infinite location.reload() loops when WS disconnects on mobile/Capacitor
            return code
              .replace(/location\.reload\(\)/g, '/* Capacitor HMR safe: suppressed auto-reload on WS drop */ void 0')
              .replace(/window\.location\.reload\(\)/g, '/* Capacitor HMR safe: suppressed auto-reload on WS drop */ void 0');
          }
          return null;
        }
      },
      // Strip any imports matching 'vite/client' or 'react-refresh' from dependency graph during production build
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
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'vendor-react',
                test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                priority: 30
              },
              {
                name: 'vendor-icons',
                test: /node_modules[\\/]lucide-react[\\/]/,
                priority: 25
              },
              {
                name: 'vendor-motion',
                test: /node_modules[\\/](motion|framer-motion)[\\/]/,
                priority: 20
              },
              {
                name: 'vendor-firebase',
                test: /node_modules[\\/](firebase|@firebase)[\\/]/,
                priority: 20
              },
              {
                name: 'vendor-capacitor',
                test: /node_modules[\\/]@capacitor[\\/]/,
                priority: 15
              }
            ]
          }
        }
      }
    },
    server: {
      // Allow the verified TEQVERSE domain and its subdomains on the Vite dev server.
      allowedHosts: ['teqverse.in', '.teqverse.in'],
      host: '0.0.0.0',
      port: 3000,
      strictPort: false,
      cors: true,
      hmr: isHmrDisabled
        ? false
        : {
            overlay: false,
            timeout: 30000,
          },
      // Disable file watching when HMR is disabled to save CPU in container/cloud environments.
      watch: isHmrDisabled ? null : {},
    },
  };
});
