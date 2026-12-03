import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: [
        'src/lib/**/*.ts',
        'src/components/corridors/corridorSelection.ts',
        'src/components/corridors/corridorMapOption.ts',
        'src/components/history/priceHistoryData.ts',
      ],
      exclude: ['src/**/*.test.*', 'src/lib/types/**', 'src/lib/**/index.ts'],
      thresholds: {
        lines: 80,
        statements: 80,
        functions: 80,
        branches: 80,
      },
    },
  },
});
