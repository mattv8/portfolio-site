const nextJest = require('next/jest'); // eslint-disable-line @typescript-eslint/no-require-imports

module.exports = nextJest({ dir: './' })({
  testEnvironment: 'jest-environment-jsdom',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  modulePathIgnorePatterns: ['<rootDir>/\\.next/standalone/'],
  testPathIgnorePatterns: [
    '<rootDir>/__tests__/e2e/', '<rootDir>/__tests__/fixtures/', '<rootDir>/__tests__/support/',
    '<rootDir>/__tests__/integration/standalone\\.contract\\.mjs$',
    '<rootDir>/.next/', '<rootDir>/node_modules/',
  ],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/$1' },
});
