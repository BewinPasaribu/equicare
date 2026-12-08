import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

// Mode demo (npm run build:demo): Firebase diganti penyimpanan lokal di
// browser, dan aplikasi disajikan dari sub-path GitHub Pages.
export default defineConfig(({ mode }) => {
  const demo = mode === 'demo'
  const local = (p) => fileURLToPath(new URL(p, import.meta.url))
  return {
    plugins: [react()],
    base: demo ? (process.env.DEMO_BASE || '/equicare/') : '/',
    resolve: demo
      ? {
          alias: {
            'firebase/app': local('./src/demo/app.js'),
            'firebase/firestore': local('./src/demo/firestore.js'),
            'firebase/auth': local('./src/demo/auth.js'),
          },
        }
      : {},
  }
})
