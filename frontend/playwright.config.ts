import { defineConfig } from '@playwright/test'
// The production build is served below a sub-path, as on GitHub Pages.
export default defineConfig({ testDir: 'e2e', timeout: 60000, expect: { timeout: 20000 }, workers: 3, fullyParallel: true, use: { baseURL: 'http://127.0.0.1:4173/carbontwin/', viewport: { width: 1440, height: 900 } }, webServer: { command: 'npx vite preview --base /carbontwin/ --host 127.0.0.1 --port 4173 --strictPort --bypass-lock', url: 'http://127.0.0.1:4173/carbontwin/', reuseExistingServer: false } })
