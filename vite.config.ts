import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const configuredPort = process.env.OPCUA_BROWSER_PORT

// https://vitejs.dev/config/
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    port: configuredPort === undefined ? 5173 : Number(configuredPort),
    strictPort: configuredPort !== undefined,
    proxy: {
      '/ws': {
        target: 'http://localhost:9500',
        ws: true
      }
    }
  }
})
