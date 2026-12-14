import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    outDir: '.pagination-verify/dist',
    emptyOutDir: true,
    rollupOptions: {
      input: fileURLToPath(new URL('./pagination-audit.html', import.meta.url)),
    },
  },
})
