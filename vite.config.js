import { defineConfig } from 'vite'
import { realpathSync } from 'node:fs'
import { join } from 'node:path'
import react from '@vitejs/plugin-react'
// Use the same drive as resolved assets when Documents is a Windows junction.
const root = realpathSync.native(process.cwd())
export default defineConfig({
  root,
  build: {
    rollupOptions: { input: [join(root, 'index.html'), join(root, 'demo.html')] },
  },
  plugins: [react()],
  server: { proxy: { '/api': 'http://127.0.0.1:4310', '/auth': 'http://127.0.0.1:4310' } },
})
