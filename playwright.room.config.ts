import { defineConfig } from '@playwright/test';
// Rooms, with several browsers in each, against the Firebase emulators: npm run build:emulators, then npm run e2e:room.
export default defineConfig({
  testDir: 'e2e', testMatch: 'room.spec.ts', timeout: 60_000, workers: 2, fullyParallel: true, reporter: 'list',
  // GitHub's machines come with Chrome, so nothing has to be downloaded there.
  use: { channel: process.env.CI ? 'chrome' : undefined, baseURL: 'http://localhost:4175', viewport: { width: 1366, height: 820 }, launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } },
  webServer: { command: 'npm run preview -- --outDir dist-emulators --port 4175 --strictPort', url: 'http://localhost:4175', reuseExistingServer: true },
});
