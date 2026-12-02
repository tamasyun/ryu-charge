import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'vendor-react', test: /\/node_modules\/(?:react|react-dom|scheduler)\// },
            { name: 'vendor-leaflet', test: /\/node_modules\/(?:leaflet|react-leaflet|@react-leaflet)\// },
            { name: 'vendor-supabase', test: /\/node_modules\/@supabase\// },
          ],
        },
      },
    },
  },
  test: { include: ['tests/ui/*.test.jsx'] },
})
