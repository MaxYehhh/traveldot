/// <reference types="vitest" />
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import path from "path"

/**
 * 直接打開地圖時，讓地圖頁的程式和 Google 地圖從一開始就同時下載。
 * 網址要和地圖套件（@vis.gl/react-google-maps）實際載入的完全相同才會被沿用。
 */
function preloadMapPage(mapsKey: string): Plugin {
  return {
    name: 'preload-map-page',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, { bundle }) {
        const chunks = Object.values(bundle ?? {}).filter((c) => c.type === 'chunk')
        const files = new Set<string>()
        const visit = (name: string) => {
          if (files.has(name)) return
          files.add(name)
          chunks.find((c) => c.fileName === name)?.imports.forEach(visit)
        }
        const page = chunks.find((c) => c.facadeModuleId?.endsWith('/pages/MapPage.tsx'))
        if (page) visit(page.fileName)
        const links = [...files].map((f) => ['modulepreload', '/' + f])
        const query = new URLSearchParams({ key: mapsKey, language: 'zh-TW', region: 'TW', solution_channel: 'GMP_visgl_rgmlibrary_v1_default', loading: 'async', callback: '__googleMapsCallback__' })
        links.push(['preload', `https://maps.googleapis.com/maps/api/js?${query}`])
        return [{
          tag: 'script',
          injectTo: 'head-prepend',
          children: `if(/^\\/(map|s\\/)/.test(location.pathname))for(const [r,h] of ${JSON.stringify(links)}){const l=document.createElement('link');l.rel=r;l.href=h;if(r==='preload')l.as='script';else l.crossOrigin='';document.head.append(l)}`,
        }]
      },
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), preloadMapPage(loadEnv(mode, __dirname).VITE_GOOGLE_MAPS_API_KEY ?? '')],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react/jsx-runtime', 'react-router-dom'],
          'vendor-firebase': ['firebase/app', 'firebase/auth', 'firebase/firestore'],
        },
      },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
  },
}))
