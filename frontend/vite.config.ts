import { defineConfig } from 'vite'
export default defineConfig({
  define: { CESIUM_BASE_URL: JSON.stringify('/cesium/') },
  server: { proxy: { '/api': {target: 'http://127.0.0.1:8170', ws: true} } }
})
