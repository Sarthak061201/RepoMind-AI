import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  // Keep the binding beside its relative WASM URL in development.
  optimizeDeps: { exclude: ['web-tree-sitter'] },
  worker: { format: 'es' },
  plugins: [react(), tailwindcss()],
  server: { host: 'localhost', port: 5173, strictPort: true },
})
