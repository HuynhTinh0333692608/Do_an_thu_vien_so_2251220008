import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

function isPortOpen(port) {
  return new Promise((resolve) => {
    const sock = net.createConnection({ host: '127.0.0.1', port })
    sock.once('connect', () => {
      sock.destroy()
      resolve(true)
    })
    sock.once('error', () => resolve(false))
  })
}

/** Tự động khởi động Backend FastAPI (cổng 8000) khi chạy `npm run dev` ở Frontend. */
function autoStartBackend() {
  let child = null
  const stop = () => {
    if (child && !child.killed) {
      try {
        if (process.platform === 'win32') {
          spawn('taskkill', ['/pid', String(child.pid), '/f', '/t'], { stdio: 'ignore' })
        } else {
          child.kill()
        }
      } catch {
        /* ignore */
      }
      child = null
    }
  }

  return {
    name: 'auto-start-backend',
    async configureServer(server) {
      if (await isPortOpen(8000)) return
      const backendDir = path.resolve(__dirname, '../backend')
      const venvPy = path.join(backendDir, '.venv', 'Scripts', 'python.exe')
      const py = fs.existsSync(venvPy) ? venvPy : 'python'
      console.log('\n[Thư viện Số AI] Đang tự động khởi động Backend FastAPI (cổng 8000)...\n')
      child = spawn(py, ['-m', 'uvicorn', 'app.main:app', '--reload', '--port', '8000'], {
        cwd: backendDir,
        stdio: 'inherit',
      })
      server.httpServer?.once('close', stop)
      process.once('SIGINT', () => {
        stop()
        process.exit(0)
      })
      process.once('SIGTERM', stop)
      process.once('exit', stop)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    autoStartBackend(),
  ],
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8000',
    },
  },
})
