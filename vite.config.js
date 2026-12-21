import { defineConfig } from 'vite'
import { realpathSync } from 'node:fs'
import react from '@vitejs/plugin-react'
export default defineConfig({
  // Use the same drive as resolved assets when Documents is a Windows junction.
  root: realpathSync.native(process.cwd()),
  plugins: [react()],
  server: { proxy: { '/api': 'http://127.0.0.1:4310', '/auth': 'http://127.0.0.1:4310' } },
})
