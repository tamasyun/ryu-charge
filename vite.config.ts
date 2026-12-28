import react from '@vitejs/plugin-react'
import { playwright } from '@vitest/browser-playwright'
import { configDefaults, defineConfig } from 'vitest/config'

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
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          alias: { 'npm:@supabase/supabase-js@2.117.3': '@supabase/supabase-js' },
          include: ['tests/{unit,ui}/**/*.test.{mts,tsx,ts}', 'src/**/*.test.{mts,tsx,ts}'],
          exclude: [...configDefaults.exclude, '**/*.browser.test.tsx'],
        },
      },
      {
        extends: true,
        optimizeDeps: {
          include: [
            'react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime',
            '@testing-library/react', 'leaflet', 'react-leaflet', 'heic-to/csp', 'exifreader',
            'yet-another-react-lightbox', 'yet-another-react-lightbox/plugins/inline', 'yet-another-react-lightbox/plugins/counter',
            '@base-ui/react/menu', '@base-ui/react/dialog', '@base-ui/react/alert-dialog', '@base-ui/react/slider',
            '@supabase/supabase-js', '@tanstack/react-query', '@base-ui/react/drawer', '@marsidev/react-turnstile',
          ],
        },
        define: {
          'import.meta.env.VITE_TURNSTILE_SITE_KEY': JSON.stringify(''),
          'import.meta.env.VITE_SUPABASE_URL': JSON.stringify('https://browser-test.invalid'),
          'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify('test-public-key'),
        },
        test: {
          name: 'browser',
          include: ['src/**/*.browser.test.tsx'],
          browser: {
            enabled: true,
            viewport: { width: 1280, height: 850 },
            headless: true,
            screenshotDirectory: 'artifacts.local/vitest',
            provider: playwright({ contextOptions: { reducedMotion: 'reduce' } }),
            instances: [{ browser: 'chromium' }],
          },
        },
      },
    ],
    coverage: {
      provider: 'v8',
      thresholds: { statements: 100, branches: 100, functions: 100, lines: 100 },
      include: ['src/**/*.{js,jsx,mjs,mts,ts,tsx}', 'supabase/functions/**/*.{ts,js}', 'scripts/**/*.{mjs,mts,ts}'],
      reporter: ['text', 'json-summary', 'html', 'lcov'],
    },
  },
})
