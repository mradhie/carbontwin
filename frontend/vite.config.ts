import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
// base './' lets the same build run at a domain root, a GitHub Pages repository path or an XAMPP folder.
export default defineConfig({ base: './', plugins: [react()], worker: { format: 'es' }, build: { rollupOptions: { input: ['index.html', 'story.html', 'dashboard.html'] }, chunkSizeWarningLimit: 4000 }, test: { include: ['tests/**/*.test.ts'] } })
