
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const backendTarget =
  process.env.VITE_DEV_PROXY_TARGET || 'http://localhost:4000'

export default defineConfig({
  base: '/RootNet/',

  plugins: [react()],

  server: {
    proxy: {
      '/api': {
        target: backendTarget,
        changeOrigin: true,
      },
      '/ws': {
        target: backendTarget,
        ws: true,
        changeOrigin: true,
      },
    },
  },
})
