/// <reference types="vitest" />
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { existsSync } from "fs"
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

/**
 * 本機的 vite dev 不會執行 Vercel Functions，這裡讓 /api/* 直接執行 api/ 底下的同一份程式。
 * 伺服器端的變數（沒有 VITE_ 前綴）只放進 Node 的 process.env，不會進到前端。
 */
function localApi(mode: string): Plugin {
  return {
    name: 'local-api',
    apply: 'serve',
    configureServer(server) {
      Object.assign(process.env, loadEnv(mode, __dirname, ''))
      server.middlewares.use('/api', async (req, res, next) => {
        const route = (req.url ?? '').split('?')[0]
        const file = path.join(__dirname, 'api', `${route}.ts`)
        if (!/^(\/[a-z][a-z-]*)+$/.test(route) || !existsSync(file)) return next()
        try {
          const handler = (await server.ssrLoadModule(file))[req.method ?? 'GET']
          if (!handler) return void res.writeHead(405).end()
          const chunks: Buffer[] = []
          for await (const chunk of req) chunks.push(chunk as Buffer)
          const response: Response = await handler(new Request(`http://localhost/api${route}`, {
            method: req.method,
            headers: req.headers as Record<string, string>,
            body: chunks.length ? Buffer.concat(chunks) : undefined,
          }))
          res.writeHead(response.status, Object.fromEntries(response.headers))
          res.end(Buffer.from(await response.arrayBuffer()))
        } catch (e) {
          next(e)
        }
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), localApi(mode), preloadMapPage(loadEnv(mode, __dirname).VITE_GOOGLE_MAPS_API_KEY ?? '')],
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
