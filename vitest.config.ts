import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tsconfigPaths from 'vite-tsconfig-paths'
import path from 'path'

export default defineConfig({
  plugins: [
    react(),
    tsconfigPaths({
      root: __dirname,
      projects: ['./tsconfig.test.json'],
    }),
  ],
  test: {
    environment: 'happy-dom',
    globals: true,
    setupFiles: ['./vitest.setup.ts'],
    root: __dirname,

    // Isolation
    isolate: true,
    sequence: { shuffle: false },
    fileParallelism: true,

    exclude: ['**/node_modules/**', '**/dist/**', '**/worktrees/**', '**/assets/**'],

    alias: {
      'framer-motion': path.resolve(__dirname, 'src/shared/lib/test-utils/mocks/framer-motion.tsx'),
      sonner: path.resolve(__dirname, 'src/shared/lib/test-utils/mocks/sonner.tsx'),
      // Force Node.js entry for brotli-wasm (web entry uses fetch for WASM loading)
      'brotli-wasm': path.resolve(__dirname, 'node_modules/brotli-wasm/index.node.js'),
    },

    // MINIMAL coverage config
    coverage: {
      provider: 'istanbul',
      reporter: ['text', 'json', 'html'],
      reportsDirectory: './coverage',
      // Simple pattern without **/ prefix
      include: ['src/**/*.ts', 'src/**/*.tsx'],
      exclude: [
        'node_modules/**',
        '**/*.d.ts',
        '**/*.test.ts',
        '**/*.test.tsx',
        '**/*.spec.ts',
        '**/*.spec.tsx',
        '**/index.ts',
        '**/index.tsx',

        // === Type definitions only (no runtime code) ===
        '**/types.ts',
        '**/model/types.ts',

        // === Static constants (no logic to test) ===
        '**/constants.ts',
        '**/constants/**',
        'src/shared/ui/constants/**',
        'src/widgets/landing/constants/**',
        'src/entities/invoice/lib/constants.ts',

        // === Test infrastructure (testing the tests) ===
        'src/shared/test-utils/**',
        'src/shared/lib/test-utils/**',
        '**/invoice-fixtures.ts',
        '**/invoice-generator.ts',

        // === Environment config (env vars, URLs) ===
        'src/shared/config/env.ts',
        'src/shared/config/urls.ts',
        'src/shared/config/storage-keys.ts',

        // === Next.js pages (tested via E2E/Playwright) ===
        'src/app/**/page.tsx',
        'src/app/layout.tsx',
        'src/app/error.tsx',

        // === Remotion video compositions (visual output, tested via Studio review) ===
        // Scenes/components render Remotion primitives at frame-time; not unit-testable in vitest.
        // Excluding to surface true app-code coverage (~81%) instead of diluted 74% total.
        'src/video/**',

        // WebGL/canvas code - requires canvas environment, tested via E2E
        '**/network-background/NetworkBackground.tsx',
        // Complex landing components with dynamic imports
        '**/landing/ui/LandingContent.tsx',
        '**/landing/ui/BelowFoldSections.tsx',
        // Hook using matchMedia (testing environment limitations)
        '**/hooks/use-reduced-motion.ts',
      ],
      // Target: 80 for all four. Functions and branches are below it, so their floor is
      // the level measured on develop on 2026-12-30 (79.34 and 73.62). Only raise them.
      thresholds: {
        lines: 80,
        statements: 80,
        functions: 79,
        branches: 73,
      },
    },
  },
})
