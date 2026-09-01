import { defineConfig, type Plugin } from 'vite'
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

/**
 * Dev-only: lets the running game save a rendered frame to disk.
 *
 * Playwright's page screenshot times out against this WebGL canvas, and piping
 * a base64 image back through the test runner is both slow and fragile. The
 * page reads its own framebuffer and POSTs it here instead.
 *
 * Never registered in a production build.
 */
function frameCapture(): Plugin {
  return {
    name: 'frame-capture',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__frame', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405
          return res.end('POST only')
        }
        const chunks: Buffer[] = []
        req.on('data', (c) => chunks.push(c as Buffer))
        req.on('end', () => {
          try {
            const body = Buffer.concat(chunks).toString('utf8')
            const [header, payload] = body.split(',', 2)
            if (!payload) throw new Error('expected a data: URL')
            const ext = header?.includes('jpeg') ? 'jpg' : 'png'
            const name = (req.url ?? '/frame').replace(/[^a-zA-Z0-9_-]/g, '') || 'frame'
            const out = resolve(server.config.root, `.frames/${name}.${ext}`)
            mkdirSync(dirname(out), { recursive: true })
            writeFileSync(out, Buffer.from(payload, 'base64'))
            res.statusCode = 200
            res.end(out)
          } catch (e) {
            res.statusCode = 400
            res.end(String(e))
          }
        })
      })
    },
  }
}

export default defineConfig({
  plugins: [frameCapture()],
  server: { port: 4500, fs: { allow: ['.'] } },
  build: { target: 'es2022' },
})
