import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFile, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

function localNeuralTtsPlugin(): Plugin {
  return {
    name: 'bhoomi-local-neural-tts',
    configureServer(server) {
      server.middlewares.use('/api/neural-tts', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405
          res.end('Method Not Allowed')
          return
        }
        let body = ''
        req.on('data', (chunk) => {
          body += chunk
        })
        req.on('end', async () => {
          try {
            const payload = JSON.parse(body || '{}')
            const text = String(payload.text || '').trim().slice(0, 1200)
            const lang = String(payload.lang || 'en')
            const rateNum = Number(payload.rate || 1.12)
            if (!text) {
              res.statusCode = 400
              res.end('Empty text')
              return
            }
            const voice =
              lang === 'kn'
                ? 'kn-IN-SapnaNeural'
                : lang === 'hi'
                  ? 'hi-IN-SwaraNeural'
                  : 'en-IN-NeerjaNeural'
            const pct = Math.max(-15, Math.min(35, Math.round((rateNum - 1) * 100)))
            const rateFlag = `${pct >= 0 ? '+' : ''}${pct}%`
            const outFile = join(tmpdir(), `bhoomi_tts_${randomUUID()}.mp3`)

            await new Promise<void>((resolve, reject) => {
              const py = spawn(
                '/opt/anaconda3/bin/python3',
                ['-m', 'edge_tts', '--voice', voice, `--rate=${rateFlag}`, '--text', text, '--write-media', outFile],
                { stdio: 'ignore' }
              )
              py.on('error', reject)
              py.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`edge_tts exit ${code}`))))
            })

            const mp3 = await readFile(outFile)
            unlink(outFile).catch(() => {})
            res.setHeader('Content-Type', 'audio/mpeg')
            res.setHeader('Cache-Control', 'no-store')
            res.end(mp3)
          } catch (err) {
            res.statusCode = 500
            res.end(String(err))
          }
        })
      })
    },
  }
}

export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/',
  plugins: [react(), tailwindcss(), localNeuralTtsPlugin()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('leaflet')) return 'vendor-leaflet'
            if (id.includes('@xyflow')) return 'vendor-xyflow'
            if (id.includes('recharts')) return 'vendor-recharts'
            if (id.includes('/d3-') || id.includes('victory-vendor')) return 'vendor-d3'
            if (id.includes('lucide-react')) return 'vendor-lucide'
            if (id.includes('react-router') || id.includes('react-dom') || id.includes('/react/')) {
              return 'vendor-react'
            }
          }
        },
      },
    },
  },
})
