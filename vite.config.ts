import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // The browser only talks to this origin: /api/* goes to the back (FastAPI), so the
    // session cookie and the Auth0 callback stay on the front's origin.
    proxy: {
      '/api': {
        target: process.env.BACK_URL ?? 'http://localhost:8000',
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
})
