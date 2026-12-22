import { defineConfig,devices } from '@playwright/test';

export default defineConfig({
  testDir:'./tests',
  workers:1,
  timeout:60_000,
  use:{...devices['Pixel 7'],browserName:'chromium',trace:'retain-on-failure'},
  reporter:'list',
});
