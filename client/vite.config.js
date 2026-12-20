import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const clientRoot = dirname(fileURLToPath(import.meta.url))

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: '../public',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        home: resolve(clientRoot, 'index.html'),
        portal: resolve(clientRoot, 'portal.html'),
        dashboard: resolve(clientRoot, 'dashboard.html'),
        catalogue: resolve(clientRoot, 'catalogue.html'),
        borrowings: resolve(clientRoot, 'borrowings.html'),
        profile: resolve(clientRoot, 'profile.html'),
        collection: resolve(clientRoot, 'collection.html'),
        services: resolve(clientRoot, 'services.html'),
        about: resolve(clientRoot, 'about.html'),
        visit: resolve(clientRoot, 'visit.html'),
        privacy: resolve(clientRoot, 'privacy.html'),
        terms: resolve(clientRoot, 'terms.html'),
        status: resolve(clientRoot, 'status.html'),
        notFound: resolve(clientRoot, '404.html'),
      },
    },
  },
})
