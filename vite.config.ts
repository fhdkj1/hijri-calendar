import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // `host: true` keeps LAN access for testing on a phone. `allowedHosts: true` was
  // removed: it disables Vite's DNS-rebinding protection, letting any website read
  // your source files from the dev server.
  server: {
    host: true,
  },
  preview: {
    host: true,
  },
  build: {
    rolldownOptions: {
      output: {
        // Split Firebase into its own chunk so app updates don't re-download it
        advancedChunks: {
          groups: [{ name: 'firebase', test: /node_modules[\\/](@firebase|firebase)/ }],
        },
      },
    },
  },
})
