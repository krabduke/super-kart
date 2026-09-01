import { defineConfig } from 'vite'

export default defineConfig({
  // content/ holds hand-authored track data; public/ holds generated art.
  publicDir: 'public',
  server: { port: 4500, fs: { allow: ['.'] } },
  build: { target: 'es2022' },
})
