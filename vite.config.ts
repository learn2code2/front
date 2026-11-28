import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
// /api/* va al back (FastAPI, repo "back"): así el navegador nunca ve las claves de la IA
// y no hace falta CORS. Ej.: /api/ai/chat → http://localhost:8000/ai/chat
const api = { '/api': { target: process.env.BACK_URL ?? 'http://localhost:8000', changeOrigin: true, rewrite: (path: string) => path.replace(/^\/api/, '') } }

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { proxy: api },
  preview: { proxy: api },
})
