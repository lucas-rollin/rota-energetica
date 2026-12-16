import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: [
        'src/lib/**/*.ts',
        'src/components/common/useEChartsInstance.ts',
        'src/components/corridors/corridorSelection.ts',
        'src/components/corridors/corridorMapOption.ts',
        'src/components/history/priceHistoryData.ts',
        'src/components/history/priceHistoryOption.ts',
        'src/components/simulator/useSimulationState.ts',
        'src/components/simulator/parameters/parameterValidation.ts',
        'src/components/simulator/charts/tcoComparisonModel.ts',
        'src/components/simulator/charts/tcoSensitivityModel.ts',
        'src/components/simulator/charts/paybackTimelineOption.ts',
        'src/components/simulator/wizard/wizardModel.ts',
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
