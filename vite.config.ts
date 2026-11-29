import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// El navegador solo habla con el origen del front: /api/* va al back sin el prefijo /api,
// con la cookie de sesión. API_PROXY cambia a qué back se apunta (por defecto el del puerto 8000).
const api = process.env.API_PROXY ?? 'http://localhost:8000'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: { '/api': { target: api, changeOrigin: true, rewrite: (path) => path.replace(/^\/api/, '') } },
  },
  preview: {
    proxy: { '/api': { target: api, changeOrigin: true, rewrite: (path) => path.replace(/^\/api/, '') } },
  },
})
