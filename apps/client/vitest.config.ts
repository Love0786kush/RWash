import path from 'node:path'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      { find: /^react$/, replacement: path.resolve(import.meta.dirname, '../../node_modules/react') },
      { find: /^react\/(.*)$/, replacement: path.resolve(import.meta.dirname, '../../node_modules/react/$1') },
    ],
  },
  test: {
    // Hermetic dummy env: src/lib/supabase throws at import time without
    // VITE_SUPABASE_* vars, which only existed in a local .env.local.
    env: {
      VITE_SUPABASE_URL: 'https://example.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'test-anon-key',
    },
    pool: 'forks',
    isolate: false,
    fileParallelism: false,
    maxWorkers: 1,
    minWorkers: 1,
    environment: 'jsdom',
    globals: true,
    setupFiles: './test/setup.ts',
    coverage: {
      reporter: ['text', 'json', 'html'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/main.tsx', 'src/vite-env.d.ts'],
    },
  },
})

