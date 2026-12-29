import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],

  // Keep the combined-app output for Maven; Vercel builds its own frontend dist.
  build: {
    outDir: process.env.VERCEL ? 'dist' : '../src/main/resources/static',
    emptyOutDir: true,
  },

  // Used only during `npm run dev` (optional). API calls to /api are proxied to
  // the Spring Boot backend on port 8080.
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:8080',
    },
  },
})
