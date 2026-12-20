/// <reference types="vitest/config" />
import type { IncomingMessage } from 'node:http'
import react from '@vitejs/plugin-react'
import { defineConfig, isRunnableDevEnvironment, loadEnv } from 'vite'
import type { Plugin } from 'vite'

/**
 * No desenvolvimento, o próprio Vite responde /api/* com o código de server/api.ts (o
 * mesmo que as funções da Vercel rodam em produção), lido direto do TypeScript.
 */
function devApi(): Plugin {
  return {
    name: 'drawn-dev-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/')) return next()
        const ssr = server.environments.ssr
        if (!isRunnableDevEnvironment(ssr)) return next()
        try {
          const { handle } = (await ssr.runner.import('/server/api.ts')) as { handle: (r: Request) => Promise<Response> }
          const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await readBody(req)
          const headers = new Headers()
          for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v)
          const response = await handle(new Request(new URL(req.url, `http://${req.headers.host}`), { method: req.method, headers, body }))
          res.statusCode = response.status
          response.headers.forEach((v, k) => res.setHeader(k, v))
          res.end(Buffer.from(await response.arrayBuffer()))
        } catch (err) {
          next(err)
        }
      })
    },
  }
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = ''
    req.setEncoding('utf8')
    req.on('data', (chunk: string) => (data += chunk))
    req.on('end', () => resolve(data))
    req.on('error', reject)
  })
}

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  // O servidor da API lê process.env (DATABASE_URL, DEV_AUTH…), como na Vercel.
  if (command === 'serve') Object.assign(process.env, loadEnv(mode, process.cwd(), ''), process.env)
  return {
    // Caminhos relativos: o site gerado funciona em qualquer pasta do servidor, não só na raiz.
    base: './',
    plugins: [react(), devApi()],
    // A Vercel avisa o build de que é ela: só lá o site conta as visitas (src/main.tsx).
    // E se o servidor tem o login do GitHub: sem ele, a parte online nem aparece (src/online/online.ts).
    define: {
      'import.meta.env.VITE_ON_VERCEL': JSON.stringify(process.env.VERCEL ?? ''),
      'import.meta.env.VITE_LOGIN': JSON.stringify(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET ? '1' : ''),
    },
    test: {
      environment: 'node',
      include: ['src/**/*.test.ts', 'server/**/*.test.ts'],
    },
  }
})
